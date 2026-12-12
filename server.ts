import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { generateVAPIDKeys, sendNotification, setVapidDetails } from 'web-push';

interface PushSubscriptionInput {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}

type AudienceTag = 'all' | 'line_incharge' | 'fabric_store' | 'planners';
type NotificationPriority = 'normal' | 'important' | 'urgent';

interface ServerSubscriptionRecord {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  roleTag: AudienceTag;
  userLabel: string;
  updatedAt: string;
}

interface AdminTokenPayload {
  sub: string;
  role: 'admin';
  exp: number;
}

interface FirebaseAppletConfig {
  projectId?: string;
  apiKey?: string;
  firestoreDatabaseId?: string;
}

const PORT = Number(process.env.PORT) || 3000;
const VALID_AUDIENCES = new Set<AudienceTag>(['all', 'line_incharge', 'fabric_store', 'planners']);
const VALID_PRIORITIES = new Set<NotificationPriority>(['normal', 'important', 'urgent']);
const ALLOWED_TARGET_TABS = new Set<string>([
  '',
  '__LINE_WISE__',
  '__PLANNING__',
  '__ALL__',
  '__FABRIC_STORE__',
  'BR FABRIC UPDATE',
  '__REPORTS__',
]);

// Ephemeral HMAC key generated per server boot for Bearer session tokens
const SESSION_SECRET = crypto.randomBytes(32);

// One-time first-run admin credential store (only used when process.env.ADMIN_PASSCODE is unset)
let claimedAdminCredential: { salt: string; hashHex: string; claimedBy: string } | null = null;

// Load Firebase config safely to query persisted push subscriptions when needed
let firebaseConfig: FirebaseAppletConfig = {};
try {
  const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    firebaseConfig = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as FirebaseAppletConfig;
  }
} catch (err) {
  console.warn('Could not read firebase-applet-config.json:', err instanceof Error ? err.message : err);
}

// Configure VAPID keys from environment or generate runtime pair for preview usability
const envVapidPublic = (process.env.VAPID_PUBLIC_KEY || '').trim();
const envVapidPrivate = (process.env.VAPID_PRIVATE_KEY || '').trim();
const hasPersistentVapid = Boolean(envVapidPublic && envVapidPrivate);
const vapidKeys = hasPersistentVapid
  ? { publicKey: envVapidPublic, privateKey: envVapidPrivate }
  : generateVAPIDKeys();

const vapidSubject = (process.env.VAPID_SUBJECT || '').trim() || 'mailto:admin@felixstore.local';
setVapidDetails(vapidSubject, vapidKeys.publicKey, vapidKeys.privateKey);

if (!hasPersistentVapid) {
  console.info('[Push] Running with runtime-generated VAPID keys. Set VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY in Secrets for persistent subscriptions across restarts.');
}

// In-memory push subscription registry keyed by SHA-256 of endpoint URL
const subscriptionStore = new Map<string, ServerSubscriptionRecord>();

const hashEndpoint = (endpoint: string): string =>
  crypto.createHash('sha256').update(endpoint).digest('hex').slice(0, 32);

const sanitizeText = (val: unknown, maxLen: number): string =>
  String(val ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .trim()
    .slice(0, maxLen);

const isValidPushEndpoint = (rawUrl: unknown): rawUrl is string => {
  if (typeof rawUrl !== 'string' || rawUrl.length < 16 || rawUrl.length > 2048) return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1') return false;
    return true;
  } catch {
    return false;
  }
};

const timingSafeStringEqual = (a: string, b: string): boolean => {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
};

const signAdminToken = (adminName: string): { token: string; expiresAt: number } => {
  const expiresAt = Date.now() + 12 * 60 * 60 * 1000; // 12 hours
  const payload: AdminTokenPayload = {
    sub: sanitizeText(adminName, 64) || 'Admin',
    role: 'admin',
    exp: expiresAt,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return { token: `${encoded}.${sig}`, expiresAt };
};

const verifyAdminToken = (token: string | undefined): AdminTokenPayload | null => {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  if (!timingSafeStringEqual(sig, expectedSig)) return null;
  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as AdminTokenPayload;
    if (payload.role !== 'admin' || typeof payload.exp !== 'number' || payload.exp < Date.now()) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
};

const getBearerToken = (req: Request): string | undefined => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return undefined;
  return authHeader.slice(7).trim();
};

const requireAdminAuth = (req: Request, res: Response, next: NextFunction): void => {
  const token = getBearerToken(req);
  const payload = verifyAdminToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Admin authentication required.' });
    return;
  }
  (req as Request & { adminUser?: string }).adminUser = payload.sub;
  next();
};

// Fetch persisted push subscriptions from our own Firebase project Firestore REST API if available
async function loadFirestoreSubscriptions(): Promise<ServerSubscriptionRecord[]> {
  const projectId = firebaseConfig.projectId;
  const databaseId = firebaseConfig.firestoreDatabaseId || '(default)';
  const apiKey = firebaseConfig.apiKey;
  if (!projectId || !apiKey) return [];

  try {
    const url = new URL(
      `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/push_subscriptions`
    );
    url.searchParams.set('pageSize', '300');
    url.searchParams.set('key', apiKey);

    const response = await fetch(url.toString(), { method: 'GET' });
    if (!response.ok) return [];
    const data = (await response.json()) as {
      documents?: Array<{
        name?: string;
        fields?: Record<string, { stringValue?: string; booleanValue?: boolean }>;
      }>;
    };
    const list: ServerSubscriptionRecord[] = [];
    for (const docItem of data.documents || []) {
      const f = docItem.fields;
      if (!f) continue;
      if (f.isActive?.booleanValue === false) continue;
      const endpoint = f.endpoint?.stringValue || '';
      const p256dh = f.p256dh?.stringValue || '';
      const auth = f.auth?.stringValue || '';
      const roleRaw = (f.roleTag?.stringValue || 'all') as AudienceTag;
      const userLabel = sanitizeText(f.userLabel?.stringValue || 'Team Member', 80);
      const updatedAt = f.updatedAt?.stringValue || new Date().toISOString();
      if (isValidPushEndpoint(endpoint) && p256dh.length >= 16 && auth.length >= 8) {
        list.push({
          id: hashEndpoint(endpoint),
          endpoint,
          p256dh,
          auth,
          roleTag: VALID_AUDIENCES.has(roleRaw) ? roleRaw : 'all',
          userLabel,
          updatedAt,
        });
      }
    }
    return list;
  } catch {
    return [];
  }
}

async function createAppServer() {
  const app = express();
  app.use(express.json({ limit: '256kb' }));
  app.use('/api', (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    next();
  });

  // Public VAPID key endpoint (never exposes private key)
  app.get('/api/push/vapid-public-key', (_req: Request, res: Response) => {
    res.json({
      publicKey: vapidKeys.publicKey,
      persistentVapid: hasPersistentVapid,
    });
  });

  // Check Admin broadcast auth status
  app.get('/api/push/admin/status', (req: Request, res: Response) => {
    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
    const tokenPayload = verifyAdminToken(getBearerToken(req));
    res.json({
      envConfigured: Boolean(envPasscode),
      claimed: Boolean(claimedAdminCredential),
      authenticated: Boolean(tokenPayload),
      adminName: tokenPayload?.sub || null,
    });
  });

  // One-time first-run Admin setup/claim (only allowed when ADMIN_PASSCODE is unset and not yet claimed)
  app.post('/api/push/admin/claim', (req: Request, res: Response) => {
    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
    if (envPasscode) {
      res.status(409).json({ error: 'Admin passcode is already configured via environment secrets.' });
      return;
    }
    if (claimedAdminCredential) {
      res.status(409).json({ error: 'Admin access has already been claimed. Please sign in.' });
      return;
    }

    const adminName = sanitizeText(req.body?.adminName, 64) || 'Admin';
    const passcode = String(req.body?.passcode ?? '').trim();
    if (passcode.length < 6 || passcode.length > 128) {
      res.status(400).json({ error: 'Passcode must be between 6 and 128 characters.' });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(passcode, salt, 64).toString('hex');
    claimedAdminCredential = { salt, hashHex: derived, claimedBy: adminName };

    const session = signAdminToken(adminName);
    res.json({
      token: session.token,
      expiresAt: session.expiresAt,
      adminName,
    });
  });

  // Verify Admin credentials and issue short-lived Bearer session token
  app.post('/api/push/admin/login', (req: Request, res: Response) => {
    const adminName = sanitizeText(req.body?.adminName, 64) || 'Admin';
    const passcode = String(req.body?.passcode ?? '').trim();
    if (!passcode) {
      res.status(400).json({ error: 'Passcode is required.' });
      return;
    }

    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
    let isValid = false;

    if (envPasscode) {
      isValid = timingSafeStringEqual(passcode, envPasscode);
    } else if (claimedAdminCredential) {
      const candidateHash = crypto.scryptSync(passcode, claimedAdminCredential.salt, 64).toString('hex');
      isValid = timingSafeStringEqual(candidateHash, claimedAdminCredential.hashHex);
    } else {
      res.status(400).json({ error: 'First-run admin setup required before logging in.' });
      return;
    }

    if (!isValid) {
      res.status(401).json({ error: 'Invalid admin passcode.' });
      return;
    }

    const session = signAdminToken(adminName);
    res.json({
      token: session.token,
      expiresAt: session.expiresAt,
      adminName,
    });
  });

  // Register device Web Push subscription
  app.post('/api/push/subscribe', (req: Request, res: Response) => {
    const sub = req.body?.subscription as PushSubscriptionInput | undefined;
    const roleRaw = sanitizeText(req.body?.roleTag, 32) as AudienceTag;
    const userLabel = sanitizeText(req.body?.userLabel, 80) || 'Team Member';

    if (!sub || !isValidPushEndpoint(sub.endpoint) || !sub.keys?.p256dh || !sub.keys?.auth) {
      res.status(400).json({ error: 'Invalid push subscription object.' });
      return;
    }

    const id = hashEndpoint(sub.endpoint);
    const record: ServerSubscriptionRecord = {
      id,
      endpoint: sub.endpoint,
      p256dh: String(sub.keys.p256dh).slice(0, 512),
      auth: String(sub.keys.auth).slice(0, 256),
      roleTag: VALID_AUDIENCES.has(roleRaw) ? roleRaw : 'all',
      userLabel,
      updatedAt: new Date().toISOString(),
    };
    subscriptionStore.set(id, record);
    res.json({ ok: true, id });
  });

  // Remove device Web Push subscription
  app.post('/api/push/unsubscribe', (req: Request, res: Response) => {
    const endpoint = req.body?.endpoint;
    if (typeof endpoint === 'string' && endpoint.trim()) {
      subscriptionStore.delete(hashEndpoint(endpoint.trim()));
    }
    res.json({ ok: true });
  });

  // Admin-only subscriber stats
  app.get('/api/push/stats', requireAdminAuth, async (_req: Request, res: Response) => {
    const remoteSubs = await loadFirestoreSubscriptions();
    const merged = new Map<string, ServerSubscriptionRecord>(subscriptionStore);
    for (const item of remoteSubs) {
      if (!merged.has(item.id)) merged.set(item.id, item);
    }

    const byRole: Record<AudienceTag, number> = {
      all: 0,
      line_incharge: 0,
      fabric_store: 0,
      planners: 0,
    };
    for (const sub of merged.values()) {
      byRole[sub.roleTag] = (byRole[sub.roleTag] || 0) + 1;
    }

    res.json({
      totalSubscribers: merged.size,
      byRole,
      persistentVapid: hasPersistentVapid,
    });
  });

  // Admin-only Send Push Broadcast to subscribed devices
  app.post('/api/push/send', requireAdminAuth, async (req: Request, res: Response) => {
    const title = sanitizeText(req.body?.title, 120);
    const body = sanitizeText(req.body?.body, 500);
    const priorityRaw = sanitizeText(req.body?.priority, 20) as NotificationPriority;
    const targetAudienceRaw = sanitizeText(req.body?.targetAudience, 32) as AudienceTag;
    const targetTabRaw = sanitizeText(req.body?.targetTab, 40);

    if (!title || !body) {
      res.status(400).json({ error: 'Both notification title and message body are required.' });
      return;
    }

    const priority: NotificationPriority = VALID_PRIORITIES.has(priorityRaw) ? priorityRaw : 'normal';
    const targetAudience: AudienceTag = VALID_AUDIENCES.has(targetAudienceRaw) ? targetAudienceRaw : 'all';
    const targetTab = ALLOWED_TARGET_TABS.has(targetTabRaw) ? targetTabRaw : '';
    const senderName = (req as Request & { adminUser?: string }).adminUser || 'Admin';

    // Merge server-cached & Firestore-persisted active subscriptions
    const remoteSubs = await loadFirestoreSubscriptions();
    const merged = new Map<string, ServerSubscriptionRecord>(subscriptionStore);
    for (const item of remoteSubs) {
      if (!merged.has(item.id)) merged.set(item.id, item);
    }

    const targets = Array.from(merged.values()).filter(
      (sub) => targetAudience === 'all' || sub.roleTag === targetAudience || sub.roleTag === 'all'
    );

    const payloadJson = JSON.stringify({
      title,
      body,
      priority,
      sender: senderName,
      url: targetTab ? `/?tab=${encodeURIComponent(targetTab)}` : '/',
      tag: `felix-admin-${Date.now()}`,
    });

    let deliveredCount = 0;
    let failedCount = 0;
    let expiredRemoved = 0;

    await Promise.all(
      targets.map(async (sub) => {
        try {
          await sendNotification(
            {
              endpoint: sub.endpoint,
              keys: {
                p256dh: sub.p256dh,
                auth: sub.auth,
              },
            },
            payloadJson,
            { TTL: 86400 }
          );
          deliveredCount++;
        } catch (err: unknown) {
          const statusCode = (err as { statusCode?: number })?.statusCode;
          if (statusCode === 404 || statusCode === 410) {
            subscriptionStore.delete(sub.id);
            expiredRemoved++;
          } else {
            failedCount++;
          }
        }
      })
    );

    res.json({
      ok: true,
      totalTargeted: targets.length,
      deliveredCount,
      failedCount,
      expiredRemoved,
    });
  });

  // Live no-cache Google Sheets proxy endpoints (avoids browser 307 CORS & SW cache)
  const SHEET_ID_RE = /^[a-zA-Z0-9_-]{10,120}$/;
  const SHEET_GID_RE = /^[0-9]{1,25}$/;

  const fetchUpstreamText = async (url: string, timeoutMs = 16000): Promise<string> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const upstream = await fetch(url, {
        signal: controller.signal,
        cache: 'no-store',
        redirect: 'follow',
        headers: {
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          Pragma: 'no-cache',
        },
      });
      if (!upstream.ok) {
        throw new Error(`Upstream HTTP ${upstream.status}`);
      }
      return await upstream.text();
    } finally {
      clearTimeout(timer);
    }
  };

  app.get('/api/sheets/htmlview', async (req: Request, res: Response) => {
    const spreadsheetId = String(req.query?.spreadsheetId ?? '').trim();
    if (!SHEET_ID_RE.test(spreadsheetId)) {
      res.status(400).json({ error: 'Invalid spreadsheetId' });
      return;
    }
    try {
      const html = await fetchUpstreamText(
        `https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}/htmlview?_cb=${Date.now()}`,
        12000
      );
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.send(html);
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Failed to fetch sheet index' });
    }
  });

  app.get('/api/sheets/csv', async (req: Request, res: Response) => {
    const spreadsheetId = String(req.query?.spreadsheetId ?? '').trim();
    const gid = String(req.query?.gid ?? '0').trim();
    if (!SHEET_ID_RE.test(spreadsheetId) || !SHEET_GID_RE.test(gid)) {
      res.status(400).json({ error: 'Invalid spreadsheetId or gid' });
      return;
    }

    const base = `https://docs.google.com/spreadsheets/d/${encodeURIComponent(spreadsheetId)}`;
    const cb = Date.now();
    const exportUrl = `${base}/export?format=csv&gid=${encodeURIComponent(gid)}&_cb=${cb}`;
    const gvizUrl = `${base}/gviz/tq?tqx=out:csv&gid=${encodeURIComponent(gid)}&_cb=${cb}`;

    const isHtmlError = (txt: string) => {
      const trimmed = txt.trimStart().toLowerCase();
      return trimmed.startsWith('<!doctype html') || trimmed.startsWith('<html');
    };

    try {
      let source = 'export';
      let csvText = await fetchUpstreamText(exportUrl, 16000);
      if (!csvText.trim() || isHtmlError(csvText)) {
        source = 'gviz';
        csvText = await fetchUpstreamText(gvizUrl, 12000);
      }
      if (!csvText.trim() || isHtmlError(csvText)) {
        res.status(502).json({ error: 'Google Sheet returned HTML instead of CSV' });
        return;
      }
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('X-Sheet-Source', source);
      res.send(csvText);
    } catch {
      try {
        const fallbackCsv = await fetchUpstreamText(gvizUrl, 12000);
        if (!fallbackCsv.trim() || isHtmlError(fallbackCsv)) {
          res.status(502).json({ error: 'Google Sheet returned HTML instead of CSV' });
          return;
        }
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('X-Sheet-Source', 'gviz');
        res.send(fallbackCsv);
      } catch (fallbackErr) {
        res.status(502).json({ error: fallbackErr instanceof Error ? fallbackErr.message : 'Failed to fetch CSV' });
      }
    }
  });

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      plugins: [
        {
          name: 'disable-vite-client-ws',
          enforce: 'post',
          transform(code, id) {
            if (id.includes('vite/dist/client/client.mjs')) {
              return code.replace(
                /let wsTransport = createWebSocketModuleRunnerTransport\(\{[\s\S]*?pingInterval: hmrTimeout\s*\}\);/,
                'let wsTransport = { async connect() {}, disconnect() {}, send() {} };'
              );
            }
            return null;
          },
        },
      ],
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

createAppServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

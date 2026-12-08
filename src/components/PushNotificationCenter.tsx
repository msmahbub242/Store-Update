import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellOff,
  BellRing,
  Check,
  CheckCheck,
  ExternalLink,
  Lock,
  Megaphone,
  RefreshCw,
  Send,
  ShieldCheck,
  Smartphone,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  AdminNotificationRecord,
  NotificationPriority,
  PushAudienceTag,
  createAdminNotificationRecord,
  deleteAdminNotificationRecord,
  removePushSubscriptionFromFirestore,
  savePushSubscriptionToFirestore,
  subscribeToAdminNotifications,
} from '../firebase';

interface PushNotificationCenterProps {
  onNavigateTab?: (tabName: string) => void;
}

const READ_NOTIFS_STORAGE_KEY = 'felix_read_admin_notifs_v1';
const DEVICE_PREFS_STORAGE_KEY = 'felix_push_device_prefs_v1';

const AUDIENCE_LABELS: Record<PushAudienceTag, string> = {
  all: 'All Users',
  line_incharge: 'Line In-Charges',
  fabric_store: 'Fabric Store',
  planners: 'Planners',
};

const PRIORITY_STYLES: Record<NotificationPriority, string> = {
  normal: 'bg-slate-100 text-slate-800 border-slate-300',
  important: 'bg-amber-100 text-amber-950 border-amber-400',
  urgent: 'bg-rose-100 text-rose-950 border-rose-400',
};

const TAB_DESTINATIONS: Array<{ value: string; label: string }> = [
  { value: '', label: 'Home / Current View' },
  { value: '__LINE_WISE__', label: 'Line Wise (15)' },
  { value: '__PLANNING__', label: 'Sewing Planning' },
  { value: '__ALL__', label: 'All Buyers' },
  { value: '__FABRIC_STORE__', label: 'Fabric Store' },
  { value: 'BR FABRIC UPDATE', label: 'BR FABRIC UPDATE' },
  { value: '__REPORTS__', label: 'Reports (PO / Line)' },
];

const QUICK_TEMPLATES: Array<{ label: string; title: string; body: string; priority: NotificationPriority }> = [
  {
    label: 'Material Ready',
    title: 'Sewing Accessories & Fabric Ready',
    body: 'Assigned PO fabric and sewing accessories are now ready at store. Please collect from Fabric Store.',
    priority: 'important',
  },
  {
    label: 'QC Target Reminder',
    title: 'Daily QC Pass Update Reminder',
    body: 'All line supervisors please confirm hourly and daily QC pass output before closing shift.',
    priority: 'normal',
  },
  {
    label: 'Urgent Ship Alert',
    title: 'URGENT: Ship Date Priority Change',
    body: 'Please check Sewing Planning watchlist immediately. Priority PO schedule has been updated.',
    priority: 'urgent',
  },
];

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export const PushNotificationCenter: React.FC<PushNotificationCenterProps> = ({
  onNavigateTab,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [activeModalTab, setActiveModalTab] = useState<'inbox' | 'broadcast'>('inbox');

  // Notifications feed from Firestore
  const [notifications, setNotifications] = useState<AdminNotificationRecord[]>([]);
  const [readIds, setReadIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(READ_NOTIFS_STORAGE_KEY);
      if (saved) return JSON.parse(saved) as string[];
    } catch {
      // ignore
    }
    return [];
  });
  const [liveToast, setLiveToast] = useState<AdminNotificationRecord | null>(null);
  const initialFeedLoadedRef = useRef(false);
  const knownIdsRef = useRef<Set<string>>(new Set());

  // Device Web Push status
  const [devicePrefs, setDevicePrefs] = useState<{ roleTag: PushAudienceTag; userLabel: string }>(() => {
    try {
      const saved = localStorage.getItem(DEVICE_PREFS_STORAGE_KEY);
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return { roleTag: 'all' as PushAudienceTag, userLabel: 'Team Member' };
  });
  const [pushSupported, setPushSupported] = useState(false);
  const [permissionState, setPermissionState] = useState<NotificationPermission | 'unsupported'>('default');
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [isSubscribing, setIsSubscribing] = useState(false);
  const [pushStatusMsg, setPushStatusMsg] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  const cachedPublicKeyRef = useRef<string | null>(null);

  // Admin Broadcast Auth (Bearer token kept strictly in React memory)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminName, setAdminName] = useState<string>('Admin');
  const [authStatus, setAuthStatus] = useState<{
    envConfigured: boolean;
    claimed: boolean;
    authenticated: boolean;
  }>({ envConfigured: false, claimed: false, authenticated: false });
  const [loginNameInput, setLoginNameInput] = useState('Admin');
  const [loginPasscodeInput, setLoginPasscodeInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [isAuthenticating, setIsAuthenticating] = useState(false);

  // Broadcast composer state
  const [titleInput, setTitleInput] = useState('');
  const [bodyInput, setBodyInput] = useState('');
  const [priorityInput, setPriorityInput] = useState<NotificationPriority>('normal');
  const [audienceInput, setAudienceInput] = useState<PushAudienceTag>('all');
  const [targetTabInput, setTargetTabInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [sendFeedback, setSendFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [subscriberStats, setSubscriberStats] = useState<{
    totalSubscribers: number;
    byRole: Record<PushAudienceTag, number>;
    persistentVapid: boolean;
  } | null>(null);

  const isInsideIframe = useMemo(() => {
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  }, []);

  // Persist read notification IDs
  useEffect(() => {
    try {
      localStorage.setItem(READ_NOTIFS_STORAGE_KEY, JSON.stringify(readIds.slice(-100)));
    } catch {
      // ignore
    }
  }, [readIds]);

  // Persist device prefs
  useEffect(() => {
    try {
      localStorage.setItem(DEVICE_PREFS_STORAGE_KEY, JSON.stringify(devicePrefs));
    } catch {
      // ignore
    }
  }, [devicePrefs]);

  // Subscribe to real-time admin_notifications feed in Firestore
  useEffect(() => {
    const unsub = subscribeToAdminNotifications(
      (items) => {
        setNotifications(items);
        if (!initialFeedLoadedRef.current) {
          items.forEach((n) => knownIdsRef.current.add(n.id));
          initialFeedLoadedRef.current = true;
          return;
        }
        // Detect newly arrived broadcast
        const newest = items.find((n) => !knownIdsRef.current.has(n.id));
        items.forEach((n) => knownIdsRef.current.add(n.id));
        if (newest) {
          setLiveToast(newest);
        }
      },
      (err) => {
        console.warn('Admin notifications subscription note:', err.message);
      }
    );
    return () => {
      if (unsub) unsub();
    };
  }, []);

  // Check Web Push browser capabilities and silently sync existing subscription to server
  const refreshPushRegistration = useCallback(async () => {
    const supported =
      typeof window !== 'undefined' &&
      'Notification' in window &&
      'serviceWorker' in navigator &&
      'PushManager' in window;
    setPushSupported(supported);
    if (!supported) {
      setPermissionState('unsupported');
      return;
    }

    setPermissionState(Notification.permission);
    try {
      const reg = await navigator.serviceWorker.ready;
      const existingSub = await reg.pushManager.getSubscription();
      if (existingSub) {
        setIsSubscribed(true);
        const json = existingSub.toJSON();
        if (json.endpoint && json.keys?.p256dh && json.keys?.auth) {
          fetch('/api/push/subscribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              subscription: json,
              roleTag: devicePrefs.roleTag,
              userLabel: devicePrefs.userLabel,
            }),
          }).catch(() => {});
        }
      } else {
        setIsSubscribed(false);
      }
    } catch {
      setIsSubscribed(false);
    }
  }, [devicePrefs.roleTag, devicePrefs.userLabel]);

  useEffect(() => {
    refreshPushRegistration();
  }, [refreshPushRegistration]);

  const fetchAdminStatus = useCallback(async (tokenOverride?: string | null) => {
    const tok = tokenOverride !== undefined ? tokenOverride : adminToken;
    try {
      const res = await fetch('/api/push/admin/status', {
        headers: tok ? { Authorization: `Bearer ${tok}` } : {},
      });
      if (res.ok) {
        const data = await res.json();
        setAuthStatus(data);
        if (!data.authenticated && tok) {
          setAdminToken(null);
        }
      }
    } catch {
      // ignore offline
    }
  }, [adminToken]);

  const fetchSubscriberStats = useCallback(async (tok: string) => {
    try {
      const res = await fetch('/api/push/stats', {
        headers: { Authorization: `Bearer ${tok}` },
      });
      if (res.ok) {
        setSubscriberStats(await res.json());
      }
    } catch {
      // ignore
    }
  }, []);

  const fetchVapidPublicKey = useCallback(async (forceRefresh = false): Promise<string> => {
    if (!forceRefresh && cachedPublicKeyRef.current) {
      return cachedPublicKeyRef.current;
    }
    let lastError = 'Could not fetch push key from server.';
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch('/api/push/vapid-public-key', {
          method: 'GET',
          cache: 'no-store',
          headers: { Accept: 'application/json' },
        });
        if (res.redirected) {
          lastError = 'Session login redirect blocked push key request. Please reload this tab and try again.';
          break;
        }
        if (!res.ok) {
          lastError =
            res.status === 404
              ? 'Push key endpoint (/api/push/vapid-public-key) returned 404. Ensure the app server is running.'
              : `Push server returned HTTP ${res.status}. Please try again in a moment.`;
          if ((res.status === 502 || res.status === 503 || res.status === 504) && attempt < 2) {
            await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
            continue;
          }
          break;
        }
        const contentType = res.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) {
          lastError = 'Push server returned unexpected non-JSON response. Please reload the page.';
          break;
        }
        const data = (await res.json()) as { publicKey?: string };
        if (typeof data.publicKey === 'string' && data.publicKey.trim().length > 20) {
          cachedPublicKeyRef.current = data.publicKey.trim();
          return cachedPublicKeyRef.current;
        }
        lastError = 'Server returned an empty or invalid VAPID push key.';
        break;
      } catch (err) {
        lastError =
          err instanceof Error && err.message
            ? `Could not reach push server (${err.message}).`
            : 'Network error while fetching push key from server.';
        if (attempt < 2) {
          await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
        }
      }
    }
    throw new Error(lastError);
  }, []);

  const getReadyPushRegistration = useCallback(async (): Promise<ServiceWorkerRegistration> => {
    const existing = await navigator.serviceWorker.getRegistration('/');
    if (existing?.active) return existing;

    const readyPromise = navigator.serviceWorker.ready;
    const timeoutPromise = new Promise<null>((resolve) => setTimeout(() => resolve(null), 3500));
    const readyReg = await Promise.race([readyPromise, timeoutPromise]);
    if (readyReg?.active) return readyReg;

    const fallbackReg = await navigator.serviceWorker.register('/sw-push.js', { scope: '/' });
    await navigator.serviceWorker.ready;
    return fallbackReg;
  }, []);

  useEffect(() => {
    if (isOpen) {
      fetchVapidPublicKey(true).catch(() => {});
      if (activeModalTab === 'broadcast') {
        fetchAdminStatus();
        if (adminToken) {
          fetchSubscriberStats(adminToken);
        }
      }
    }
  }, [isOpen, activeModalTab, adminToken, fetchAdminStatus, fetchSubscriberStats, fetchVapidPublicKey]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !readIds.includes(n.id)).length,
    [notifications, readIds]
  );

  const markRead = (id: string) => {
    setReadIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  };

  const markAllRead = () => {
    setReadIds(notifications.map((n) => n.id));
  };

  const handleEnablePush = async () => {
    setPushStatusMsg(null);
    if (!pushSupported) {
      setPushStatusMsg({
        type: 'error',
        text: 'This browser does not support Web Push notifications.',
      });
      return;
    }

    setIsSubscribing(true);
    try {
      const perm = await Notification.requestPermission();
      setPermissionState(perm);
      if (perm !== 'granted') {
        setPushStatusMsg({
          type: 'error',
          text: isInsideIframe
            ? 'Notification permission was blocked inside preview frame. Open the Shared App URL in a standalone tab or install as PWA.'
            : 'Notification permission denied. Please enable Notifications in browser site settings.',
        });
        return;
      }

      const publicKey = await fetchVapidPublicKey(false);
      const reg = await getReadyPushRegistration();
      // Unsubscribe old key if VAPID changed, then subscribe cleanly
      const oldSub = await reg.pushManager.getSubscription();
      if (oldSub) {
        await oldSub.unsubscribe().catch(() => {});
      }

      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });

      const subJson = sub.toJSON();
      if (!subJson.endpoint || !subJson.keys?.p256dh || !subJson.keys?.auth) {
        throw new Error('Browser did not return valid push keys.');
      }

      const srvRes = await fetch('/api/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subscription: subJson,
          roleTag: devicePrefs.roleTag,
          userLabel: devicePrefs.userLabel || 'Team Member',
        }),
      });
      if (!srvRes.ok) throw new Error('Server failed to register push subscription.');

      await savePushSubscriptionToFirestore({
        endpoint: subJson.endpoint,
        p256dh: subJson.keys.p256dh,
        auth: subJson.keys.auth,
        roleTag: devicePrefs.roleTag,
        userLabel: devicePrefs.userLabel || 'Team Member',
      });

      setIsSubscribed(true);
      setPushStatusMsg({
        type: 'success',
        text: `Push Notifications enabled for ${AUDIENCE_LABELS[devicePrefs.roleTag]}.`,
      });
    } catch (err) {
      setPushStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to enable push notifications.',
      });
    } finally {
      setIsSubscribing(false);
    }
  };

  const handleDisablePush = async () => {
    setIsSubscribing(true);
    setPushStatusMsg(null);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        const endpoint = sub.endpoint;
        await sub.unsubscribe();
        await fetch('/api/push/unsubscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ endpoint }),
        }).catch(() => {});
        await removePushSubscriptionFromFirestore(endpoint).catch(() => {});
      }
      setIsSubscribed(false);
      setPushStatusMsg({
        type: 'info',
        text: 'Push notifications paused on this device. Live in-app alerts still work.',
      });
    } catch (err) {
      setPushStatusMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not unsubscribe.',
      });
    } finally {
      setIsSubscribing(false);
    }
  };

  const handleAdminAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setIsAuthenticating(true);
    try {
      const needsClaim = !authStatus.envConfigured && !authStatus.claimed;
      const endpoint = needsClaim ? '/api/push/admin/claim' : '/api/push/admin/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          adminName: loginNameInput.trim() || 'Admin',
          passcode: loginPasscodeInput,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'Authentication failed.');
        return;
      }
      setAdminToken(data.token);
      setAdminName(data.adminName || 'Admin');
      setLoginPasscodeInput('');
      await fetchAdminStatus(data.token);
      await fetchSubscriberStats(data.token);
    } catch {
      setAuthError('Could not connect to push server.');
    } finally {
      setIsAuthenticating(false);
    }
  };

  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setSendFeedback(null);
    setIsSending(true);
    try {
      const res = await fetch('/api/push/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          title: titleInput.trim(),
          body: bodyInput.trim(),
          priority: priorityInput,
          targetAudience: audienceInput,
          targetTab: targetTabInput,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        if (res.status === 401) {
          setAdminToken(null);
          setAuthError('Session expired. Please sign in again.');
          return;
        }
        setSendFeedback({ type: 'error', text: data.error || 'Failed to send push notification.' });
        return;
      }

      await createAdminNotificationRecord({
        title: titleInput.trim(),
        body: bodyInput.trim(),
        priority: priorityInput,
        targetAudience: audienceInput,
        targetTab: targetTabInput || undefined,
        senderName: adminName,
        deliveredPushCount: Number(data.deliveredCount || 0),
        failedPushCount: Number(data.failedCount || 0),
      });

      setSendFeedback({
        type: 'success',
        text: `Broadcast sent! Background Push delivered to ${data.deliveredCount}/${data.totalTargeted} subscribed device(s) + live in-app alert.`,
      });
      setTitleInput('');
      setBodyInput('');
      await fetchSubscriberStats(adminToken);
    } catch (err) {
      setSendFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Broadcast failed.',
      });
    } finally {
      setIsSending(false);
    }
  };

  return (
    <>
      {/* Header Bell Trigger */}
      <button
        onClick={() => setIsOpen(true)}
        className="relative flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-lg text-xs font-bold bg-slate-800 hover:bg-slate-700 text-white border border-slate-600 transition cursor-pointer whitespace-nowrap"
        title="Notifications & Admin Push Broadcast"
      >
        {isSubscribed ? (
          <BellRing size={15} className="text-emerald-400 shrink-0" />
        ) : (
          <Bell size={15} className="text-amber-300 shrink-0" />
        )}
        <span className="hidden sm:inline">Alerts</span>
        {unreadCount > 0 && (
          <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-extrabold font-mono leading-none">
            {unreadCount}
          </span>
        )}
      </button>

      {/* Live Incoming Admin Broadcast Toast */}
      {liveToast && (
        <div className="fixed bottom-4 right-4 z-50 max-w-sm w-[calc(100%-2rem)] bg-slate-900 text-white rounded-xl border-2 border-amber-400 p-3.5 shadow-xl space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Megaphone size={16} className="text-amber-400 shrink-0" />
              <span className="text-xs font-extrabold uppercase tracking-wider text-amber-300 truncate">
                Admin Broadcast · {liveToast.senderName}
              </span>
            </div>
            <button
              onClick={() => {
                markRead(liveToast.id);
                setLiveToast(null);
              }}
              className="text-slate-400 hover:text-white cursor-pointer"
            >
              <X size={15} />
            </button>
          </div>
          <p className="text-sm font-extrabold text-white">{liveToast.title}</p>
          <p className="text-xs text-slate-200 leading-relaxed">{liveToast.body}</p>
          <div className="flex items-center justify-end gap-2 pt-1">
            {liveToast.targetTab && onNavigateTab && (
              <button
                onClick={() => {
                  onNavigateTab(liveToast.targetTab!);
                  markRead(liveToast.id);
                  setLiveToast(null);
                }}
                className="px-2.5 py-1 rounded bg-amber-500 text-slate-950 text-xs font-extrabold cursor-pointer inline-flex items-center gap-1"
              >
                <ExternalLink size={12} />
                Open
              </button>
            )}
            <button
              onClick={() => {
                markRead(liveToast.id);
                setLiveToast(null);
                setIsOpen(true);
              }}
              className="px-2.5 py-1 rounded bg-slate-800 border border-slate-600 text-xs font-bold cursor-pointer"
            >
              View All
            </button>
          </div>
        </div>
      )}

      {/* Modal Center */}
      {isOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
          <div className="bg-white rounded-xl border border-slate-300 w-full max-w-2xl overflow-hidden my-auto">
            {/* Top Modal Header */}
            <div className="px-4 sm:px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <BellRing size={18} className="text-amber-400" />
                <div>
                  <h2 className="text-sm sm:text-base font-extrabold">
                    Push Notifications &amp; Admin Broadcast
                  </h2>
                  <p className="text-[11px] text-slate-300">
                    Real-time alerts &amp; background device push messages
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsOpen(false)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {/* Modal Sub-Tabs */}
            <div className="px-4 py-2.5 bg-slate-100 border-b border-slate-300 flex items-center gap-2">
              <button
                onClick={() => setActiveModalTab('inbox')}
                className={`px-3.5 py-2 rounded-lg text-xs font-extrabold transition cursor-pointer flex items-center gap-1.5 ${
                  activeModalTab === 'inbox'
                    ? 'bg-slate-900 text-white'
                    : 'bg-white text-slate-800 border border-slate-300 hover:bg-slate-50'
                }`}
              >
                <Bell size={14} />
                <span>Inbox &amp; Device Push</span>
                {unreadCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-mono">
                    {unreadCount}
                  </span>
                )}
              </button>

              <button
                onClick={() => setActiveModalTab('broadcast')}
                className={`px-3.5 py-2 rounded-lg text-xs font-extrabold transition cursor-pointer flex items-center gap-1.5 ${
                  activeModalTab === 'broadcast'
                    ? 'bg-indigo-700 text-white'
                    : 'bg-white text-slate-800 border border-slate-300 hover:bg-slate-50'
                }`}
              >
                <Megaphone size={14} />
                <span>Admin Send Custom Msg</span>
              </button>
            </div>

            <div className="p-4 sm:p-5 max-h-[75vh] overflow-y-auto space-y-4">
              {activeModalTab === 'inbox' ? (
                <>
                  {/* Device Web Push Subscription Box */}
                  <div className="rounded-xl border border-slate-300 bg-slate-50 p-3.5 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Smartphone size={17} className="text-indigo-700 shrink-0" />
                        <div>
                          <p className="text-xs font-extrabold text-slate-900">
                            Background Device Push Notifications
                          </p>
                          <p className="text-[11px] text-slate-600">
                            Receive Admin custom alerts even when browser/app is closed
                          </p>
                        </div>
                      </div>
                      <span
                        className={`px-2 py-1 rounded border text-[11px] font-extrabold whitespace-nowrap self-start sm:self-center ${
                          isSubscribed
                            ? 'bg-emerald-100 text-emerald-900 border-emerald-400'
                            : 'bg-white text-slate-700 border-slate-300'
                        }`}
                      >
                        {isSubscribed ? 'Active on Device' : `Status: ${permissionState}`}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">Your Department / Group</label>
                        <select
                          value={devicePrefs.roleTag}
                          onChange={(e) =>
                            setDevicePrefs({
                              ...devicePrefs,
                              roleTag: e.target.value as PushAudienceTag,
                            })
                          }
                          className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white font-bold text-slate-800"
                        >
                          <option value="all">All Team</option>
                          <option value="line_incharge">Line In-Charge</option>
                          <option value="fabric_store">Fabric Store</option>
                          <option value="planners">Planners</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">Device / Name Label</label>
                        <input
                          value={devicePrefs.userLabel}
                          onChange={(e) =>
                            setDevicePrefs({ ...devicePrefs, userLabel: e.target.value })
                          }
                          placeholder="e.g. Line 06 - Nirob"
                          className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white font-semibold text-slate-900"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {!isSubscribed ? (
                        <button
                          onClick={handleEnablePush}
                          disabled={isSubscribing}
                          className="px-4 py-2 rounded-lg bg-indigo-700 hover:bg-indigo-800 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <BellRing size={14} />
                          <span>{isSubscribing ? 'Enabling...' : 'Enable Push Notifications'}</span>
                        </button>
                      ) : (
                        <>
                          <button
                            onClick={handleEnablePush}
                            disabled={isSubscribing}
                            className="px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <RefreshCw size={13} />
                            <span>Update Group / Re-sync</span>
                          </button>
                          <button
                            onClick={handleDisablePush}
                            disabled={isSubscribing}
                            className="px-3.5 py-2 rounded-lg bg-white hover:bg-rose-50 text-rose-800 border border-rose-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <BellOff size={13} />
                            <span>Disable Push</span>
                          </button>
                        </>
                      )}
                    </div>

                    {isInsideIframe && !isSubscribed && (
                      <p className="text-[11px] font-semibold text-amber-900 bg-amber-50 border border-amber-300 rounded-lg px-2.5 py-1.5">
                        Note: Embedded preview iframes often block browser push prompts. To subscribe on phone or desktop, open the Shared App URL in its own browser tab (on iPhone, install via Safari Share → Add to Home Screen).
                      </p>
                    )}

                    {pushStatusMsg && (
                      <p
                        className={`text-xs font-bold px-2.5 py-2 rounded-lg border ${
                          pushStatusMsg.type === 'error'
                            ? 'bg-rose-50 text-rose-900 border-rose-300'
                            : pushStatusMsg.type === 'info'
                              ? 'bg-amber-50 text-amber-900 border-amber-300'
                              : 'bg-emerald-50 text-emerald-900 border-emerald-300'
                        }`}
                      >
                        {pushStatusMsg.text}
                      </p>
                    )}
                  </div>

                  {/* Admin Broadcast History */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                        Admin Messages ({notifications.length})
                      </h3>
                      {unreadCount > 0 && (
                        <button
                          onClick={markAllRead}
                          className="text-xs font-bold text-indigo-700 hover:text-indigo-900 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <CheckCheck size={14} />
                          Mark All Read
                        </button>
                      )}
                    </div>

                    {notifications.length === 0 ? (
                      <div className="p-8 text-center border border-dashed border-slate-300 rounded-xl text-xs font-semibold text-slate-500">
                        No Admin custom messages sent yet.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {notifications.map((n) => {
                          const isUnread = !readIds.includes(n.id);
                          return (
                            <div
                              key={n.id}
                              className={`p-3.5 rounded-xl border transition ${
                                isUnread
                                  ? 'bg-indigo-50/50 border-indigo-300'
                                  : 'bg-white border-slate-300'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span
                                    className={`px-2 py-0.5 rounded border text-[10px] font-extrabold uppercase ${
                                      PRIORITY_STYLES[n.priority] || PRIORITY_STYLES.normal
                                    }`}
                                  >
                                    {n.priority}
                                  </span>
                                  <span className="px-2 py-0.5 rounded border border-slate-300 bg-slate-100 text-slate-700 text-[10px] font-bold">
                                    To: {AUDIENCE_LABELS[n.targetAudience] || 'All'}
                                  </span>
                                  <span className="text-[11px] font-mono text-slate-500">
                                    {new Date(n.createdAt).toLocaleString()}
                                  </span>
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  {isUnread && (
                                    <button
                                      onClick={() => markRead(n.id)}
                                      className="p-1 rounded bg-white border border-slate-300 text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                                      title="Mark as read"
                                    >
                                      <Check size={13} />
                                    </button>
                                  )}
                                  {adminToken && (
                                    <button
                                      onClick={() => deleteAdminNotificationRecord(n.id)}
                                      className="p-1 rounded bg-white border border-slate-300 text-rose-700 hover:bg-rose-50 cursor-pointer"
                                      title="Delete message"
                                    >
                                      <Trash2 size={13} />
                                    </button>
                                  )}
                                </div>
                              </div>

                              <h4 className="text-sm font-extrabold text-slate-900 mt-1.5">
                                {n.title}
                              </h4>
                              <p className="text-xs text-slate-700 mt-1 whitespace-pre-wrap leading-relaxed">
                                {n.body}
                              </p>

                              <div className="flex items-center justify-between gap-2 mt-2.5 pt-2 border-t border-slate-200 text-[11px] text-slate-500">
                                <span>
                                  Sent by <strong className="text-slate-800">{n.senderName}</strong> ·
                                  Push delivered: <strong className="font-mono">{n.deliveredPushCount}</strong>
                                </span>
                                {n.targetTab && onNavigateTab && (
                                  <button
                                    onClick={() => {
                                      onNavigateTab(n.targetTab!);
                                      markRead(n.id);
                                      setIsOpen(false);
                                    }}
                                    className="px-2.5 py-1 rounded bg-slate-900 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <ExternalLink size={11} />
                                    Open Section
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </>
              ) : !adminToken ? (
                /* ADMIN AUTHENTICATION / FIRST-RUN CLAIM FORM */
                <form onSubmit={handleAdminAuthSubmit} className="space-y-4 max-w-md mx-auto py-2">
                  <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs space-y-1">
                    <div className="flex items-center gap-2 font-extrabold">
                      <Lock size={15} />
                      <span>
                        {!authStatus.envConfigured && !authStatus.claimed
                          ? 'First-Run Admin Broadcast Setup'
                          : 'Admin Broadcast Sign In'}
                      </span>
                    </div>
                    <p className="text-amber-900">
                      {!authStatus.envConfigured && !authStatus.claimed
                        ? 'No ADMIN_PASSCODE secret is set yet. Create a temporary admin passcode (6+ chars) to unlock push broadcasting for this server session.'
                        : 'Enter your Admin name and passcode to send push notifications to all subscribed users.'}
                    </p>
                  </div>

                  <div className="space-y-3 text-xs">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">Sender / Admin Name</label>
                      <input
                        value={loginNameInput}
                        onChange={(e) => setLoginNameInput(e.target.value)}
                        required
                        maxLength={64}
                        placeholder="e.g. Mahbub (Admin)"
                        className="w-full px-3 py-2.5 rounded-lg border border-slate-300 font-bold text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        {!authStatus.envConfigured && !authStatus.claimed
                          ? 'Set Admin Broadcast Passcode (min 6 chars)'
                          : 'Admin Broadcast Passcode'}
                      </label>
                      <input
                        type="password"
                        value={loginPasscodeInput}
                        onChange={(e) => setLoginPasscodeInput(e.target.value)}
                        required
                        minLength={6}
                        placeholder="Enter passcode"
                        className="w-full px-3 py-2.5 rounded-lg border border-slate-300 font-mono font-bold text-slate-900"
                      />
                    </div>
                  </div>

                  {authError && (
                    <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-300 text-xs font-bold text-rose-900 flex items-center gap-2">
                      <AlertTriangle size={14} />
                      <span>{authError}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={isAuthenticating}
                    className="w-full py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold cursor-pointer"
                  >
                    {isAuthenticating
                      ? 'Verifying...'
                      : !authStatus.envConfigured && !authStatus.claimed
                        ? 'Claim Admin Broadcast Access'
                        : 'Unlock Admin Broadcast'}
                  </button>
                </form>
              ) : (
                /* AUTHENTICATED ADMIN BROADCAST COMPOSER */
                <form onSubmit={handleSendBroadcast} className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-emerald-50 border border-emerald-300 rounded-xl px-3.5 py-2.5 text-xs">
                    <div className="flex items-center gap-2 font-extrabold text-emerald-950">
                      <ShieldCheck size={16} className="text-emerald-700" />
                      <span>Signed in as {adminName}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      {subscriberStats && (
                        <span className="font-mono font-bold text-emerald-900 inline-flex items-center gap-1">
                          <Users size={13} />
                          {subscriberStats.totalSubscribers} Push Subscribed
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setAdminToken(null);
                          setSendFeedback(null);
                        }}
                        className="px-2.5 py-1 rounded bg-white border border-emerald-300 text-slate-700 hover:text-rose-700 font-bold cursor-pointer"
                      >
                        Lock
                      </button>
                    </div>
                  </div>

                  {/* Quick Template Buttons */}
                  <div className="space-y-1.5">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                      Quick Templates
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {QUICK_TEMPLATES.map((tpl) => (
                        <button
                          key={tpl.label}
                          type="button"
                          onClick={() => {
                            setTitleInput(tpl.title);
                            setBodyInput(tpl.body);
                            setPriorityInput(tpl.priority);
                          }}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-800 cursor-pointer"
                        >
                          {tpl.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-3 text-xs">
                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Notification Title <span className="text-rose-600">*</span>
                      </label>
                      <input
                        value={titleInput}
                        onChange={(e) => setTitleInput(e.target.value)}
                        required
                        maxLength={120}
                        placeholder="e.g. Urgent: Line 04 Ship Date Preponed"
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 font-bold text-slate-900"
                      />
                    </div>

                    <div>
                      <label className="block font-bold text-slate-700 mb-1">
                        Custom Message <span className="text-rose-600">*</span>
                      </label>
                      <textarea
                        value={bodyInput}
                        onChange={(e) => setBodyInput(e.target.value)}
                        required
                        maxLength={500}
                        rows={3}
                        placeholder="Write your custom instruction or update for the team..."
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 font-medium text-slate-900"
                      />
                      <span className="text-[10px] text-slate-500 font-mono">
                        {bodyInput.length}/500
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">Priority</label>
                        <select
                          value={priorityInput}
                          onChange={(e) => setPriorityInput(e.target.value as NotificationPriority)}
                          className="w-full px-2.5 py-2 rounded-lg border border-slate-300 font-bold text-slate-800"
                        >
                          <option value="normal">Normal</option>
                          <option value="important">Important</option>
                          <option value="urgent">Urgent</option>
                        </select>
                      </div>

                      <div>
                        <label className="block font-bold text-slate-700 mb-1">Target Audience</label>
                        <select
                          value={audienceInput}
                          onChange={(e) => setAudienceInput(e.target.value as PushAudienceTag)}
                          className="w-full px-2.5 py-2 rounded-lg border border-slate-300 font-bold text-slate-800"
                        >
                          <option value="all">All Team Users</option>
                          <option value="line_incharge">Line In-Charges</option>
                          <option value="fabric_store">Fabric Store</option>
                          <option value="planners">Planners</option>
                        </select>
                      </div>

                      <div>
                        <label className="block font-bold text-slate-700 mb-1">Open Tab on Click</label>
                        <select
                          value={targetTabInput}
                          onChange={(e) => setTargetTabInput(e.target.value)}
                          className="w-full px-2.5 py-2 rounded-lg border border-slate-300 font-bold text-slate-800"
                        >
                          {TAB_DESTINATIONS.map((t) => (
                            <option key={t.value || 'home'} value={t.value}>
                              {t.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>

                  {sendFeedback && (
                    <div
                      className={`p-3 rounded-lg border text-xs font-bold ${
                        sendFeedback.type === 'error'
                          ? 'bg-rose-50 text-rose-900 border-rose-300'
                          : 'bg-emerald-50 text-emerald-900 border-emerald-300'
                      }`}
                    >
                      {sendFeedback.text}
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
                    <button
                      type="submit"
                      disabled={isSending}
                      className="px-5 py-2.5 rounded-lg bg-indigo-700 hover:bg-indigo-800 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer"
                    >
                      <Send size={14} />
                      <span>{isSending ? 'Sending Push...' : 'Send Push Notification'}</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};

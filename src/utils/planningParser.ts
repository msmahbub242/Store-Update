import Papa from 'papaparse';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export interface PlanningRow {
  id: string;
  lineNo: number;
  lineLabel: string;
  fileNo: string;
  inputDate: string;
  sewingFinishDate: string;
  buyer: string;
  poNo: string;
  style: string;
  item: string;
  qtyPcs: number;
  qtyDz: number;
  shareLine: string;
  sharedLinesList: number[];
  hTarget: number;
  shipDate: string;
  readyDate: string;
  sewing: number;
  bls: number;
  remarks: string;
  pln: number;
  days: number;
  check: number | null;
  day: number;
  previousPro: number;
  previousMonth: number;
  runningMonth: number;
  sequenceIndex: number;
}

export interface LineFollowUpMeta {
  lineNo: number;
  lineLabel: string;
  sewingFollowUp: string;
  cuttingFollowUp: string;
}

export interface SewingPlanDocument {
  planTitle: string;
  planLastUpdate: string;
  qcPassUpdate: string;
  sourceName: string;
  linesMeta: Record<string, LineFollowUpMeta>;
  rows: PlanningRow[];
  updatedAt?: string;
  updatedBy?: string;
}

export type PlanningStatusCategory =
  | 'complete'
  | 'waiting_ship'
  | 'ready_inspection'
  | 'running'
  | 'file_not_receive'
  | 'queued';

export interface LineColorPalette {
  headerBg: string;
  headerText: string;
  subHeaderBg: string;
  rowBg: string;
  rowAltBg: string;
  border: string;
  badgeBg: string;
  badgeText: string;
  accentHex: string;
  rgbHeader: [number, number, number];
  rgbTint: [number, number, number];
}

export const PLANNING_LINE_PALETTES: LineColorPalette[] = [
  {
    headerBg: 'bg-blue-900',
    headerText: 'text-white',
    subHeaderBg: 'bg-blue-100/90',
    rowBg: 'bg-blue-50/35',
    rowAltBg: 'bg-blue-50/70',
    border: 'border-blue-400',
    badgeBg: 'bg-blue-100',
    badgeText: 'text-blue-950',
    accentHex: '#1e3a8a',
    rgbHeader: [30, 58, 138],
    rgbTint: [239, 246, 255],
  },
  {
    headerBg: 'bg-emerald-900',
    headerText: 'text-white',
    subHeaderBg: 'bg-emerald-100/90',
    rowBg: 'bg-emerald-50/35',
    rowAltBg: 'bg-emerald-50/70',
    border: 'border-emerald-400',
    badgeBg: 'bg-emerald-100',
    badgeText: 'text-emerald-950',
    accentHex: '#064e3b',
    rgbHeader: [6, 78, 59],
    rgbTint: [236, 253, 245],
  },
  {
    headerBg: 'bg-amber-800',
    headerText: 'text-white',
    subHeaderBg: 'bg-amber-100/90',
    rowBg: 'bg-amber-50/35',
    rowAltBg: 'bg-amber-50/70',
    border: 'border-amber-400',
    badgeBg: 'bg-amber-100',
    badgeText: 'text-amber-950',
    accentHex: '#92400e',
    rgbHeader: [146, 64, 14],
    rgbTint: [255, 251, 235],
  },
  {
    headerBg: 'bg-indigo-900',
    headerText: 'text-white',
    subHeaderBg: 'bg-indigo-100/90',
    rowBg: 'bg-indigo-50/35',
    rowAltBg: 'bg-indigo-50/70',
    border: 'border-indigo-400',
    badgeBg: 'bg-indigo-100',
    badgeText: 'text-indigo-950',
    accentHex: '#312e81',
    rgbHeader: [49, 46, 129],
    rgbTint: [238, 242, 255],
  },
  {
    headerBg: 'bg-teal-900',
    headerText: 'text-white',
    subHeaderBg: 'bg-teal-100/90',
    rowBg: 'bg-teal-50/35',
    rowAltBg: 'bg-teal-50/70',
    border: 'border-teal-400',
    badgeBg: 'bg-teal-100',
    badgeText: 'text-teal-950',
    accentHex: '#134e4a',
    rgbHeader: [19, 78, 74],
    rgbTint: [240, 253, 250],
  },
  {
    headerBg: 'bg-rose-900',
    headerText: 'text-white',
    subHeaderBg: 'bg-rose-100/90',
    rowBg: 'bg-rose-50/35',
    rowAltBg: 'bg-rose-50/70',
    border: 'border-rose-400',
    badgeBg: 'bg-rose-100',
    badgeText: 'text-rose-950',
    accentHex: '#881337',
    rgbHeader: [136, 19, 55],
    rgbTint: [255, 241, 242],
  },
  {
    headerBg: 'bg-slate-800',
    headerText: 'text-white',
    subHeaderBg: 'bg-slate-200/90',
    rowBg: 'bg-slate-50/60',
    rowAltBg: 'bg-slate-100/80',
    border: 'border-slate-400',
    badgeBg: 'bg-slate-200',
    badgeText: 'text-slate-900',
    accentHex: '#1e293b',
    rgbHeader: [30, 41, 59],
    rgbTint: [248, 250, 252],
  },
  {
    headerBg: 'bg-cyan-900',
    headerText: 'text-white',
    subHeaderBg: 'bg-cyan-100/90',
    rowBg: 'bg-cyan-50/35',
    rowAltBg: 'bg-cyan-50/70',
    border: 'border-cyan-400',
    badgeBg: 'bg-cyan-100',
    badgeText: 'text-cyan-950',
    accentHex: '#164e63',
    rgbHeader: [22, 78, 99],
    rgbTint: [236, 254, 255],
  },
];

export const getLinePalette = (lineNo: number): LineColorPalette => {
  const idx = Math.max(0, (lineNo - 1) % PLANNING_LINE_PALETTES.length);
  return PLANNING_LINE_PALETTES[idx];
};

export const formatLineLabel = (lineNo: number): string =>
  `Line No-${String(lineNo).padStart(2, '0')}`;

export const parseNumberSafe = (val: unknown): number => {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  let s = String(val ?? '').trim();
  if (!s || s.startsWith('#')) return 0; // Handles #REF!, #VALUE!, #N/A
  // Excel parenthesized negative e.g. "(13)" -> -13
  let negative = false;
  if (s.startsWith('(') && s.endsWith(')')) {
    negative = true;
    s = s.slice(1, -1).trim();
  }
  s = s.replace(/,/g, '');
  const n = parseFloat(s);
  if (!Number.isFinite(n)) return 0;
  return negative ? -Math.abs(n) : n;
};

export const parseCheckValue = (val: unknown, shipDate: string): number | null => {
  const cleanShip = String(shipDate ?? '').trim();
  if (!cleanShip || cleanShip.toUpperCase() === 'TBA') return null;
  const rawStr = String(val ?? '').trim();
  if (!rawStr || rawStr.startsWith('#')) return null;
  const n = parseNumberSafe(rawStr);
  // Ignore Excel blank-shipdate epoch artifacts like -46377
  if (Math.abs(n) > 3000) return null;
  return Math.round(n);
};

export const SEWING_PLANNING_SPREADSHEET_ID = '1DrYhK2ygp2WvLdu0JbYDUcEs6DOI1bI5';
export const SEWING_PLANNING_DEFAULT_GID = '880955381';
export const PLANNING_LOCAL_STORAGE_KEY = 'felix_sewing_plan_live_1DrYhK_v1';

export const parseShareLines = (raw: string, fallbackLineNo: number): number[] => {
  const nums = String(raw || '')
    .split(/[,\s/&+]+/)
    .map((x) => parseInt(x.trim(), 10))
    .filter((n) => Number.isFinite(n) && n >= 1 && n <= 30);
  if (nums.length === 0) return [fallbackLineNo];
  return Array.from(new Set(nums));
};

export const getRowParticipatingLines = (
  row: Pick<PlanningRow, 'lineNo' | 'sharedLinesList'>
): number[] => {
  const lines = new Set<number>();
  if (Number.isFinite(row.lineNo) && row.lineNo >= 1 && row.lineNo <= 30) {
    lines.add(row.lineNo);
  }
  (row.sharedLinesList || []).forEach((ln) => {
    if (Number.isFinite(ln) && ln >= 1 && ln <= 30) {
      lines.add(ln);
    }
  });
  return Array.from(lines).sort((a, b) => a - b);
};

export const normalizeBuyerName = (raw: unknown): string => {
  const s = String(raw ?? '').trim().replace(/\s+/g, ' ');
  const upper = s.toUpperCase();
  if (upper === 'LC WAKIKI' || upper === 'LCWAIKIKI' || upper === 'LCW') {
    return 'LC WAIKIKI';
  }
  return s;
};

export const normalizeRemarks = (raw: unknown): string =>
  String(raw ?? '').trim().replace(/\s+/g, ' ');

export const getRowStatusCategory = (row: PlanningRow): PlanningStatusCategory => {
  const r = row.remarks.toLowerCase();
  if (r.includes('waiting')) return 'waiting_ship';
  if (r.includes('inspection')) return 'ready_inspection';
  if (r.includes('complete')) return 'complete';
  if (r.includes('file not')) return 'file_not_receive';
  if (r.includes('running') || row.sewing > 0) return 'running';
  return 'queued';
};

export interface LineWiseQueueItem {
  planRow: PlanningRow;
  statusCategory: PlanningStatusCategory;
  statusLabel: string;
  isRunning: boolean;
  isSharedLine: boolean;
  serialNo: number;
}

const getLineWisePriorityRank = (cat: PlanningStatusCategory): number | null => {
  if (cat === 'running') return 0;
  if (cat === 'queued') return 1;
  if (cat === 'file_not_receive') return 2;
  return null; // Completed / Ready for inspection / Waiting for ship excluded from active queue
};

export const buildLineWiseQueuesFromPlan = (
  plan: SewingPlanDocument | null,
  totalLines = 15
): Record<string, LineWiseQueueItem[]> => {
  const result: Record<string, LineWiseQueueItem[]> = {};
  for (let i = 1; i <= totalLines; i++) {
    result[`Line ${String(i).padStart(2, '0')}`] = [];
  }
  if (!plan || !Array.isArray(plan.rows) || plan.rows.length === 0) {
    return result;
  }

  for (let lineNo = 1; lineNo <= totalLines; lineNo++) {
    const lineName = `Line ${String(lineNo).padStart(2, '0')}`;
    const directRows = plan.rows.filter((r) => r.lineNo === lineNo);
    const sharedInRows = plan.rows.filter(
      (r) => r.lineNo !== lineNo && getRowParticipatingLines(r).includes(lineNo)
    );
    const combined = [...directRows, ...sharedInRows];

    const prioritized: Array<{
      planRow: PlanningRow;
      cat: PlanningStatusCategory;
      rank: number;
      sheetOrder: number;
    }> = [];

    combined.forEach((planRow, idx) => {
      const cat = getRowStatusCategory(planRow);
      const rank = getLineWisePriorityRank(cat);
      if (rank === null) return;
      prioritized.push({
        planRow,
        cat,
        rank,
        sheetOrder: idx,
      });
    });

    prioritized.sort((a, b) => {
      if (a.rank !== b.rank) return a.rank - b.rank;
      return a.sheetOrder - b.sheetOrder;
    });

    result[lineName] = prioritized.map((entry, idx) => {
      const trimmedRemark = entry.planRow.remarks.trim();
      const statusLabel =
        trimmedRemark || (entry.cat === 'running' ? 'Sewing Running' : 'Queued');
      return {
        planRow: entry.planRow,
        statusCategory: entry.cat,
        statusLabel,
        isRunning: entry.cat === 'running',
        isSharedLine: (entry.planRow.sharedLinesList || []).length > 1 || entry.planRow.lineNo !== lineNo,
        serialNo: idx + 1,
      };
    });
  }

  return result;
};

const MONTH_MAP: Record<string, number> = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11,
};

export const parsePlanningDate = (raw: string): Date | null => {
  const s = String(raw ?? '').trim();
  if (!s || s.toUpperCase() === 'TBA') return null;

  // Format: "17-Nov-26" or "3-Dec-2026"
  const shortMatch = s.match(/^(\d{1,2})[-/\s]([A-Za-z]{3,9})[-/\s](\d{2,4})$/);
  if (shortMatch) {
    const day = parseInt(shortMatch[1], 10);
    const mon = MONTH_MAP[shortMatch[2].toLowerCase()];
    let year = parseInt(shortMatch[3], 10);
    if (year < 100) year += 2000;
    if (mon !== undefined && !isNaN(day) && !isNaN(year)) {
      return new Date(year, mon, day);
    }
  }

  // Format: "Wednesday, November 18, 2026" or "November 18, 2026"
  const cleaned = s.replace(/^[A-Za-z]+,\s*/, '');
  const longMatch = cleaned.match(/^([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})$/);
  if (longMatch) {
    const mon = MONTH_MAP[longMatch[1].toLowerCase()];
    const day = parseInt(longMatch[2], 10);
    const year = parseInt(longMatch[3], 10);
    if (mon !== undefined && !isNaN(day) && !isNaN(year)) {
      return new Date(year, mon, day);
    }
  }

  // ISO "2026-12-06"
  const isoMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoMatch) {
    return new Date(
      parseInt(isoMatch[1], 10),
      parseInt(isoMatch[2], 10) - 1,
      parseInt(isoMatch[3], 10)
    );
  }

  const fallback = new Date(s);
  return isNaN(fallback.getTime()) ? null : fallback;
};

export const formatShortPlanDate = (date: Date): string => {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${date.getDate()}-${months[date.getMonth()]}-${String(date.getFullYear()).slice(-2)}`;
};

export const formatLongPlanDate = (date: Date): string =>
  date.toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: '2-digit',
  });

export const computeCheckDays = (shipDateStr: string, readyDateStr: string): number | null => {
  const ship = parsePlanningDate(shipDateStr);
  const ready = parsePlanningDate(readyDateStr);
  if (!ship || !ready) return null;
  const msPerDay = 24 * 60 * 60 * 1000;
  const sUtc = Date.UTC(ship.getFullYear(), ship.getMonth(), ship.getDate());
  const rUtc = Date.UTC(ready.getFullYear(), ready.getMonth(), ready.getDate());
  return Math.round((sUtc - rUtc) / msPerDay);
};

export const recalculatePlanningRow = (
  draft: PlanningRow,
  options?: { recalcPln?: boolean; recalcDates?: boolean }
): PlanningRow => {
  const qtyPcs = Math.max(0, Math.round(draft.qtyPcs || 0));
  const qtyDz = Math.round(qtyPcs / 12);
  const sewing = Math.max(0, Math.round(draft.sewing || 0));
  const bls = qtyPcs - sewing;
  const sharedLinesList = parseShareLines(draft.shareLine, draft.lineNo);
  const hTarget = Math.max(1, Math.round(draft.hTarget || 120));

  // Derive daily output rate (factory runs ~16 effective target hrs on standard planning sheet when single line, or scaled)
  const existingDailyRate =
    draft.pln > 0 && qtyPcs > 0
      ? qtyPcs / draft.pln
      : hTarget * 14 * Math.max(1, sharedLinesList.length);

  const pln =
    options?.recalcPln || draft.pln <= 0
      ? Number((qtyPcs / Math.max(1, hTarget * 14 * sharedLinesList.length)).toFixed(2))
      : Number(draft.pln.toFixed(2));

  const days =
    bls <= 0
      ? 0
      : Number((bls / Math.max(1, existingDailyRate)).toFixed(2));

  let sewingFinishDate = draft.sewingFinishDate;
  let readyDate = draft.readyDate;
  if (options?.recalcDates) {
    const start = parsePlanningDate(draft.inputDate);
    if (start) {
      const fin = new Date(start.getTime());
      fin.setDate(fin.getDate() + Math.max(1, Math.ceil(pln)));
      sewingFinishDate = formatLongPlanDate(fin);
      const rdy = new Date(fin.getTime());
      rdy.setDate(rdy.getDate() + 2);
      readyDate = formatLongPlanDate(rdy);
    }
  }

  const check =
    options?.recalcDates
      ? computeCheckDays(draft.shipDate, readyDate)
      : draft.shipDate.trim()
        ? computeCheckDays(draft.shipDate, readyDate) ?? draft.check
        : null;

  return {
    ...draft,
    qtyPcs,
    qtyDz,
    sharedLinesList,
    hTarget,
    sewing,
    bls,
    pln,
    days,
    sewingFinishDate,
    readyDate,
    check,
  };
};

const extractFollowUpName = (raw: string, kind: 'sewing' | 'cutting'): string => {
  const s = String(raw ?? '').trim().replace(/\s+/g, ' ');
  if (!s) return '';
  if (kind === 'sewing') {
    const m = s.match(/sewing\s*follow[-\s]*up\s*by\s*(.+)/i);
    return m ? m[1].trim() : s;
  }
  const m = s.match(/cutting\s*follow[-\s]*up\s*by\s*(.+)/i);
  return m ? m[1].trim() : s;
};

export const parsePlanningMatrix = (
  matrix: unknown[][],
  sourceName = 'ID-926 Planning Sheet'
): SewingPlanDocument => {
  let planTitle = 'Daily Line Wise Sewing Planning ID-926';
  let planLastUpdate = '';
  let qcPassUpdate = '';

  const linesMeta: Record<string, LineFollowUpMeta> = {};
  for (let i = 1; i <= 15; i++) {
    linesMeta[String(i)] = {
      lineNo: i,
      lineLabel: formatLineLabel(i),
      sewingFollowUp: '',
      cuttingFollowUp: '',
    };
  }

  const rows: PlanningRow[] = [];
  let currentLineNo = 0;
  let seqInLine = 0;

  for (let r = 0; r < matrix.length; r++) {
    const rawRow = matrix[r];
    if (!Array.isArray(rawRow)) continue;
    const cells = rawRow.map((c) => String(c ?? '').trim());
    const col0 = cells[0] || '';

    // Row 0 metadata check
    if (r <= 2 && col0.toLowerCase().includes('planning')) {
      planTitle = col0;
      for (let c = 0; c < cells.length; c++) {
        const lower = cells[c].toLowerCase();
        if (lower.includes('plan last update')) {
          const nextNonEmpty = cells.slice(c + 1).find((x) => x.length > 0);
          if (nextNonEmpty) planLastUpdate = nextNonEmpty;
        }
        if (lower.includes('qc pass update')) {
          const nextNonEmpty = cells.slice(c + 1).find((x) => x.length > 0);
          if (nextNonEmpty) qcPassUpdate = nextNonEmpty;
        }
      }
      continue;
    }

    // Column Header row
    if (col0.toLowerCase() === 'file no' || (cells[3] || '').toUpperCase() === 'BUYER') {
      continue;
    }

    // Line Block Header e.g. "Line No-01"
    const lineMatch = col0.match(/^Line\s*(?:No)?[-\s]*0*(\d{1,2})$/i);
    if (lineMatch) {
      currentLineNo = parseInt(lineMatch[1], 10);
      seqInLine = 0;
      let sewingFollowUp = '';
      let cuttingFollowUp = '';
      for (let c = 1; c < cells.length; c++) {
        const cell = cells[c];
        if (!cell) continue;
        if (/sewing\s*follow/i.test(cell)) {
          sewingFollowUp = extractFollowUpName(cell, 'sewing');
        } else if (/cutting\s*follow/i.test(cell)) {
          cuttingFollowUp = extractFollowUpName(cell, 'cutting');
        }
      }
      linesMeta[String(currentLineNo)] = {
        lineNo: currentLineNo,
        lineLabel: formatLineLabel(currentLineNo),
        sewingFollowUp,
        cuttingFollowUp,
      };
      continue;
    }

    if (currentLineNo <= 0) continue;

    // Identify data row vs line subtotal/blank row:
    // Data rows always have BUYER (col 3) and PO NO / STYLE / QTY
    const buyer = normalizeBuyerName(cells[3] || '');
    const poNo = cells[4] || '';
    const style = cells[5] || '';
    const item = cells[6] || '';
    const qtyPcs = Math.round(parseNumberSafe(cells[7]));

    // Skip footer/subtotal/empty rows (e.g. col3/4/5 blank and #REF! or subtotal numbers)
    if (!buyer && !poNo && !style && !item) {
      continue;
    }
    // Also skip rows that are pure summary rows
    if (!buyer && qtyPcs === 0) continue;

    seqInLine++;
    const fileNo = cells[0] || '';
    const inputDate = cells[1] || '';
    const sewingFinishDate = cells[2] || '';
    const qtyDzRaw = Math.round(parseNumberSafe(cells[8]));
    const qtyDz = qtyDzRaw > 0 ? qtyDzRaw : Math.round(qtyPcs / 12);
    const shareLine = cells[9] || String(currentLineNo);
    const sharedLinesList = parseShareLines(shareLine, currentLineNo);
    const hTarget = Math.round(parseNumberSafe(cells[10])) || 120;
    const shipDate = cells[11] || '';
    const readyDate = cells[12] || '';
    const sewing = Math.round(parseNumberSafe(cells[13]));
    const parsedBls = cells[14] ? Math.round(parseNumberSafe(cells[14])) : qtyPcs - sewing;
    const bls = Number.isFinite(parsedBls) ? parsedBls : qtyPcs - sewing;
    const remarks = normalizeRemarks(cells[15] || '');
    const pln = Number(parseNumberSafe(cells[16]).toFixed(2));
    const days = Number(parseNumberSafe(cells[17]).toFixed(2));
    const check = parseCheckValue(cells[18], shipDate);
    const day = Math.round(parseNumberSafe(cells[19]));
    const previousPro = Math.round(parseNumberSafe(cells[20]));
    const previousMonth = Math.round(parseNumberSafe(cells[21]));
    const runningMonth = Math.round(parseNumberSafe(cells[22]));

    rows.push({
      id: `L${String(currentLineNo).padStart(2, '0')}_${seqInLine}_${poNo || 'TBA'}_${fileNo || 'NF'}`
        .replace(/[^a-zA-Z0-9_-]/g, '_'),
      lineNo: currentLineNo,
      lineLabel: formatLineLabel(currentLineNo),
      fileNo,
      inputDate,
      sewingFinishDate,
      buyer,
      poNo,
      style,
      item,
      qtyPcs,
      qtyDz,
      shareLine,
      sharedLinesList,
      hTarget,
      shipDate,
      readyDate,
      sewing,
      bls,
      remarks,
      pln,
      days,
      check,
      day,
      previousPro,
      previousMonth,
      runningMonth,
      sequenceIndex: seqInLine,
    });
  }

  return {
    planTitle,
    planLastUpdate,
    qcPassUpdate,
    sourceName,
    linesMeta,
    rows,
  };
};

export const parsePlanningCsvText = (
  csvText: string,
  sourceName = 'ID-926 Planning Sheet'
): SewingPlanDocument => {
  const parsed = Papa.parse<string[]>(csvText, {
    skipEmptyLines: true,
  });
  return parsePlanningMatrix(parsed.data as unknown[][], sourceName);
};

export const parsePlanningFile = async (file: File): Promise<SewingPlanDocument> => {
  const ext = file.name.split('.').pop()?.toLowerCase();
  if (ext === 'csv' || ext === 'txt' || !ext) {
    const text = await file.text();
    return parsePlanningCsvText(text, file.name);
  }
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const sheetName = wb.SheetNames[0];
  const ws = wb.Sheets[sheetName];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, {
    header: 1,
    raw: false,
    defval: '',
  });
  return parsePlanningMatrix(matrix, file.name);
};

const fetchTextWithTimeout = async (url: string, timeoutMs = 9500): Promise<string> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      cache: 'no-store',
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} while loading Google Sheet`);
    }
    const text = await res.text();
    const trimmed = text.trim();
    if (!trimmed) {
      throw new Error('Google Sheet returned an empty response');
    }
    return text;
  } finally {
    clearTimeout(timer);
  }
};

export const discoverSewingPlanningGid = async (
  spreadsheetId = SEWING_PLANNING_SPREADSHEET_ID
): Promise<{ gid: string; tabName: string }> => {
  const cb = Date.now();
  const urls = [
    `/api/sheets/htmlview?spreadsheetId=${encodeURIComponent(spreadsheetId)}&_cb=${cb}`,
    `https://docs.google.com/spreadsheets/d/${spreadsheetId}/htmlview?_cb=${cb}`,
  ];
  for (const htmlUrl of urls) {
    try {
      const html = await fetchTextWithTimeout(htmlUrl, 9000);
      const regex = /items\.push\(\{name:\s*"([^"]+)",\s*pageUrl:[^}]+gid:\s*"([^"]+)"/g;
      const found: Array<{ name: string; gid: string }> = [];
      let match: RegExpExecArray | null;
      while ((match = regex.exec(html)) !== null) {
        found.push({ name: match[1], gid: match[2] });
      }
      const preferred =
        found.find((t) => /sewing\s*planning/i.test(t.name)) ||
        found.find((t) => /planning/i.test(t.name) && !/wait/i.test(t.name)) ||
        found[0];
      if (preferred?.gid) {
        return { gid: preferred.gid, tabName: preferred.name };
      }
    } catch {
      // try next URL
    }
  }
  return { gid: SEWING_PLANNING_DEFAULT_GID, tabName: 'Sewing Planning.' };
};

export const fetchLiveSewingPlanFromGoogleSheet = async (
  spreadsheetId = SEWING_PLANNING_SPREADSHEET_ID
): Promise<SewingPlanDocument> => {
  const sheetBase = `https://docs.google.com/spreadsheets/d/${spreadsheetId}`;
  const { gid, tabName } = await discoverSewingPlanningGid(spreadsheetId);
  const cb = Date.now();
  const candidates = [
    `/api/sheets/csv?spreadsheetId=${encodeURIComponent(spreadsheetId)}&gid=${encodeURIComponent(gid)}&_cb=${cb}`,
    `${sheetBase}/export?format=csv&gid=${gid}&_cb=${cb}`,
    `${sheetBase}/gviz/tq?tqx=out:csv&gid=${gid}&_cb=${cb}`,
  ];

  const fetchCsv = async (url: string): Promise<string> => {
    const csvText = await fetchTextWithTimeout(url, 20000);
    const trimmed = csvText.trim();
    if (trimmed.startsWith('<!DOCTYPE html') || trimmed.startsWith('<html')) {
      throw new Error('Google Sheet returned HTML instead of CSV');
    }
    return csvText;
  };

  let csvText = '';
  let lastErr: unknown = null;
  for (const url of candidates) {
    try {
      csvText = await fetchCsv(url);
      break;
    } catch (err) {
      lastErr = err;
    }
  }
  if (!csvText) {
    throw lastErr instanceof Error ? lastErr : new Error('Failed to load Sewing Planning sheet');
  }

  const parsed = parsePlanningCsvText(csvText, `Live Sheet (${tabName})`);
  if (parsed.rows.length === 0) {
    throw new Error('No planning rows parsed from Google Sheet');
  }

  return {
    ...parsed,
    updatedAt: new Date().toISOString(),
    updatedBy: 'Google Sheet Auto-Sync',
  };
};

export const exportPlanningExcel = (
  plan: SewingPlanDocument,
  rowsToExport: PlanningRow[]
): void => {
  const wb = XLSX.utils.book_new();

  // Sheet 1: Line-Wise Sewing Schedule
  const scheduleData: unknown[][] = [
    [
      plan.planTitle || 'Daily Line Wise Sewing Planning',
      '',
      '',
      'Plan Last Update:',
      plan.planLastUpdate || '-',
      '',
      'QC Pass Update:',
      plan.qcPassUpdate || '-',
      '',
      'Exported:',
      new Date().toLocaleString(),
    ],
    [
      'Line No',
      'File No',
      'Input Date',
      'Sewing Finish Date',
      'Buyer',
      'PO NO',
      'Style',
      'Item',
      'Qty (PCS)',
      'Qty (DZ)',
      'Share Line',
      'H-Target',
      'Ship Date',
      'Ready Date',
      'Sewing Done',
      'Balance (Bls)',
      'Progress %',
      'Remarks',
      'Pln Days',
      'Rem. Days',
      'Check (Days)',
      'Today QC (Day)',
      'Prev Pro.',
      'Prev Month',
      'Running Month',
    ],
  ];

  const byLine = new Map<number, PlanningRow[]>();
  for (let i = 1; i <= 15; i++) byLine.set(i, []);
  rowsToExport.forEach((row) => {
    getRowParticipatingLines(row).forEach((ln) => {
      if (ln >= 1 && ln <= 15) {
        const arr = byLine.get(ln) || [];
        arr.push(row);
        byLine.set(ln, arr);
      }
    });
  });

  // Compute deduplicated grand totals from rowsToExport
  const gQtyPcs = rowsToExport.reduce((s, r) => s + r.qtyPcs, 0);
  const gQtyDz = rowsToExport.reduce((s, r) => s + r.qtyDz, 0);
  const gSewing = rowsToExport.reduce((s, r) => s + r.sewing, 0);
  const gBls = rowsToExport.reduce((s, r) => s + r.bls, 0);
  const gDay = rowsToExport.reduce((s, r) => s + r.day, 0);
  const gPrevMonth = rowsToExport.reduce((s, r) => s + r.previousMonth, 0);
  const gRunMonth = rowsToExport.reduce((s, r) => s + r.runningMonth, 0);

  Array.from(byLine.entries()).forEach(([lineNo, lineRows]) => {
    const meta = plan.linesMeta[String(lineNo)];
    scheduleData.push([
      formatLineLabel(lineNo),
      `Sewing Follow-up: ${meta?.sewingFollowUp || '-'}`,
      '',
      `Cutting Follow-up: ${meta?.cuttingFollowUp || '-'}`,
    ]);

    if (lineRows.length === 0) {
      scheduleData.push([formatLineLabel(lineNo), '-', '-', '-', 'No primary orders (Shared capacity / empty)']);
    } else {
      let lPcs = 0;
      let lDz = 0;
      let lSew = 0;
      let lBls = 0;
      let lDay = 0;
      let lPrevM = 0;
      let lRunM = 0;

      lineRows.forEach((r) => {
        const pct = r.qtyPcs > 0 ? Math.min(100, Math.round((r.sewing / r.qtyPcs) * 100)) : 0;
        scheduleData.push([
          r.lineLabel,
          r.fileNo || '-',
          r.inputDate,
          r.sewingFinishDate,
          r.buyer,
          r.poNo,
          r.style,
          r.item,
          r.qtyPcs,
          r.qtyDz,
          r.shareLine,
          r.hTarget,
          r.shipDate || 'TBA',
          r.readyDate,
          r.sewing,
          r.bls,
          `${pct}%`,
          r.remarks || 'Queued',
          r.pln,
          r.days,
          r.check === null ? 'N/A' : r.check,
          r.day,
          r.previousPro,
          r.previousMonth,
          r.runningMonth,
        ]);
        lPcs += r.qtyPcs;
        lDz += r.qtyDz;
        lSew += r.sewing;
        lBls += r.bls;
        lDay += r.day;
        lPrevM += r.previousMonth;
        lRunM += r.runningMonth;
      });

      scheduleData.push([
        `${formatLineLabel(lineNo)} Subtotal`,
        '',
        '',
        '',
        '',
        '',
        '',
        `${lineRows.length} PO(s)`,
        lPcs,
        lDz,
        '',
        '',
        '',
        '',
        lSew,
        lBls,
        lPcs > 0 ? `${Math.round((lSew / lPcs) * 100)}%` : '0%',
        '',
        '',
        '',
        '',
        lDay,
        '',
        lPrevM,
        lRunM,
      ]);
    }
    scheduleData.push([]);
  });

  scheduleData.push([
    'GRAND TOTAL',
    '',
    '',
    '',
    '',
    '',
    '',
    `${rowsToExport.length} PO(s)`,
    gQtyPcs,
    gQtyDz,
    '',
    '',
    '',
    '',
    gSewing,
    gBls,
    gQtyPcs > 0 ? `${Math.round((gSewing / gQtyPcs) * 100)}%` : '0%',
    '',
    '',
    '',
    '',
    gDay,
    '',
    gPrevMonth,
    gRunMonth,
  ]);

  const ws1 = XLSX.utils.aoa_to_sheet(scheduleData);
  ws1['!cols'] = [
    { wch: 13 },
    { wch: 9 },
    { wch: 12 },
    { wch: 24 },
    { wch: 13 },
    { wch: 16 },
    { wch: 22 },
    { wch: 26 },
    { wch: 11 },
    { wch: 9 },
    { wch: 11 },
    { wch: 9 },
    { wch: 12 },
    { wch: 22 },
    { wch: 11 },
    { wch: 11 },
    { wch: 10 },
    { wch: 20 },
    { wch: 8 },
    { wch: 9 },
    { wch: 11 },
    { wch: 12 },
    { wch: 11 },
    { wch: 12 },
    { wch: 13 },
  ];
  XLSX.utils.book_append_sheet(wb, ws1, 'Line Wise Schedule');

  // Sheet 2: Line Capacity & Follow-up Summary
  const summaryRows: unknown[][] = [
    [
      'Line No',
      'Sewing Follow-up',
      'Cutting Follow-up',
      'PO Count',
      'Running POs',
      'Completed / Ready',
      'Planned Qty (PCS)',
      'Sewing Done (PCS)',
      'Balance (PCS)',
      'Today QC Pass',
      'Running Month',
    ],
  ];
  for (let i = 1; i <= 15; i++) {
    const lRows = byLine.get(i) || [];
    const meta = plan.linesMeta[String(i)];
    const running = lRows.filter((r) => getRowStatusCategory(r) === 'running').length;
    const done = lRows.filter((r) => {
      const cat = getRowStatusCategory(r);
      return cat === 'complete' || cat === 'ready_inspection' || cat === 'waiting_ship';
    }).length;
    summaryRows.push([
      formatLineLabel(i),
      meta?.sewingFollowUp || '-',
      meta?.cuttingFollowUp || '-',
      lRows.length,
      running,
      done,
      lRows.reduce((s, r) => s + r.qtyPcs, 0),
      lRows.reduce((s, r) => s + r.sewing, 0),
      lRows.reduce((s, r) => s + r.bls, 0),
      lRows.reduce((s, r) => s + r.day, 0),
      lRows.reduce((s, r) => s + r.runningMonth, 0),
    ]);
  }
  const ws2 = XLSX.utils.aoa_to_sheet(summaryRows);
  ws2['!cols'] = [
    { wch: 13 },
    { wch: 18 },
    { wch: 18 },
    { wch: 10 },
    { wch: 12 },
    { wch: 16 },
    { wch: 16 },
    { wch: 16 },
    { wch: 14 },
    { wch: 14 },
    { wch: 15 },
  ];
  XLSX.utils.book_append_sheet(wb, ws2, 'Line Summary');

  const safeDate = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `Sewing_Planning_${safeDate}.xlsx`);
};

export const exportPlanningPdf = (
  plan: SewingPlanDocument,
  rowsToExport: PlanningRow[]
): void => {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Header Banner
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 56, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text(plan.planTitle || 'Daily Line Wise Sewing Planning', 28, 24);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.text(
    `Plan Update: ${plan.planLastUpdate || '-'}   |   QC Pass Update: ${plan.qcPassUpdate || '-'}   |   Rows: ${rowsToExport.length}`,
    28,
    42
  );

  const totalPcs = rowsToExport.reduce((s, r) => s + r.qtyPcs, 0);
  const totalSew = rowsToExport.reduce((s, r) => s + r.sewing, 0);
  const totalBls = rowsToExport.reduce((s, r) => s + r.bls, 0);
  const totalDay = rowsToExport.reduce((s, r) => s + r.day, 0);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.text(
    `Total Planned: ${totalPcs.toLocaleString()} pcs   |   Sewing Done: ${totalSew.toLocaleString()} pcs (${totalPcs > 0 ? Math.round((totalSew / totalPcs) * 100) : 0}%)   |   Balance: ${totalBls.toLocaleString()} pcs   |   Today QC Pass: ${totalDay.toLocaleString()} pcs`,
    28,
    74
  );

  type BodyRowMeta = { lineNo: number; isGroupHeader?: boolean; isDelayed?: boolean };
  const rowMetas: BodyRowMeta[] = [];
  const body: (string | number)[][] = [];

  const byLine = new Map<number, PlanningRow[]>();
  rowsToExport.forEach((r) => {
    getRowParticipatingLines(r).forEach((ln) => {
      if (ln >= 1 && ln <= 15) {
        const arr = byLine.get(ln) || [];
        arr.push(r);
        byLine.set(ln, arr);
      }
    });
  });

  Array.from(byLine.entries())
    .sort((a, b) => a[0] - b[0])
    .forEach(([lineNo, lineRows]) => {
      const meta = plan.linesMeta[String(lineNo)];
      const linePcs = lineRows.reduce((s, r) => s + r.qtyPcs, 0);
      const lineSew = lineRows.reduce((s, r) => s + r.sewing, 0);
      const lineDay = lineRows.reduce((s, r) => s + r.day, 0);

      body.push([
        {
          content: `${formatLineLabel(lineNo)}   |   Sewing: ${meta?.sewingFollowUp || '-'}   |   Cutting: ${meta?.cuttingFollowUp || '-'}   |   POs: ${lineRows.length}   |   Plan: ${linePcs.toLocaleString()} pcs   |   Done: ${lineSew.toLocaleString()}   |   Today: ${lineDay.toLocaleString()}`,
          colSpan: 15,
        } as unknown as string,
      ]);
      rowMetas.push({ lineNo, isGroupHeader: true });

      lineRows.forEach((r) => {
        const isDelayed = r.check !== null && r.check < 0 && r.bls > 0;
        body.push([
          r.fileNo || '-',
          r.inputDate,
          r.sewingFinishDate.replace(/^[A-Za-z]+,\s*/, ''),
          r.buyer,
          r.poNo,
          r.style,
          r.item,
          r.qtyPcs.toLocaleString(),
          r.shareLine,
          r.hTarget,
          r.shipDate || 'TBA',
          r.sewing.toLocaleString(),
          r.bls.toLocaleString(),
          r.day > 0 ? r.day.toLocaleString() : '-',
          `${r.remarks || 'Queued'}${r.check !== null ? ` (${r.check >= 0 ? `+${r.check}d` : `${r.check}d`})` : ''}`,
        ]);
        rowMetas.push({ lineNo, isDelayed });
      });
    });

  autoTable(doc, {
    startY: 84,
    margin: { left: 24, right: 24, bottom: 28 },
    head: [
      [
        'File',
        'Input',
        'Finish Date',
        'Buyer',
        'PO NO',
        'Style',
        'Item',
        'Qty PCS',
        'Share',
        'H-Tgt',
        'Ship Date',
        'Sewing',
        'Balance',
        'Day QC',
        'Remarks / Buffer',
      ],
    ],
    body,
    theme: 'grid',
    styles: {
      fontSize: 6.8,
      cellPadding: 3,
      lineColor: [148, 163, 184],
      lineWidth: 0.45,
      textColor: [15, 23, 42],
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [30, 41, 59],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7,
    },
    didParseCell: (data) => {
      if (data.section !== 'body') return;
      const meta = rowMetas[data.row.index];
      if (!meta) return;
      const palette = getLinePalette(meta.lineNo);
      if (meta.isGroupHeader) {
        data.cell.styles.fillColor = palette.rgbHeader;
        data.cell.styles.textColor = [255, 255, 255];
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.fontSize = 7.4;
      } else {
        data.cell.styles.fillColor = palette.rgbTint;
        if (meta.isDelayed && data.column.index === 14) {
          data.cell.styles.textColor = [185, 28, 28];
          data.cell.styles.fontStyle = 'bold';
        }
      }
    },
  });

  const safeDate = new Date().toISOString().slice(0, 10);
  doc.save(`Sewing_Planning_${safeDate}.pdf`);
};

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Edit3,
  Factory,
  FileSpreadsheet,
  FileText,
  Filter,
  Lock,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Share2,
  ShieldCheck,
  Trash2,
  TrendingUp,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import {
  LineFollowUpMeta,
  PLANNING_LOCAL_STORAGE_KEY,
  PlanningRow,
  SEWING_PLANNING_SPREADSHEET_ID,
  SewingPlanDocument,
  exportPlanningExcel,
  exportPlanningPdf,
  fetchLiveSewingPlanFromGoogleSheet,
  formatLineLabel,
  getLinePalette,
  getRowParticipatingLines,
  getRowStatusCategory,
  normalizeBuyerName,
  parsePlanningFile,
  recalculatePlanningRow,
} from '../utils/planningParser';
import { saveSewingPlanToFirestore } from '../firebase';

const AUTO_SYNC_INTERVAL_MS = 15000;

interface SewingPlanningTabProps {
  isAuthorized: boolean;
  onRequestAuth: () => void;
  onLockAuth: () => void;
  isAutoRefreshEnabled?: boolean;
  externalPlanDoc?: SewingPlanDocument | null;
  onPlanDocChange?: (doc: SewingPlanDocument) => void;
}

type PlanningSubView = 'schedule' | 'summary';
type StatusFilterValue =
  | 'ALL'
  | 'running'
  | 'complete'
  | 'ready_inspection'
  | 'waiting_ship'
  | 'file_not_receive'
  | 'queued';

const REMARKS_OPTIONS = [
  '',
  'Sewing Running',
  'Sewing Complete',
  'Ready for inspection',
  'Waiting For Ship',
  'File Not Receive',
];

const getStatusBadgeClasses = (row: PlanningRow) => {
  const cat = getRowStatusCategory(row);
  switch (cat) {
    case 'complete':
      return 'bg-emerald-100 text-emerald-950 border-emerald-400';
    case 'waiting_ship':
      return 'bg-sky-100 text-sky-950 border-sky-400';
    case 'ready_inspection':
      return 'bg-teal-100 text-teal-950 border-teal-400';
    case 'running':
      return 'bg-amber-100 text-amber-950 border-amber-400';
    case 'file_not_receive':
      return 'bg-rose-100 text-rose-950 border-rose-400';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-300';
  }
};

const getStatusLabel = (row: PlanningRow) => {
  const cat = getRowStatusCategory(row);
  if (row.remarks.trim()) return row.remarks.trim();
  if (cat === 'running') return 'Sewing Running';
  return 'Queued';
};

export const SewingPlanningTab: React.FC<SewingPlanningTabProps> = ({
  isAuthorized,
  onRequestAuth,
  onLockAuth,
  isAutoRefreshEnabled = true,
  externalPlanDoc,
  onPlanDocChange,
}) => {
  const [planDoc, setPlanDoc] = useState<SewingPlanDocument | null>(() => {
    if (externalPlanDoc && Array.isArray(externalPlanDoc.rows) && externalPlanDoc.rows.length > 0) {
      return externalPlanDoc;
    }
    try {
      const cached = localStorage.getItem(PLANNING_LOCAL_STORAGE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached) as SewingPlanDocument;
        if (parsed && Array.isArray(parsed.rows) && parsed.rows.length > 0) {
          return parsed;
        }
      }
    } catch {
      // ignore cache parse errors
    }
    return null;
  });

  const [isLoading, setIsLoading] = useState<boolean>(!planDoc);
  const [isSyncingSheet, setIsSyncingSheet] = useState<boolean>(false);
  const [isSavingCloud, setIsSavingCloud] = useState<boolean>(false);
  const [autoSyncOn, setAutoSyncOn] = useState<boolean>(true);
  const [lastLiveSyncedAt, setLastLiveSyncedAt] = useState<string | null>(
    () => planDoc?.updatedAt || null
  );
  const [cloudSyncedAt, setCloudSyncedAt] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  const [subView, setSubView] = useState<PlanningSubView>('schedule');
  const [selectedLine, setSelectedLine] = useState<number | 'ALL'>('ALL');
  const [selectedBuyer, setSelectedBuyer] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilterValue>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Quick QC / Row Edit / Add Modal
  const [editingRow, setEditingRow] = useState<PlanningRow | null>(null);
  const [isAddingNew, setIsAddingNew] = useState<boolean>(false);
  const [editDayQcInput, setEditDayQcInput] = useState<string>('');
  const [qcDateInput, setQcDateInput] = useState<string>('');
  const [showMetaModal, setShowMetaModal] = useState<boolean>(false);
  const [metaDraft, setMetaDraft] = useState<{
    planTitle: string;
    planLastUpdate: string;
    qcPassUpdate: string;
  }>({ planTitle: '', planLastUpdate: '', qcPassUpdate: '' });

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const isFetchingRef = useRef<boolean>(false);

  const syncFromGoogleSheet = useCallback(async (isSilent = false) => {
    if (isFetchingRef.current) return;
    isFetchingRef.current = true;
    if (!isSilent) {
      setIsSyncingSheet(true);
      setNotice(null);
    } else {
      setIsSyncingSheet(true);
    }

    try {
      const liveDoc = await fetchLiveSewingPlanFromGoogleSheet(SEWING_PLANNING_SPREADSHEET_ID);
      setPlanDoc(liveDoc);
      onPlanDocChange?.(liveDoc);
      const nowIso = liveDoc.updatedAt || new Date().toISOString();
      setLastLiveSyncedAt(nowIso);
      try {
        localStorage.setItem(PLANNING_LOCAL_STORAGE_KEY, JSON.stringify(liveDoc));
      } catch {
        // ignore storage quota errors
      }
      if (!isSilent) {
        setNotice({
          type: 'success',
          text: `Synced ${liveDoc.rows.length} rows live from Google Sheet (${SEWING_PLANNING_SPREADSHEET_ID.slice(0, 8)}…).`,
        });
      }
    } catch (err) {
      if (!isSilent || !planDoc) {
        setNotice({
          type: 'error',
          text: `Failed to sync Google Sheet: ${err instanceof Error ? err.message : 'Network error'}`,
        });
      }
    } finally {
      isFetchingRef.current = false;
      setIsLoading(false);
      setIsSyncingSheet(false);
    }
  }, [planDoc, onPlanDocChange]);

  // Immediate live load from Google Sheet on mount + real-time polling every 15 seconds + tab focus refresh
  useEffect(() => {
    syncFromGoogleSheet(Boolean(planDoc));
  }, []);

  useEffect(() => {
    if (
      externalPlanDoc &&
      externalPlanDoc.updatedAt &&
      externalPlanDoc.updatedAt !== planDoc?.updatedAt
    ) {
      setPlanDoc(externalPlanDoc);
      setLastLiveSyncedAt(externalPlanDoc.updatedAt);
    }
  }, [externalPlanDoc, planDoc?.updatedAt]);

  useEffect(() => {
    if (!autoSyncOn || !isAutoRefreshEnabled) return;
    const intervalId = setInterval(() => {
      syncFromGoogleSheet(true);
    }, AUTO_SYNC_INTERVAL_MS);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        syncFromGoogleSheet(true);
      }
    };
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      clearInterval(intervalId);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [autoSyncOn, isAutoRefreshEnabled, syncFromGoogleSheet]);

  const persistPlanChange = useCallback(async (updated: SewingPlanDocument, message?: string) => {
    setPlanDoc(updated);
    onPlanDocChange?.(updated);
    try {
      localStorage.setItem(PLANNING_LOCAL_STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // ignore
    }
    setIsSavingCloud(true);
    try {
      await saveSewingPlanToFirestore(
        {
          planTitle: updated.planTitle,
          planLastUpdate: updated.planLastUpdate,
          qcPassUpdate: updated.qcPassUpdate,
          sourceName: updated.sourceName,
          linesMeta: updated.linesMeta,
          rows: updated.rows,
        },
        'planner'
      );
      setCloudSyncedAt(new Date().toISOString());
      if (message) setNotice({ type: 'success', text: message });
    } catch (err) {
      setNotice({
        type: 'info',
        text: `${message || 'Saved locally.'} (Cloud sync pending: ${err instanceof Error ? err.message : 'offline'})`,
      });
    } finally {
      setIsSavingCloud(false);
    }
  }, [onPlanDocChange]);

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!isAuthorized) {
      onRequestAuth();
      return;
    }
    setIsLoading(true);
    try {
      const parsed = await parsePlanningFile(file);
      if (parsed.rows.length === 0) {
        setNotice({
          type: 'error',
          text: 'No valid planning rows found in uploaded file. Please match the Line No-01..15 planning format.',
        });
        setIsLoading(false);
        return;
      }
      await persistPlanChange(
        parsed,
        `Uploaded "${file.name}" (${parsed.rows.length} PO rows across 15 lines) & synced.`
      );
    } catch (err) {
      setNotice({
        type: 'error',
        text: `Import failed: ${err instanceof Error ? err.message : 'Invalid file format'}`,
      });
    } finally {
      setIsLoading(false);
    }
  };

  // Distinct buyer options
  const buyersList = useMemo(() => {
    if (!planDoc) return [];
    const set = new Set<string>();
    planDoc.rows.forEach((r) => {
      if (r.buyer) set.add(r.buyer);
    });
    return Array.from(set).sort();
  }, [planDoc]);

  // Filtered rows
  const filteredRows = useMemo(() => {
    if (!planDoc) return [];
    const q = searchQuery.trim().toLowerCase();

    return planDoc.rows.filter((row) => {
      if (selectedLine !== 'ALL') {
        const participating = getRowParticipatingLines(row);
        if (!participating.includes(selectedLine)) return false;
      }
      if (selectedBuyer !== 'ALL' && row.buyer !== selectedBuyer) {
        return false;
      }
      if (statusFilter !== 'ALL') {
        if (getRowStatusCategory(row) !== statusFilter) {
          return false;
        }
      }
      if (q) {
        const meta = planDoc.linesMeta[String(row.lineNo)];
        const hay = [
          row.lineLabel,
          row.fileNo,
          row.buyer,
          row.poNo,
          row.style,
          row.item,
          row.remarks,
          row.shareLine,
          meta?.sewingFollowUp || '',
          meta?.cuttingFollowUp || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [planDoc, selectedLine, selectedBuyer, statusFilter, searchQuery]);

  // KPI metrics (computed from deduplicated filteredRows)
  const kpis = useMemo(() => {
    let totalPcs = 0;
    let totalDz = 0;
    let totalSewing = 0;
    let totalBls = 0;
    let totalDay = 0;
    let totalRunMonth = 0;
    let runningCount = 0;
    let completeCount = 0;
    let queuedCount = 0;

    filteredRows.forEach((r) => {
      totalPcs += r.qtyPcs;
      totalDz += r.qtyDz;
      totalSewing += r.sewing;
      totalBls += r.bls;
      totalDay += r.day;
      totalRunMonth += r.runningMonth;
      const cat = getRowStatusCategory(r);
      if (cat === 'running') runningCount++;
      else if (cat === 'complete' || cat === 'ready_inspection' || cat === 'waiting_ship') completeCount++;
      else queuedCount++;
    });

    const progressPct = totalPcs > 0 ? Math.min(100, Math.round((totalSewing / totalPcs) * 100)) : 0;

    return {
      rowCount: filteredRows.length,
      totalPcs,
      totalDz,
      totalSewing,
      totalBls,
      totalDay,
      totalRunMonth,
      runningCount,
      completeCount,
      queuedCount,
      progressPct,
    };
  }, [filteredRows]);

  // Group rows by Line 01..15 for schedule view — shared rows (e.g. Share "2,5") appear in BOTH lines' data tables
  const lineGroups = useMemo(() => {
    if (!planDoc) return [];
    const lineNumbers =
      selectedLine === 'ALL'
        ? Array.from({ length: 15 }, (_, i) => i + 1)
        : [selectedLine];

    return lineNumbers.map((lineNo) => {
      const directRows = filteredRows.filter((r) => r.lineNo === lineNo);
      const sharedInRows = filteredRows.filter(
        (r) => r.lineNo !== lineNo && getRowParticipatingLines(r).includes(lineNo)
      );
      const lineRows = [...directRows, ...sharedInRows];

      const meta = planDoc.linesMeta[String(lineNo)] || {
        lineNo,
        lineLabel: formatLineLabel(lineNo),
        sewingFollowUp: '',
        cuttingFollowUp: '',
      };
      const qtyPcs = lineRows.reduce((s, r) => s + r.qtyPcs, 0);
      const sewing = lineRows.reduce((s, r) => s + r.sewing, 0);
      const bls = lineRows.reduce((s, r) => s + r.bls, 0);
      const day = lineRows.reduce((s, r) => s + r.day, 0);
      const runMonth = lineRows.reduce((s, r) => s + r.runningMonth, 0);

      return {
        lineNo,
        meta,
        lineRows,
        directCount: directRows.length,
        sharedInCount: sharedInRows.length,
        qtyPcs,
        sewing,
        bls,
        day,
        runMonth,
      };
    });
  }, [planDoc, filteredRows, selectedLine]);

  // Follow-Up Owner Summary (for Daily Summary sub-view)
  const followUpOwners = useMemo(() => {
    if (!planDoc) return [];
    const map = new Map<
      string,
      {
        owner: string;
        lines: number[];
        poCount: number;
        runningCount: number;
        qtyPcs: number;
        sewing: number;
        bls: number;
        day: number;
      }
    >();

    for (let i = 1; i <= 15; i++) {
      const meta = planDoc.linesMeta[String(i)];
      const owner = meta?.sewingFollowUp || 'Unassigned';
      const lineRows = planDoc.rows.filter((r) => getRowParticipatingLines(r).includes(i));
      if (!map.has(owner)) {
        map.set(owner, {
          owner,
          lines: [],
          poCount: 0,
          runningCount: 0,
          qtyPcs: 0,
          sewing: 0,
          bls: 0,
          day: 0,
        });
      }
      const entry = map.get(owner)!;
      entry.lines.push(i);
      lineRows.forEach((r) => {
        entry.poCount++;
        if (getRowStatusCategory(r) === 'running') entry.runningCount++;
        entry.qtyPcs += r.qtyPcs;
        entry.sewing += r.sewing;
        entry.bls += r.bls;
        entry.day += r.day;
      });
    }
    return Array.from(map.values());
  }, [planDoc]);

  // Open Edit / Quick QC modal
  const openEditModal = (row: PlanningRow) => {
    if (!isAuthorized) {
      onRequestAuth();
      return;
    }
    setIsAddingNew(false);
    setEditingRow({ ...row });
    setEditDayQcInput(String(row.day || 0));
    setQcDateInput(planDoc?.qcPassUpdate || '');
  };

  const openAddModal = () => {
    if (!isAuthorized) {
      onRequestAuth();
      return;
    }
    const targetLine = selectedLine === 'ALL' ? 1 : selectedLine;
    const blankRow: PlanningRow = {
      id: `L${String(targetLine).padStart(2, '0')}_${Date.now()}`,
      lineNo: targetLine,
      lineLabel: formatLineLabel(targetLine),
      fileNo: '',
      inputDate: '',
      sewingFinishDate: '',
      buyer: 'TESCO',
      poNo: '',
      style: '',
      item: '',
      qtyPcs: 0,
      qtyDz: 0,
      shareLine: String(targetLine),
      sharedLinesList: [targetLine],
      hTarget: 250,
      shipDate: '',
      readyDate: '',
      sewing: 0,
      bls: 0,
      remarks: '',
      pln: 0,
      days: 0,
      check: null,
      day: 0,
      previousPro: 0,
      previousMonth: 0,
      runningMonth: 0,
      sequenceIndex: (planDoc?.rows.filter((r) => r.lineNo === targetLine).length || 0) + 1,
    };
    setIsAddingNew(true);
    setEditingRow(blankRow);
    setEditDayQcInput('0');
    setQcDateInput(planDoc?.qcPassUpdate || '');
  };

  // Apply quick Day QC Pass entry automatically updating Sewing, Previous Pro, Running Month, Bls & Days
  const handleApplyDayQc = () => {
    if (!editingRow) return;
    const newDay = Math.max(0, Math.round(parseFloat(editDayQcInput) || 0));
    const oldDay = editingRow.day || 0;
    const delta = newDay - oldDay;
    const nextSewing = Math.max(0, editingRow.sewing + delta);
    const nextPrevPro = Math.max(0, nextSewing - newDay);
    const nextRunMonth = Math.max(0, editingRow.runningMonth + delta);
    const autoRemarks =
      nextSewing >= editingRow.qtyPcs && editingRow.qtyPcs > 0
        ? 'Sewing Complete'
        : nextSewing > 0 && (!editingRow.remarks || editingRow.remarks === 'File Not Receive')
          ? 'Sewing Running'
          : editingRow.remarks;

    setEditingRow(
      recalculatePlanningRow({
        ...editingRow,
        day: newDay,
        sewing: nextSewing,
        previousPro: nextPrevPro,
        runningMonth: nextRunMonth,
        remarks: autoRemarks,
      })
    );
  };

  const handleSaveRowModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!planDoc || !editingRow) return;

    const cleanRow = recalculatePlanningRow(
      {
        ...editingRow,
        buyer: normalizeBuyerName(editingRow.buyer),
        lineLabel: formatLineLabel(editingRow.lineNo),
      },
      { recalcPln: isAddingNew }
    );

    const nextRows = isAddingNew
      ? [...planDoc.rows, cleanRow]
      : planDoc.rows.map((r) => (r.id === cleanRow.id ? cleanRow : r));

    const updatedDoc: SewingPlanDocument = {
      ...planDoc,
      qcPassUpdate: qcDateInput.trim() || planDoc.qcPassUpdate,
      rows: nextRows,
    };
    setEditingRow(null);
    await persistPlanChange(
      updatedDoc,
      isAddingNew
        ? `Added PO ${cleanRow.poNo || 'TBA'} to ${cleanRow.lineLabel}.`
        : `Updated ${cleanRow.poNo || cleanRow.style} on ${cleanRow.lineLabel}.`
    );
  };

  const handleDeleteRow = async (row: PlanningRow) => {
    if (!planDoc) return;
    if (!isAuthorized) {
      onRequestAuth();
      return;
    }
    const nextRows = planDoc.rows.filter((r) => r.id !== row.id);
    await persistPlanChange(
      { ...planDoc, rows: nextRows },
      `Removed PO ${row.poNo || row.style} from ${row.lineLabel}.`
    );
    setEditingRow(null);
  };

  const handleSavePlanMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!planDoc) return;
    const updated: SewingPlanDocument = {
      ...planDoc,
      planTitle: metaDraft.planTitle.trim() || planDoc.planTitle,
      planLastUpdate: metaDraft.planLastUpdate.trim(),
      qcPassUpdate: metaDraft.qcPassUpdate.trim(),
    };
    setShowMetaModal(false);
    await persistPlanChange(updated, 'Updated planning header dates.');
  };

  if (isLoading && !planDoc) {
    return (
      <div className="bg-white rounded-xl border border-slate-300 p-12 text-center space-y-3">
        <RefreshCw className="animate-spin mx-auto text-indigo-700" size={28} />
        <p className="text-sm font-bold text-slate-800">
          Syncing Live Sewing Planning from Google Sheet...
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Hidden File Input for CSV / Excel Import */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".csv,.xlsx,.xls"
        className="hidden"
        onChange={handleUploadFile}
      />

      {/* Top Banner & Action Bar */}
      <div className="bg-white rounded-xl border border-slate-300 p-3.5 sm:p-5 space-y-3.5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-900 text-white text-xs font-extrabold uppercase tracking-wider">
                <Calendar size={13} className="text-amber-400" />
                Planning Board
              </span>
              <h2 className="text-base sm:text-xl font-extrabold text-slate-900 truncate">
                {planDoc?.planTitle || 'Daily Line Wise Sewing Planning ID-926'}
              </h2>
              {isAuthorized && (
                <button
                  onClick={() => {
                    if (!planDoc) return;
                    setMetaDraft({
                      planTitle: planDoc.planTitle,
                      planLastUpdate: planDoc.planLastUpdate,
                      qcPassUpdate: planDoc.qcPassUpdate,
                    });
                    setShowMetaModal(true);
                  }}
                  className="text-xs font-bold text-indigo-700 hover:text-indigo-900 inline-flex items-center gap-1 px-2 py-0.5 rounded border border-indigo-200 bg-indigo-50 cursor-pointer"
                  title="Edit Plan Title & Update Dates"
                >
                  <Edit3 size={12} />
                  Edit Dates
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-semibold text-slate-600">
              <span>
                Plan Update:{' '}
                <strong className="text-slate-900">{planDoc?.planLastUpdate || '-'}</strong>
              </span>
              <span>
                QC Pass Update:{' '}
                <strong className="text-emerald-800">{planDoc?.qcPassUpdate || '-'}</strong>
              </span>
              <span>
                Sheet ID:{' '}
                <strong className="font-mono text-slate-800">{SEWING_PLANNING_SPREADSHEET_ID.slice(0, 12)}…</strong>
              </span>
              {lastLiveSyncedAt && (
                <span className="text-teal-800 font-bold">
                  Live Sync: {new Date(lastLiveSyncedAt).toLocaleTimeString()}
                </span>
              )}
              {isSavingCloud ? (
                <span className="text-amber-700 font-bold inline-flex items-center gap-1">
                  <RefreshCw size={12} className="animate-spin" /> Syncing Cloud...
                </span>
              ) : cloudSyncedAt ? (
                <span className="text-emerald-700 font-bold inline-flex items-center gap-1">
                  <CheckCircle2 size={12} /> Cloud Synced
                </span>
              ) : null}
            </div>
          </div>

          {/* Single-Line Actions */}
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => setAutoSyncOn((prev) => !prev)}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-extrabold border transition cursor-pointer whitespace-nowrap ${
                autoSyncOn && isAutoRefreshEnabled
                  ? 'bg-emerald-50 text-emerald-900 border-emerald-400'
                  : 'bg-slate-100 text-slate-600 border-slate-300'
              }`}
              title="Toggle 15-second real-time Google Sheet auto-update"
            >
              <Radio
                size={13}
                className={autoSyncOn && isAutoRefreshEnabled ? 'text-emerald-600 animate-pulse' : 'text-slate-400'}
              />
              <span>{autoSyncOn && isAutoRefreshEnabled ? 'Live Auto (15s)' : 'Auto Paused'}</span>
            </button>

            <button
              onClick={() => syncFromGoogleSheet(false)}
              disabled={isSyncingSheet}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-extrabold bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white transition cursor-pointer whitespace-nowrap"
              title="Fetch latest updates from Google Sheet immediately"
            >
              <RefreshCw size={13} className={isSyncingSheet ? 'animate-spin' : ''} />
              <span>{isSyncingSheet ? 'Syncing...' : 'Sync Sheet Now'}</span>
            </button>

            {isAuthorized ? (
              <div className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold bg-emerald-50 text-emerald-900 border border-emerald-400 whitespace-nowrap">
                <ShieldCheck size={14} className="text-emerald-700 shrink-0" />
                <span>Planner Active</span>
                <button
                  onClick={onLockAuth}
                  className="ml-1 px-1.5 py-0.5 rounded bg-white border border-emerald-300 text-slate-700 hover:text-rose-700 font-bold cursor-pointer"
                >
                  Lock
                </button>
              </div>
            ) : (
              <button
                onClick={onRequestAuth}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-400 transition cursor-pointer whitespace-nowrap"
              >
                <Lock size={13} />
                <span>Planner Login</span>
              </button>
            )}

            <button
              onClick={() => {
                if (!isAuthorized) {
                  onRequestAuth();
                  return;
                }
                fileInputRef.current?.click();
              }}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white transition cursor-pointer whitespace-nowrap"
              title="Upload updated Daily Line Wise Sewing Planning CSV or Excel file"
            >
              <Upload size={14} />
              <span>Upload CSV / Excel</span>
            </button>

            <button
              onClick={openAddModal}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold bg-indigo-700 hover:bg-indigo-800 text-white transition cursor-pointer whitespace-nowrap"
            >
              <Plus size={14} />
              <span>Add Plan Row</span>
            </button>

            <button
              onClick={() => planDoc && exportPlanningExcel(planDoc, filteredRows)}
              disabled={!planDoc || filteredRows.length === 0}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white transition cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet size={14} />
              <span>Excel</span>
            </button>

            <button
              onClick={() => planDoc && exportPlanningPdf(planDoc, filteredRows)}
              disabled={!planDoc || filteredRows.length === 0}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold bg-rose-700 hover:bg-rose-800 disabled:opacity-50 text-white transition cursor-pointer whitespace-nowrap"
            >
              <FileText size={14} />
              <span>PDF</span>
            </button>
          </div>
        </div>

        {notice && (
          <div
            className={`px-3.5 py-2.5 rounded-lg border text-xs font-bold flex items-center justify-between gap-2 ${
              notice.type === 'error'
                ? 'bg-rose-50 text-rose-900 border-rose-300'
                : notice.type === 'info'
                  ? 'bg-amber-50 text-amber-900 border-amber-300'
                  : 'bg-emerald-50 text-emerald-900 border-emerald-300'
            }`}
          >
            <span>{notice.text}</span>
            <button onClick={() => setNotice(null)} className="p-1 cursor-pointer">
              <X size={14} />
            </button>
          </div>
        )}
      </div>

      {/* 4-Column Executive KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <div className="bg-white p-3.5 sm:p-4 rounded-xl border border-slate-300 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[10px] sm:text-xs font-bold text-slate-500 uppercase tracking-wider truncate">
              Planned Qty
            </p>
            <p className="text-lg sm:text-2xl font-extrabold text-slate-900 font-mono tabular-nums mt-0.5 truncate">
              {kpis.totalPcs.toLocaleString()}
              <span className="text-xs font-semibold text-slate-500 ml-1">pcs</span>
            </p>
            <p className="text-[11px] font-semibold text-indigo-800 font-mono mt-0.5 truncate">
              {kpis.totalDz.toLocaleString()} DZN · {kpis.rowCount} POs
            </p>
          </div>
          <div className="h-10 w-10 rounded-lg bg-blue-50 text-blue-800 border border-blue-300 flex items-center justify-center shrink-0">
            <Factory size={19} />
          </div>
        </div>

        <div className="bg-white p-3.5 sm:p-4 rounded-xl border border-slate-300 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[10px] sm:text-xs font-bold text-slate-500 uppercase tracking-wider truncate">
              Sewing Done &amp; Bls
            </p>
            <p className="text-lg sm:text-2xl font-extrabold text-emerald-900 font-mono tabular-nums mt-0.5 truncate">
              {kpis.totalSewing.toLocaleString()}
              <span className="text-xs font-bold text-emerald-700 ml-1">({kpis.progressPct}%)</span>
            </p>
            <p className="text-[11px] font-semibold text-slate-600 font-mono mt-0.5 truncate">
              Bls: {kpis.totalBls.toLocaleString()} pcs
            </p>
          </div>
          <div className="h-10 w-10 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-300 flex items-center justify-center shrink-0">
            <ClipboardCheck size={19} />
          </div>
        </div>

        <div className="bg-white p-3.5 sm:p-4 rounded-xl border border-slate-300 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[10px] sm:text-xs font-bold text-slate-500 uppercase tracking-wider truncate">
              Today QC Pass (Day)
            </p>
            <p className="text-lg sm:text-2xl font-extrabold text-amber-900 font-mono tabular-nums mt-0.5 truncate">
              {kpis.totalDay.toLocaleString()}
              <span className="text-xs font-semibold text-amber-700 ml-1">pcs</span>
            </p>
            <p className="text-[11px] font-semibold text-slate-600 font-mono mt-0.5 truncate">
              Run Month: {kpis.totalRunMonth.toLocaleString()}
            </p>
          </div>
          <div className="h-10 w-10 rounded-lg bg-amber-50 text-amber-800 border border-amber-300 flex items-center justify-center shrink-0">
            <TrendingUp size={19} />
          </div>
        </div>

        <div className="bg-white p-3.5 sm:p-4 rounded-xl border border-slate-300 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[10px] sm:text-xs font-bold text-slate-500 uppercase tracking-wider truncate">
              PO Status Summary
            </p>
            <p className="text-lg sm:text-2xl font-extrabold text-indigo-900 font-mono tabular-nums mt-0.5 truncate">
              {kpis.runningCount}
              <span className="text-xs font-semibold text-indigo-700 ml-1">Running</span>
            </p>
            <p className="text-[11px] font-semibold text-slate-600 mt-0.5 truncate">
              Complete/Ready: <span className="font-mono font-bold text-emerald-800">{kpis.completeCount}</span> · Queue:{' '}
              <span className="font-mono font-bold text-slate-800">{kpis.queuedCount}</span>
            </p>
          </div>
          <div className="h-10 w-10 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-300 flex items-center justify-center shrink-0">
            <CheckCircle2 size={19} />
          </div>
        </div>
      </div>

      {/* Sub-Views & Filters Bar */}
      <div className="bg-white rounded-xl border border-slate-300 p-3.5 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
          {/* Sub-view switcher */}
          <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-lg border border-slate-300 overflow-x-auto">
            <button
              onClick={() => setSubView('schedule')}
              className={`px-3 py-1.5 rounded-md text-xs font-extrabold whitespace-nowrap cursor-pointer transition ${
                subView === 'schedule'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-700 hover:text-slate-950'
              }`}
            >
              Line-Wise Schedule ({filteredRows.length})
            </button>
            <button
              onClick={() => setSubView('summary')}
              className={`px-3 py-1.5 rounded-md text-xs font-extrabold whitespace-nowrap cursor-pointer transition ${
                subView === 'summary'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-700 hover:text-slate-950'
              }`}
            >
              Daily Target &amp; Follow-Up Summary
            </button>
          </div>

          {/* Search + Buyer + Status Filter */}
          <div className="flex flex-wrap items-center gap-2 flex-1 md:justify-end">
            <div className="relative flex-1 min-w-[190px] max-w-xs">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search File, PO, Style, Owner..."
                className="w-full pl-9 pr-8 py-2 rounded-lg border border-slate-300 bg-slate-50 focus:bg-white text-xs font-semibold text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <Filter size={14} className="text-slate-500" />
              <select
                value={selectedBuyer}
                onChange={(e) => setSelectedBuyer(e.target.value)}
                className="px-2.5 py-2 rounded-lg border border-slate-300 bg-slate-50 text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
              >
                <option value="ALL">All Buyers</option>
                {buyersList.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as StatusFilterValue)}
                className="px-2.5 py-2 rounded-lg border border-slate-300 bg-slate-50 text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
              >
                <option value="ALL">All Statuses</option>
                <option value="running">Sewing Running</option>
                <option value="complete">Sewing Complete</option>
                <option value="ready_inspection">Ready for Inspection</option>
                <option value="waiting_ship">Waiting For Ship</option>
                <option value="queued">Queued / Scheduled</option>
                <option value="file_not_receive">File Not Receive</option>
              </select>
            </div>
          </div>
        </div>

        {/* Line 01-15 Filter Strip */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:flex-wrap border-t border-slate-200 pt-2.5">
          <button
            onClick={() => setSelectedLine('ALL')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold border whitespace-nowrap shrink-0 cursor-pointer transition ${
              selectedLine === 'ALL'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
            }`}
          >
            All 15 Lines
          </button>
          {Array.from({ length: 15 }, (_, i) => i + 1).map((lineNo) => {
            const directCount = (planDoc?.rows || []).filter((r) => r.lineNo === lineNo).length;
            const sharedCount = (planDoc?.rows || []).filter(
              (r) => r.lineNo !== lineNo && getRowParticipatingLines(r).includes(lineNo)
            ).length;
            const active = selectedLine === lineNo;
            return (
              <button
                key={lineNo}
                onClick={() => setSelectedLine(lineNo)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border whitespace-nowrap shrink-0 cursor-pointer transition flex items-center gap-1 ${
                  active
                    ? 'bg-indigo-700 text-white border-indigo-800'
                    : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50'
                }`}
              >
                <span>L{String(lineNo).padStart(2, '0')}</span>
                <span
                  className={`font-mono text-[10px] px-1 rounded ${
                    active ? 'bg-indigo-900 text-white' : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {directCount + sharedCount}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* VIEW 1: LINE-WISE SCHEDULE */}
      {subView === 'schedule' && (
        <div className="space-y-4">
          {lineGroups.map(({ lineNo, meta, lineRows, sharedInCount, qtyPcs, sewing, bls, day }) => {
            const palette = getLinePalette(lineNo);
            const pct = qtyPcs > 0 ? Math.min(100, Math.round((sewing / qtyPcs) * 100)) : 0;

            return (
              <section
                key={lineNo}
                className={`bg-white rounded-xl border-2 ${palette.border} overflow-hidden`}
              >
                {/* Line Color-Coded Banner */}
                <div
                  className={`${palette.headerBg} ${palette.headerText} px-3.5 sm:px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2`}
                >
                  <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                    <span className="px-2.5 py-1 rounded bg-white/15 border border-white/25 font-mono font-extrabold text-sm">
                      {formatLineLabel(lineNo)}
                    </span>
                    <span className="text-xs font-bold flex items-center gap-1 opacity-95">
                      <UserCheck size={13} />
                      Sewing: <span className="underline decoration-white/40">{meta.sewingFollowUp || '-'}</span>
                    </span>
                    <span className="text-xs font-bold opacity-90">
                      Cutting: <span>{meta.cuttingFollowUp || '-'}</span>
                    </span>
                    {sharedInCount > 0 && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/15 border border-white/25 text-[11px] font-bold">
                        <Share2 size={11} />
                        Includes {sharedInCount} Shared
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-xs font-mono font-bold">
                    <span>POs: {lineRows.length}</span>
                    <span>Plan: {qtyPcs.toLocaleString()}</span>
                    <span>Done: {sewing.toLocaleString()} ({pct}%)</span>
                    <span>Bls: {bls.toLocaleString()}</span>
                    <span className="px-2 py-0.5 rounded bg-white/15 border border-white/25">
                      Day QC: {day.toLocaleString()}
                    </span>
                  </div>
                </div>

                {lineRows.length === 0 ? (
                  <div className="px-4 py-5 text-xs font-semibold text-slate-500 text-center">
                    No matching planned orders on {formatLineLabel(lineNo)}.
                  </div>
                ) : (
                  <>
                    {/* Desktop Bordered Planning Grid */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead>
                          <tr className={`${palette.subHeaderBg} text-slate-900 font-extrabold uppercase text-[10px] tracking-wider`}>
                            <th className="border border-slate-300 px-2 py-2 whitespace-nowrap">File</th>
                            <th className="border border-slate-300 px-2 py-2 whitespace-nowrap">Input Date</th>
                            <th className="border border-slate-300 px-2 py-2 whitespace-nowrap">Sew Finish</th>
                            <th className="border border-slate-300 px-2 py-2 whitespace-nowrap">Buyer</th>
                            <th className="border border-slate-300 px-2 py-2 whitespace-nowrap">PO NO</th>
                            <th className="border border-slate-300 px-2 py-2 whitespace-nowrap">Style / Item</th>
                            <th className="border border-slate-300 px-2 py-2 text-right whitespace-nowrap">Qty PCS / DZ</th>
                            <th className="border border-slate-300 px-2 py-2 text-center whitespace-nowrap">Share</th>
                            <th className="border border-slate-300 px-2 py-2 text-right whitespace-nowrap">H-Tgt</th>
                            <th className="border border-slate-300 px-2 py-2 whitespace-nowrap">Ship Date</th>
                            <th className="border border-slate-300 px-2 py-2 whitespace-nowrap">Ready Date</th>
                            <th className="border border-slate-300 px-2 py-2 text-right whitespace-nowrap">Sewing</th>
                            <th className="border border-slate-300 px-2 py-2 text-right whitespace-nowrap">Bls</th>
                            <th className="border border-slate-300 px-2 py-2 text-center whitespace-nowrap">Pln / Days</th>
                            <th className="border border-slate-300 px-2 py-2 text-center whitespace-nowrap">Check</th>
                            <th className="border border-slate-300 px-2 py-2 text-right whitespace-nowrap">Day QC</th>
                            <th className="border border-slate-300 px-2 py-2 text-right whitespace-nowrap">Run Mth</th>
                            <th className="border border-slate-300 px-2 py-2 whitespace-nowrap">Remarks</th>
                            <th className="border border-slate-300 px-2 py-2 text-center whitespace-nowrap">Edit</th>
                          </tr>
                        </thead>
                        <tbody>
                          {lineRows.map((row, idx) => {
                            const rowPct =
                              row.qtyPcs > 0
                                ? Math.min(100, Math.round((row.sewing / row.qtyPcs) * 100))
                                : 0;
                            const isDelayed = row.check !== null && row.check < 0 && row.bls > 0;
                            const isSharedFromOtherLine = row.lineNo !== lineNo;
                            const participating = getRowParticipatingLines(row);
                            const rowTone = idx % 2 === 0 ? palette.rowBg : palette.rowAltBg;

                            return (
                              <tr key={`${lineNo}_${row.id}`} className={`${rowTone} hover:bg-amber-50/60 transition-colors`}>
                                <td className="border border-slate-300 px-2 py-1.5 font-mono font-bold text-slate-900 whitespace-nowrap">
                                  {row.fileNo || <span className="text-rose-600">-</span>}
                                </td>
                                <td className="border border-slate-300 px-2 py-1.5 font-mono text-slate-700 whitespace-nowrap">
                                  {row.inputDate || '-'}
                                </td>
                                <td className="border border-slate-300 px-2 py-1.5 text-slate-700 whitespace-nowrap">
                                  {row.sewingFinishDate.replace(/^[A-Za-z]+,\s*/, '') || '-'}
                                </td>
                                <td className="border border-slate-300 px-2 py-1.5 font-bold text-slate-900 whitespace-nowrap">
                                  {row.buyer}
                                </td>
                                <td className="border border-slate-300 px-2 py-1.5 font-mono font-extrabold text-indigo-950 whitespace-nowrap">
                                  {row.poNo || 'TBA'}
                                </td>
                                <td className="border border-slate-300 px-2 py-1.5 min-w-[180px] max-w-[260px]">
                                  <div className="font-bold text-slate-900 truncate" title={row.style}>
                                    {row.style}
                                  </div>
                                  <div className="text-[11px] text-slate-600 truncate" title={row.item}>
                                    {row.item}
                                  </div>
                                </td>
                                <td className="border border-slate-300 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                                  <div className="font-extrabold text-slate-900">
                                    {row.qtyPcs.toLocaleString()}
                                  </div>
                                  <div className="text-[10px] text-slate-600">
                                    {row.qtyDz.toLocaleString()} dz
                                  </div>
                                </td>
                                <td className="border border-slate-300 px-2 py-1.5 text-center font-mono font-bold whitespace-nowrap">
                                  <div className="inline-flex flex-col items-center gap-0.5">
                                    <span
                                      className={`px-1.5 py-0.5 rounded border ${
                                        participating.length > 1
                                          ? 'bg-indigo-100 text-indigo-950 border-indigo-300'
                                          : 'bg-white text-slate-700 border-slate-300'
                                      }`}
                                    >
                                      {row.shareLine}
                                    </span>
                                    {isSharedFromOtherLine && (
                                      <span className="text-[9px] font-extrabold text-indigo-700">
                                        Shared (L{String(row.lineNo).padStart(2, '0')})
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="border border-slate-300 px-2 py-1.5 text-right font-mono font-bold text-slate-800 tabular-nums">
                                  {row.hTarget}
                                </td>
                                <td className="border border-slate-300 px-2 py-1.5 font-mono text-slate-800 whitespace-nowrap">
                                  {row.shipDate || <span className="text-slate-400">TBA</span>}
                                </td>
                                <td className="border border-slate-300 px-2 py-1.5 text-slate-700 whitespace-nowrap">
                                  {row.readyDate.replace(/^[A-Za-z]+,\s*/, '') || '-'}
                                </td>
                                <td className="border border-slate-300 px-2 py-1.5 text-right font-mono tabular-nums min-w-[92px]">
                                  <div className="font-extrabold text-emerald-900">
                                    {row.sewing.toLocaleString()}
                                  </div>
                                  <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden mt-0.5">
                                    <div
                                      className="h-full bg-emerald-600"
                                      style={{ width: `${rowPct}%` }}
                                    />
                                  </div>
                                </td>
                                <td
                                  className={`border border-slate-300 px-2 py-1.5 text-right font-mono font-extrabold tabular-nums whitespace-nowrap ${
                                    row.bls <= 0 ? 'text-emerald-700' : 'text-slate-900'
                                  }`}
                                >
                                  {row.bls.toLocaleString()}
                                </td>
                                <td className="border border-slate-300 px-2 py-1.5 text-center font-mono text-[11px] tabular-nums whitespace-nowrap">
                                  <span className="font-bold text-slate-800">{row.pln.toFixed(2)}</span>
                                  <span className="text-slate-400"> / </span>
                                  <span className="font-semibold text-indigo-800">{row.days.toFixed(2)}</span>
                                </td>
                                <td className="border border-slate-300 px-2 py-1.5 text-center font-mono font-extrabold tabular-nums whitespace-nowrap">
                                  {row.check === null ? (
                                    <span className="text-slate-400 text-[10px]">N/A</span>
                                  ) : (
                                    <span
                                      className={`px-1.5 py-0.5 rounded border ${
                                        isDelayed
                                          ? 'bg-rose-100 text-rose-900 border-rose-400'
                                          : row.check < 0
                                            ? 'bg-slate-100 text-slate-600 border-slate-300'
                                            : 'bg-emerald-50 text-emerald-900 border-emerald-300'
                                      }`}
                                    >
                                      {row.check >= 0 ? `+${row.check}d` : `${row.check}d`}
                                    </span>
                                  )}
                                </td>
                                <td className="border border-slate-300 px-2 py-1.5 text-right font-mono font-extrabold text-amber-900 tabular-nums whitespace-nowrap">
                                  {row.day > 0 ? row.day.toLocaleString() : '-'}
                                </td>
                                <td className="border border-slate-300 px-2 py-1.5 text-right font-mono text-slate-700 tabular-nums whitespace-nowrap">
                                  {row.runningMonth !== 0 ? row.runningMonth.toLocaleString() : '-'}
                                </td>
                                <td className="border border-slate-300 px-2 py-1.5 whitespace-nowrap">
                                  <span
                                    className={`inline-block px-2 py-0.5 rounded border text-[11px] font-bold ${getStatusBadgeClasses(
                                      row
                                    )}`}
                                  >
                                    {getStatusLabel(row)}
                                  </span>
                                </td>
                                <td className="border border-slate-300 px-2 py-1.5 text-center whitespace-nowrap">
                                  <button
                                    onClick={() => openEditModal(row)}
                                    className="px-2 py-1 rounded bg-white hover:bg-indigo-600 hover:text-white text-slate-800 border border-slate-300 font-bold text-[11px] transition cursor-pointer inline-flex items-center gap-1"
                                    title="Update Day QC Pass or Edit Row"
                                  >
                                    <Edit3 size={11} />
                                    QC
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Mobile Card Stack */}
                    <div className="md:hidden divide-y divide-slate-200">
                      {lineRows.map((row) => {
                        const rowPct =
                          row.qtyPcs > 0 ? Math.min(100, Math.round((row.sewing / row.qtyPcs) * 100)) : 0;
                        const isDelayed = row.check !== null && row.check < 0 && row.bls > 0;
                        const isSharedFromOtherLine = row.lineNo !== lineNo;
                        return (
                          <div key={`mob_${lineNo}_${row.id}`} className="p-3 space-y-2">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-mono font-extrabold text-xs px-1.5 py-0.5 rounded bg-slate-900 text-white">
                                    File {row.fileNo || 'N/A'}
                                  </span>
                                  <span className="font-bold text-xs text-blue-900">{row.buyer}</span>
                                  <span className="font-mono font-extrabold text-xs text-indigo-950">
                                    PO {row.poNo || 'TBA'}
                                  </span>
                                  {isSharedFromOtherLine && (
                                    <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-900 border border-indigo-300 font-mono text-[10px] font-extrabold">
                                      Share {row.shareLine} (L{String(row.lineNo).padStart(2, '0')})
                                    </span>
                                  )}
                                </div>
                                <p className="font-bold text-xs text-slate-900 mt-1">{row.style}</p>
                                <p className="text-[11px] text-slate-600">{row.item}</p>
                              </div>
                              <button
                                onClick={() => openEditModal(row)}
                                className="px-2.5 py-1.5 rounded-lg bg-indigo-50 text-indigo-900 border border-indigo-300 text-xs font-bold shrink-0 cursor-pointer"
                              >
                                QC / Edit
                              </button>
                            </div>

                            <div className="grid grid-cols-3 gap-2 text-xs bg-slate-50 p-2 rounded-lg border border-slate-200 font-mono">
                              <div>
                                <span className="text-[10px] text-slate-500 block">Plan / Share</span>
                                <strong className="text-slate-900">{row.qtyPcs.toLocaleString()}</strong>{' '}
                                <span className="text-[10px] text-indigo-700">({row.shareLine})</span>
                              </div>
                              <div>
                                <span className="text-[10px] text-slate-500 block">Sewing ({rowPct}%)</span>
                                <strong className="text-emerald-800">{row.sewing.toLocaleString()}</strong>
                              </div>
                              <div>
                                <span className="text-[10px] text-slate-500 block">Balance</span>
                                <strong className="text-slate-900">{row.bls.toLocaleString()}</strong>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                              <span
                                className={`px-2 py-0.5 rounded border font-bold ${getStatusBadgeClasses(
                                  row
                                )}`}
                              >
                                {getStatusLabel(row)}
                              </span>
                              <div className="flex items-center gap-2 font-mono font-bold text-slate-700">
                                <span>Ship: {row.shipDate || 'TBA'}</span>
                                {row.day > 0 && (
                                  <span className="text-amber-800">Day: {row.day.toLocaleString()}</span>
                                )}
                                {row.check !== null && (
                                  <span className={isDelayed ? 'text-rose-700' : 'text-emerald-700'}>
                                    Check: {row.check >= 0 ? `+${row.check}d` : `${row.check}d`}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* VIEW 2: DAILY OUTPUT & FOLLOW-UP SUMMARY */}
      {subView === 'summary' && planDoc && (
        <div className="space-y-4">
          {/* Follow-up Owner Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {followUpOwners.map((owner) => {
              const pct = owner.qtyPcs > 0 ? Math.round((owner.sewing / owner.qtyPcs) * 100) : 0;
              return (
                <div key={owner.owner} className="bg-white rounded-xl border border-slate-300 p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-2">
                    <div className="flex items-center gap-2">
                      <div className="h-8 w-8 rounded-lg bg-slate-900 text-white flex items-center justify-center">
                        <UserCheck size={16} />
                      </div>
                      <div>
                        <h3 className="text-sm font-extrabold text-slate-900">{owner.owner}</h3>
                        <p className="text-[11px] font-semibold text-slate-600">
                          Lines: {owner.lines.map((l) => `L${String(l).padStart(2, '0')}`).join(', ')}
                        </p>
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-900 border border-indigo-200 text-[11px] font-extrabold font-mono">
                      {owner.poCount} POs
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                    <div className="bg-slate-50 p-2 rounded border border-slate-200">
                      <span className="text-[10px] text-slate-500 block font-sans font-bold">Planned / Done</span>
                      <strong className="text-slate-900">{owner.qtyPcs.toLocaleString()}</strong>
                      <span className="text-emerald-800 block text-[11px]">
                        {owner.sewing.toLocaleString()} ({pct}%)
                      </span>
                    </div>
                    <div className="bg-amber-50/70 p-2 rounded border border-amber-200">
                      <span className="text-[10px] text-amber-900 block font-sans font-bold">Today QC / Bal</span>
                      <strong className="text-amber-950">{owner.day.toLocaleString()} pcs</strong>
                      <span className="text-slate-700 block text-[11px]">
                        Bls: {owner.bls.toLocaleString()}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* 15-Line Capacity & Output Summary Table */}
          <div className="bg-white rounded-xl border border-slate-300 overflow-hidden">
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
              <h3 className="text-sm font-extrabold">Line-by-Line Production &amp; Capacity Summary (Lines 01–15)</h3>
              <span className="text-xs font-mono text-slate-300">
                QC Update: {planDoc.qcPassUpdate || '-'}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs text-left">
                <thead>
                  <tr className="bg-slate-100 text-slate-800 font-extrabold uppercase text-[10px]">
                    <th className="border border-slate-300 px-3 py-2">Line</th>
                    <th className="border border-slate-300 px-3 py-2">Sewing Follow-Up</th>
                    <th className="border border-slate-300 px-3 py-2">Cutting Follow-Up</th>
                    <th className="border border-slate-300 px-3 py-2 text-center">POs (Run)</th>
                    <th className="border border-slate-300 px-3 py-2 text-right">Planned PCS</th>
                    <th className="border border-slate-300 px-3 py-2 text-right">Sewing Done</th>
                    <th className="border border-slate-300 px-3 py-2 text-right">Balance</th>
                    <th className="border border-slate-300 px-3 py-2 text-right">Today QC</th>
                    <th className="border border-slate-300 px-3 py-2 text-right">Prev Month</th>
                    <th className="border border-slate-300 px-3 py-2 text-right">Run Month</th>
                  </tr>
                </thead>
                <tbody>
                  {Array.from({ length: 15 }, (_, i) => i + 1).map((lineNo) => {
                    const palette = getLinePalette(lineNo);
                    const meta = planDoc.linesMeta[String(lineNo)];
                    const lRows = planDoc.rows.filter((r) =>
                      getRowParticipatingLines(r).includes(lineNo)
                    );
                    const running = lRows.filter((r) => getRowStatusCategory(r) === 'running').length;
                    const pcs = lRows.reduce((s, r) => s + r.qtyPcs, 0);
                    const sew = lRows.reduce((s, r) => s + r.sewing, 0);
                    const bls = lRows.reduce((s, r) => s + r.bls, 0);
                    const day = lRows.reduce((s, r) => s + r.day, 0);
                    const prevM = lRows.reduce((s, r) => s + r.previousMonth, 0);
                    const runM = lRows.reduce((s, r) => s + r.runningMonth, 0);

                    return (
                      <tr key={lineNo} className={`${palette.rowBg} hover:bg-amber-50/60`}>
                        <td className="border border-slate-300 px-3 py-2 font-mono font-extrabold text-slate-900 whitespace-nowrap">
                          {formatLineLabel(lineNo)}
                        </td>
                        <td className="border border-slate-300 px-3 py-2 font-bold text-slate-800 whitespace-nowrap">
                          {meta?.sewingFollowUp || '-'}
                        </td>
                        <td className="border border-slate-300 px-3 py-2 font-semibold text-slate-700 whitespace-nowrap">
                          {meta?.cuttingFollowUp || '-'}
                        </td>
                        <td className="border border-slate-300 px-3 py-2 text-center font-mono font-bold">
                          {lRows.length}{' '}
                          <span className="text-amber-800">({running})</span>
                        </td>
                        <td className="border border-slate-300 px-3 py-2 text-right font-mono font-bold tabular-nums">
                          {pcs.toLocaleString()}
                        </td>
                        <td className="border border-slate-300 px-3 py-2 text-right font-mono font-extrabold text-emerald-900 tabular-nums">
                          {sew.toLocaleString()}
                        </td>
                        <td className="border border-slate-300 px-3 py-2 text-right font-mono font-bold tabular-nums">
                          {bls.toLocaleString()}
                        </td>
                        <td className="border border-slate-300 px-3 py-2 text-right font-mono font-extrabold text-amber-900 tabular-nums">
                          {day.toLocaleString()}
                        </td>
                        <td className="border border-slate-300 px-3 py-2 text-right font-mono tabular-nums">
                          {prevM.toLocaleString()}
                        </td>
                        <td className="border border-slate-300 px-3 py-2 text-right font-mono font-bold tabular-nums">
                          {runM.toLocaleString()}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* QUICK QC UPDATE / EDIT / ADD MODAL */}
      {editingRow && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
          <div className="bg-white rounded-xl border border-slate-300 w-full max-w-2xl overflow-hidden my-auto">
            <div className="px-4 sm:px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <h3 className="text-sm sm:text-base font-extrabold">
                  {isAddingNew ? 'Add New PO to Planning Board' : `Update QC Pass & Plan · ${editingRow.lineLabel}`}
                </h3>
                <p className="text-xs text-slate-300">
                  {editingRow.buyer} · PO {editingRow.poNo || 'TBA'} · {editingRow.style}
                </p>
              </div>
              <button
                onClick={() => setEditingRow(null)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSaveRowModal} className="p-4 sm:p-5 space-y-4 max-h-[82vh] overflow-y-auto">
              {/* Quick Daily QC Pass Entry Box */}
              <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-extrabold text-emerald-950 uppercase tracking-wider">
                    Quick Daily QC Pass Update
                  </span>
                  <span className="text-xs font-mono font-bold text-emerald-900">
                    Current Done: {editingRow.sewing.toLocaleString()} / {editingRow.qtyPcs.toLocaleString()} (Bls:{' '}
                    {editingRow.bls.toLocaleString()})
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-end">
                  <div>
                    <label className="block text-[11px] font-bold text-emerald-950 mb-1">
                      Today&apos;s QC Pass (Day PCS)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={editDayQcInput}
                      onChange={(e) => setEditDayQcInput(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-emerald-400 bg-white font-mono text-sm font-extrabold text-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-emerald-950 mb-1">
                      QC Pass Update Date
                    </label>
                    <input
                      type="text"
                      value={qcDateInput}
                      onChange={(e) => setQcDateInput(e.target.value)}
                      placeholder="Sunday, December 06, 2026"
                      className="w-full px-3 py-2 rounded-lg border border-emerald-400 bg-white text-xs font-semibold text-slate-900"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleApplyDayQc}
                    className="px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-extrabold cursor-pointer"
                  >
                    Apply Day QC → Balance
                  </button>
                </div>
              </div>

              {/* Core Fields Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Line No</label>
                  <select
                    value={editingRow.lineNo}
                    onChange={(e) => {
                      const ln = parseInt(e.target.value, 10);
                      setEditingRow({
                        ...editingRow,
                        lineNo: ln,
                        lineLabel: formatLineLabel(ln),
                      });
                    }}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 font-bold"
                  >
                    {Array.from({ length: 15 }, (_, i) => i + 1).map((n) => (
                      <option key={n} value={n}>
                        {formatLineLabel(n)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">File No</label>
                  <input
                    value={editingRow.fileNo}
                    onChange={(e) => setEditingRow({ ...editingRow, fileNo: e.target.value })}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 font-mono font-bold"
                    placeholder="e.g. 101"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Buyer</label>
                  <input
                    value={editingRow.buyer}
                    onChange={(e) => setEditingRow({ ...editingRow, buyer: e.target.value })}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 font-bold"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">PO NO</label>
                  <input
                    value={editingRow.poNo}
                    onChange={(e) => setEditingRow({ ...editingRow, poNo: e.target.value })}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 font-mono font-bold"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Style</label>
                  <input
                    value={editingRow.style}
                    onChange={(e) => setEditingRow({ ...editingRow, style: e.target.value })}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 font-bold"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Item</label>
                  <input
                    value={editingRow.item}
                    onChange={(e) => setEditingRow({ ...editingRow, item: e.target.value })}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 font-semibold"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Qty (PCS)</label>
                  <input
                    type="number"
                    min={0}
                    value={editingRow.qtyPcs}
                    onChange={(e) =>
                      setEditingRow(
                        recalculatePlanningRow(
                          { ...editingRow, qtyPcs: parseInt(e.target.value, 10) || 0 },
                          { recalcPln: true }
                        )
                      )
                    }
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 font-mono font-bold"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Cumulative Sewing</label>
                  <input
                    type="number"
                    min={0}
                    value={editingRow.sewing}
                    onChange={(e) =>
                      setEditingRow(
                        recalculatePlanningRow({
                          ...editingRow,
                          sewing: parseInt(e.target.value, 10) || 0,
                        })
                      )
                    }
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 font-mono font-bold"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">H-Target (pcs/hr)</label>
                  <input
                    type="number"
                    min={1}
                    value={editingRow.hTarget}
                    onChange={(e) =>
                      setEditingRow(
                        recalculatePlanningRow(
                          { ...editingRow, hTarget: parseInt(e.target.value, 10) || 120 },
                          { recalcPln: true }
                        )
                      )
                    }
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 font-mono font-bold"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Share Line (e.g. 6,7,10)</label>
                  <input
                    value={editingRow.shareLine}
                    onChange={(e) =>
                      setEditingRow(
                        recalculatePlanningRow(
                          { ...editingRow, shareLine: e.target.value },
                          { recalcPln: true }
                        )
                      )
                    }
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 font-mono font-bold"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Input Date</label>
                  <input
                    value={editingRow.inputDate}
                    onChange={(e) =>
                      setEditingRow(
                        recalculatePlanningRow(
                          { ...editingRow, inputDate: e.target.value },
                          { recalcDates: true }
                        )
                      )
                    }
                    placeholder="6-Dec-26"
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 font-mono"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Ship Date</label>
                  <input
                    value={editingRow.shipDate}
                    onChange={(e) =>
                      setEditingRow(
                        recalculatePlanningRow(
                          { ...editingRow, shipDate: e.target.value },
                          { recalcDates: false }
                        )
                      )
                    }
                    placeholder="21-Dec-26"
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 font-mono"
                  />
                </div>

                <div className="col-span-2 sm:col-span-3">
                  <label className="block font-bold text-slate-700 mb-1">Remarks / Status</label>
                  <select
                    value={editingRow.remarks}
                    onChange={(e) => setEditingRow({ ...editingRow, remarks: e.target.value })}
                    className="w-full px-2.5 py-2 rounded-lg border border-slate-300 font-bold"
                  >
                    {REMARKS_OPTIONS.map((opt) => (
                      <option key={opt || 'blank'} value={opt}>
                        {opt || '(Queued / Blank)'}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-200">
                {!isAddingNew ? (
                  <button
                    type="button"
                    onClick={() => handleDeleteRow(editingRow)}
                    className="px-3 py-2 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 size={14} />
                    Delete Row
                  </button>
                ) : (
                  <div />
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingRow(null)}
                    className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold cursor-pointer"
                  >
                    Save &amp; Sync Plan
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT PLAN HEADER DATES MODAL */}
      {showMetaModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSavePlanMeta}
            className="bg-white rounded-xl border border-slate-300 w-full max-w-md overflow-hidden"
          >
            <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
              <h3 className="text-sm font-extrabold">Update Planning Header &amp; Dates</h3>
              <button type="button" onClick={() => setShowMetaModal(false)} className="cursor-pointer">
                <X size={16} />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Plan Title</label>
                <input
                  value={metaDraft.planTitle}
                  onChange={(e) => setMetaDraft({ ...metaDraft, planTitle: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 font-bold"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">Plan Last Update</label>
                <input
                  value={metaDraft.planLastUpdate}
                  onChange={(e) => setMetaDraft({ ...metaDraft, planLastUpdate: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 font-semibold"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 mb-1">QC Pass Update</label>
                <input
                  value={metaDraft.qcPassUpdate}
                  onChange={(e) => setMetaDraft({ ...metaDraft, qcPassUpdate: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 font-semibold"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowMetaModal(false)}
                  className="px-3.5 py-2 rounded-lg bg-slate-100 text-slate-800 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-slate-900 text-white font-extrabold cursor-pointer"
                >
                  Save Header
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

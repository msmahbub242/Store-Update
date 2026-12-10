import React, { useEffect, useMemo, useState } from 'react';
import {
  FileSpreadsheet,
  FileText,
  Printer,
  Search,
  X,
  Factory,
  Layers,
  CheckCircle2,
  AlertCircle,
  Plus,
  RotateCcw,
  Warehouse,
} from 'lucide-react';
import { BrFabricUpdateRow } from './BrFabricUpdateView';
import {
  FabricDelivery,
  FabricReceiving,
  FabricRequirement,
  subscribeToFabricDeliveries,
  subscribeToFabricReceivings,
  subscribeToFabricRequirements,
} from '../firebase';
import {
  LineReportLineSummary,
  LineReportSlot,
  PoReportData,
  PoReportOrderRow,
  exportLineReportExcel,
  exportLineReportPdf,
  exportPoReportExcel,
  exportPoReportPdf,
} from '../utils/reportExport';
import {
  PlanningRow,
  SewingPlanDocument,
  buildLineWiseQueuesFromPlan,
} from '../utils/planningParser';

interface OrderReadiness {
  isReady: boolean;
  isReadyForSewing: boolean;
  isFullMaterialReady: boolean;
  fabricOk: boolean;
  sewingOk: boolean;
  finishingOk: boolean;
}

interface ReportGeneratorTabProps {
  allMasterOrders: any[];
  brFabricRows: BrFabricUpdateRow[];
  lineAllocations: Record<string, string[]>;
  lineNames: string[];
  getOrderFromKey: (orderKey: string) => any;
  checkOrderReadiness: (order: any) => OrderReadiness;
  sewingPlanDoc?: SewingPlanDocument | null;
  initialMode?: 'po' | 'line';
  initialPo?: string;
}

interface PoDirectoryEntry {
  po: string;
  buyers: string[];
  styles: string[];
  files: string[];
  totalDzn: number;
  assignedLines: string[];
  hasBrFabric: boolean;
  hasStoreData: boolean;
}

const parseNum = (val: unknown): number => {
  const n = parseFloat(String(val ?? '').replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : 0;
};

const fmtNum = (n: number, decimals = 2) =>
  (Number.isFinite(n) ? n : 0).toLocaleString(undefined, {
    minimumFractionDigits: 0,
    maximumFractionDigits: decimals,
  });

const fmtKg = (n: number) =>
  (Number.isFinite(n) ? n : 0).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const normalizePo = (po: unknown) => String(po ?? '').trim();

const LINE_COLOR_THEMES = [
  {
    bannerBg: 'bg-blue-800 text-white',
    badgeCell: 'bg-blue-100 text-blue-950',
    rowBg: 'bg-blue-50/45',
    rowAltBg: 'bg-blue-50/75',
    outerBorder: 'border-blue-400',
  },
  {
    bannerBg: 'bg-emerald-800 text-white',
    badgeCell: 'bg-emerald-100 text-emerald-950',
    rowBg: 'bg-emerald-50/45',
    rowAltBg: 'bg-emerald-50/75',
    outerBorder: 'border-emerald-400',
  },
  {
    bannerBg: 'bg-amber-700 text-white',
    badgeCell: 'bg-amber-100 text-amber-950',
    rowBg: 'bg-amber-50/45',
    rowAltBg: 'bg-amber-50/75',
    outerBorder: 'border-amber-400',
  },
  {
    bannerBg: 'bg-indigo-800 text-white',
    badgeCell: 'bg-indigo-100 text-indigo-950',
    rowBg: 'bg-indigo-50/45',
    rowAltBg: 'bg-indigo-50/75',
    outerBorder: 'border-indigo-400',
  },
  {
    bannerBg: 'bg-teal-800 text-white',
    badgeCell: 'bg-teal-100 text-teal-950',
    rowBg: 'bg-teal-50/45',
    rowAltBg: 'bg-teal-50/75',
    outerBorder: 'border-teal-400',
  },
  {
    bannerBg: 'bg-rose-800 text-white',
    badgeCell: 'bg-rose-100 text-rose-950',
    rowBg: 'bg-rose-50/45',
    rowAltBg: 'bg-rose-50/75',
    outerBorder: 'border-rose-400',
  },
  {
    bannerBg: 'bg-violet-800 text-white',
    badgeCell: 'bg-violet-100 text-violet-950',
    rowBg: 'bg-violet-50/45',
    rowAltBg: 'bg-violet-50/75',
    outerBorder: 'border-violet-400',
  },
  {
    bannerBg: 'bg-sky-800 text-white',
    badgeCell: 'bg-sky-100 text-sky-950',
    rowBg: 'bg-sky-50/45',
    rowAltBg: 'bg-sky-50/75',
    outerBorder: 'border-sky-400',
  },
];

const getLineColorTheme = (lineName: string, fallbackIdx = 0) => {
  const numMatch = lineName.match(/\d+/);
  const idx = numMatch ? Math.max(0, parseInt(numMatch[0], 10) - 1) : fallbackIdx;
  return LINE_COLOR_THEMES[idx % LINE_COLOR_THEMES.length];
};

export const ReportGeneratorTab: React.FC<ReportGeneratorTabProps> = ({
  allMasterOrders,
  brFabricRows,
  lineAllocations,
  lineNames,
  getOrderFromKey,
  checkOrderReadiness,
  sewingPlanDoc,
  initialMode = 'po',
  initialPo = '',
}) => {
  const [reportMode, setReportMode] = useState<'po' | 'line'>(initialMode);

  // PO-Wise state
  const [poInput, setPoInput] = useState(initialPo);
  const [buyerFilter, setBuyerFilter] = useState<string>('ALL');
  const [isMultiPoMode, setIsMultiPoMode] = useState<boolean>(false);
  const [calledPos, setCalledPos] = useState<string[]>(() =>
    initialPo.trim() ? [initialPo.trim()] : []
  );
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);

  // Line-Wise state
  const [lineScope, setLineScope] = useState<'active' | 'all' | 'custom'>('active');
  const [selectedLines, setSelectedLines] = useState<string[]>([]);
  const [lineSlotFilter, setLineSlotFilter] = useState<'all' | 'running' | 'ready' | 'pending'>('all');

  // Export feedback state
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [isExportingExcel, setIsExportingExcel] = useState(false);

  // Live Fabric Store Firestore data so PO & Line reports include Rack & Delivery numbers
  const [fabricRequirements, setFabricRequirements] = useState<FabricRequirement[]>([]);
  const [fabricReceivings, setFabricReceivings] = useState<FabricReceiving[]>([]);
  const [fabricDeliveries, setFabricDeliveries] = useState<FabricDelivery[]>([]);

  useEffect(() => {
    setReportMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    if (initialPo && initialPo.trim()) {
      setPoInput(initialPo.trim());
      setCalledPos([initialPo.trim()]);
    }
  }, [initialPo]);

  useEffect(() => {
    const unsubReq = subscribeToFabricRequirements(setFabricRequirements, () => {});
    const unsubRec = subscribeToFabricReceivings(setFabricReceivings, () => {});
    const unsubDel = subscribeToFabricDeliveries(setFabricDeliveries, () => {});
    return () => {
      unsubReq();
      unsubRec();
      unsubDel();
    };
  }, []);

  const planningQueues = useMemo(() => {
    if (!sewingPlanDoc || !Array.isArray(sewingPlanDoc.rows) || sewingPlanDoc.rows.length === 0) {
      return null;
    }
    return buildLineWiseQueuesFromPlan(sewingPlanDoc, lineNames.length || 15);
  }, [sewingPlanDoc, lineNames.length]);

  // Build map: PO (uppercased) -> Assigned lines & slot labels
  const poToLinesMap = useMemo(() => {
    const map = new Map<string, string[]>();
    lineNames.forEach((lineName) => {
      if (planningQueues) {
        const items = planningQueues[lineName] || [];
        items.forEach((item) => {
          const po = normalizePo(item.planRow.poNo).toUpperCase();
          if (!po || po === '-' || po === 'TBA') return;
          const label = `${lineName} (#${item.serialNo} ${item.isRunning ? 'Running' : item.statusLabel})`;
          const existing = map.get(po) || [];
          if (!existing.includes(label)) {
            existing.push(label);
            map.set(po, existing);
          }
        });
        return;
      }
      const keys = lineAllocations[lineName] || [];
      keys.forEach((k, idx) => {
        const order = getOrderFromKey(k);
        const po = normalizePo(order?.['PO']).toUpperCase();
        if (!po || po === '-') return;
        const label = `${lineName} (#${idx + 1}${idx === 0 ? ' Running' : ''})`;
        const existing = map.get(po) || [];
        if (!existing.includes(label)) {
          existing.push(label);
          map.set(po, existing);
        }
      });
    });
    return map;
  }, [lineNames, lineAllocations, getOrderFromKey, planningQueues]);

  // Build unified directory of all POs across Buyer Sheets, BR Fabric Update, and Fabric Store
  const poDirectory = useMemo(() => {
    const map = new Map<string, PoDirectoryEntry>();

    const ensureEntry = (rawPo: string): PoDirectoryEntry | null => {
      const clean = normalizePo(rawPo);
      if (!clean || clean === '-' || clean.toUpperCase() === 'PO') return null;
      const key = clean.toUpperCase();
      let entry = map.get(key);
      if (!entry) {
        entry = {
          po: clean,
          buyers: [],
          styles: [],
          files: [],
          totalDzn: 0,
          assignedLines: poToLinesMap.get(key) || [],
          hasBrFabric: false,
          hasStoreData: false,
        };
        map.set(key, entry);
      }
      return entry;
    };

    allMasterOrders.forEach((order) => {
      const entry = ensureEntry(order?.['PO']);
      if (!entry) return;
      const buyer = String(order._tabSource || '').trim();
      const style = String(order['STYLE'] || '').trim();
      const fileNo = String(order['File No'] || '').trim();
      if (buyer && !entry.buyers.includes(buyer)) entry.buyers.push(buyer);
      if (style && style !== '-' && !entry.styles.includes(style)) entry.styles.push(style);
      if (fileNo && fileNo !== '-' && !entry.files.includes(fileNo)) entry.files.push(fileNo);
      entry.totalDzn += parseNum(order['DZN']);
    });

    brFabricRows.forEach((row) => {
      const entry = ensureEntry(row.PO);
      if (!entry) return;
      entry.hasBrFabric = true;
      if (!entry.buyers.includes('BR FABRIC UPDATE')) {
        entry.buyers.push('BR FABRIC UPDATE');
      }
      if (row.STYLE && row.STYLE !== '-' && !entry.styles.includes(row.STYLE)) {
        entry.styles.push(row.STYLE);
      }
      if (row['File No'] && row['File No'] !== '-' && !entry.files.includes(row['File No'])) {
        entry.files.push(row['File No']);
      }
    });

    [...fabricRequirements, ...fabricReceivings, ...fabricDeliveries].forEach((item) => {
      const entry = ensureEntry(item.po);
      if (!entry) return;
      entry.hasStoreData = true;
      if (item.buyer && !entry.buyers.includes(item.buyer)) entry.buyers.push(item.buyer);
      if (item.style && !entry.styles.includes(item.style)) entry.styles.push(item.style);
    });

    const list = Array.from(map.values());
    list.sort((a, b) => {
      // Prioritize line-allocated POs, then BR fabric POs, then alphabetical
      const aLine = a.assignedLines.length > 0 ? 1 : 0;
      const bLine = b.assignedLines.length > 0 ? 1 : 0;
      if (aLine !== bLine) return bLine - aLine;
      const aBr = a.hasBrFabric ? 1 : 0;
      const bBr = b.hasBrFabric ? 1 : 0;
      if (aBr !== bBr) return bBr - aBr;
      return a.po.localeCompare(b.po);
    });
    return list;
  }, [allMasterOrders, brFabricRows, fabricRequirements, fabricReceivings, fabricDeliveries, poToLinesMap]);

  const buyerFilterOptions = useMemo(() => {
    const set = new Set<string>();
    poDirectory.forEach((e) => e.buyers.forEach((b) => set.add(b)));
    return Array.from(set).sort();
  }, [poDirectory]);

  const filteredDirectory = useMemo(() => {
    const q = poInput.trim().toLowerCase();
    return poDirectory.filter((entry) => {
      if (buyerFilter !== 'ALL' && !entry.buyers.includes(buyerFilter)) return false;
      if (!q) return true;
      return (
        entry.po.toLowerCase().includes(q) ||
        entry.styles.some((s) => s.toLowerCase().includes(q)) ||
        entry.files.some((f) => f.toLowerCase().includes(q)) ||
        entry.buyers.some((b) => b.toLowerCase().includes(q))
      );
    });
  }, [poDirectory, buyerFilter, poInput]);

  // Auto-select first allocated or available PO on initial load if nothing called yet
  useEffect(() => {
    if (calledPos.length === 0 && poDirectory.length > 0 && !initialPo) {
      setCalledPos([poDirectory[0].po]);
    }
  }, [poDirectory, calledPos.length, initialPo]);

  const handleCallPo = (rawPo: string) => {
    const trimmed = rawPo.trim();
    if (!trimmed) return;

    // Try exact match in directory first, otherwise allow partial single-match auto-resolve
    const upper = trimmed.toUpperCase();
    const exact = poDirectory.find((e) => e.po.toUpperCase() === upper);
    const resolvedPo = exact
      ? exact.po
      : filteredDirectory.length === 1
        ? filteredDirectory[0].po
        : trimmed;

    if (isMultiPoMode) {
      setCalledPos((prev) =>
        prev.some((p) => p.toUpperCase() === resolvedPo.toUpperCase())
          ? prev
          : [...prev, resolvedPo]
      );
      setPoInput('');
    } else {
      setCalledPos([resolvedPo]);
      setPoInput(resolvedPo);
    }
    setIsDropdownOpen(false);
  };

  const removeCalledPo = (poToRemove: string) => {
    setCalledPos((prev) => prev.filter((p) => p.toUpperCase() !== poToRemove.toUpperCase()));
  };

  // Compile PO-Wise Report Data
  const poReportData = useMemo<PoReportData | null>(() => {
    if (calledPos.length === 0) return null;
    const targetUpperSet = new Set(calledPos.map((p) => p.trim().toUpperCase()));

    const matchingOrders = allMasterOrders.filter((o) =>
      targetUpperSet.has(normalizePo(o?.['PO']).toUpperCase())
    );

    const orderRows: PoReportOrderRow[] = matchingOrders.map((o) => {
      const po = normalizePo(o?.['PO']);
      const readiness = checkOrderReadiness(o);
      const dznNum = parseNum(o['DZN']);
      return {
        buyer: String(o._tabSource || '-'),
        fileNo: String(o['File No'] || '-'),
        po: po || '-',
        style: String(o['STYLE'] || '-'),
        item: String(o['ITEM'] || '-'),
        dznStr: String(o['DZN'] || '-'),
        dznNum,
        pcsNum: Math.round(dznNum * 12),
        shipDate: String(o['SHIP DATE'] || '-'),
        fabricUpdate: String(o['Fabric Update'] || 'Pending'),
        sewingUpdate: String(o['Sewing Acc. Update'] || 'Pending'),
        finishingUpdate: String(o['Finishing Acc. Update'] || 'Pending'),
        remarks: String(o['Remarks'] || o['REMARKS'] || ''),
        fabricOk: readiness.fabricOk,
        sewingOk: readiness.sewingOk,
        finishingOk: readiness.finishingOk,
        isReady: readiness.isReady,
        assignedLines: poToLinesMap.get(po.toUpperCase()) || [],
      };
    });

    const matchedBrRows = brFabricRows.filter((r) =>
      targetUpperSet.has(normalizePo(r.PO).toUpperCase())
    );

    const matchedReqs = fabricRequirements.filter((r) =>
      targetUpperSet.has(normalizePo(r.po).toUpperCase())
    );
    const matchedRecs = fabricReceivings.filter((r) =>
      targetUpperSet.has(normalizePo(r.po).toUpperCase())
    );
    const matchedDels = fabricDeliveries.filter((d) =>
      targetUpperSet.has(normalizePo(d.po).toUpperCase())
    );

    const storeRequiredKg = matchedReqs.reduce((s, r) => s + (r.requiredQtyKg || 0), 0);
    const storeReceivedKg = matchedRecs.reduce((s, r) => s + (r.weightKg || 0), 0);
    const storeDeliveredKg = matchedDels.reduce((s, d) => s + (d.weightKg || 0), 0);
    const storeInHandKg = Math.max(0, storeReceivedKg - storeDeliveredKg);
    const activeRacks = Array.from(
      new Set(matchedRecs.map((r) => r.rackCode).filter(Boolean))
    ).sort();

    const totalDzn = orderRows.reduce((s, r) => s + r.dznNum, 0);
    const readyCount = orderRows.filter((r) => r.isReady).length;

    return {
      calledPos,
      generatedAt: new Date(),
      orderRows,
      brFabricRows: matchedBrRows,
      requirements: matchedReqs,
      receivings: matchedRecs,
      deliveries: matchedDels,
      summary: {
        totalOrderRows: orderRows.length,
        totalDzn,
        totalPcs: Math.round(totalDzn * 12),
        readyCount,
        pendingCount: orderRows.length - readyCount,
        storeRequiredKg,
        storeReceivedKg,
        storeDeliveredKg,
        storeInHandKg,
        activeRacks,
      },
    };
  }, [
    calledPos,
    allMasterOrders,
    brFabricRows,
    fabricRequirements,
    fabricReceivings,
    fabricDeliveries,
    checkOrderReadiness,
    poToLinesMap,
  ]);

  // Helper map: PO -> Store Kg summary for Line-Wise report
  const storeKgByPo = useMemo(() => {
    const map = new Map<
      string,
      { req: number; rec: number; del: number }
    >();
    const touch = (po: string) => {
      const k = po.trim().toUpperCase();
      let obj = map.get(k);
      if (!obj) {
        obj = { req: 0, rec: 0, del: 0 };
        map.set(k, obj);
      }
      return obj;
    };
    fabricRequirements.forEach((r) => {
      if (r.po) touch(r.po).req += r.requiredQtyKg || 0;
    });
    fabricReceivings.forEach((r) => {
      if (r.po) touch(r.po).rec += r.weightKg || 0;
    });
    fabricDeliveries.forEach((d) => {
      if (d.po) touch(d.po).del += d.weightKg || 0;
    });
    return map;
  }, [fabricRequirements, fabricReceivings, fabricDeliveries]);

  const findOrderForPlanningRow = useMemo(() => {
    const norm = (val: unknown) =>
      String(val ?? '')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');
    const byPoStyle = new Map<string, any>();
    const byPo = new Map<string, any>();
    const byFileStyle = new Map<string, any>();

    allMasterOrders.forEach((order) => {
      const poN = norm(order['PO']);
      const stN = norm(order['STYLE']);
      const fnN = norm(order['File No']);
      if (poN && poN !== 'tba') {
        if (stN && !byPoStyle.has(`${poN}___${stN}`)) byPoStyle.set(`${poN}___${stN}`, order);
        if (!byPo.has(poN)) byPo.set(poN, order);
      }
      if (fnN && stN && !byFileStyle.has(`${fnN}___${stN}`)) byFileStyle.set(`${fnN}___${stN}`, order);
    });

    return (row: PlanningRow) => {
      const poN = norm(row.poNo);
      const stN = norm(row.style);
      const fnN = norm(row.fileNo);
      if (poN && poN !== 'tba') {
        if (stN && byPoStyle.has(`${poN}___${stN}`)) return byPoStyle.get(`${poN}___${stN}`);
        if (byPo.has(poN)) return byPo.get(poN);
      }
      if (fnN && stN && byFileStyle.has(`${fnN}___${stN}`)) {
        return byFileStyle.get(`${fnN}___${stN}`);
      }
      return null;
    };
  }, [allMasterOrders]);

  // Compile Line-Wise Report Data (Driven by Sewing Planning serial when available)
  const lineReportSummaries = useMemo<LineReportLineSummary[]>(() => {
    const targetLines = lineNames.filter((lineName) => {
      const count = planningQueues
        ? (planningQueues[lineName] || []).length
        : (lineAllocations[lineName] || []).length;
      if (lineScope === 'active') return count > 0;
      if (lineScope === 'custom') return selectedLines.includes(lineName);
      return true;
    });

    return targetLines.map((lineName) => {
      let allSlots: LineReportSlot[] = [];

      if (planningQueues) {
        const items = planningQueues[lineName] || [];
        allSlots = items.map((item): LineReportSlot => {
          const r = item.planRow;
          const order = findOrderForPlanningRow(r);
          const readiness = checkOrderReadiness(order);
          const po = normalizePo(r.poNo) || '-';
          const store = storeKgByPo.get(po.toUpperCase()) || { req: 0, rec: 0, del: 0 };
          return {
            lineName,
            slotNo: item.serialNo,
            isRunning: item.isRunning,
            statusLabel: item.statusLabel,
            buyer: r.buyer || String(order?._tabSource || '-'),
            po,
            fileNo: r.fileNo || String(order?.['File No'] || '-'),
            style: r.style || String(order?.['STYLE'] || '-'),
            item: r.item || String(order?.['ITEM'] || '-'),
            dznStr: String(r.qtyDz || order?.['DZN'] || '-'),
            dznNum: r.qtyDz || parseNum(order?.['DZN']),
            planQtyPcs: r.qtyPcs,
            sewingQty: r.sewing,
            balanceQty: r.bls,
            inputDate: r.inputDate || String(order?.['INPUT DATE'] || order?.['Input Date'] || '-'),
            shipDate: r.shipDate || String(order?.['SHIP DATE'] || '-'),
            fabricUpdate: order ? String(order['Fabric Update'] || 'Pending') : 'Buyer Sheet Pending',
            sewingUpdate: order ? String(order['Sewing Acc. Update'] || 'Pending') : 'Buyer Sheet Pending',
            finishingUpdate: order ? String(order['Finishing Acc. Update'] || 'Pending') : 'Buyer Sheet Pending',
            remarks: r.remarks || item.statusLabel,
            fabricOk: readiness.fabricOk,
            sewingOk: readiness.sewingOk,
            finishingOk: readiness.finishingOk,
            isReady: readiness.isReady,
            storeRequiredKg: store.req,
            storeReceivedKg: store.rec,
            storeDeliveredKg: store.del,
            storeInHandKg: Math.max(0, store.rec - store.del),
          };
        });
      } else {
        const keys = lineAllocations[lineName] || [];
        allSlots = keys
          .map((k, idx): LineReportSlot | null => {
            const order = getOrderFromKey(k);
            if (!order) return null;
            const readiness = checkOrderReadiness(order);
            const po = normalizePo(order['PO']) || '-';
            const store = storeKgByPo.get(po.toUpperCase()) || { req: 0, rec: 0, del: 0 };
            const dznNum = parseNum(order['DZN']);
            return {
              lineName,
              slotNo: idx + 1,
              isRunning: idx === 0,
              statusLabel: idx === 0 ? 'Sewing Running' : 'Queued',
              buyer: String(order._tabSource || '-'),
              po,
              fileNo: String(order['File No'] || '-'),
              style: String(order['STYLE'] || '-'),
              item: String(order['ITEM'] || '-'),
              dznStr: String(order['DZN'] || '-'),
              dznNum,
              planQtyPcs: Math.round(dznNum * 12),
              sewingQty: 0,
              balanceQty: Math.round(dznNum * 12),
              inputDate: String(order['INPUT DATE'] || order['Input Date'] || '-'),
              shipDate: String(order['SHIP DATE'] || '-'),
              fabricUpdate: String(order['Fabric Update'] || 'Pending'),
              sewingUpdate: String(order['Sewing Acc. Update'] || 'Pending'),
              finishingUpdate: String(order['Finishing Acc. Update'] || 'Pending'),
              remarks: String(order['Remarks'] || order['REMARKS'] || ''),
              fabricOk: readiness.fabricOk,
              sewingOk: readiness.sewingOk,
              finishingOk: readiness.finishingOk,
              isReady: readiness.isReady,
              storeRequiredKg: store.req,
              storeReceivedKg: store.rec,
              storeDeliveredKg: store.del,
              storeInHandKg: Math.max(0, store.rec - store.del),
            };
          })
          .filter((s): s is LineReportSlot => Boolean(s));
      }

      const filteredSlots = allSlots.filter((s) => {
        if (lineSlotFilter === 'running') return s.isRunning;
        if (lineSlotFilter === 'ready') return s.isReady;
        if (lineSlotFilter === 'pending') return !s.isReady;
        return true;
      });

      const readyCount = filteredSlots.filter((s) => s.isReady).length;
      const totalDzn = filteredSlots.reduce((sum, s) => sum + s.dznNum, 0);
      const totalPlanPcs = filteredSlots.reduce((sum, s) => sum + s.planQtyPcs, 0);
      const totalSewingQty = filteredSlots.reduce((sum, s) => sum + s.sewingQty, 0);
      const totalBalanceQty = filteredSlots.reduce((sum, s) => sum + s.balanceQty, 0);
      const runningSlot = allSlots[0];

      return {
        lineName,
        allocatedCount: allSlots.length,
        readyCount,
        pendingCount: filteredSlots.length - readyCount,
        readinessPct:
          filteredSlots.length > 0 ? Math.round((readyCount / filteredSlots.length) * 100) : 0,
        totalDzn,
        totalPlanPcs,
        totalSewingQty,
        totalBalanceQty,
        runningPo: runningSlot?.po || '-',
        runningStyle: runningSlot?.style || '-',
        runningBuyer: runningSlot?.buyer || '-',
        slots: filteredSlots,
      };
    });
  }, [
    lineNames,
    lineAllocations,
    planningQueues,
    findOrderForPlanningRow,
    lineScope,
    selectedLines,
    lineSlotFilter,
    getOrderFromKey,
    checkOrderReadiness,
    storeKgByPo,
  ]);

  const lineOverallTotals = useMemo(() => {
    const linesCount = lineReportSummaries.length;
    const allocatedPos = lineReportSummaries.reduce((s, l) => s + l.slots.length, 0);
    const readyPos = lineReportSummaries.reduce((s, l) => s + l.readyCount, 0);
    const totalDzn = lineReportSummaries.reduce((s, l) => s + l.totalDzn, 0);
    const totalSewingQty = lineReportSummaries.reduce((s, l) => s + l.totalSewingQty, 0);
    const totalBalanceQty = lineReportSummaries.reduce((s, l) => s + l.totalBalanceQty, 0);
    const readinessPct = allocatedPos > 0 ? Math.round((readyPos / allocatedPos) * 100) : 0;
    return {
      linesCount,
      allocatedPos,
      readyPos,
      pendingPos: allocatedPos - readyPos,
      totalDzn,
      totalSewingQty,
      totalBalanceQty,
      readinessPct,
    };
  }, [lineReportSummaries]);

  const lineScopeLabel = useMemo(() => {
    if (lineScope === 'active') return 'Active Lines';
    if (lineScope === 'all') return 'All 15 Lines';
    return selectedLines.length > 0 ? selectedLines.join(', ') : 'Selected Lines';
  }, [lineScope, selectedLines]);

  const showTemporaryNotice = (msg: string) => {
    setExportNotice(msg);
    setTimeout(() => setExportNotice(null), 3200);
  };

  const handleExportExcel = async () => {
    if (isExportingExcel) return;
    if (reportMode === 'po') {
      if (!poReportData || (poReportData.orderRows.length === 0 && poReportData.brFabricRows.length === 0 && poReportData.receivings.length === 0)) {
        return;
      }
      setIsExportingExcel(true);
      try {
        await exportPoReportExcel(poReportData);
        showTemporaryNotice('Formatted Excel (.xlsx) PO report downloaded.');
      } catch (err) {
        console.error('PO Excel export error:', err);
        showTemporaryNotice('Excel export failed. Please try again.');
      } finally {
        setIsExportingExcel(false);
      }
    } else {
      if (lineReportSummaries.length === 0) return;
      setIsExportingExcel(true);
      try {
        await exportLineReportExcel(lineReportSummaries, lineScopeLabel, new Date());
        showTemporaryNotice('Formatted Excel (.xlsx) Line-Wise report downloaded.');
      } catch (err) {
        console.error('Line Excel export error:', err);
        showTemporaryNotice('Excel export failed. Please try again.');
      } finally {
        setIsExportingExcel(false);
      }
    }
  };

  const handleExportPdf = () => {
    if (reportMode === 'po') {
      if (!poReportData || (poReportData.orderRows.length === 0 && poReportData.brFabricRows.length === 0 && poReportData.receivings.length === 0)) {
        return;
      }
      exportPoReportPdf(poReportData);
      showTemporaryNotice('PDF (.pdf) PO report downloaded.');
    } else {
      if (lineReportSummaries.length === 0) return;
      exportLineReportPdf(lineReportSummaries, lineScopeLabel, new Date());
      showTemporaryNotice('PDF (.pdf) Line-Wise report downloaded.');
    }
  };

  const hasPoContent =
    !!poReportData &&
    (poReportData.orderRows.length > 0 ||
      poReportData.brFabricRows.length > 0 ||
      poReportData.requirements.length > 0 ||
      poReportData.receivings.length > 0);

  const canExport =
    reportMode === 'po' ? hasPoContent : lineReportSummaries.length > 0;

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Top Report Workspace Controls */}
      <div className="bg-white rounded-xl border border-slate-300 p-3.5 sm:p-5 space-y-4 no-print">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Mode Switcher: PO-Wise vs Line-Wise */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
            <div className="grid grid-cols-2 sm:flex items-center bg-slate-100 p-1 rounded-lg border border-slate-300">
              <button
                type="button"
                onClick={() => setReportMode('po')}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-md text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 ${
                  reportMode === 'po'
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                <Layers size={15} className="shrink-0" />
                <span>PO-Wise Report</span>
              </button>
              <button
                type="button"
                onClick={() => setReportMode('line')}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-md text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 ${
                  reportMode === 'line'
                    ? 'bg-amber-600 text-white'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                <Factory size={15} className="shrink-0" />
                <span>Line-Wise Report</span>
              </button>
            </div>
            <p className="text-xs text-slate-600 font-medium">
              {reportMode === 'po'
                ? 'Call any PO No to compile Buyer Sheet, Line Queue, BR Fabric & Store Rack Stock.'
                : 'Generate Line 01–15 readiness & running PO summary for floor meetings.'}
            </p>
          </div>

          {/* Export Actions */}
          <div className="grid grid-cols-3 sm:flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={!canExport || isExportingExcel}
              className="min-h-[40px] px-3 sm:px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet size={15} className="shrink-0" />
              <span>{isExportingExcel ? 'Formatting...' : 'Excel (.xlsx)'}</span>
            </button>
            <button
              type="button"
              onClick={handleExportPdf}
              disabled={!canExport}
              className="min-h-[40px] px-3 sm:px-4 py-2 rounded-lg bg-rose-700 hover:bg-rose-800 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0"
            >
              <FileText size={15} className="shrink-0" />
              <span>PDF (.pdf)</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              disabled={!canExport}
              className="min-h-[40px] px-3 sm:px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-800 border border-slate-300 text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0"
            >
              <Printer size={15} className="shrink-0" />
              <span>Print</span>
            </button>
          </div>
        </div>

        {exportNotice && (
          <div className="px-3.5 py-2 rounded-lg bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs font-bold flex items-center gap-2">
            <CheckCircle2 size={15} className="text-emerald-700 shrink-0" />
            <span>{exportNotice}</span>
          </div>
        )}

        {/* PO-Wise Call Bar */}
        {reportMode === 'po' ? (
          <div className="pt-3 border-t border-slate-200 space-y-3">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-start">
              {/* PO No Input + Autocomplete */}
              <div className="lg:col-span-7 relative">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleCallPo(poInput);
                  }}
                  className="flex items-stretch gap-2"
                >
                  <div className="relative flex-1">
                    <Search
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                      size={16}
                    />
                    <input
                      type="text"
                      value={poInput}
                      onFocus={() => setIsDropdownOpen(true)}
                      onChange={(e) => {
                        setPoInput(e.target.value);
                        setIsDropdownOpen(true);
                      }}
                      placeholder="Call by PO No (e.g. 4500042685) or search Style / File No..."
                      className="w-full min-h-[42px] pl-9 pr-8 py-2 bg-slate-50 focus:bg-white border border-slate-300 rounded-lg text-sm font-semibold text-slate-900 focus:ring-2 focus:ring-blue-600 focus:border-blue-600 outline-none"
                    />
                    {poInput && (
                      <button
                        type="button"
                        onClick={() => {
                          setPoInput('');
                          setIsDropdownOpen(true);
                        }}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-800 p-1 cursor-pointer"
                        title="Clear PO input"
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>
                  <button
                    type="submit"
                    className="min-h-[42px] px-4 py-2 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {isMultiPoMode ? <Plus size={15} /> : <Search size={15} />}
                    <span>{isMultiPoMode ? 'Add PO' : 'Call PO'}</span>
                  </button>
                </form>

                {/* Autocomplete PO Dropdown */}
                {isDropdownOpen && filteredDirectory.length > 0 && (
                  <div className="absolute z-30 left-0 right-0 mt-1.5 bg-white border border-slate-300 rounded-xl shadow-lg max-h-72 overflow-y-auto divide-y divide-slate-200">
                    <div className="px-3 py-2 bg-slate-50 flex items-center justify-between text-[11px] font-bold text-slate-600 sticky top-0 border-b border-slate-200">
                      <span>Matching PO Numbers ({filteredDirectory.length})</span>
                      <button
                        type="button"
                        onClick={() => setIsDropdownOpen(false)}
                        className="text-slate-500 hover:text-slate-900 px-1.5 py-0.5 cursor-pointer"
                      >
                        Close
                      </button>
                    </div>
                    {filteredDirectory.slice(0, 40).map((entry) => (
                      <button
                        key={entry.po}
                        type="button"
                        onClick={() => handleCallPo(entry.po)}
                        className="w-full px-3.5 py-2.5 text-left hover:bg-blue-50/70 transition flex items-center justify-between gap-3 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono font-extrabold text-sm text-slate-950">
                              PO {entry.po}
                            </span>
                            <span className="text-xs font-semibold text-blue-800">
                              {entry.buyers.join(' · ')}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 truncate mt-0.5">
                            {entry.styles.length > 0 ? `Style: ${entry.styles.join(', ')}` : 'Style -'}
                            {entry.files.length > 0 ? ` · File: ${entry.files.join(', ')}` : ''}
                            {entry.assignedLines.length > 0
                              ? ` · ${entry.assignedLines[0]}`
                              : ''}
                          </p>
                        </div>
                        <div className="text-right shrink-0 text-xs font-mono font-bold text-slate-700">
                          {entry.totalDzn > 0 ? `${fmtNum(entry.totalDzn)} DZN` : ''}
                          {entry.hasBrFabric && (
                            <span className="block text-[11px] font-sans font-semibold text-indigo-700">
                              + BR Fabric
                            </span>
                          )}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Buyer Filter + Multi-PO Toggle */}
              <div className="lg:col-span-5 grid grid-cols-2 gap-2">
                <select
                  value={buyerFilter}
                  onChange={(e) => setBuyerFilter(e.target.value)}
                  className="min-h-[42px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="ALL">All Buyers ({poDirectory.length} POs)</option>
                  {buyerFilterOptions.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => setIsMultiPoMode((v) => !v)}
                  className={`min-h-[42px] px-3 py-2 rounded-lg text-xs font-bold border transition cursor-pointer whitespace-nowrap ${
                    isMultiPoMode
                      ? 'bg-indigo-700 text-white border-indigo-800'
                      : 'bg-slate-50 text-slate-800 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  {isMultiPoMode ? 'Multi-PO Batch: ON' : 'Single PO Mode'}
                </button>
              </div>
            </div>

            {/* Active Called PO(s) & Quick Picks */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-bold text-slate-600 mr-1">Active PO(s):</span>
                {calledPos.length === 0 ? (
                  <span className="text-slate-500">None selected</span>
                ) : (
                  calledPos.map((po) => (
                    <span
                      key={po}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-900 text-white font-mono font-bold text-xs"
                    >
                      <span>{po}</span>
                      <button
                        type="button"
                        onClick={() => removeCalledPo(po)}
                        className="text-slate-300 hover:text-white cursor-pointer"
                        title="Remove PO"
                      >
                        <X size={12} />
                      </button>
                    </span>
                  ))
                )}
                {calledPos.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setCalledPos([])}
                    className="inline-flex items-center gap-1 px-2 py-1 text-rose-700 hover:text-rose-900 font-bold cursor-pointer"
                  >
                    <RotateCcw size={12} />
                    <span>Clear</span>
                  </button>
                )}
              </div>

              {/* Quick Selectors for Recent/Running POs */}
              <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none max-w-full pb-0.5">
                <span className="text-slate-500 font-semibold whitespace-nowrap shrink-0">
                  Quick PO:
                </span>
                {filteredDirectory.slice(0, 8).map((entry) => {
                  const isSelected = calledPos.some(
                    (p) => p.toUpperCase() === entry.po.toUpperCase()
                  );
                  return (
                    <button
                      key={`quick-${entry.po}`}
                      type="button"
                      onClick={() => handleCallPo(entry.po)}
                      className={`px-2.5 py-1 rounded-md font-mono text-xs font-bold border transition cursor-pointer whitespace-nowrap shrink-0 ${
                        isSelected
                          ? 'bg-blue-700 text-white border-blue-800'
                          : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {entry.po}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          /* Line-Wise Report Filters */
          <div className="pt-3 border-t border-slate-200 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-bold text-slate-600 mr-1">Line Scope:</span>
                <button
                  type="button"
                  onClick={() => setLineScope('active')}
                  className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-bold border transition cursor-pointer whitespace-nowrap ${
                    lineScope === 'active'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  Active Lines Only
                </button>
                <button
                  type="button"
                  onClick={() => setLineScope('all')}
                  className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-bold border transition cursor-pointer whitespace-nowrap ${
                    lineScope === 'all'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  All 15 Lines
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLineScope('custom');
                    if (selectedLines.length === 0) setSelectedLines(['Line 01']);
                  }}
                  className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-bold border transition cursor-pointer whitespace-nowrap ${
                    lineScope === 'custom'
                      ? 'bg-amber-600 text-white border-amber-700'
                      : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  Select Specific Line(s)
                </button>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none">
                <span className="text-xs font-bold text-slate-600 whitespace-nowrap shrink-0">
                  Slot Filter:
                </span>
                {(
                  [
                    ['all', 'All Slots'],
                    ['running', 'Running (#1)'],
                    ['ready', 'Ready Only'],
                    ['pending', 'Pending Only'],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setLineSlotFilter(val)}
                    className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-bold border transition cursor-pointer whitespace-nowrap shrink-0 ${
                      lineSlotFilter === val
                        ? 'bg-blue-700 text-white border-blue-800'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {lineScope === 'custom' && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                {lineNames.map((lineName) => {
                  const active = selectedLines.includes(lineName);
                  const count = planningQueues
                    ? (planningQueues[lineName] || []).length
                    : (lineAllocations[lineName] || []).length;
                  return (
                    <button
                      key={lineName}
                      type="button"
                      onClick={() =>
                        setSelectedLines((prev) =>
                          prev.includes(lineName)
                            ? prev.filter((l) => l !== lineName)
                            : [...prev, lineName]
                        )
                      }
                      className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs font-bold border transition cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-amber-600 text-white border-amber-700'
                          : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      {lineName} ({count})
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* ===================================================================== */}
      {/* PRINTABLE / EXPORTABLE REPORT PREVIEW CANVAS */}
      {/* ===================================================================== */}
      <div id="report-print-area" className="space-y-4">
        {reportMode === 'po' ? (
          !poReportData || !hasPoContent ? (
            <div className="bg-white rounded-xl border border-slate-300 py-14 px-4 text-center space-y-2">
              <p className="text-base font-extrabold text-slate-900">
                {calledPos.length === 0
                  ? 'Enter or pick a PO Number above to generate your report.'
                  : `No records matched PO "${calledPos.join(', ')}".`}
              </p>
              <p className="text-xs text-slate-500">
                Check the PO number spelling or pick one from the Quick PO list above.
              </p>
            </div>
          ) : (
            <>
              {/* Report Header Banner */}
              <div className="bg-slate-900 text-white rounded-xl border border-slate-800 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-amber-300">
                    Felix Fashions Ltd (Four H Group) · Store Department
                  </p>
                  <h2 className="text-lg sm:text-xl font-extrabold tracking-tight mt-0.5">
                    PO-Wise Material &amp; Production Report:{' '}
                    <span className="font-mono text-emerald-300">
                      {poReportData.calledPos.join(', ')}
                    </span>
                  </h2>
                </div>
                <div className="text-xs text-slate-300 font-mono tabular-nums sm:text-right">
                  <div>Generated: {poReportData.generatedAt.toLocaleString()}</div>
                  <div>
                    Orders: {poReportData.summary.totalOrderRows} · BR Rows:{' '}
                    {poReportData.brFabricRows.length} · Store Lots:{' '}
                    {poReportData.receivings.length}
                  </div>
                </div>
              </div>

              {/* 4-Column KPI Summary */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="bg-white p-4 rounded-xl border border-slate-300">
                  <span className="text-xs font-bold text-slate-500 block">Order Lines &amp; Qty</span>
                  <span className="text-xl sm:text-2xl font-extrabold font-mono tabular-nums text-slate-900 mt-1 block">
                    {fmtNum(poReportData.summary.totalDzn)} <span className="text-xs font-sans text-slate-500">DZN</span>
                  </span>
                  <span className="text-xs text-slate-600 font-mono tabular-nums">
                    {fmtNum(poReportData.summary.totalPcs, 0)} PCS · {poReportData.summary.totalOrderRows} row(s)
                  </span>
                </div>

                <div className="bg-white p-4 rounded-xl border border-slate-300">
                  <span className="text-xs font-bold text-slate-500 block">Sewing Readiness</span>
                  <span className="text-xl sm:text-2xl font-extrabold font-mono tabular-nums text-emerald-700 mt-1 block">
                    {poReportData.summary.readyCount} / {poReportData.summary.totalOrderRows} Ready
                  </span>
                  <span className="text-xs text-slate-600">
                    {poReportData.summary.pendingCount} pending material(s)
                  </span>
                </div>

                <div className="bg-white p-4 rounded-xl border border-slate-300">
                  <span className="text-xs font-bold text-slate-500 block">Store Rack Received / Del</span>
                  <span className="text-xl sm:text-2xl font-extrabold font-mono tabular-nums text-blue-900 mt-1 block">
                    {fmtKg(poReportData.summary.storeReceivedKg)} <span className="text-xs font-sans text-slate-500">kg</span>
                  </span>
                  <span className="text-xs text-slate-600 font-mono tabular-nums">
                    Delivered: {fmtKg(poReportData.summary.storeDeliveredKg)} kg
                  </span>
                </div>

                <div className="bg-white p-4 rounded-xl border border-slate-300">
                  <span className="text-xs font-bold text-slate-500 block">Store In-Hand &amp; Racks</span>
                  <span className="text-xl sm:text-2xl font-extrabold font-mono tabular-nums text-indigo-900 mt-1 block">
                    {fmtKg(poReportData.summary.storeInHandKg)} <span className="text-xs font-sans text-slate-500">kg</span>
                  </span>
                  <span className="text-xs text-slate-600 truncate block">
                    Racks:{' '}
                    {poReportData.summary.activeRacks.length > 0
                      ? poReportData.summary.activeRacks.join(', ')
                      : 'None recorded'}
                  </span>
                </div>
              </div>

              {/* Section 1: Buyer Sheet Order Details */}
              {poReportData.orderRows.length > 0 && (
                <section className="bg-white rounded-xl border border-slate-300 overflow-hidden">
                  <div className="px-4 py-3 bg-slate-50 border-b border-slate-300 flex items-center justify-between gap-2">
                    <h3 className="text-sm font-extrabold text-slate-900">
                      1. PO Order Details, Line Assignment &amp; Material Readiness
                    </h3>
                    <span className="text-xs font-mono font-bold text-slate-600">
                      {poReportData.orderRows.length} row(s)
                    </span>
                  </div>

                  {/* Mobile View */}
                  <div className="md:hidden divide-y divide-slate-200 p-3 space-y-3 bg-slate-50/40">
                    {poReportData.orderRows.map((row, idx) => (
                      <div key={idx} className="bg-white border border-slate-300 rounded-lg p-3 space-y-2 text-xs">
                        <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-2">
                          <div>
                            <div className="font-mono font-extrabold text-slate-950 text-sm">
                              PO {row.po}
                            </div>
                            <div className="text-slate-600 font-semibold">
                              {row.buyer} · File {row.fileNo}
                            </div>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded font-extrabold border ${
                              row.isReady
                                ? 'bg-emerald-50 text-emerald-900 border-emerald-400'
                                : 'bg-amber-50 text-amber-900 border-amber-400'
                            }`}
                          >
                            {row.isReady ? 'READY' : 'PENDING'}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <span className="text-slate-500 block">Style / Item</span>
                            <span className="font-bold text-slate-900">{row.style}</span>
                            <span className="block text-slate-600">{row.item}</span>
                          </div>
                          <div className="text-right font-mono">
                            <span className="font-extrabold text-indigo-900 block">
                              {fmtNum(row.dznNum)} DZN
                            </span>
                            <span className="text-slate-600">Ship: {row.shipDate}</span>
                          </div>
                        </div>
                        <div className="text-slate-700">
                          <strong className="text-slate-500">Line:</strong>{' '}
                          <span className="font-bold">
                            {row.assignedLines.length > 0 ? row.assignedLines.join(', ') : 'Unassigned'}
                          </span>
                        </div>
                        <div className="space-y-1 pt-1 border-t border-slate-100">
                          <div>
                            <strong className="text-slate-500">Fabric:</strong> {row.fabricUpdate}
                          </div>
                          <div>
                            <strong className="text-slate-500">Sewing Acc:</strong> {row.sewingUpdate}
                          </div>
                          <div>
                            <strong className="text-slate-500">Finishing Acc:</strong> {row.finishingUpdate}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Desktop Table */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-100 text-slate-900 border-b border-slate-300">
                          <th className="px-3 py-2.5 font-extrabold border-r border-slate-300 whitespace-nowrap">Buyer</th>
                          <th className="px-3 py-2.5 font-extrabold border-r border-slate-300 whitespace-nowrap">File</th>
                          <th className="px-3 py-2.5 font-extrabold border-r border-slate-300 whitespace-nowrap">PO No</th>
                          <th className="px-3 py-2.5 font-extrabold border-r border-slate-300 whitespace-nowrap">Style</th>
                          <th className="px-3 py-2.5 font-extrabold border-r border-slate-300 whitespace-nowrap">Item</th>
                          <th className="px-3 py-2.5 font-extrabold border-r border-slate-300 text-right whitespace-nowrap">DZN</th>
                          <th className="px-3 py-2.5 font-extrabold border-r border-slate-300 whitespace-nowrap">Ship Date</th>
                          <th className="px-3 py-2.5 font-extrabold border-r border-slate-300 whitespace-nowrap">Assigned Line</th>
                          <th className="px-3 py-2.5 font-extrabold border-r border-slate-300">Fabric Update</th>
                          <th className="px-3 py-2.5 font-extrabold border-r border-slate-300">Sewing Acc.</th>
                          <th className="px-3 py-2.5 font-extrabold border-r border-slate-300">Finishing Acc.</th>
                          <th className="px-3 py-2.5 font-extrabold text-center whitespace-nowrap">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {poReportData.orderRows.map((row, idx) => (
                          <tr key={idx} className={idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/70'}>
                            <td className="px-3 py-2.5 font-bold text-blue-900 border-r border-slate-200 whitespace-nowrap">
                              {row.buyer}
                            </td>
                            <td className="px-3 py-2.5 font-mono font-bold border-r border-slate-200 whitespace-nowrap">
                              {row.fileNo}
                            </td>
                            <td className="px-3 py-2.5 font-mono font-extrabold text-slate-950 border-r border-slate-200 whitespace-nowrap">
                              {row.po}
                            </td>
                            <td className="px-3 py-2.5 font-bold text-slate-900 border-r border-slate-200 whitespace-nowrap">
                              {row.style}
                            </td>
                            <td className="px-3 py-2.5 text-slate-700 border-r border-slate-200 whitespace-nowrap">
                              {row.item}
                            </td>
                            <td className="px-3 py-2.5 font-mono tabular-nums font-extrabold text-indigo-900 text-right border-r border-slate-200 whitespace-nowrap">
                              {fmtNum(row.dznNum)}
                            </td>
                            <td className="px-3 py-2.5 font-mono border-r border-slate-200 whitespace-nowrap">
                              {row.shipDate}
                            </td>
                            <td className="px-3 py-2.5 font-bold text-slate-800 border-r border-slate-200 whitespace-nowrap">
                              {row.assignedLines.length > 0 ? row.assignedLines.join(' · ') : 'Unassigned'}
                            </td>
                            <td className="px-3 py-2.5 text-slate-800 border-r border-slate-200 max-w-[180px] break-words">
                              {row.fabricUpdate}
                            </td>
                            <td className="px-3 py-2.5 text-slate-800 border-r border-slate-200 max-w-[180px] break-words">
                              {row.sewingUpdate}
                            </td>
                            <td className="px-3 py-2.5 text-slate-800 border-r border-slate-200 max-w-[180px] break-words">
                              {row.finishingUpdate}
                            </td>
                            <td className="px-3 py-2.5 text-center whitespace-nowrap">
                              <span
                                className={`inline-block px-2 py-0.5 rounded text-[11px] font-extrabold border ${
                                  row.isReady
                                    ? 'bg-emerald-50 text-emerald-900 border-emerald-400'
                                    : 'bg-amber-50 text-amber-900 border-amber-400'
                                }`}
                              >
                                {row.isReady ? 'READY' : 'PENDING'}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {/* Section 2: BR FABRIC UPDATE Breakdown (if present for PO) */}
              {poReportData.brFabricRows.length > 0 && (
                <section className="bg-white rounded-xl border border-slate-300 overflow-hidden">
                  <div className="px-4 py-3 bg-slate-50 border-b border-slate-300 flex items-center justify-between gap-2">
                    <h3 className="text-sm font-extrabold text-slate-900">
                      2. BR Fabric Update — Color &amp; Size Fabric Breakdown
                    </h3>
                    <span className="text-xs font-mono font-bold text-slate-600">
                      {poReportData.brFabricRows.length} rows
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-900 text-white">
                          <th className="px-2.5 py-2.5 font-bold whitespace-nowrap">File</th>
                          <th className="px-2.5 py-2.5 font-bold whitespace-nowrap">Style</th>
                          <th className="px-2.5 py-2.5 font-bold whitespace-nowrap">Color</th>
                          <th className="px-2.5 py-2.5 font-bold whitespace-nowrap">Size</th>
                          <th className="px-2.5 py-2.5 font-bold whitespace-nowrap">Dia</th>
                          <th className="px-2.5 py-2.5 font-bold text-right whitespace-nowrap">File Req</th>
                          <th className="px-2.5 py-2.5 font-bold text-right whitespace-nowrap">Add/Rep</th>
                          <th className="px-2.5 py-2.5 font-bold text-right whitespace-nowrap">Total Req</th>
                          <th className="px-2.5 py-2.5 font-bold text-right whitespace-nowrap">Store Rcvd</th>
                          <th className="px-2.5 py-2.5 font-bold text-right whitespace-nowrap">Rcvd Bal</th>
                          <th className="px-2.5 py-2.5 font-bold text-right whitespace-nowrap">Cut Supply</th>
                          <th className="px-2.5 py-2.5 font-bold text-right whitespace-nowrap">In Hand</th>
                          <th className="px-2.5 py-2.5 font-bold text-right whitespace-nowrap">Req-Sup Bal</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {poReportData.brFabricRows.map((r, idx) => (
                          <tr
                            key={r._uniqueKey || idx}
                            className={
                              r._isTotalRow
                                ? 'bg-slate-200/80 font-extrabold'
                                : r._isCrossRow
                                  ? 'bg-amber-50 font-bold'
                                  : idx % 2 === 0
                                    ? 'bg-white'
                                    : 'bg-slate-50/70'
                            }
                          >
                            <td className="px-2.5 py-2 font-mono whitespace-nowrap">{r['File No']}</td>
                            <td className="px-2.5 py-2 whitespace-nowrap">{r.STYLE}</td>
                            <td className="px-2.5 py-2 font-bold whitespace-nowrap">{r.COLOR}</td>
                            <td className="px-2.5 py-2 font-mono font-bold whitespace-nowrap">
                              {r._isTotalRow ? 'TOTAL' : r.SIZE}
                            </td>
                            <td className="px-2.5 py-2 font-mono whitespace-nowrap">{r.DIA}</td>
                            <td className="px-2.5 py-2 font-mono tabular-nums text-right whitespace-nowrap">{r['FILE REQ']}</td>
                            <td className="px-2.5 py-2 font-mono tabular-nums text-right whitespace-nowrap">{r['Need Additional/ Replace']}</td>
                            <td className="px-2.5 py-2 font-mono tabular-nums font-bold text-blue-900 text-right whitespace-nowrap">{r['TOTAL REQ QTY']}</td>
                            <td className="px-2.5 py-2 font-mono tabular-nums font-bold text-emerald-800 text-right whitespace-nowrap">{r['STORE RCVD']}</td>
                            <td className="px-2.5 py-2 font-mono tabular-nums text-right whitespace-nowrap">{r['RCVD BALANCE']}</td>
                            <td className="px-2.5 py-2 font-mono tabular-nums text-right whitespace-nowrap">{r['CUTTING SUPPLY']}</td>
                            <td className="px-2.5 py-2 font-mono tabular-nums font-bold text-indigo-900 text-right whitespace-nowrap">{r['STORE IN HAND']}</td>
                            <td className="px-2.5 py-2 font-mono tabular-nums text-right whitespace-nowrap">{r['REQ-SUP BALANCE']}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {/* Section 3: Fabric Store Rack Lots & Cutting Deliveries */}
              {(poReportData.receivings.length > 0 || poReportData.deliveries.length > 0) && (
                <section className="bg-white rounded-xl border border-slate-300 overflow-hidden">
                  <div className="px-4 py-3 bg-slate-50 border-b border-slate-300 flex items-center justify-between gap-2">
                    <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                      <Warehouse size={16} className="text-emerald-700" />
                      <span>3. Fabric Store Rack Lots &amp; Cutting Supply Activity</span>
                    </h3>
                    <span className="text-xs font-mono font-bold text-slate-600">
                      {poReportData.receivings.length} Rec · {poReportData.deliveries.length} Del
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    {poReportData.receivings.length > 0 && (
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-emerald-900 text-white">
                            <th className="px-3 py-2 font-bold">Date</th>
                            <th className="px-3 py-2 font-bold">Rack</th>
                            <th className="px-3 py-2 font-bold">Fabric Type</th>
                            <th className="px-3 py-2 font-bold">Color</th>
                            <th className="px-3 py-2 font-bold">Lot No</th>
                            <th className="px-3 py-2 font-bold">Challan</th>
                            <th className="px-3 py-2 font-bold text-right">Rolls</th>
                            <th className="px-3 py-2 font-bold text-right">Received (Kg)</th>
                            <th className="px-3 py-2 font-bold">Supplier</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {poReportData.receivings.map((r) => (
                            <tr key={r.id}>
                              <td className="px-3 py-2 font-mono whitespace-nowrap">{r.receiveDate}</td>
                              <td className="px-3 py-2 font-mono font-extrabold text-emerald-900 whitespace-nowrap">{r.rackCode}</td>
                              <td className="px-3 py-2 whitespace-nowrap">{r.fabricType}</td>
                              <td className="px-3 py-2 font-bold whitespace-nowrap">{r.color}</td>
                              <td className="px-3 py-2 font-mono whitespace-nowrap">{r.lotNo}</td>
                              <td className="px-3 py-2 font-mono whitespace-nowrap">{r.challanNo}</td>
                              <td className="px-3 py-2 font-mono tabular-nums text-right">{r.rollCount ?? '-'}</td>
                              <td className="px-3 py-2 font-mono tabular-nums font-bold text-right">{fmtKg(r.weightKg)}</td>
                              <td className="px-3 py-2 whitespace-nowrap">{r.supplier}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                    {poReportData.deliveries.length > 0 && (
                      <table className="w-full text-left border-collapse text-xs border-t border-slate-300">
                        <thead>
                          <tr className="bg-blue-900 text-white">
                            <th className="px-3 py-2 font-bold">Delivery Date</th>
                            <th className="px-3 py-2 font-bold">Supply No</th>
                            <th className="px-3 py-2 font-bold">Rack</th>
                            <th className="px-3 py-2 font-bold">Fabric / Color</th>
                            <th className="px-3 py-2 font-bold">Lot No</th>
                            <th className="px-3 py-2 font-bold">Issued To</th>
                            <th className="px-3 py-2 font-bold">Type</th>
                            <th className="px-3 py-2 font-bold text-right">Rolls</th>
                            <th className="px-3 py-2 font-bold text-right">Delivered (Kg)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {poReportData.deliveries.map((d) => (
                            <tr key={d.id}>
                              <td className="px-3 py-2 font-mono whitespace-nowrap">{d.deliveryDate}</td>
                              <td className="px-3 py-2 font-mono font-bold text-blue-900 whitespace-nowrap">{d.supplyNo}</td>
                              <td className="px-3 py-2 font-mono whitespace-nowrap">{d.rackCode || '-'}</td>
                              <td className="px-3 py-2 whitespace-nowrap">{d.fabricType || '-'} · {d.color || '-'}</td>
                              <td className="px-3 py-2 font-mono whitespace-nowrap">{d.lotNo || '-'}</td>
                              <td className="px-3 py-2 font-bold whitespace-nowrap">{d.issuedTo}</td>
                              <td className="px-3 py-2 whitespace-nowrap">{d.deliveryType}</td>
                              <td className="px-3 py-2 font-mono tabular-nums text-right">{d.rollCount ?? '-'}</td>
                              <td className="px-3 py-2 font-mono tabular-nums font-bold text-right">{fmtKg(d.weightKg)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                </section>
              )}
            </>
          )
        ) : /* ============================================================= */
        /* LINE-WISE REPORT PREVIEW                                        */
        /* ============================================================= */
        lineReportSummaries.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-300 py-14 px-4 text-center space-y-2">
            <p className="text-base font-extrabold text-slate-900">
              No sewing lines match your selected scope.
            </p>
            <p className="text-xs text-slate-500">
              Switch to &quot;All 15 Lines&quot; or allocate POs inside the Line Wise tab.
            </p>
          </div>
        ) : (
          <>
            {/* Line Report Header Banner */}
            <div className="bg-slate-900 text-white rounded-xl border border-slate-800 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-amber-300">
                  Felix Fashions Ltd (Four H Group) · Store &amp; Production Planning
                </p>
                <h2 className="text-lg sm:text-xl font-extrabold tracking-tight mt-0.5">
                  Line-Wise Readiness &amp; Queue Report ·{' '}
                  <span className="text-emerald-300">{lineScopeLabel}</span>
                </h2>
              </div>
              <div className="text-xs text-slate-300 font-mono tabular-nums sm:text-right">
                <div>Generated: {new Date().toLocaleString()}</div>
                <div>
                  {lineOverallTotals.linesCount} Lines · {lineOverallTotals.allocatedPos} POs
                </div>
              </div>
            </div>

            {/* 4-Column Line KPI Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-white p-4 rounded-xl border border-slate-300">
                <span className="text-xs font-bold text-slate-500 block">Lines Covered</span>
                <span className="text-xl sm:text-2xl font-extrabold font-mono tabular-nums text-slate-900 mt-1 block">
                  {lineOverallTotals.linesCount} <span className="text-xs font-sans text-slate-500">Lines</span>
                </span>
                <span className="text-xs text-slate-600">{lineScopeLabel}</span>
              </div>

              <div className="bg-white p-4 rounded-xl border border-slate-300">
                <span className="text-xs font-bold text-slate-500 block">Queued POs</span>
                <span className="text-xl sm:text-2xl font-extrabold font-mono tabular-nums text-blue-900 mt-1 block">
                  {lineOverallTotals.allocatedPos} <span className="text-xs font-sans text-slate-500">POs</span>
                </span>
                <span className="text-xs text-slate-600">Sewing Planning Serial</span>
              </div>

              <div className="bg-white p-4 rounded-xl border border-slate-300">
                <span className="text-xs font-bold text-slate-500 block">Sewing Readiness</span>
                <span className="text-xl sm:text-2xl font-extrabold font-mono tabular-nums text-emerald-700 mt-1 block">
                  {lineOverallTotals.readyPos} / {lineOverallTotals.allocatedPos}{' '}
                  <span className="text-xs">({lineOverallTotals.readinessPct}%)</span>
                </span>
                <span className="text-xs text-slate-600">
                  {lineOverallTotals.pendingPos} pending materials
                </span>
              </div>

              <div className="bg-white p-4 rounded-xl border border-slate-300">
                <span className="text-xs font-bold text-slate-500 block">Sewing &amp; Balance QTY</span>
                <span className="text-xl sm:text-2xl font-extrabold font-mono tabular-nums text-emerald-800 mt-1 block">
                  {fmtNum(lineOverallTotals.totalSewingQty, 0)} <span className="text-xs font-sans text-slate-500">PCS</span>
                </span>
                <span className="text-xs text-indigo-800 font-mono font-bold">
                  Balance: {fmtNum(lineOverallTotals.totalBalanceQty, 0)} PCS
                </span>
              </div>
            </div>

            {/* Detailed Line Queue & Material Status (Bordered & Color-Segregated by Line) */}
            <section className="bg-white rounded-xl border-2 border-slate-400 overflow-hidden">
              <div className="px-4 py-3 bg-slate-100 border-b-2 border-slate-400 flex items-center justify-between gap-2">
                <h3 className="text-sm font-extrabold text-slate-900">
                  Detailed Line Queue &amp; Material Status
                </h3>
                <span className="text-xs font-mono font-bold text-slate-700">
                  {lineReportSummaries.length} Line(s) · {lineOverallTotals.allocatedPos} PO(s)
                </span>
              </div>

              {/* Mobile View (Grouped & Color-Segregated by Line) */}
              <div className="md:hidden p-3 space-y-4 bg-slate-100">
                {lineReportSummaries.map((lineGroup, gIdx) => {
                  if (lineGroup.slots.length === 0) return null;
                  const theme = getLineColorTheme(lineGroup.lineName, gIdx);
                  return (
                    <div
                      key={`mob-line-${lineGroup.lineName}`}
                      className={`rounded-xl border-2 ${theme.outerBorder} overflow-hidden bg-white`}
                    >
                      <div className={`px-3.5 py-2.5 ${theme.bannerBg} flex items-center justify-between gap-2 text-xs`}>
                        <span className="font-extrabold tracking-wide">
                          {lineGroup.lineName} · {lineGroup.slots.length} PO(s)
                        </span>
                        <span className="font-mono font-bold">
                          Sew: {lineGroup.totalSewingQty.toLocaleString()} · Bal: {lineGroup.totalBalanceQty.toLocaleString()}
                        </span>
                      </div>
                      <div className="divide-y divide-slate-300">
                        {lineGroup.slots.map((s, idx) => (
                          <div
                            key={`${s.lineName}-${s.slotNo}-${idx}`}
                            className={`p-3 space-y-2 text-xs ${idx % 2 === 0 ? theme.rowBg : theme.rowAltBg}`}
                          >
                            <div className="flex items-center justify-between gap-2 border-b border-slate-300 pb-2">
                              <div>
                                <span className="font-extrabold text-slate-950">
                                  #{s.slotNo} · {s.statusLabel || (s.isRunning ? 'Sewing Running' : 'Queued')}
                                </span>
                                <div className="font-mono font-bold text-blue-950">
                                  File {s.fileNo || '-'} · PO {s.po} · {s.buyer}
                                </div>
                              </div>
                              <span
                                className={`px-2 py-0.5 rounded font-extrabold border ${
                                  s.isReady
                                    ? 'bg-emerald-50 text-emerald-900 border-emerald-400'
                                    : 'bg-amber-50 text-amber-900 border-amber-400'
                                }`}
                              >
                                {s.isReady ? 'READY' : 'PENDING'}
                              </span>
                            </div>
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-slate-900">{s.style}</span>
                              <span className="font-mono font-extrabold text-indigo-900">
                                Plan: {s.planQtyPcs.toLocaleString()} · Sew: {s.sewingQty.toLocaleString()} · Bal: {s.balanceQty.toLocaleString()}
                              </span>
                            </div>
                            <div className="space-y-1 text-slate-800 pt-1 border-t border-slate-300/70">
                              <div className="flex flex-wrap gap-x-4 gap-y-0.5 font-mono text-[11px] text-slate-700">
                                <span><strong>Input:</strong> {s.inputDate || '-'}</span>
                                <span><strong>Ship:</strong> {s.shipDate || '-'}</span>
                              </div>
                              <div><strong>Fabric:</strong> {s.fabricUpdate}</div>
                              <div><strong>Sewing Acc:</strong> {s.sewingUpdate}</div>
                              <div><strong>Finishing Acc:</strong> {s.finishingUpdate}</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Bordered Data Table (Color-Segregated per Line) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse border border-slate-400 text-xs">
                  <thead>
                    <tr className="bg-slate-900 text-white">
                      <th className="px-3 py-2.5 font-extrabold border border-slate-600 whitespace-nowrap">Line</th>
                      <th className="px-3 py-2.5 font-extrabold border border-slate-600 whitespace-nowrap">Serial</th>
                      <th className="px-3 py-2.5 font-extrabold border border-slate-600 whitespace-nowrap">Buyer</th>
                      <th className="px-2.5 py-2.5 font-extrabold border border-slate-600 whitespace-nowrap">File No</th>
                      <th className="px-3 py-2.5 font-extrabold border border-slate-600 whitespace-nowrap">PO No</th>
                      <th className="px-2.5 py-2.5 font-extrabold border border-slate-600 w-[110px] max-w-[115px]">Style</th>
                      <th className="px-2.5 py-2.5 font-extrabold border border-slate-600 w-[95px] max-w-[100px]">Item</th>
                      <th className="px-3 py-2.5 font-extrabold border border-slate-600 text-right whitespace-nowrap">Plan Qty</th>
                      <th className="px-3 py-2.5 font-extrabold border border-slate-600 text-right whitespace-nowrap">Sewing Qty</th>
                      <th className="px-3 py-2.5 font-extrabold border border-slate-600 text-right whitespace-nowrap">Balance QTY</th>
                      <th className="px-3 py-2.5 font-extrabold border border-slate-600 whitespace-nowrap">Input Date</th>
                      <th className="px-3 py-2.5 font-extrabold border border-slate-600 whitespace-nowrap">Ship Date</th>
                      <th className="px-3 py-2.5 font-extrabold border border-slate-600 min-w-[210px] max-w-[280px]">Fabric</th>
                      <th className="px-3 py-2.5 font-extrabold border border-slate-600">Sewing Acc.</th>
                      <th className="px-3 py-2.5 font-extrabold border border-slate-600">Finishing Acc.</th>
                      <th className="px-3 py-2.5 font-extrabold border border-slate-600 text-center whitespace-nowrap">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lineReportSummaries.map((lineGroup, gIdx) => {
                      if (lineGroup.slots.length === 0) return null;
                      const theme = getLineColorTheme(lineGroup.lineName, gIdx);
                      return (
                        <React.Fragment key={`line-group-${lineGroup.lineName}`}>
                          {/* Colored Line Group Divider Banner */}
                          <tr className={theme.bannerBg}>
                            <td
                              colSpan={16}
                              className="px-3 py-2 border border-slate-400 font-extrabold text-xs tracking-wide"
                            >
                              <div className="flex items-center justify-between gap-4">
                                <span>
                                  {lineGroup.lineName} · {lineGroup.slots.length} PO(s) in Queue
                                </span>
                                <span className="font-mono font-bold">
                                  Sewing Qty: {lineGroup.totalSewingQty.toLocaleString()} · Balance QTY: {lineGroup.totalBalanceQty.toLocaleString()} · Ready: {lineGroup.readyCount}/{lineGroup.slots.length} ({lineGroup.readinessPct}%)
                                </span>
                              </div>
                            </td>
                          </tr>

                          {lineGroup.slots.map((s, idx) => (
                            <tr
                              key={`${s.lineName}-${s.slotNo}-${idx}`}
                              className={`${idx % 2 === 0 ? theme.rowBg : theme.rowAltBg} hover:brightness-95 transition-colors`}
                            >
                              <td className={`px-3 py-2 font-extrabold border border-slate-300 whitespace-nowrap ${theme.badgeCell}`}>
                                {s.lineName}
                              </td>
                              <td className="px-3 py-2 font-mono font-bold border border-slate-300 whitespace-nowrap text-slate-900">
                                #{s.slotNo} {s.isRunning && <span className="text-amber-800 font-extrabold">· RUN</span>}
                              </td>
                              <td className="px-3 py-2 font-bold text-blue-950 border border-slate-300 whitespace-nowrap">
                                {s.buyer}
                              </td>
                              <td className="px-2.5 py-2 font-mono font-bold text-slate-800 border border-slate-300 whitespace-nowrap">
                                {s.fileNo || '-'}
                              </td>
                              <td className="px-3 py-2 font-mono font-extrabold text-slate-950 border border-slate-300 whitespace-nowrap">
                                {s.po}
                              </td>
                              <td
                                className="px-2.5 py-2 font-bold text-slate-900 border border-slate-300 w-[110px] max-w-[115px] break-words leading-snug"
                                title={s.style}
                              >
                                {s.style}
                              </td>
                              <td
                                className="px-2.5 py-2 text-slate-800 border border-slate-300 w-[95px] max-w-[100px] break-words leading-snug"
                                title={s.item}
                              >
                                {s.item}
                              </td>
                              <td className="px-3 py-2 font-mono tabular-nums font-bold text-slate-900 text-right border border-slate-300 whitespace-nowrap">
                                {s.planQtyPcs.toLocaleString()}
                              </td>
                              <td className="px-3 py-2 font-mono tabular-nums font-extrabold text-emerald-900 text-right border border-slate-300 whitespace-nowrap">
                                {s.sewingQty.toLocaleString()}
                              </td>
                              <td className={`px-3 py-2 font-mono tabular-nums font-extrabold text-right border border-slate-300 whitespace-nowrap ${s.balanceQty < 0 ? 'text-rose-800' : 'text-indigo-950'}`}>
                                {s.balanceQty.toLocaleString()}
                              </td>
                              <td className="px-3 py-2 font-mono font-semibold text-slate-800 border border-slate-300 whitespace-nowrap">
                                {s.inputDate || '-'}
                              </td>
                              <td className="px-3 py-2 font-mono font-semibold text-slate-800 border border-slate-300 whitespace-nowrap">
                                {s.shipDate}
                              </td>
                              <td className="px-3 py-2 text-slate-900 border border-slate-300 min-w-[210px] max-w-[280px] break-words">
                                {s.fabricUpdate}
                              </td>
                              <td className="px-3 py-2 text-slate-900 border border-slate-300 max-w-[160px] break-words">
                                {s.sewingUpdate}
                              </td>
                              <td className="px-3 py-2 text-slate-900 border border-slate-300 max-w-[160px] break-words">
                                {s.finishingUpdate}
                              </td>
                              <td className="px-3 py-2 border border-slate-300 text-center whitespace-nowrap">
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-extrabold border ${
                                    s.isReady
                                      ? 'bg-emerald-50 text-emerald-900 border-emerald-500'
                                      : 'bg-amber-50 text-amber-900 border-amber-500'
                                  }`}
                                >
                                  {s.isReady ? (
                                    <CheckCircle2 size={11} className="text-emerald-700" />
                                  ) : (
                                    <AlertCircle size={11} className="text-amber-700" />
                                  )}
                                  {s.isReady ? 'READY' : 'PENDING'}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
};

import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Columns3,
  Download,
  FileSpreadsheet,
  FileText,
  Filter,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  Package,
  RotateCcw,
  Search,
  Table as TableIcon,
  X,
} from 'lucide-react';
import {
  BR_FABRIC_COLUMNS,
  BrFabricColumnKey,
  BrFabricExportMode,
  exportBrFabricExcel,
  exportBrFabricJpeg,
  exportBrFabricPdf,
} from '../utils/brFabricExport';

export interface BrFabricUpdateRow {
  _tabSource: string;
  _uniqueKey: string;
  _isFabricUpdateRow?: boolean;
  _isTotalRow?: boolean;
  _isCrossRow?: boolean;
  _blockKey?: string;
  'File No': string;
  PO: string;
  STYLE: string;
  COLOR: string;
  SIZE: string;
  DIA: string;
  'FILE REQ': string;
  'OVER CON': string;
  'Need Additional/ Replace': string;
  'TOTAL REQ QTY': string;
  'STORE RCVD': string;
  'RCVD BALANCE': string;
  'CUTTING SUPPLY': string;
  'STORE IN HAND': string;
  'REQ-SUP BALANCE': string;
  REMARKS: string;
  _fileReqNum?: number;
  _overConNum?: number;
  _addReplaceNum?: number;
  _totalReqNum?: number;
  _storeRcvdNum?: number;
  _rcvdBalNum?: number;
  _cuttingSupplyNum?: number;
  _storeInHandNum?: number;
  _reqSupBalNum?: number;
}

interface BrFabricUpdateViewProps {
  rows: BrFabricUpdateRow[];
  globalFilter: string;
  isLoading: boolean;
  onRefresh: () => void;
}

interface ColorSection {
  color: string;
  detailRows: BrFabricUpdateRow[];
  totalRows: BrFabricUpdateRow[];
  crossRows: BrFabricUpdateRow[];
}

interface PoBlock {
  blockKey: string;
  fileNo: string;
  po: string;
  style: string;
  colorSections: ColorSection[];
}

interface CombinedSizeSummaryRow {
  label: string;
  dias: string;
  fileReq: number;
  overCon: number;
  addReplace: number;
  totalReq: number;
  storeRcvd: number;
  rcvdBal: number;
  cuttingSupply: number;
  storeInHand: number;
  reqSupBal: number;
  remarks: string;
}

interface CombinedColorSummary {
  color: string;
  files: string[];
  pos: string[];
  styles: string[];
  sizeRows: CombinedSizeSummaryRow[];
  sizeTotal: CombinedSizeSummaryRow;
  bindingRows: CombinedSizeSummaryRow[];
  grandReq: number;
  grandRcvd: number;
  grandBal: number;
  grandAddReplace: number;
}

const isBindingOrCrossSize = (sz?: string): boolean => {
  const u = (sz || '').trim().toUpperCase();
  return u === 'CROSS' || u === 'BINDING' || u.includes('BINDING');
};

const CANONICAL_SIZE_ORDER = [
  'XXS',
  'XS',
  'S',
  'M',
  'L',
  'XL',
  '2XL',
  'XXL',
  '3XL',
  'XXXL',
  '4XL',
  '5XL',
];

const getSizeOrderIndex = (size: string): number => {
  const idx = CANONICAL_SIZE_ORDER.indexOf(size.trim().toUpperCase());
  return idx === -1 ? 999 : idx;
};

interface ColorTheme {
  swatchHex: string;
  swatchRing: string;
  outerBorder: string;
  headerBg: string;
  headerText: string;
  headerMuted: string;
  rowEvenBg: string;
  rowOddBg: string;
  totalBg: string;
  flatCellBg: string;
  flatBorderTop: string;
}

const FALLBACK_THEMES: ColorTheme[] = [
  {
    swatchHex: '#1d4ed8',
    swatchRing: 'ring-blue-300',
    outerBorder: 'border-blue-400',
    headerBg: 'bg-blue-900',
    headerText: 'text-white',
    headerMuted: 'text-blue-200',
    rowEvenBg: 'bg-white',
    rowOddBg: 'bg-blue-50/40',
    totalBg: 'bg-blue-100/80',
    flatCellBg: 'bg-blue-50 text-blue-950',
    flatBorderTop: 'border-t-2 border-t-blue-500',
  },
  {
    swatchHex: '#0f766e',
    swatchRing: 'ring-teal-300',
    outerBorder: 'border-teal-400',
    headerBg: 'bg-teal-900',
    headerText: 'text-white',
    headerMuted: 'text-teal-200',
    rowEvenBg: 'bg-white',
    rowOddBg: 'bg-teal-50/40',
    totalBg: 'bg-teal-100/80',
    flatCellBg: 'bg-teal-50 text-teal-950',
    flatBorderTop: 'border-t-2 border-t-teal-500',
  },
  {
    swatchHex: '#7c2d12',
    swatchRing: 'ring-orange-300',
    outerBorder: 'border-orange-400',
    headerBg: 'bg-orange-900',
    headerText: 'text-white',
    headerMuted: 'text-orange-200',
    rowEvenBg: 'bg-white',
    rowOddBg: 'bg-orange-50/40',
    totalBg: 'bg-orange-100/80',
    flatCellBg: 'bg-orange-50 text-orange-950',
    flatBorderTop: 'border-t-2 border-t-orange-500',
  },
  {
    swatchHex: '#6d28d9',
    swatchRing: 'ring-violet-300',
    outerBorder: 'border-violet-400',
    headerBg: 'bg-violet-900',
    headerText: 'text-white',
    headerMuted: 'text-violet-200',
    rowEvenBg: 'bg-white',
    rowOddBg: 'bg-violet-50/40',
    totalBg: 'bg-violet-100/80',
    flatCellBg: 'bg-violet-50 text-violet-950',
    flatBorderTop: 'border-t-2 border-t-violet-500',
  },
];

const getColorTheme = (colorName: string, index: number): ColorTheme => {
  const c = colorName.trim().toUpperCase();

  if (c.includes('BLACK') || c.includes('CHARCOAL') || c.includes('JET')) {
    return {
      swatchHex: '#0f172a',
      swatchRing: 'ring-slate-400',
      outerBorder: 'border-slate-700',
      headerBg: 'bg-slate-900',
      headerText: 'text-white',
      headerMuted: 'text-slate-300',
      rowEvenBg: 'bg-white',
      rowOddBg: 'bg-slate-100/70',
      totalBg: 'bg-slate-200/80',
      flatCellBg: 'bg-slate-900 text-white',
      flatBorderTop: 'border-t-2 border-t-slate-800',
    };
  }

  if (c.includes('GREY') || c.includes('GRAY') || c.includes('ASH') || c.includes('MELANGE') || c.includes('SILVER')) {
    return {
      swatchHex: '#64748b',
      swatchRing: 'ring-zinc-300',
      outerBorder: 'border-zinc-400',
      headerBg: 'bg-zinc-700',
      headerText: 'text-white',
      headerMuted: 'text-zinc-200',
      rowEvenBg: 'bg-white',
      rowOddBg: 'bg-zinc-100/80',
      totalBg: 'bg-zinc-200/80',
      flatCellBg: 'bg-zinc-200 text-zinc-950',
      flatBorderTop: 'border-t-2 border-t-zinc-600',
    };
  }

  if (c.includes('WHITE') || c.includes('IVORY') || c.includes('CREAM') || c.includes('OPTIC')) {
    return {
      swatchHex: '#f8fafc',
      swatchRing: 'ring-sky-400',
      outerBorder: 'border-sky-400',
      headerBg: 'bg-sky-800',
      headerText: 'text-white',
      headerMuted: 'text-sky-100',
      rowEvenBg: 'bg-white',
      rowOddBg: 'bg-sky-50/50',
      totalBg: 'bg-sky-100/80',
      flatCellBg: 'bg-sky-50 text-sky-950',
      flatBorderTop: 'border-t-2 border-t-sky-600',
    };
  }

  if (c.includes('NAVY') || c.includes('ROYAL') || c.includes('BLUE') || c.includes('DENIM')) {
    return FALLBACK_THEMES[0];
  }

  if (c.includes('GREEN') || c.includes('OLIVE') || c.includes('KHAKI') || c.includes('TEAL')) {
    return FALLBACK_THEMES[1];
  }

  if (c.includes('RED') || c.includes('MAROON') || c.includes('BURGUNDY') || c.includes('ORANGE') || c.includes('RUST')) {
    return FALLBACK_THEMES[2];
  }

  return FALLBACK_THEMES[Math.abs(index) % FALLBACK_THEMES.length];
};

const fmtKg = (n: number) =>
  n.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 });

const EXPORT_COLS_STORAGE_KEY = 'felix_br_fabric_export_cols_v1';
const ALL_COLUMN_KEYS: BrFabricColumnKey[] = BR_FABRIC_COLUMNS.map((c) => c.key);
const STORE_FOCUS_COLUMNS: BrFabricColumnKey[] = [
  'color',
  'size',
  'dia',
  'totalReq',
  'storeRcvd',
  'rcvdBal',
  'cuttingSupply',
  'storeInHand',
  'reqSupBal',
];
const COMPACT_REQ_COLUMNS: BrFabricColumnKey[] = [
  'color',
  'size',
  'dia',
  'totalReq',
  'storeRcvd',
  'rcvdBal',
  'remarks',
];

export const BrFabricUpdateView: React.FC<BrFabricUpdateViewProps> = ({
  rows,
  globalFilter,
  isLoading,
  onRefresh,
}) => {
  const [localSearch, setLocalSearch] = useState('');
  const [selectedColor, setSelectedColor] = useState<string>('ALL');
  const [selectedFileNo, setSelectedFileNo] = useState<string>('ALL');
  const [selectedPo, setSelectedPo] = useState<string>('ALL');
  const [selectedStyle, setSelectedStyle] = useState<string>('ALL');
  const [selectedSize, setSelectedSize] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [viewMode, setViewMode] = useState<'summary' | 'grouped' | 'flat'>('grouped');

  // Report export modal & column selection state
  const [showExportModal, setShowExportModal] = useState(false);
  const [exportScope, setExportScope] = useState<BrFabricExportMode>('grouped');
  const [customReportTitle, setCustomReportTitle] = useState('');
  const [selectedExportCols, setSelectedExportCols] = useState<BrFabricColumnKey[]>(() => {
    try {
      const saved = localStorage.getItem(EXPORT_COLS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as BrFabricColumnKey[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          const valid = parsed.filter((k) => ALL_COLUMN_KEYS.includes(k));
          if (valid.length > 0) return valid;
        }
      }
    } catch {
      // ignore storage failure
    }
    return ALL_COLUMN_KEYS;
  });
  const [exportFeedback, setExportFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [isExporting, setIsExporting] = useState<null | 'pdf' | 'excel' | 'jpeg'>(null);

  useEffect(() => {
    try {
      localStorage.setItem(EXPORT_COLS_STORAGE_KEY, JSON.stringify(selectedExportCols));
    } catch {
      // ignore storage failure
    }
  }, [selectedExportCols]);

  const effectiveQuery = (globalFilter || localSearch).trim().toLowerCase();

  // Extract unique filter options from all rows in sheet order
  const filterOptions = useMemo(() => {
    const colorMap = new Map<string, number>();
    const files = new Set<string>();
    const pos = new Set<string>();
    const styles = new Set<string>();
    const sizes = new Set<string>();

    rows.forEach((r) => {
      if (r['File No'] && r['File No'] !== '-') files.add(r['File No']);
      if (r.PO && r.PO !== '-') pos.add(r.PO);
      if (r.STYLE && r.STYLE !== '-') styles.add(r.STYLE);
      if (r.COLOR && r.COLOR !== '-' && r.COLOR !== 'TOTAL') {
        if (!r._isTotalRow) {
          colorMap.set(r.COLOR, (colorMap.get(r.COLOR) || 0) + 1);
        } else if (!colorMap.has(r.COLOR)) {
          colorMap.set(r.COLOR, 0);
        }
      }
      if (r.SIZE && r.SIZE !== '-' && !r._isTotalRow) {
        sizes.add(r.SIZE);
      }
    });

    return {
      colors: Array.from(colorMap.entries()).map(([name, count], idx) => ({
        name,
        count,
        theme: getColorTheme(name, idx),
      })),
      files: Array.from(files),
      pos: Array.from(pos),
      styles: Array.from(styles),
      sizes: Array.from(sizes),
    };
  }, [rows]);

  // Color theme lookup preserving consistent sheet order index
  const colorThemeLookup = useMemo(() => {
    const map = new Map<string, ColorTheme>();
    filterOptions.colors.forEach((c) => {
      map.set(c.name, c.theme);
    });
    return map;
  }, [filterOptions.colors]);

  const hasRowNarrowFilter =
    Boolean(effectiveQuery) ||
    selectedSize !== 'ALL' ||
    statusFilter !== 'ALL';

  const hasAnyActiveFilter =
    Boolean(localSearch.trim()) ||
    selectedColor !== 'ALL' ||
    selectedFileNo !== 'ALL' ||
    selectedPo !== 'ALL' ||
    selectedStyle !== 'ALL' ||
    selectedSize !== 'ALL' ||
    statusFilter !== 'ALL';

  const resetAllFilters = () => {
    setLocalSearch('');
    setSelectedColor('ALL');
    setSelectedFileNo('ALL');
    setSelectedPo('ALL');
    setSelectedStyle('ALL');
    setSelectedSize('ALL');
    setStatusFilter('ALL');
  };

  const filteredRows = useMemo(() => {
    return rows.filter((r) => {
      if (selectedColor !== 'ALL' && r.COLOR !== selectedColor) return false;
      if (selectedFileNo !== 'ALL' && r['File No'] !== selectedFileNo) return false;
      if (selectedPo !== 'ALL' && r.PO !== selectedPo) return false;
      if (selectedStyle !== 'ALL' && r.STYLE !== selectedStyle) return false;

      if (selectedSize !== 'ALL') {
        if (r._isTotalRow) return false;
        if (r.SIZE !== selectedSize) return false;
      }

      if (statusFilter !== 'ALL') {
        if (r._isTotalRow) return false;
        if (statusFilter === 'PENDING_RCV' && (r._rcvdBalNum ?? 0) >= 0) return false;
        if (statusFilter === 'HAS_RCVD' && (r._storeRcvdNum ?? 0) <= 0) return false;
        if (statusFilter === 'HAS_IN_HAND' && (r._storeInHandNum ?? 0) <= 0) return false;
        if (statusFilter === 'HAS_SUPPLY' && (r._cuttingSupplyNum ?? 0) <= 0) return false;
        if (statusFilter === 'HAS_ADD_REP' && (r._addReplaceNum ?? 0) <= 0) return false;
        if (statusFilter === 'HAS_REMARKS' && !r.REMARKS.trim()) return false;
      }

      if (effectiveQuery) {
        const hay = [
          r['File No'],
          r.PO,
          r.STYLE,
          r.COLOR,
          r.SIZE,
          r.DIA,
          r['TOTAL REQ QTY'],
          r['STORE RCVD'],
          r['RCVD BALANCE'],
          r['CUTTING SUPPLY'],
          r['STORE IN HAND'],
          r['REQ-SUP BALANCE'],
          r.REMARKS,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(effectiveQuery)) return false;
      }

      return true;
    });
  }, [
    rows,
    selectedColor,
    selectedFileNo,
    selectedPo,
    selectedStyle,
    selectedSize,
    statusFilter,
    effectiveQuery,
  ]);

  // Group filtered rows into PO Blocks -> Color Sections
  const blocks = useMemo<PoBlock[]>(() => {
    const blockMap = new Map<
      string,
      {
        blockKey: string;
        fileNo: string;
        po: string;
        style: string;
        colorMap: Map<string, ColorSection>;
      }
    >();

    filteredRows.forEach((r) => {
      const bKey = r._blockKey || `${r['File No']}___${r.PO}___${r.STYLE}`;
      if (!blockMap.has(bKey)) {
        blockMap.set(bKey, {
          blockKey: bKey,
          fileNo: r['File No'] || '-',
          po: r.PO || '-',
          style: r.STYLE || '-',
          colorMap: new Map<string, ColorSection>(),
        });
      }
      const block = blockMap.get(bKey)!;
      const colorName = r.COLOR || '-';
      if (!block.colorMap.has(colorName)) {
        block.colorMap.set(colorName, {
          color: colorName,
          detailRows: [],
          totalRows: [],
          crossRows: [],
        });
      }
      const cSec = block.colorMap.get(colorName)!;
      if (r._isTotalRow) {
        cSec.totalRows.push(r);
      } else if (r._isCrossRow || isBindingOrCrossSize(r.SIZE)) {
        cSec.crossRows.push(r);
      } else {
        cSec.detailRows.push(r);
      }
    });

    return Array.from(blockMap.values()).map((b) => ({
      blockKey: b.blockKey,
      fileNo: b.fileNo,
      po: b.po,
      style: b.style,
      colorSections: Array.from(b.colorMap.values()),
    }));
  }, [filteredRows]);

  // Combine ALL Styles, POs, and File Nos into a Color-Wise Summary:
  // Sizes (S -> 2XL) -> S-2XL Total -> Binding (below Total)
  const colorSummaries = useMemo<CombinedColorSummary[]>(() => {
    interface MutableBucket {
      dias: Set<string>;
      fileReq: number;
      overCon: number;
      addReplace: number;
      totalReq: number;
      storeRcvd: number;
      rcvdBal: number;
      cuttingSupply: number;
      storeInHand: number;
      reqSupBal: number;
      remarks: Set<string>;
    }

    const createBucket = (): MutableBucket => ({
      dias: new Set<string>(),
      fileReq: 0,
      overCon: 0,
      addReplace: 0,
      totalReq: 0,
      storeRcvd: 0,
      rcvdBal: 0,
      cuttingSupply: 0,
      storeInHand: 0,
      reqSupBal: 0,
      remarks: new Set<string>(),
    });

    const addRowToBucket = (bucket: MutableBucket, r: BrFabricUpdateRow) => {
      const dia = (r.DIA || '').trim();
      if (dia && dia !== '-') bucket.dias.add(dia);
      bucket.fileReq += r._fileReqNum || 0;
      bucket.overCon += r._overConNum || 0;
      bucket.addReplace += r._addReplaceNum || 0;
      bucket.totalReq += r._totalReqNum || 0;
      bucket.storeRcvd += r._storeRcvdNum || 0;
      bucket.rcvdBal += r._rcvdBalNum || 0;
      bucket.cuttingSupply += r._cuttingSupplyNum || 0;
      bucket.storeInHand += r._storeInHandNum || 0;
      bucket.reqSupBal += r._reqSupBalNum || 0;

      const rem = (r.REMARKS || '').trim();
      if (rem && rem !== '-' && !/^#(REF|N\/A|VALUE|DIV\/0|NAME)\!?$/i.test(rem)) {
        bucket.remarks.add(rem);
      }
    };

    const finalizeBucket = (label: string, b: MutableBucket): CombinedSizeSummaryRow => ({
      label,
      dias: b.dias.size > 0 ? Array.from(b.dias).join(', ') : '-',
      fileReq: b.fileReq,
      overCon: b.overCon,
      addReplace: b.addReplace,
      totalReq: b.totalReq,
      storeRcvd: b.storeRcvd,
      rcvdBal: b.rcvdBal,
      cuttingSupply: b.cuttingSupply,
      storeInHand: b.storeInHand,
      reqSupBal: b.reqSupBal,
      remarks: b.remarks.size > 0 ? Array.from(b.remarks).join(', ') : '',
    });

    const colorAccMap = new Map<
      string,
      {
        color: string;
        files: Set<string>;
        pos: Set<string>;
        styles: Set<string>;
        sizeBuckets: Map<string, MutableBucket>;
        bindingBuckets: Map<string, MutableBucket>;
      }
    >();

    filteredRows.forEach((r) => {
      const colorName = (r.COLOR || '').trim();
      if (!colorName || colorName === '-' || colorName === 'TOTAL' || r._isTotalRow) return;

      if (!colorAccMap.has(colorName)) {
        colorAccMap.set(colorName, {
          color: colorName,
          files: new Set<string>(),
          pos: new Set<string>(),
          styles: new Set<string>(),
          sizeBuckets: new Map<string, MutableBucket>(),
          bindingBuckets: new Map<string, MutableBucket>(),
        });
      }

      const acc = colorAccMap.get(colorName)!;
      if (r['File No'] && r['File No'] !== '-') acc.files.add(r['File No']);
      if (r.PO && r.PO !== '-') acc.pos.add(r.PO);
      if (r.STYLE && r.STYLE !== '-') acc.styles.add(r.STYLE);

      const rawSize = (r.SIZE || '-').trim();
      const sizeKey = rawSize.toUpperCase();

      if (r._isCrossRow || isBindingOrCrossSize(rawSize)) {
        if (!acc.bindingBuckets.has(sizeKey)) {
          acc.bindingBuckets.set(sizeKey, createBucket());
        }
        addRowToBucket(acc.bindingBuckets.get(sizeKey)!, r);
      } else {
        if (!acc.sizeBuckets.has(sizeKey)) {
          acc.sizeBuckets.set(sizeKey, createBucket());
        }
        addRowToBucket(acc.sizeBuckets.get(sizeKey)!, r);
      }
    });

    return Array.from(colorAccMap.values()).map((acc) => {
      const sortedSizeEntries = Array.from(acc.sizeBuckets.entries()).sort(([a], [b]) => {
        const oa = getSizeOrderIndex(a);
        const ob = getSizeOrderIndex(b);
        if (oa !== ob) return oa - ob;
        return 0;
      });

      const sizeRows = sortedSizeEntries.map(([sz, bucket]) => finalizeBucket(sz, bucket));

      // Sum S-2XL (all body size rows) for the Color Total row
      const totalBucket = createBucket();
      sizeRows.forEach((sr) => {
        totalBucket.fileReq += sr.fileReq;
        totalBucket.overCon += sr.overCon;
        totalBucket.addReplace += sr.addReplace;
        totalBucket.totalReq += sr.totalReq;
        totalBucket.storeRcvd += sr.storeRcvd;
        totalBucket.rcvdBal += sr.rcvdBal;
        totalBucket.cuttingSupply += sr.cuttingSupply;
        totalBucket.storeInHand += sr.storeInHand;
        totalBucket.reqSupBal += sr.reqSupBal;
      });
      const sizeTotal = finalizeBucket('Total (S–2XL)', totalBucket);

      const bindingRows = Array.from(acc.bindingBuckets.entries()).map(([lbl, bucket]) =>
        finalizeBucket(lbl, bucket)
      );

      const bindingReq = bindingRows.reduce((s, b) => s + b.totalReq, 0);
      const bindingRcvd = bindingRows.reduce((s, b) => s + b.storeRcvd, 0);
      const bindingBal = bindingRows.reduce((s, b) => s + b.rcvdBal, 0);
      const bindingAddRep = bindingRows.reduce((s, b) => s + b.addReplace, 0);

      return {
        color: acc.color,
        files: Array.from(acc.files),
        pos: Array.from(acc.pos),
        styles: Array.from(acc.styles),
        sizeRows,
        sizeTotal,
        bindingRows,
        grandReq: sizeTotal.totalReq + bindingReq,
        grandRcvd: sizeTotal.storeRcvd + bindingRcvd,
        grandBal: sizeTotal.rcvdBal + bindingBal,
        grandAddReplace: sizeTotal.addReplace + bindingAddRep,
      };
    });
  }, [filteredRows]);

  const summarizeColorSection = (sec: ColorSection) => {
    const sourceRows =
      !hasRowNarrowFilter && sec.totalRows.length > 0
        ? [...sec.totalRows, ...sec.crossRows]
        : [...sec.detailRows, ...sec.crossRows];
    let totalReq = 0;
    let storeRcvd = 0;
    let rcvdBal = 0;
    let cuttingSupply = 0;
    let storeInHand = 0;
    let reqSupBal = 0;
    let addReplace = 0;

    sourceRows.forEach((r) => {
      totalReq += r._totalReqNum || 0;
      storeRcvd += r._storeRcvdNum || 0;
      rcvdBal += r._rcvdBalNum || 0;
      cuttingSupply += r._cuttingSupplyNum || 0;
      storeInHand += r._storeInHandNum || 0;
      reqSupBal += r._reqSupBalNum || 0;
      addReplace += r._addReplaceNum || 0;
    });

    return {
      totalReq,
      storeRcvd,
      rcvdBal,
      cuttingSupply,
      storeInHand,
      reqSupBal,
      addReplace,
    };
  };

  // Aggregate KPI totals across visible color sections
  const totals = useMemo(() => {
    let totalReq = 0;
    let storeRcvd = 0;
    let rcvdBal = 0;
    let cuttingSupply = 0;
    let storeInHand = 0;
    let reqSupBal = 0;
    let colorCount = 0;
    let detailRowCount = 0;

    blocks.forEach((b) => {
      b.colorSections.forEach((sec) => {
        colorCount += 1;
        detailRowCount += sec.detailRows.length + sec.crossRows.length;
        const s = summarizeColorSection(sec);
        totalReq += s.totalReq;
        storeRcvd += s.storeRcvd;
        rcvdBal += s.rcvdBal;
        cuttingSupply += s.cuttingSupply;
        storeInHand += s.storeInHand;
        reqSupBal += s.reqSupBal;
      });
    });

    return {
      blockCount: blocks.length,
      colorCount,
      detailRowCount,
      totalReq,
      storeRcvd,
      rcvdBal,
      cuttingSupply,
      storeInHand,
      reqSupBal,
    };
  }, [blocks, hasRowNarrowFilter]);

  const renderMetricCell = (
    valStr: string,
    numVal?: number,
    emphasis?: 'req' | 'rcvd' | 'bal' | 'hand',
    isTotal = false
  ) => {
    const num = numVal ?? 0;
    let toneClass = 'text-slate-700 font-bold';
    if (num < 0) {
      toneClass = 'text-rose-900 font-extrabold bg-rose-100/80';
    } else if (num > 0) {
      if (emphasis === 'req') toneClass = 'text-blue-950 font-extrabold bg-blue-100/70';
      else if (emphasis === 'rcvd') toneClass = 'text-emerald-950 font-extrabold bg-emerald-100/70';
      else if (emphasis === 'hand') toneClass = 'text-indigo-950 font-extrabold bg-indigo-100/70';
      else if (emphasis === 'bal') toneClass = 'text-amber-950 font-extrabold bg-amber-100/80';
      else toneClass = 'text-slate-950 font-extrabold';
    }
    return (
      <td
        className={`px-1 xl:px-2 2xl:px-3 py-2 xl:py-2.5 ${
          isTotal ? 'text-xs xl:text-sm font-extrabold' : 'text-[11px] xl:text-xs 2xl:text-sm'
        } font-mono tabular-nums text-center border border-slate-300 break-words ${toneClass}`}
      >
        {valStr || '-'}
      </td>
    );
  };

  const renderMobileMetricGrid = (metrics: {
    fileReq: string;
    fileReqNum?: number;
    overCon: string;
    overConNum?: number;
    addRep: string;
    addRepNum?: number;
    totalReq: string;
    totalReqNum?: number;
    storeRcvd: string;
    storeRcvdNum?: number;
    rcvdBal: string;
    rcvdBalNum?: number;
    cutSup: string;
    cutSupNum?: number;
    inHand: string;
    inHandNum?: number;
    reqSupBal: string;
    reqSupBalNum?: number;
  }) => {
    const items = [
      { label: 'File Req', val: metrics.fileReq || '-', num: metrics.fileReqNum ?? 0, tone: 'bg-slate-50 text-slate-900 border-slate-200' },
      { label: 'Over Con', val: metrics.overCon || '-', num: metrics.overConNum ?? 0, tone: 'bg-slate-50 text-slate-900 border-slate-200' },
      {
        label: 'Add/Rep',
        val: metrics.addRep || '-',
        num: metrics.addRepNum ?? 0,
        tone:
          (metrics.addRepNum ?? 0) < 0
            ? 'bg-rose-50 text-rose-900 border-rose-200'
            : (metrics.addRepNum ?? 0) > 0
              ? 'bg-amber-50 text-amber-950 border-amber-200'
              : 'bg-slate-50 text-slate-700 border-slate-200',
      },
      {
        label: 'Total Req',
        val: metrics.totalReq || '-',
        num: metrics.totalReqNum ?? 0,
        tone: (metrics.totalReqNum ?? 0) > 0 ? 'bg-blue-50 text-blue-950 border-blue-200' : 'bg-slate-50 text-slate-700 border-slate-200',
      },
      {
        label: 'Store Rcvd',
        val: metrics.storeRcvd || '-',
        num: metrics.storeRcvdNum ?? 0,
        tone: (metrics.storeRcvdNum ?? 0) > 0 ? 'bg-emerald-50 text-emerald-950 border-emerald-200' : 'bg-slate-50 text-slate-700 border-slate-200',
      },
      {
        label: 'Rcvd Bal',
        val: metrics.rcvdBal || '-',
        num: metrics.rcvdBalNum ?? 0,
        tone:
          (metrics.rcvdBalNum ?? 0) < 0
            ? 'bg-rose-100 text-rose-900 border-rose-300'
            : (metrics.rcvdBalNum ?? 0) > 0
              ? 'bg-amber-50 text-amber-950 border-amber-200'
              : 'bg-slate-50 text-slate-700 border-slate-200',
      },
      { label: 'Cut Supply', val: metrics.cutSup || '-', num: metrics.cutSupNum ?? 0, tone: 'bg-slate-50 text-slate-900 border-slate-200' },
      {
        label: 'In Hand',
        val: metrics.inHand || '-',
        num: metrics.inHandNum ?? 0,
        tone: (metrics.inHandNum ?? 0) > 0 ? 'bg-indigo-50 text-indigo-950 border-indigo-200' : 'bg-slate-50 text-slate-700 border-slate-200',
      },
      {
        label: 'Req-Sup Bal',
        val: metrics.reqSupBal || '-',
        num: metrics.reqSupBalNum ?? 0,
        tone:
          (metrics.reqSupBalNum ?? 0) < 0
            ? 'bg-rose-100 text-rose-900 border-rose-300'
            : (metrics.reqSupBalNum ?? 0) > 0
              ? 'bg-amber-50 text-amber-950 border-amber-200'
              : 'bg-slate-50 text-slate-700 border-slate-200',
      },
    ];

    return (
      <div className="grid grid-cols-3 gap-1.5">
        {items.map((it) => (
          <div
            key={it.label}
            className={`px-2 py-1.5 rounded-lg border text-center min-w-0 ${it.tone}`}
          >
            <span className="block text-[9px] font-extrabold uppercase tracking-wider opacity-75 truncate">
              {it.label}
            </span>
            <span className="block text-xs font-mono font-extrabold tabular-nums truncate mt-0.5">
              {it.val}
            </span>
          </div>
        ))}
      </div>
    );
  };

  const activeFilterSummary = useMemo(() => {
    const parts: string[] = [];
    if (selectedFileNo !== 'ALL') parts.push(`File: ${selectedFileNo}`);
    if (selectedPo !== 'ALL') parts.push(`PO: ${selectedPo}`);
    if (selectedStyle !== 'ALL') parts.push(`Style: ${selectedStyle}`);
    if (selectedColor !== 'ALL') parts.push(`Color: ${selectedColor}`);
    if (selectedSize !== 'ALL') parts.push(`Size: ${selectedSize}`);
    if (statusFilter !== 'ALL') parts.push(`Status: ${statusFilter}`);
    if (effectiveQuery) parts.push(`Search: "${effectiveQuery}"`);
    return parts.length > 0 ? parts.join(' | ') : 'All Files, POs & Colors';
  }, [
    selectedFileNo,
    selectedPo,
    selectedStyle,
    selectedColor,
    selectedSize,
    statusFilter,
    effectiveQuery,
  ]);

  const defaultExportTitle = useMemo(() => {
    const scopeLabel =
      exportScope === 'summary'
        ? 'Color_Summary'
        : exportScope === 'grouped'
          ? 'Color_Sections'
          : 'Sheet_Table';
    const poPart = selectedPo !== 'ALL' ? `_PO_${selectedPo}` : '';
    const colorPart = selectedColor !== 'ALL' ? `_${selectedColor}` : '';
    return `BR_Fabric_${scopeLabel}${poPart}${colorPart}`;
  }, [exportScope, selectedPo, selectedColor]);

  const openExportModal = () => {
    setExportScope(viewMode);
    setCustomReportTitle('');
    setExportFeedback(null);
    setShowExportModal(true);
  };

  const toggleExportColumn = (key: BrFabricColumnKey) => {
    setSelectedExportCols((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const handleRunExport = (format: 'pdf' | 'excel' | 'jpeg') => {
    if (selectedExportCols.length === 0) {
      setExportFeedback({ type: 'error', text: 'Please select at least 1 column to export.' });
      return;
    }
    if (filteredRows.length === 0) {
      setExportFeedback({ type: 'error', text: 'No matching fabric rows available to export.' });
      return;
    }

    setExportFeedback(null);
    setIsExporting(format);
    try {
      const payload = {
        mode: exportScope,
        reportTitle: (customReportTitle || defaultExportTitle).trim(),
        filterSummary: activeFilterSummary,
        selectedColumns: selectedExportCols,
        generatedAt: new Date(),
        totals,
        colorSummaries,
        blocks,
        flatRows: filteredRows,
      };

      if (format === 'excel') {
        const res = exportBrFabricExcel(payload);
        setExportFeedback({
          type: 'success',
          text: `Excel (.xlsx) downloaded — ${res.rowCount} rows exported.`,
        });
      } else if (format === 'pdf') {
        const res = exportBrFabricPdf(payload);
        setExportFeedback({
          type: 'success',
          text: `PDF (.pdf) downloaded — ${res.rowCount} rows exported.`,
        });
      } else {
        const res = exportBrFabricJpeg(payload);
        setExportFeedback({
          type: 'success',
          text:
            res.pageCount > 1
              ? `Downloaded ${res.pageCount} JPEG image parts (${res.rowCount} rows).`
              : `JPEG (.jpg) downloaded — ${res.rowCount} rows exported.`,
        });
      }
    } catch (err) {
      setExportFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to export report.',
      });
    } finally {
      setIsExporting(null);
    }
  };

  if (isLoading && rows.length === 0) {
    return (
      <div className="bg-white rounded-xl border border-slate-300 py-20 text-center text-slate-600">
        <div className="inline-block animate-spin rounded-full h-8 w-8 border-4 border-slate-900 border-t-transparent mb-3" />
        <p className="font-bold text-sm">Loading BR FABRIC UPDATE from Google Sheets...</p>
      </div>
    );
  }

  return (
    <div className="space-y-3.5 sm:space-y-5">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <div className="bg-white p-3 sm:p-5 rounded-xl border border-slate-300 flex items-center justify-between gap-2 sm:gap-3">
          <div className="min-w-0">
            <p className="text-[10px] sm:text-xs font-bold text-slate-500 uppercase tracking-wider truncate">PO / Colors</p>
            <p className="text-base sm:text-2xl md:text-3xl font-extrabold text-slate-900 font-mono tabular-nums mt-0.5 sm:mt-1 truncate">
              {totals.blockCount}{' '}
              <span className="text-xs sm:text-sm font-bold text-slate-500">PO</span> · {totals.colorCount}{' '}
              <span className="text-xs sm:text-sm font-bold text-slate-500">Clr</span>
            </p>
            <p className="text-[11px] sm:text-xs font-semibold text-slate-600 mt-0.5 sm:mt-1 truncate">
              {totals.detailRowCount} size rows
            </p>
          </div>
          <div className="h-9 w-9 sm:h-12 sm:w-12 rounded-xl bg-blue-50 text-blue-700 border border-blue-300 flex items-center justify-center shrink-0">
            <Layers size={18} className="sm:hidden" />
            <Layers size={22} className="hidden sm:block" />
          </div>
        </div>

        <div className="bg-white p-3 sm:p-5 rounded-xl border border-slate-300 flex items-center justify-between gap-2 sm:gap-3">
          <div className="min-w-0">
            <p className="text-[10px] sm:text-xs font-bold text-slate-500 uppercase tracking-wider truncate">Total Req Qty</p>
            <p className="text-base sm:text-2xl md:text-3xl font-extrabold text-blue-900 font-mono tabular-nums mt-0.5 sm:mt-1 truncate">
              {fmtKg(totals.totalReq)} <span className="text-xs sm:text-sm font-bold text-slate-500">Kg</span>
            </p>
            <p className="text-[11px] sm:text-xs font-semibold text-slate-600 mt-0.5 sm:mt-1 truncate">
              {totals.colorCount} color group(s)
            </p>
          </div>
          <div className="h-9 w-9 sm:h-12 sm:w-12 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-300 flex items-center justify-center shrink-0">
            <Package size={18} className="sm:hidden" />
            <Package size={22} className="hidden sm:block" />
          </div>
        </div>

        <div className="bg-white p-3 sm:p-5 rounded-xl border border-slate-300 flex items-center justify-between gap-2 sm:gap-3">
          <div className="min-w-0">
            <p className="text-[10px] sm:text-xs font-bold text-slate-500 uppercase tracking-wider truncate">Store Received</p>
            <p className="text-base sm:text-2xl md:text-3xl font-extrabold text-emerald-800 font-mono tabular-nums mt-0.5 sm:mt-1 truncate">
              {fmtKg(totals.storeRcvd)} <span className="text-xs sm:text-sm font-bold text-slate-500">Kg</span>
            </p>
            <p className="text-[11px] sm:text-xs font-semibold text-slate-600 mt-0.5 sm:mt-1 truncate">
              Bal:{' '}
              <span
                className={`font-mono font-bold ${
                  totals.rcvdBal < 0 ? 'text-rose-700' : 'text-slate-800'
                }`}
              >
                {fmtKg(totals.rcvdBal)} Kg
              </span>
            </p>
          </div>
          <div className="h-9 w-9 sm:h-12 sm:w-12 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-300 flex items-center justify-center shrink-0">
            <Package size={18} className="sm:hidden" />
            <Package size={22} className="hidden sm:block" />
          </div>
        </div>

        <div className="bg-slate-900 text-white p-3 sm:p-5 rounded-xl border border-slate-800 flex items-center justify-between gap-2 sm:gap-3">
          <div className="min-w-0">
            <p className="text-[10px] sm:text-xs font-bold text-slate-400 uppercase tracking-wider truncate">Supply / In Hand</p>
            <p className="text-sm sm:text-xl md:text-2xl font-extrabold text-emerald-400 font-mono tabular-nums mt-0.5 sm:mt-1 truncate">
              {fmtKg(totals.cuttingSupply)} <span className="text-[10px] sm:text-xs text-slate-400">Kg</span> ·{' '}
              {fmtKg(totals.storeInHand)} <span className="text-[10px] sm:text-xs text-slate-400">Kg</span>
            </p>
            <p className="text-[11px] sm:text-xs font-semibold text-slate-300 mt-0.5 sm:mt-1 truncate">
              Req-Sup Bal: <span className="font-mono font-bold text-amber-300">{fmtKg(totals.reqSupBal)} Kg</span>
            </p>
          </div>
        </div>
      </div>

      {/* Search Box + Multi-Field Filtering System Directly Underneath */}
      <div className="bg-white p-3 sm:p-4 rounded-xl border border-slate-300 space-y-3 sm:space-y-4">
        {/* Top Row: Search Box & View Mode Toggle */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 sm:left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <input
              type="text"
              value={localSearch}
              onChange={(e) => setLocalSearch(e.target.value)}
              placeholder="Search File No, PO, Style, Color, Size, Dia..."
              className="w-full min-h-[42px] pl-9 sm:pl-10 pr-9 sm:pr-10 py-2 sm:py-2.5 bg-slate-50 focus:bg-white border border-slate-300 rounded-lg text-sm font-semibold text-slate-900 focus:ring-2 focus:ring-blue-600 focus:border-blue-600 outline-none"
            />
            {localSearch && (
              <button
                onClick={() => setLocalSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-800 cursor-pointer p-1.5"
                title="Clear search"
              >
                <X size={15} />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="w-full sm:w-auto grid grid-cols-2 sm:flex items-center bg-slate-100 p-1 rounded-lg border border-slate-300">
              <button
                onClick={() => setViewMode('grouped')}
                className={`min-h-[36px] px-2 sm:px-3 py-1.5 rounded-md text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  viewMode === 'grouped' ? 'bg-slate-900 text-white' : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                <LayoutGrid size={14} className="shrink-0" />
                <span className="truncate">Color Sections ({totals.colorCount})</span>
              </button>
              <button
                onClick={() => setViewMode('flat')}
                className={`min-h-[36px] px-2 sm:px-3 py-1.5 rounded-md text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  viewMode === 'flat' ? 'bg-slate-900 text-white' : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                <TableIcon size={14} className="shrink-0" />
                <span className="truncate">Sheet Table ({filteredRows.length})</span>
              </button>
            </div>

            <button
              onClick={openExportModal}
              disabled={filteredRows.length === 0}
              className="w-full sm:w-auto min-h-[42px] px-3.5 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition cursor-pointer shrink-0"
              title="Generate PDF, Excel or JPEG report with column selection"
            >
              <Download size={14} className="shrink-0" />
              <span>Export Report (PDF / Excel / JPEG)</span>
            </button>
          </div>
        </div>

        {/* Filtering System Under Search Box */}
        <div className="pt-2.5 sm:pt-3 border-t border-slate-200 space-y-2.5 sm:space-y-3">
          {/* Color Quick-Filter Strip + Combined All-Files Color Summary Tab (wraps cleanly on all devices, no bottom slider) */}
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-extrabold uppercase tracking-wider text-slate-600 mr-1 whitespace-nowrap shrink-0">
              <Filter size={13} className="text-blue-700" />
              Color:
            </span>

            <button
              onClick={() => {
                setSelectedColor('ALL');
                if (viewMode === 'summary') setViewMode('grouped');
              }}
              className={`min-h-[34px] px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer whitespace-nowrap shrink-0 ${
                selectedColor === 'ALL' && viewMode !== 'summary'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 text-slate-800 border-slate-300 hover:bg-slate-100'
              }`}
            >
              All ({filterOptions.colors.length})
            </button>

            <button
              onClick={() => setViewMode(viewMode === 'summary' ? 'grouped' : 'summary')}
              className={`min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold border transition cursor-pointer whitespace-nowrap shrink-0 ${
                viewMode === 'summary'
                  ? 'bg-indigo-700 text-white border-indigo-800 shadow-xs'
                  : 'bg-indigo-50 text-indigo-800 border-indigo-300 hover:bg-indigo-100'
              }`}
              title="Combine all matching Files, POs & Styles into Color-Wise Total Summary (S–2XL + Binding)"
            >
              <Layers size={13} className="shrink-0" />
              <span>Color Summary (All Files · {colorSummaries.length})</span>
            </button>

            <span className="h-5 w-px bg-slate-300 mx-0.5 shrink-0" aria-hidden="true" />

            {filterOptions.colors.map(({ name, count, theme }) => {
              const active = selectedColor === name;
              return (
                <button
                  key={name}
                  onClick={() => setSelectedColor(active ? 'ALL' : name)}
                  className={`min-h-[34px] inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer whitespace-nowrap shrink-0 ${
                    active
                      ? `${theme.headerBg} ${theme.headerText} ${theme.outerBorder}`
                      : 'bg-white text-slate-800 border-slate-300 hover:border-slate-500 hover:bg-slate-50'
                  }`}
                >
                  <span
                    className={`h-3 w-3 rounded-sm border border-slate-400/70 shrink-0 ${
                      active ? 'ring-1 ring-white' : ''
                    }`}
                    style={{ backgroundColor: theme.swatchHex }}
                    aria-hidden="true"
                  />
                  <span>{name}</span>
                  <span className={`font-mono text-[11px] ${active ? theme.headerMuted : 'text-slate-500'}`}>
                    ({count})
                  </span>
                </button>
              );
            })}
          </div>

          {/* Dropdown Filters Grid (File No / PO / Style / Size / Stock Status / Reset) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 items-end">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                File No
              </label>
              <select
                value={selectedFileNo}
                onChange={(e) => setSelectedFileNo(e.target.value)}
                className="w-full px-2.5 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-bold text-slate-900 focus:bg-white focus:ring-2 focus:ring-blue-600 outline-none"
              >
                <option value="ALL">All Files ({filterOptions.files.length})</option>
                {filterOptions.files.map((f) => (
                  <option key={f} value={f}>
                    File {f}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                PO Number
              </label>
              <select
                value={selectedPo}
                onChange={(e) => setSelectedPo(e.target.value)}
                className="w-full px-2.5 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-bold text-slate-900 focus:bg-white focus:ring-2 focus:ring-blue-600 outline-none"
              >
                <option value="ALL">All POs ({filterOptions.pos.length})</option>
                {filterOptions.pos.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                Style
              </label>
              <select
                value={selectedStyle}
                onChange={(e) => setSelectedStyle(e.target.value)}
                className="w-full px-2.5 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-bold text-slate-900 focus:bg-white focus:ring-2 focus:ring-blue-600 outline-none"
              >
                <option value="ALL">All Styles ({filterOptions.styles.length})</option>
                {filterOptions.styles.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                Size
              </label>
              <select
                value={selectedSize}
                onChange={(e) => setSelectedSize(e.target.value)}
                className="w-full px-2.5 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-bold text-slate-900 focus:bg-white focus:ring-2 focus:ring-blue-600 outline-none"
              >
                <option value="ALL">All Sizes</option>
                {filterOptions.sizes.map((sz) => (
                  <option key={sz} value={sz}>
                    {sz}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                Stock / Balance
              </label>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full px-2.5 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs font-bold text-slate-900 focus:bg-white focus:ring-2 focus:ring-blue-600 outline-none"
              >
                <option value="ALL">All Stock Status</option>
                <option value="PENDING_RCV">Pending Receive (Bal &lt; 0)</option>
                <option value="HAS_RCVD">Store Received (&gt; 0 Kg)</option>
                <option value="HAS_IN_HAND">Store In Hand (&gt; 0 Kg)</option>
                <option value="HAS_SUPPLY">Cutting Supply (&gt; 0 Kg)</option>
                <option value="HAS_ADD_REP">Need Add / Replace (&gt; 0)</option>
                <option value="HAS_REMARKS">Has Remarks</option>
              </select>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={resetAllFilters}
                disabled={!hasAnyActiveFilter}
                className={`w-full px-3 py-2 rounded-lg text-xs font-bold border flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                  hasAnyActiveFilter
                    ? 'bg-rose-50 text-rose-800 border-rose-300 hover:bg-rose-100'
                    : 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                }`}
              >
                <RotateCcw size={13} />
                <span>Reset Filters</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Content Display */}
      {blocks.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-300 py-16 px-4 text-center space-y-3">
          <p className="text-sm font-bold text-slate-700">
            {rows.length === 0
              ? 'No fabric update rows synced yet from BR FABRIC UPDATE.'
              : 'No matching fabric update rows found for your current filters.'}
          </p>
          {rows.length === 0 ? (
            <button
              onClick={onRefresh}
              className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-bold cursor-pointer"
            >
              Sync Sheet Now
            </button>
          ) : (
            <button
              onClick={resetAllFilters}
              className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-bold cursor-pointer"
            >
              Reset All Filters
            </button>
          )}
        </div>
      ) : viewMode === 'summary' ? (
        /* Combined Color-Wise Total Summary across all Styles, POs & File Nos */
        <div className="space-y-4 sm:space-y-6">
          <div className="bg-slate-900 text-white rounded-xl border border-slate-800 px-3.5 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="font-extrabold uppercase tracking-wide text-amber-300">
                Combined Color-Wise Summary
              </span>
              <span className="text-slate-300 font-semibold">
                All matching Files ({filterOptions.files.length}), POs ({filterOptions.pos.length}) &amp; Styles ({filterOptions.styles.length}) combined · S–2XL Total + Binding below Total
              </span>
            </div>
            <div className="flex items-center gap-3">
              <span className="font-mono font-bold text-emerald-300">
                {colorSummaries.length} Color(s)
              </span>
              <button
                onClick={() => setViewMode('grouped')}
                className="px-2.5 py-1 rounded-md bg-white/10 hover:bg-white/20 text-white text-xs font-bold border border-white/20 transition cursor-pointer whitespace-nowrap"
              >
                ← File-Wise View
              </button>
            </div>
          </div>

          {colorSummaries.map((cs, csIdx) => {
            const theme = colorThemeLookup.get(cs.color) || getColorTheme(cs.color, csIdx);
            const fmtKgCell = (val: number) => `${fmtKg(val)} Kg`;
            const fmtPlainCell = (val: number) => fmtKg(val);

            return (
              <section
                key={`combined-color-${cs.color}`}
                className={`rounded-xl border-2 ${theme.outerBorder} overflow-hidden bg-white shadow-xs`}
              >
                {/* Distinct Color Header Strip with Combined File / PO / Style Info */}
                <div
                  className={`${theme.headerBg} ${theme.headerText} px-3.5 sm:px-5 py-3 sm:py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 sm:gap-3`}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2.5 sm:gap-3 flex-wrap">
                      <span
                        className={`h-5 w-5 rounded border border-white/70 ring-2 ${theme.swatchRing} shrink-0`}
                        style={{ backgroundColor: theme.swatchHex }}
                        aria-hidden="true"
                      />
                      <h3 className="text-base sm:text-lg font-extrabold tracking-wide uppercase">
                        {cs.color}
                      </h3>
                      <span className={`text-xs font-mono font-bold ${theme.headerMuted}`}>
                        · {cs.files.length} File(s) · {cs.pos.length} PO(s) · {cs.styles.length} Style(s)
                      </span>
                    </div>
                    <p className={`text-[11px] sm:text-xs font-mono ${theme.headerMuted} break-words`}>
                      Files: {cs.files.join(', ') || '-'} · POs: {cs.pos.join(', ') || '-'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 sm:gap-x-5 gap-y-1 text-xs sm:text-sm font-mono tabular-nums">
                    <span>
                      <span className={theme.headerMuted}>S–2XL Req:</span>{' '}
                      <strong className="font-extrabold">{fmtKg(cs.sizeTotal.totalReq)} Kg</strong>
                    </span>
                    {cs.bindingRows.length > 0 && (
                      <span>
                        <span className={theme.headerMuted}>Binding:</span>{' '}
                        <strong className="font-extrabold">
                          {fmtKg(cs.bindingRows.reduce((s, b) => s + b.totalReq, 0))} Kg
                        </strong>
                      </span>
                    )}
                    <span>
                      <span className={theme.headerMuted}>Total Req:</span>{' '}
                      <strong className="font-extrabold">{fmtKg(cs.grandReq)} Kg</strong>
                    </span>
                    <span>
                      <span className={theme.headerMuted}>Rcvd:</span>{' '}
                      <strong className="font-extrabold">{fmtKg(cs.grandRcvd)} Kg</strong>
                    </span>
                    <span>
                      <span className={theme.headerMuted}>Bal:</span>{' '}
                      <strong className={`font-extrabold ${cs.grandBal < 0 ? 'text-rose-200' : ''}`}>
                        {fmtKg(cs.grandBal)} Kg
                      </strong>
                    </span>
                  </div>
                </div>

                {/* Combined Color Size Matrix — Device-Adjusted Layout (No Bottom Slider) */}
                {/* Mobile / Tablet Card Grid (< lg) */}
                <div className="lg:hidden p-2.5 sm:p-3.5 bg-slate-100/70 space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {cs.sizeRows.map((sr, idx) => (
                      <div
                        key={`mob-${cs.color}-sz-${sr.label}`}
                        className={`rounded-xl border border-slate-300 p-2.5 space-y-2 ${
                          idx % 2 === 0 ? theme.rowEvenBg : theme.rowOddBg
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-200">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="px-2 py-0.5 rounded bg-slate-900 text-white text-xs font-extrabold">
                              {sr.label}
                            </span>
                            <span className="text-xs font-mono font-bold text-slate-700 truncate">
                              Dia: {sr.dias}
                            </span>
                          </div>
                          {sr.remarks && (
                            <span className="text-[11px] font-semibold text-slate-600 truncate max-w-[140px]">
                              {sr.remarks}
                            </span>
                          )}
                        </div>
                        {renderMobileMetricGrid({
                          fileReq: fmtKgCell(sr.fileReq),
                          fileReqNum: sr.fileReq,
                          overCon: fmtPlainCell(sr.overCon),
                          overConNum: sr.overCon,
                          addRep: fmtPlainCell(sr.addReplace),
                          addRepNum: sr.addReplace,
                          totalReq: fmtKgCell(sr.totalReq),
                          totalReqNum: sr.totalReq,
                          storeRcvd: fmtKgCell(sr.storeRcvd),
                          storeRcvdNum: sr.storeRcvd,
                          rcvdBal: fmtKgCell(sr.rcvdBal),
                          rcvdBalNum: sr.rcvdBal,
                          cutSup: fmtKgCell(sr.cuttingSupply),
                          cutSupNum: sr.cuttingSupply,
                          inHand: fmtKgCell(sr.storeInHand),
                          inHandNum: sr.storeInHand,
                          reqSupBal: fmtKgCell(sr.reqSupBal),
                          reqSupBalNum: sr.reqSupBal,
                        })}
                      </div>
                    ))}

                    {cs.sizeRows.length > 0 && (
                      <div
                        className={`sm:col-span-2 rounded-xl border-2 border-slate-400 p-3 space-y-2 ${theme.totalBg}`}
                      >
                        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-400/60">
                          <span className="text-xs font-extrabold uppercase tracking-wider text-slate-950">
                            {cs.color} Total ({selectedSize !== 'ALL' ? selectedSize : 'S–2XL'})
                          </span>
                          <span className="text-xs font-mono font-extrabold text-blue-950">
                            Req: {fmtKgCell(cs.sizeTotal.totalReq)}
                          </span>
                        </div>
                        {renderMobileMetricGrid({
                          fileReq: fmtKgCell(cs.sizeTotal.fileReq),
                          fileReqNum: cs.sizeTotal.fileReq,
                          overCon: fmtPlainCell(cs.sizeTotal.overCon),
                          overConNum: cs.sizeTotal.overCon,
                          addRep: fmtPlainCell(cs.sizeTotal.addReplace),
                          addRepNum: cs.sizeTotal.addReplace,
                          totalReq: fmtKgCell(cs.sizeTotal.totalReq),
                          totalReqNum: cs.sizeTotal.totalReq,
                          storeRcvd: fmtKgCell(cs.sizeTotal.storeRcvd),
                          storeRcvdNum: cs.sizeTotal.storeRcvd,
                          rcvdBal: fmtKgCell(cs.sizeTotal.rcvdBal),
                          rcvdBalNum: cs.sizeTotal.rcvdBal,
                          cutSup: fmtKgCell(cs.sizeTotal.cuttingSupply),
                          cutSupNum: cs.sizeTotal.cuttingSupply,
                          inHand: fmtKgCell(cs.sizeTotal.storeInHand),
                          inHandNum: cs.sizeTotal.storeInHand,
                          reqSupBal: fmtKgCell(cs.sizeTotal.reqSupBal),
                          reqSupBalNum: cs.sizeTotal.reqSupBal,
                        })}
                      </div>
                    )}

                    {cs.bindingRows.map((br) => (
                      <div
                        key={`mob-${cs.color}-bind-${br.label}`}
                        className="sm:col-span-2 rounded-xl border border-amber-300 bg-amber-50/80 p-2.5 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-amber-200">
                          <div className="flex items-center gap-2">
                            <span className="px-2 py-0.5 rounded bg-amber-700 text-white text-xs font-extrabold uppercase">
                              {br.label}
                            </span>
                            <span className="text-xs font-mono font-bold text-slate-700">
                              Dia: {br.dias}
                            </span>
                          </div>
                          {br.remarks && (
                            <span className="text-[11px] font-semibold text-slate-700 truncate max-w-[160px]">
                              {br.remarks}
                            </span>
                          )}
                        </div>
                        {renderMobileMetricGrid({
                          fileReq: fmtKgCell(br.fileReq),
                          fileReqNum: br.fileReq,
                          overCon: fmtPlainCell(br.overCon),
                          overConNum: br.overCon,
                          addRep: fmtPlainCell(br.addReplace),
                          addRepNum: br.addReplace,
                          totalReq: fmtKgCell(br.totalReq),
                          totalReqNum: br.totalReq,
                          storeRcvd: fmtKgCell(br.storeRcvd),
                          storeRcvdNum: br.storeRcvd,
                          rcvdBal: fmtKgCell(br.rcvdBal),
                          rcvdBalNum: br.rcvdBal,
                          cutSup: fmtKgCell(br.cuttingSupply),
                          cutSupNum: br.cuttingSupply,
                          inHand: fmtKgCell(br.storeInHand),
                          inHandNum: br.storeInHand,
                          reqSupBal: fmtKgCell(br.reqSupBal),
                          reqSupBalNum: br.reqSupBal,
                        })}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Desktop Table Fitted to Width (lg+, No Bottom Slider) */}
                <div className="hidden lg:block w-full overflow-hidden">
                  <table className="w-full text-center border-collapse">
                    <thead>
                      <tr className="bg-slate-100 text-slate-950">
                        {[
                          { label: 'Color', cls: '' },
                          { label: 'Size', cls: '' },
                          { label: 'Dia', cls: '' },
                          { label: 'File Req', cls: '' },
                          { label: 'Over Con', cls: '' },
                          { label: 'Add / Rep', cls: 'bg-amber-50 text-amber-950' },
                          { label: 'Total Req', cls: 'bg-blue-100/80 text-blue-950' },
                          { label: 'Store Rcvd', cls: 'bg-emerald-100/80 text-emerald-950' },
                          { label: 'Rcvd Bal', cls: 'bg-rose-50 text-rose-950' },
                          { label: 'Cutting Sup', cls: '' },
                          { label: 'In Hand', cls: 'bg-indigo-100/80 text-indigo-950' },
                          { label: 'Req-Sup Bal', cls: 'bg-amber-50 text-amber-950' },
                          { label: 'Remarks', cls: '' },
                        ].map((h) => (
                          <th
                            key={h.label}
                            className={`px-1.5 xl:px-2.5 py-2.5 text-[10px] xl:text-[11px] font-extrabold uppercase tracking-tight border border-slate-300 text-center leading-tight ${h.cls}`}
                          >
                            {h.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {cs.sizeRows.map((sr, idx) => (
                        <tr
                          key={`${cs.color}-sz-${sr.label}`}
                          className={`${idx % 2 === 0 ? theme.rowEvenBg : theme.rowOddBg} hover:bg-blue-50/50 transition-colors`}
                        >
                          <td className="px-1.5 xl:px-2.5 py-2 text-xs xl:text-sm font-extrabold text-slate-950 border border-slate-300 text-center [overflow-wrap:anywhere]">
                            <span className="inline-flex items-center justify-center gap-1.5">
                              <span
                                className="h-2.5 w-2.5 rounded-xs border border-slate-500 shrink-0"
                                style={{ backgroundColor: theme.swatchHex }}
                                aria-hidden="true"
                              />
                              <span>{cs.color}</span>
                            </span>
                          </td>
                          <td className="px-1.5 xl:px-2.5 py-2 text-xs xl:text-sm font-extrabold text-slate-950 border border-slate-300 text-center">
                            {sr.label}
                          </td>
                          <td className="px-1.5 xl:px-2.5 py-2 text-xs font-mono tabular-nums text-center font-extrabold text-slate-800 border border-slate-300">
                            {sr.dias}
                          </td>
                          {renderMetricCell(fmtKgCell(sr.fileReq), sr.fileReq)}
                          {renderMetricCell(fmtPlainCell(sr.overCon), sr.overCon)}
                          {renderMetricCell(fmtPlainCell(sr.addReplace), sr.addReplace, 'bal')}
                          {renderMetricCell(fmtKgCell(sr.totalReq), sr.totalReq, 'req')}
                          {renderMetricCell(fmtKgCell(sr.storeRcvd), sr.storeRcvd, 'rcvd')}
                          {renderMetricCell(fmtKgCell(sr.rcvdBal), sr.rcvdBal, 'bal')}
                          {renderMetricCell(fmtKgCell(sr.cuttingSupply), sr.cuttingSupply)}
                          {renderMetricCell(fmtKgCell(sr.storeInHand), sr.storeInHand, 'hand')}
                          {renderMetricCell(fmtKgCell(sr.reqSupBal), sr.reqSupBal, 'bal')}
                          <td className="px-1.5 xl:px-2.5 py-2 text-xs font-semibold text-slate-800 border border-slate-300 text-center max-w-[160px] [overflow-wrap:anywhere]">
                            {sr.remarks || '-'}
                          </td>
                        </tr>
                      ))}

                      {/* Size S-2XL Total Row */}
                      {cs.sizeRows.length > 0 && (
                        <tr className={`${theme.totalBg} font-extrabold text-slate-950 border-t-2 border-slate-400`}>
                          <td
                            colSpan={3}
                            className="px-1.5 xl:px-2.5 py-2.5 text-xs xl:text-sm font-extrabold uppercase tracking-wider text-slate-950 border border-slate-300 text-center"
                          >
                            {cs.color} Total ({selectedSize !== 'ALL' ? selectedSize : 'S–2XL'})
                          </td>
                          {renderMetricCell(fmtKgCell(cs.sizeTotal.fileReq), cs.sizeTotal.fileReq, undefined, true)}
                          {renderMetricCell(fmtPlainCell(cs.sizeTotal.overCon), cs.sizeTotal.overCon, undefined, true)}
                          {renderMetricCell(fmtPlainCell(cs.sizeTotal.addReplace), cs.sizeTotal.addReplace, 'bal', true)}
                          {renderMetricCell(fmtKgCell(cs.sizeTotal.totalReq), cs.sizeTotal.totalReq, 'req', true)}
                          {renderMetricCell(fmtKgCell(cs.sizeTotal.storeRcvd), cs.sizeTotal.storeRcvd, 'rcvd', true)}
                          {renderMetricCell(fmtKgCell(cs.sizeTotal.rcvdBal), cs.sizeTotal.rcvdBal, 'bal', true)}
                          {renderMetricCell(fmtKgCell(cs.sizeTotal.cuttingSupply), cs.sizeTotal.cuttingSupply, undefined, true)}
                          {renderMetricCell(fmtKgCell(cs.sizeTotal.storeInHand), cs.sizeTotal.storeInHand, 'hand', true)}
                          {renderMetricCell(fmtKgCell(cs.sizeTotal.reqSupBal), cs.sizeTotal.reqSupBal, 'bal', true)}
                          <td className="px-1.5 xl:px-2.5 py-2.5 text-xs font-bold text-slate-900 border border-slate-300 text-center">
                            -
                          </td>
                        </tr>
                      )}

                      {/* Binding Row(s) Below Total */}
                      {cs.bindingRows.map((br) => (
                        <tr
                          key={`${cs.color}-bind-${br.label}`}
                          className="bg-amber-50/60 hover:bg-amber-50 text-slate-950 border-t border-slate-300 transition-colors"
                        >
                          <td className="px-1.5 xl:px-2.5 py-2 text-xs xl:text-sm font-extrabold text-slate-950 border border-slate-300 text-center break-words">
                            <span className="inline-flex items-center justify-center gap-1.5">
                              <span
                                className="h-2.5 w-2.5 rounded-xs border border-slate-500 shrink-0"
                                style={{ backgroundColor: theme.swatchHex }}
                                aria-hidden="true"
                              />
                              <span>{cs.color}</span>
                            </span>
                          </td>
                          <td className="px-1.5 xl:px-2.5 py-2 text-xs xl:text-sm font-extrabold uppercase text-amber-950 border border-slate-300 text-center">
                            {br.label}
                          </td>
                          <td className="px-1.5 xl:px-2.5 py-2 text-xs font-mono tabular-nums text-center font-extrabold text-slate-800 border border-slate-300">
                            {br.dias}
                          </td>
                          {renderMetricCell(fmtKgCell(br.fileReq), br.fileReq)}
                          {renderMetricCell(fmtPlainCell(br.overCon), br.overCon)}
                          {renderMetricCell(fmtPlainCell(br.addReplace), br.addReplace, 'bal')}
                          {renderMetricCell(fmtKgCell(br.totalReq), br.totalReq, 'req')}
                          {renderMetricCell(fmtKgCell(br.storeRcvd), br.storeRcvd, 'rcvd')}
                          {renderMetricCell(fmtKgCell(br.rcvdBal), br.rcvdBal, 'bal')}
                          {renderMetricCell(fmtKgCell(br.cuttingSupply), br.cuttingSupply)}
                          {renderMetricCell(fmtKgCell(br.storeInHand), br.storeInHand, 'hand')}
                          {renderMetricCell(fmtKgCell(br.reqSupBal), br.reqSupBal, 'bal')}
                          <td className="px-1.5 xl:px-2.5 py-2 text-xs font-semibold text-slate-800 border border-slate-300 text-center max-w-[160px] break-words">
                            {br.remarks || '-'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            );
          })}
        </div>
      ) : viewMode === 'grouped' ? (
        <div className="space-y-6">
          {blocks.map((block) => (
            <section
              key={block.blockKey}
              className="bg-white rounded-xl border border-slate-300 overflow-hidden"
            >
              {/* PO / File Header Strip */}
              <div className="bg-slate-900 text-white px-3.5 sm:px-5 py-3 sm:py-3.5 flex flex-wrap items-center justify-between gap-2 sm:gap-3">
                <div className="flex flex-wrap items-center gap-x-3 sm:gap-x-5 gap-y-1 text-xs sm:text-sm">
                  <div>
                    <span className="text-slate-400 font-bold uppercase text-[10px] sm:text-xs mr-1">File:</span>
                    <span className="font-mono font-extrabold text-amber-300 text-sm sm:text-base">{block.fileNo}</span>
                  </div>
                  <span className="text-slate-600" aria-hidden="true">/</span>
                  <div>
                    <span className="text-slate-400 font-bold uppercase text-[10px] sm:text-xs mr-1">PO:</span>
                    <span className="font-mono font-extrabold text-white text-sm sm:text-base">{block.po}</span>
                  </div>
                  <span className="text-slate-600" aria-hidden="true">/</span>
                  <div>
                    <span className="text-slate-400 font-bold uppercase text-[10px] sm:text-xs mr-1">Style:</span>
                    <span className="font-extrabold text-emerald-300 text-sm sm:text-base">{block.style}</span>
                  </div>
                </div>
                <span className="text-[11px] sm:text-xs font-mono font-bold text-slate-300">
                  {block.colorSections.length} Color(s)
                </span>
              </div>

              {/* Separate Color-Highlighted Sub-Sections */}
              <div className="p-2.5 sm:p-4 space-y-3.5 sm:space-y-5 bg-slate-100/70">
                {block.colorSections.map((sec, secIdx) => {
                  const theme = colorThemeLookup.get(sec.color) || getColorTheme(sec.color, secIdx);
                  const summary = summarizeColorSection(sec);

                  return (
                    <div
                      key={`${block.blockKey}___${sec.color}`}
                      className={`rounded-xl border-2 ${theme.outerBorder} overflow-hidden bg-white shadow-xs`}
                    >
                      {/* Distinct Color Header Strip */}
                      <div
                        className={`${theme.headerBg} ${theme.headerText} px-3.5 sm:px-4 py-2.5 sm:py-3 flex flex-wrap items-center justify-between gap-2 sm:gap-3`}
                      >
                        <div className="flex items-center gap-3 flex-wrap">
                          <span
                            className={`h-5 w-5 rounded border border-white/70 ring-2 ${theme.swatchRing} shrink-0`}
                            style={{ backgroundColor: theme.swatchHex }}
                            aria-hidden="true"
                          />
                          <h3 className="text-base font-extrabold tracking-wide uppercase">
                            {sec.color}
                          </h3>
                          {sec.crossRows.length > 0 && (
                            <span className={`text-xs sm:text-sm font-mono font-extrabold ${theme.headerMuted}`}>
                              · {(sec.crossRows[0]?.SIZE || 'BINDING').toUpperCase()}: {sec.crossRows.map((c) => c.DIA).filter(Boolean).join(', ')}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 sm:gap-x-5 gap-y-1 text-xs sm:text-sm font-mono tabular-nums">
                          <span>
                            <span className={theme.headerMuted}>Req:</span>{' '}
                            <strong className="font-extrabold">{fmtKg(summary.totalReq)} Kg</strong>
                          </span>
                          <span>
                            <span className={theme.headerMuted}>Rcvd:</span>{' '}
                            <strong className="font-extrabold">{fmtKg(summary.storeRcvd)} Kg</strong>
                          </span>
                          <span>
                            <span className={theme.headerMuted}>Bal:</span>{' '}
                            <strong className={`font-extrabold ${summary.rcvdBal < 0 ? 'text-rose-200' : ''}`}>
                              {fmtKg(summary.rcvdBal)} Kg
                            </strong>
                          </span>
                          {summary.addReplace > 0 && (
                            <span>
                              <span className={theme.headerMuted}>Add/Rep:</span>{' '}
                              <strong className="font-extrabold text-amber-200">{fmtKg(summary.addReplace)}</strong>
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Mobile & Tablet Responsive Cards (< lg, No Bottom Slider) */}
                      <div className="lg:hidden p-2.5 sm:p-3 bg-slate-50/70">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {sec.detailRows.map((row, idx) => (
                            <div
                              key={`mob-${row._uniqueKey || idx}`}
                              className={`rounded-xl border border-slate-300 p-2.5 space-y-2 ${
                                idx % 2 === 0 ? theme.rowEvenBg : theme.rowOddBg
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-200">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="px-2 py-0.5 rounded bg-slate-900 text-white text-xs font-extrabold">
                                    {row.SIZE}
                                  </span>
                                  <span className="text-xs font-mono font-bold text-slate-700 truncate">
                                    Dia: {row.DIA || '-'}
                                  </span>
                                </div>
                                {row.REMARKS && row.REMARKS !== '-' && (
                                  <span className="text-[11px] font-semibold text-slate-600 truncate max-w-[140px]">
                                    {row.REMARKS}
                                  </span>
                                )}
                              </div>
                              {renderMobileMetricGrid({
                                fileReq: row['FILE REQ'],
                                fileReqNum: row._fileReqNum,
                                overCon: row['OVER CON'],
                                overConNum: row._overConNum,
                                addRep: row['Need Additional/ Replace'],
                                addRepNum: row._addReplaceNum,
                                totalReq: row['TOTAL REQ QTY'],
                                totalReqNum: row._totalReqNum,
                                storeRcvd: row['STORE RCVD'],
                                storeRcvdNum: row._storeRcvdNum,
                                rcvdBal: row['RCVD BALANCE'],
                                rcvdBalNum: row._rcvdBalNum,
                                cutSup: row['CUTTING SUPPLY'],
                                cutSupNum: row._cuttingSupplyNum,
                                inHand: row['STORE IN HAND'],
                                inHandNum: row._storeInHandNum,
                                reqSupBal: row['REQ-SUP BALANCE'],
                                reqSupBalNum: row._reqSupBalNum,
                              })}
                            </div>
                          ))}

                          {sec.totalRows.map((totRow, tIdx) => (
                            <div
                              key={`mob-${totRow._uniqueKey || `tot-${tIdx}`}`}
                              className={`sm:col-span-2 rounded-xl border-2 border-slate-400 p-3 space-y-2 ${theme.totalBg}`}
                            >
                              <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-400/60">
                                <span className="text-xs font-extrabold uppercase tracking-wider text-slate-950">
                                  {sec.color} Total
                                </span>
                                {totRow.REMARKS && totRow.REMARKS !== '-' && (
                                  <span className="text-xs font-bold text-slate-800">{totRow.REMARKS}</span>
                                )}
                              </div>
                              {renderMobileMetricGrid({
                                fileReq: totRow['FILE REQ'],
                                fileReqNum: totRow._fileReqNum,
                                overCon: totRow['OVER CON'],
                                overConNum: totRow._overConNum,
                                addRep: totRow['Need Additional/ Replace'],
                                addRepNum: totRow._addReplaceNum,
                                totalReq: totRow['TOTAL REQ QTY'],
                                totalReqNum: totRow._totalReqNum,
                                storeRcvd: totRow['STORE RCVD'],
                                storeRcvdNum: totRow._storeRcvdNum,
                                rcvdBal: totRow['RCVD BALANCE'],
                                rcvdBalNum: totRow._rcvdBalNum,
                                cutSup: totRow['CUTTING SUPPLY'],
                                cutSupNum: totRow._cuttingSupplyNum,
                                inHand: totRow['STORE IN HAND'],
                                inHandNum: totRow._storeInHandNum,
                                reqSupBal: totRow['REQ-SUP BALANCE'],
                                reqSupBalNum: totRow._reqSupBalNum,
                              })}
                            </div>
                          ))}

                          {sec.crossRows.map((crRow, cIdx) => (
                            <div
                              key={`mob-${crRow._uniqueKey || `cross-${cIdx}`}`}
                              className="sm:col-span-2 rounded-xl border border-amber-300 bg-amber-50/80 p-2.5 space-y-2"
                            >
                              <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-amber-200">
                                <div className="flex items-center gap-2">
                                  <span className="px-2 py-0.5 rounded bg-amber-700 text-white text-xs font-extrabold uppercase">
                                    {crRow.SIZE}
                                  </span>
                                  <span className="text-xs font-mono font-bold text-slate-700">
                                    Dia: {crRow.DIA || '-'}
                                  </span>
                                </div>
                                {crRow.REMARKS && crRow.REMARKS !== '-' && (
                                  <span className="text-[11px] font-semibold text-slate-700 truncate max-w-[160px]">
                                    {crRow.REMARKS}
                                  </span>
                                )}
                              </div>
                              {renderMobileMetricGrid({
                                fileReq: crRow['FILE REQ'],
                                fileReqNum: crRow._fileReqNum,
                                overCon: crRow['OVER CON'],
                                overConNum: crRow._overConNum,
                                addRep: crRow['Need Additional/ Replace'],
                                addRepNum: crRow._addReplaceNum,
                                totalReq: crRow['TOTAL REQ QTY'],
                                totalReqNum: crRow._totalReqNum,
                                storeRcvd: crRow['STORE RCVD'],
                                storeRcvdNum: crRow._storeRcvdNum,
                                rcvdBal: crRow['RCVD BALANCE'],
                                rcvdBalNum: crRow._rcvdBalNum,
                                cutSup: crRow['CUTTING SUPPLY'],
                                cutSupNum: crRow._cuttingSupplyNum,
                                inHand: crRow['STORE IN HAND'],
                                inHandNum: crRow._storeInHandNum,
                                reqSupBal: crRow['REQ-SUP BALANCE'],
                                reqSupBalNum: crRow._reqSupBalNum,
                              })}
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Desktop Fitted Color Size Matrix Table (lg+, No Bottom Slider) */}
                      <div className="hidden lg:block w-full overflow-hidden">
                        <table className="w-full text-center border-collapse">
                          <thead>
                            <tr className="bg-slate-100 text-slate-950">
                              {[
                                { label: 'Color', cls: '' },
                                { label: 'Size', cls: '' },
                                { label: 'Dia', cls: '' },
                                { label: 'File Req', cls: '' },
                                { label: 'Over Con', cls: '' },
                                { label: 'Add / Rep', cls: 'bg-amber-50 text-amber-950' },
                                { label: 'Total Req', cls: 'bg-blue-100/80 text-blue-950' },
                                { label: 'Store Rcvd', cls: 'bg-emerald-100/80 text-emerald-950' },
                                { label: 'Rcvd Bal', cls: 'bg-rose-50 text-rose-950' },
                                { label: 'Cutting Sup', cls: '' },
                                { label: 'In Hand', cls: 'bg-indigo-100/80 text-indigo-950' },
                                { label: 'Req-Sup Bal', cls: 'bg-amber-50 text-amber-950' },
                                { label: 'Remarks', cls: '' },
                              ].map((h) => (
                                <th
                                  key={h.label}
                                  className={`px-1.5 xl:px-2.5 py-2.5 text-[10px] xl:text-[11px] font-extrabold uppercase tracking-tight border border-slate-300 text-center leading-tight ${h.cls}`}
                                >
                                  {h.label}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {sec.detailRows.map((row, idx) => (
                              <tr
                                key={row._uniqueKey || idx}
                                className={`${idx % 2 === 0 ? theme.rowEvenBg : theme.rowOddBg} hover:bg-blue-50/50 transition-colors`}
                              >
                                <td className="px-1.5 xl:px-2.5 py-2 text-xs xl:text-sm font-extrabold text-slate-950 border border-slate-300 text-center break-words">
                                  <span className="inline-flex items-center justify-center gap-1.5">
                                    <span
                                      className="h-2.5 w-2.5 rounded-xs border border-slate-500 shrink-0"
                                      style={{ backgroundColor: theme.swatchHex }}
                                      aria-hidden="true"
                                    />
                                    <span>{row.COLOR}</span>
                                  </span>
                                </td>
                                <td className="px-1.5 xl:px-2.5 py-2 text-xs xl:text-sm font-extrabold text-slate-950 border border-slate-300 text-center">
                                  {row.SIZE}
                                </td>
                                <td className="px-1.5 xl:px-2.5 py-2 text-xs font-mono tabular-nums text-center font-extrabold text-slate-800 border border-slate-300">
                                  {row.DIA}
                                </td>
                                {renderMetricCell(row['FILE REQ'], row._fileReqNum)}
                                {renderMetricCell(row['OVER CON'], row._overConNum)}
                                {renderMetricCell(row['Need Additional/ Replace'], row._addReplaceNum, 'bal')}
                                {renderMetricCell(row['TOTAL REQ QTY'], row._totalReqNum, 'req')}
                                {renderMetricCell(row['STORE RCVD'], row._storeRcvdNum, 'rcvd')}
                                {renderMetricCell(row['RCVD BALANCE'], row._rcvdBalNum, 'bal')}
                                {renderMetricCell(row['CUTTING SUPPLY'], row._cuttingSupplyNum)}
                                {renderMetricCell(row['STORE IN HAND'], row._storeInHandNum, 'hand')}
                                {renderMetricCell(row['REQ-SUP BALANCE'], row._reqSupBalNum, 'bal')}
                                <td className="px-1.5 xl:px-2.5 py-2 text-xs font-semibold text-slate-800 border border-slate-300 text-center max-w-[160px] break-words">
                                  {row.REMARKS || '-'}
                                </td>
                              </tr>
                            ))}

                            {sec.totalRows.map((totRow, tIdx) => (
                              <tr
                                key={totRow._uniqueKey || `tot-${tIdx}`}
                                className={`${theme.totalBg} font-extrabold text-slate-950 border-t-2 border-slate-400`}
                              >
                                <td
                                  colSpan={3}
                                  className="px-1.5 xl:px-2.5 py-2.5 text-xs xl:text-sm font-extrabold uppercase tracking-wider text-slate-950 border border-slate-300 text-center"
                                >
                                  {sec.color} Total
                                </td>
                                {renderMetricCell(totRow['FILE REQ'], totRow._fileReqNum, undefined, true)}
                                {renderMetricCell(totRow['OVER CON'], totRow._overConNum, undefined, true)}
                                {renderMetricCell(totRow['Need Additional/ Replace'], totRow._addReplaceNum, 'bal', true)}
                                {renderMetricCell(totRow['TOTAL REQ QTY'], totRow._totalReqNum, 'req', true)}
                                {renderMetricCell(totRow['STORE RCVD'], totRow._storeRcvdNum, 'rcvd', true)}
                                {renderMetricCell(totRow['RCVD BALANCE'], totRow._rcvdBalNum, 'bal', true)}
                                {renderMetricCell(totRow['CUTTING SUPPLY'], totRow._cuttingSupplyNum, undefined, true)}
                                {renderMetricCell(totRow['STORE IN HAND'], totRow._storeInHandNum, 'hand', true)}
                                {renderMetricCell(totRow['REQ-SUP BALANCE'], totRow._reqSupBalNum, 'bal', true)}
                                <td className="px-1.5 xl:px-2.5 py-2.5 text-xs font-bold text-slate-900 border border-slate-300 text-center">
                                  {totRow.REMARKS || '-'}
                                </td>
                              </tr>
                            ))}

                            {sec.crossRows.map((crRow, cIdx) => (
                              <tr
                                key={crRow._uniqueKey || `cross-${cIdx}`}
                                className="bg-amber-50/40 hover:bg-amber-50/70 text-slate-950 border-t border-slate-300 transition-colors"
                              >
                                <td className="px-1.5 xl:px-2.5 py-2 text-xs xl:text-sm font-extrabold text-slate-950 border border-slate-300 text-center break-words">
                                  <span className="inline-flex items-center justify-center gap-1.5">
                                    <span
                                      className="h-2.5 w-2.5 rounded-xs border border-slate-500 shrink-0"
                                      style={{ backgroundColor: theme.swatchHex }}
                                      aria-hidden="true"
                                    />
                                    <span>{crRow.COLOR}</span>
                                  </span>
                                </td>
                                <td className="px-1.5 xl:px-2.5 py-2 text-xs xl:text-sm font-extrabold uppercase text-slate-950 border border-slate-300 text-center">
                                  {crRow.SIZE}
                                </td>
                                <td className="px-1.5 xl:px-2.5 py-2 text-xs font-mono tabular-nums text-center font-extrabold text-slate-800 border border-slate-300">
                                  {crRow.DIA}
                                </td>
                                {renderMetricCell(crRow['FILE REQ'], crRow._fileReqNum)}
                                {renderMetricCell(crRow['OVER CON'], crRow._overConNum)}
                                {renderMetricCell(crRow['Need Additional/ Replace'], crRow._addReplaceNum, 'bal')}
                                {renderMetricCell(crRow['TOTAL REQ QTY'], crRow._totalReqNum, 'req')}
                                {renderMetricCell(crRow['STORE RCVD'], crRow._storeRcvdNum, 'rcvd')}
                                {renderMetricCell(crRow['RCVD BALANCE'], crRow._rcvdBalNum, 'bal')}
                                {renderMetricCell(crRow['CUTTING SUPPLY'], crRow._cuttingSupplyNum)}
                                {renderMetricCell(crRow['STORE IN HAND'], crRow._storeInHandNum, 'hand')}
                                {renderMetricCell(crRow['REQ-SUP BALANCE'], crRow._reqSupBalNum, 'bal')}
                                <td className="px-1.5 xl:px-2.5 py-2 text-xs font-semibold text-slate-800 border border-slate-300 text-center max-w-[160px] break-words">
                                  {crRow.REMARKS || '-'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      ) : (
        /* Flat Sheet Table Mode — Device-Adjusted Layout (No Bottom Slider) */
        <>
          {/* Mobile & Tablet Responsive Cards (< lg) */}
          <div className="lg:hidden grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredRows.map((row, idx) => {
              const theme = colorThemeLookup.get(row.COLOR) || getColorTheme(row.COLOR, idx);
              return (
                <div
                  key={`mob-flat-${row._uniqueKey || idx}`}
                  className={`rounded-xl border-2 ${theme.outerBorder} overflow-hidden ${
                    row._isTotalRow ? theme.totalBg : 'bg-white'
                  }`}
                >
                  <div
                    className={`${theme.headerBg} ${theme.headerText} px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs`}
                  >
                    <div className="flex flex-wrap items-center gap-1.5 font-mono font-extrabold min-w-0">
                      <span
                        className="h-3 w-3 rounded-xs border border-white/70 shrink-0"
                        style={{ backgroundColor: theme.swatchHex }}
                      />
                      <span>{row.COLOR}</span>
                      <span className="opacity-70">·</span>
                      <span>{row.SIZE}</span>
                      {row.DIA && row.DIA !== '-' && (
                        <>
                          <span className="opacity-70">·</span>
                          <span>Dia {row.DIA}</span>
                        </>
                      )}
                    </div>
                    <span className={`text-[11px] font-mono ${theme.headerMuted}`}>
                      {row['File No'] || '-'} / {row.PO || '-'}
                    </span>
                  </div>
                  <div className="p-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-slate-600">
                      <span className="truncate">Style: {row.STYLE || '-'}</span>
                      {row.REMARKS && row.REMARKS !== '-' && (
                        <span className="truncate max-w-[150px] text-slate-800">{row.REMARKS}</span>
                      )}
                    </div>
                    {renderMobileMetricGrid({
                      fileReq: row['FILE REQ'],
                      fileReqNum: row._fileReqNum,
                      overCon: row['OVER CON'],
                      overConNum: row._overConNum,
                      addRep: row['Need Additional/ Replace'],
                      addRepNum: row._addReplaceNum,
                      totalReq: row['TOTAL REQ QTY'],
                      totalReqNum: row._totalReqNum,
                      storeRcvd: row['STORE RCVD'],
                      storeRcvdNum: row._storeRcvdNum,
                      rcvdBal: row['RCVD BALANCE'],
                      rcvdBalNum: row._rcvdBalNum,
                      cutSup: row['CUTTING SUPPLY'],
                      cutSupNum: row._cuttingSupplyNum,
                      inHand: row['STORE IN HAND'],
                      inHandNum: row._storeInHandNum,
                      reqSupBal: row['REQ-SUP BALANCE'],
                      reqSupBalNum: row._reqSupBalNum,
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Fitted Table (lg+, No Bottom Slider) */}
          <div className="hidden lg:block bg-white rounded-xl border border-slate-300 overflow-hidden">
            <table className="w-full text-center border-collapse">
              <thead>
                <tr className="bg-slate-100 text-slate-950">
                  {[
                    'File',
                    'PO',
                    'Style',
                    'Color',
                    'Size',
                    'Dia',
                    'File Req',
                    'Over Con',
                    'Add / Rep',
                    'Total Req',
                    'Store Rcvd',
                    'Rcvd Bal',
                    'Cut Sup',
                    'In Hand',
                    'Req-Sup',
                    'Remarks',
                  ].map((h) => (
                    <th
                      key={h}
                      className="px-1 xl:px-1.5 2xl:px-2.5 py-2.5 text-[10px] xl:text-[11px] font-extrabold uppercase tracking-tight border border-slate-300 text-center leading-tight"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((row, idx) => {
                  const prevRow = idx > 0 ? filteredRows[idx - 1] : null;
                  const isNewColorGroup = !prevRow || prevRow.COLOR !== row.COLOR;
                  const theme = colorThemeLookup.get(row.COLOR) || getColorTheme(row.COLOR, idx);

                  return (
                    <tr
                      key={row._uniqueKey || idx}
                      className={`${
                        row._isTotalRow
                          ? `${theme.totalBg} font-extrabold text-slate-950`
                          : idx % 2 === 0
                            ? theme.rowEvenBg
                            : theme.rowOddBg
                      } ${isNewColorGroup && idx > 0 ? theme.flatBorderTop : ''} hover:bg-blue-50/50 transition-colors`}
                    >
                      <td className="px-1 xl:px-1.5 py-2 text-[10px] xl:text-xs font-mono font-extrabold text-slate-950 border border-slate-300 text-center [overflow-wrap:anywhere]">
                        {row['File No'] || '-'}
                      </td>
                      <td className="px-1 xl:px-1.5 py-2 text-[10px] xl:text-xs font-mono font-extrabold text-slate-950 border border-slate-300 text-center [overflow-wrap:anywhere]">
                        {row.PO || '-'}
                      </td>
                      <td className="px-1 xl:px-1.5 py-2 text-[10px] xl:text-xs font-extrabold text-slate-950 border border-slate-300 text-center [overflow-wrap:anywhere] max-w-[90px]">
                        {row.STYLE || '-'}
                      </td>
                      <td
                        className={`px-1 xl:px-1.5 py-2 text-[10px] xl:text-xs font-extrabold border border-slate-300 text-center [overflow-wrap:anywhere] ${theme.flatCellBg}`}
                      >
                        <span className="inline-flex items-center justify-center gap-1">
                          <span
                            className="h-2.5 w-2.5 rounded-xs border border-slate-400 shrink-0"
                            style={{ backgroundColor: theme.swatchHex }}
                            aria-hidden="true"
                          />
                          <span>{row.COLOR}</span>
                        </span>
                      </td>
                      <td className="px-1 xl:px-1.5 py-2 text-[10px] xl:text-xs font-extrabold text-slate-950 border border-slate-300 text-center">
                        {row.SIZE}
                      </td>
                      <td className="px-1 xl:px-1.5 py-2 text-[10px] xl:text-xs font-mono tabular-nums text-center font-extrabold text-slate-800 border border-slate-300">
                        {row.DIA}
                      </td>
                      {renderMetricCell(row['FILE REQ'], row._fileReqNum, undefined, Boolean(row._isTotalRow))}
                      {renderMetricCell(row['OVER CON'], row._overConNum, undefined, Boolean(row._isTotalRow))}
                      {renderMetricCell(row['Need Additional/ Replace'], row._addReplaceNum, 'bal', Boolean(row._isTotalRow))}
                      {renderMetricCell(row['TOTAL REQ QTY'], row._totalReqNum, 'req', Boolean(row._isTotalRow))}
                      {renderMetricCell(row['STORE RCVD'], row._storeRcvdNum, 'rcvd', Boolean(row._isTotalRow))}
                      {renderMetricCell(row['RCVD BALANCE'], row._rcvdBalNum, 'bal', Boolean(row._isTotalRow))}
                      {renderMetricCell(row['CUTTING SUPPLY'], row._cuttingSupplyNum, undefined, Boolean(row._isTotalRow))}
                      {renderMetricCell(row['STORE IN HAND'], row._storeInHandNum, 'hand', Boolean(row._isTotalRow))}
                      {renderMetricCell(row['REQ-SUP BALANCE'], row._reqSupBalNum, 'bal', Boolean(row._isTotalRow))}
                      <td className="px-1 xl:px-2 py-2 text-[10px] xl:text-xs font-semibold text-slate-800 border border-slate-300 text-center max-w-[110px] [overflow-wrap:anywhere]">
                        {row.REMARKS || '-'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Report Generation & Column Selection Modal (PDF / Excel / JPEG) */}
      {showExportModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
          <div className="bg-white rounded-xl border border-slate-300 w-full max-w-2xl overflow-hidden my-auto shadow-xl">
            {/* Modal Header */}
            <div className="px-4 sm:px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <Download size={18} className="text-teal-400 shrink-0" />
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-extrabold truncate">
                    BR FABRIC UPDATE — Report Export
                  </h2>
                  <p className="text-[11px] text-slate-300 truncate">
                    Select layout scope, customize columns, and download PDF, Excel or JPEG
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowExportModal(false)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white cursor-pointer shrink-0"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-4 sm:p-5 max-h-[80vh] overflow-y-auto space-y-4">
              {/* Active Data Scope Summary */}
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-slate-700">
                  <strong className="text-slate-900">Active Data:</strong> {activeFilterSummary}
                </span>
                <span className="font-mono font-extrabold text-teal-800">
                  {totals.blockCount} PO · {totals.colorCount} Clr · {filteredRows.length} rows
                </span>
              </div>

              {/* Report Layout Scope + Title */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Report Layout Mode</label>
                  <select
                    value={exportScope}
                    onChange={(e) => setExportScope(e.target.value as BrFabricExportMode)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-bold text-slate-900"
                  >
                    <option value="grouped">Color Sections (File / PO-Wise)</option>
                    <option value="summary">Color Summary (All Files Combined)</option>
                    <option value="flat">Sheet Table (Flat Rows)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Report Filename / Title</label>
                  <input
                    value={customReportTitle}
                    onChange={(e) => setCustomReportTitle(e.target.value)}
                    placeholder={defaultExportTitle}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-bold text-slate-900"
                  />
                </div>
              </div>

              {/* Column Selection Section */}
              <div className="rounded-xl border border-slate-300 p-3.5 space-y-3 bg-slate-50/70">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Columns3 size={15} className="text-teal-700" />
                    <span className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                      Column Selection ({selectedExportCols.length}/{ALL_COLUMN_KEYS.length})
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedExportCols(ALL_COLUMN_KEYS)}
                      className="px-2 py-1 rounded bg-white border border-slate-300 hover:bg-slate-100 text-[11px] font-bold text-slate-800 cursor-pointer"
                    >
                      Select All
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedExportCols(STORE_FOCUS_COLUMNS)}
                      className="px-2 py-1 rounded bg-white border border-slate-300 hover:bg-slate-100 text-[11px] font-bold text-teal-800 cursor-pointer"
                    >
                      Store Balance
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedExportCols(COMPACT_REQ_COLUMNS)}
                      className="px-2 py-1 rounded bg-white border border-slate-300 hover:bg-slate-100 text-[11px] font-bold text-indigo-800 cursor-pointer"
                    >
                      Req vs Rcvd
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedExportCols([])}
                      className="px-2 py-1 rounded bg-white border border-rose-200 hover:bg-rose-50 text-[11px] font-bold text-rose-700 cursor-pointer"
                    >
                      Clear All
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {BR_FABRIC_COLUMNS.map((col) => {
                    const checked = selectedExportCols.includes(col.key);
                    return (
                      <button
                        key={col.key}
                        type="button"
                        onClick={() => toggleExportColumn(col.key)}
                        className={`px-2.5 py-2 rounded-lg border text-left text-xs font-bold flex items-center justify-between gap-1.5 transition cursor-pointer ${
                          checked
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        <span className="truncate">{col.label}</span>
                        <span
                          className={`h-4 w-4 rounded flex items-center justify-center shrink-0 ${
                            checked ? 'bg-teal-500 text-white' : 'border border-slate-400 bg-white'
                          }`}
                        >
                          {checked && <Check size={11} strokeWidth={3} />}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <p className="text-[11px] text-slate-600">
                  In <strong>Color Sections</strong> and <strong>Color Summary</strong> modes, File No / PO / Style are shown in section headers when selected; in <strong>Sheet Table</strong> mode, every selected column appears directly in the table.
                </p>
              </div>

              {exportFeedback && (
                <div
                  className={`px-3 py-2.5 rounded-lg border text-xs font-bold ${
                    exportFeedback.type === 'error'
                      ? 'bg-rose-50 text-rose-900 border-rose-300'
                      : 'bg-emerald-50 text-emerald-900 border-emerald-300'
                  }`}
                >
                  {exportFeedback.text}
                </div>
              )}

              {/* Export Action Buttons */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  disabled={selectedExportCols.length === 0 || isExporting !== null}
                  onClick={() => handleRunExport('pdf')}
                  className="py-2.5 px-4 rounded-lg bg-rose-700 hover:bg-rose-800 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <FileText size={15} />
                  <span>{isExporting === 'pdf' ? 'Generating...' : 'Download PDF'}</span>
                </button>

                <button
                  type="button"
                  disabled={selectedExportCols.length === 0 || isExporting !== null}
                  onClick={() => handleRunExport('excel')}
                  className="py-2.5 px-4 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <FileSpreadsheet size={15} />
                  <span>{isExporting === 'excel' ? 'Generating...' : 'Download Excel'}</span>
                </button>

                <button
                  type="button"
                  disabled={selectedExportCols.length === 0 || isExporting !== null}
                  onClick={() => handleRunExport('jpeg')}
                  className="py-2.5 px-4 rounded-lg bg-indigo-700 hover:bg-indigo-800 disabled:opacity-50 text-white text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ImageIcon size={15} />
                  <span>{isExporting === 'jpeg' ? 'Rendering...' : 'Download JPEG'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

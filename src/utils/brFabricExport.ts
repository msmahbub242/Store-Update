import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { BrFabricUpdateRow } from '../components/BrFabricUpdateView';

export type BrFabricExportMode = 'summary' | 'grouped' | 'flat';

export type BrFabricColumnKey =
  | 'fileNo'
  | 'po'
  | 'style'
  | 'color'
  | 'size'
  | 'dia'
  | 'fileReq'
  | 'overCon'
  | 'addReplace'
  | 'totalReq'
  | 'storeRcvd'
  | 'rcvdBal'
  | 'cuttingSupply'
  | 'storeInHand'
  | 'reqSupBal'
  | 'remarks';

export interface BrFabricColumnDef {
  key: BrFabricColumnKey;
  label: string;
  shortLabel: string;
  numeric: boolean;
  defaultSelected: boolean;
  align: 'left' | 'center' | 'right';
}

export const BR_FABRIC_COLUMNS: BrFabricColumnDef[] = [
  { key: 'fileNo', label: 'File No', shortLabel: 'File', numeric: false, defaultSelected: true, align: 'center' },
  { key: 'po', label: 'PO Number', shortLabel: 'PO', numeric: false, defaultSelected: true, align: 'center' },
  { key: 'style', label: 'Style', shortLabel: 'Style', numeric: false, defaultSelected: true, align: 'center' },
  { key: 'color', label: 'Color', shortLabel: 'Color', numeric: false, defaultSelected: true, align: 'center' },
  { key: 'size', label: 'Size', shortLabel: 'Size', numeric: false, defaultSelected: true, align: 'center' },
  { key: 'dia', label: 'Dia', shortLabel: 'Dia', numeric: false, defaultSelected: true, align: 'center' },
  { key: 'fileReq', label: 'File Req', shortLabel: 'File Req', numeric: true, defaultSelected: true, align: 'right' },
  { key: 'overCon', label: 'Over Con', shortLabel: 'Over Con', numeric: true, defaultSelected: true, align: 'right' },
  { key: 'addReplace', label: 'Need Add / Rep', shortLabel: 'Add/Rep', numeric: true, defaultSelected: true, align: 'right' },
  { key: 'totalReq', label: 'Total Req Qty', shortLabel: 'Total Req', numeric: true, defaultSelected: true, align: 'right' },
  { key: 'storeRcvd', label: 'Store Rcvd', shortLabel: 'Store Rcvd', numeric: true, defaultSelected: true, align: 'right' },
  { key: 'rcvdBal', label: 'Rcvd Balance', shortLabel: 'Rcvd Bal', numeric: true, defaultSelected: true, align: 'right' },
  { key: 'cuttingSupply', label: 'Cutting Supply', shortLabel: 'Cut Sup', numeric: true, defaultSelected: true, align: 'right' },
  { key: 'storeInHand', label: 'Store In Hand', shortLabel: 'In Hand', numeric: true, defaultSelected: true, align: 'right' },
  { key: 'reqSupBal', label: 'Req-Sup Bal', shortLabel: 'Req-Sup', numeric: true, defaultSelected: true, align: 'right' },
  { key: 'remarks', label: 'Remarks', shortLabel: 'Remarks', numeric: false, defaultSelected: true, align: 'left' },
];

export interface ExportColorSizeRow {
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

export interface ExportCombinedColorSummary {
  color: string;
  files: string[];
  pos: string[];
  styles: string[];
  sizeRows: ExportColorSizeRow[];
  sizeTotal: ExportColorSizeRow;
  bindingRows: ExportColorSizeRow[];
  grandReq: number;
  grandRcvd: number;
  grandBal: number;
  grandAddReplace: number;
}

export interface ExportColorSection {
  color: string;
  detailRows: BrFabricUpdateRow[];
  totalRows: BrFabricUpdateRow[];
  crossRows: BrFabricUpdateRow[];
}

export interface ExportPoBlock {
  blockKey: string;
  fileNo: string;
  po: string;
  style: string;
  colorSections: ExportColorSection[];
}

export interface BrFabricExportPayload {
  mode: BrFabricExportMode;
  reportTitle: string;
  filterSummary: string;
  selectedColumns: BrFabricColumnKey[];
  generatedAt: Date;
  totals: {
    blockCount: number;
    colorCount: number;
    detailRowCount: number;
    totalReq: number;
    storeRcvd: number;
    rcvdBal: number;
    cuttingSupply: number;
    storeInHand: number;
    reqSupBal: number;
  };
  colorSummaries: ExportCombinedColorSummary[];
  blocks: ExportPoBlock[];
  flatRows: BrFabricUpdateRow[];
}

type UnifiedRowKind = 'section' | 'data' | 'total' | 'binding';

interface UnifiedExportRow {
  kind: UnifiedRowKind;
  bannerTitle?: string;
  bannerMeta?: string;
  colorName?: string;
  values: Record<BrFabricColumnKey, string | number>;
  numericFlags: Partial<Record<BrFabricColumnKey, number>>;
}

const fmtNum = (n: number) =>
  (Number.isFinite(n) ? n : 0).toLocaleString(undefined, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });

const round2 = (n: number) => Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;

const sanitizeFilename = (val: string) =>
  val
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48) || 'BR_Fabric_Update';

const getDateTag = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const getColorHex = (colorName: string): string => {
  const c = (colorName || '').trim().toUpperCase();
  if (c.includes('BLACK') || c.includes('CHARCOAL') || c.includes('JET')) return '#0f172a';
  if (c.includes('GREY') || c.includes('GRAY') || c.includes('ASH') || c.includes('MELANGE') || c.includes('SILVER'))
    return '#3f3f46';
  if (c.includes('WHITE') || c.includes('IVORY') || c.includes('CREAM') || c.includes('OPTIC')) return '#075985';
  if (c.includes('NAVY') || c.includes('ROYAL') || c.includes('BLUE') || c.includes('DENIM')) return '#1e3a8a';
  if (c.includes('GREEN') || c.includes('OLIVE') || c.includes('KHAKI') || c.includes('TEAL')) return '#134e4a';
  if (c.includes('RED') || c.includes('MAROON') || c.includes('BURGUNDY') || c.includes('ORANGE') || c.includes('RUST'))
    return '#7c2d12';
  return '#4c1d95';
};

const hexToRgb = (hex: string): [number, number, number] => {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
};

const buildRawRowValues = (r: BrFabricUpdateRow): {
  values: Record<BrFabricColumnKey, string | number>;
  numericFlags: Partial<Record<BrFabricColumnKey, number>>;
} => ({
  values: {
    fileNo: r['File No'] || '-',
    po: r.PO || '-',
    style: r.STYLE || '-',
    color: r.COLOR || '-',
    size: r.SIZE || '-',
    dia: r.DIA || '-',
    fileReq: round2(r._fileReqNum ?? 0),
    overCon: round2(r._overConNum ?? 0),
    addReplace: round2(r._addReplaceNum ?? 0),
    totalReq: round2(r._totalReqNum ?? 0),
    storeRcvd: round2(r._storeRcvdNum ?? 0),
    rcvdBal: round2(r._rcvdBalNum ?? 0),
    cuttingSupply: round2(r._cuttingSupplyNum ?? 0),
    storeInHand: round2(r._storeInHandNum ?? 0),
    reqSupBal: round2(r._reqSupBalNum ?? 0),
    remarks: r.REMARKS || '-',
  },
  numericFlags: {
    fileReq: r._fileReqNum ?? 0,
    overCon: r._overConNum ?? 0,
    addReplace: r._addReplaceNum ?? 0,
    totalReq: r._totalReqNum ?? 0,
    storeRcvd: r._storeRcvdNum ?? 0,
    rcvdBal: r._rcvdBalNum ?? 0,
    cuttingSupply: r._cuttingSupplyNum ?? 0,
    storeInHand: r._storeInHandNum ?? 0,
    reqSupBal: r._reqSupBalNum ?? 0,
  },
});

const buildSummaryRowValues = (
  color: string,
  files: string[],
  pos: string[],
  styles: string[],
  sr: ExportColorSizeRow,
  overrideSizeLabel?: string
): {
  values: Record<BrFabricColumnKey, string | number>;
  numericFlags: Partial<Record<BrFabricColumnKey, number>>;
} => ({
  values: {
    fileNo: files.join(', ') || '-',
    po: pos.join(', ') || '-',
    style: styles.join(', ') || '-',
    color,
    size: overrideSizeLabel ?? sr.label,
    dia: sr.dias || '-',
    fileReq: round2(sr.fileReq),
    overCon: round2(sr.overCon),
    addReplace: round2(sr.addReplace),
    totalReq: round2(sr.totalReq),
    storeRcvd: round2(sr.storeRcvd),
    rcvdBal: round2(sr.rcvdBal),
    cuttingSupply: round2(sr.cuttingSupply),
    storeInHand: round2(sr.storeInHand),
    reqSupBal: round2(sr.reqSupBal),
    remarks: sr.remarks || '-',
  },
  numericFlags: {
    fileReq: sr.fileReq,
    overCon: sr.overCon,
    addReplace: sr.addReplace,
    totalReq: sr.totalReq,
    storeRcvd: sr.storeRcvd,
    rcvdBal: sr.rcvdBal,
    cuttingSupply: sr.cuttingSupply,
    storeInHand: sr.storeInHand,
    reqSupBal: sr.reqSupBal,
  },
});

const resolveColumnLayout = (payload: BrFabricExportPayload) => {
  const selectedSet = new Set(payload.selectedColumns);
  const allSelectedDefs = BR_FABRIC_COLUMNS.filter((c) => selectedSet.has(c.key));
  // For summary & grouped modes, fileNo/po/style are shown in section banners when selected,
  // unless no other non-header columns remain.
  const tableCols =
    payload.mode === 'flat'
      ? allSelectedDefs
      : allSelectedDefs.filter((c) => c.key !== 'fileNo' && c.key !== 'po' && c.key !== 'style');

  const finalTableCols = tableCols.length > 0 ? tableCols : allSelectedDefs;
  return {
    allSelectedDefs,
    tableCols: finalTableCols,
    includeFileHeader: selectedSet.has('fileNo'),
    includePoHeader: selectedSet.has('po'),
    includeStyleHeader: selectedSet.has('style'),
  };
};

const buildUnifiedRows = (payload: BrFabricExportPayload): {
  tableCols: BrFabricColumnDef[];
  rows: UnifiedExportRow[];
} => {
  const { tableCols, includeFileHeader, includePoHeader, includeStyleHeader } =
    resolveColumnLayout(payload);
  const rows: UnifiedExportRow[] = [];

  if (payload.mode === 'summary') {
    payload.colorSummaries.forEach((cs) => {
      const metaParts: string[] = [];
      if (includeFileHeader) metaParts.push(`Files: ${cs.files.join(', ') || '-'}`);
      if (includePoHeader) metaParts.push(`POs: ${cs.pos.join(', ') || '-'}`);
      if (includeStyleHeader) metaParts.push(`Styles: ${cs.styles.join(', ') || '-'}`);
      metaParts.push(`Req: ${fmtNum(cs.grandReq)} Kg`);
      metaParts.push(`Rcvd: ${fmtNum(cs.grandRcvd)} Kg`);
      metaParts.push(`Bal: ${fmtNum(cs.grandBal)} Kg`);

      rows.push({
        kind: 'section',
        colorName: cs.color,
        bannerTitle: `COLOR: ${cs.color}`,
        bannerMeta: metaParts.join('  |  '),
        values: {} as Record<BrFabricColumnKey, string | number>,
        numericFlags: {},
      });

      cs.sizeRows.forEach((sr) => {
        const built = buildSummaryRowValues(cs.color, cs.files, cs.pos, cs.styles, sr);
        rows.push({ kind: 'data', colorName: cs.color, ...built });
      });

      if (cs.sizeRows.length > 0) {
        const totBuilt = buildSummaryRowValues(
          cs.color,
          cs.files,
          cs.pos,
          cs.styles,
          cs.sizeTotal,
          `${cs.color} Total (S–2XL)`
        );
        rows.push({ kind: 'total', colorName: cs.color, ...totBuilt });
      }

      cs.bindingRows.forEach((br) => {
        const bindBuilt = buildSummaryRowValues(cs.color, cs.files, cs.pos, cs.styles, br);
        rows.push({ kind: 'binding', colorName: cs.color, ...bindBuilt });
      });
    });
  } else if (payload.mode === 'grouped') {
    payload.blocks.forEach((block) => {
      const blockParts: string[] = [];
      if (includeFileHeader) blockParts.push(`File: ${block.fileNo}`);
      if (includePoHeader) blockParts.push(`PO: ${block.po}`);
      if (includeStyleHeader) blockParts.push(`Style: ${block.style}`);
      const blockPrefix = blockParts.length > 0 ? `${blockParts.join('  /  ')}  —  ` : '';

      block.colorSections.forEach((sec) => {
        const secReq = [...sec.detailRows, ...sec.crossRows].reduce(
          (s, r) => s + (r._totalReqNum || 0),
          0
        );
        const secRcvd = [...sec.detailRows, ...sec.crossRows].reduce(
          (s, r) => s + (r._storeRcvdNum || 0),
          0
        );
        const secBal = [...sec.detailRows, ...sec.crossRows].reduce(
          (s, r) => s + (r._rcvdBalNum || 0),
          0
        );

        rows.push({
          kind: 'section',
          colorName: sec.color,
          bannerTitle: `${blockPrefix}${sec.color}`,
          bannerMeta: `Req: ${fmtNum(secReq)} Kg  |  Rcvd: ${fmtNum(secRcvd)} Kg  |  Bal: ${fmtNum(secBal)} Kg`,
          values: {} as Record<BrFabricColumnKey, string | number>,
          numericFlags: {},
        });

        sec.detailRows.forEach((r) => {
          rows.push({ kind: 'data', colorName: sec.color, ...buildRawRowValues(r) });
        });
        sec.totalRows.forEach((r) => {
          const built = buildRawRowValues(r);
          built.values.size = `${sec.color} Total`;
          rows.push({ kind: 'total', colorName: sec.color, ...built });
        });
        sec.crossRows.forEach((r) => {
          rows.push({ kind: 'binding', colorName: sec.color, ...buildRawRowValues(r) });
        });
      });
    });
  } else {
    payload.flatRows.forEach((r) => {
      const built = buildRawRowValues(r);
      rows.push({
        kind: r._isTotalRow ? 'total' : r._isCrossRow ? 'binding' : 'data',
        colorName: r.COLOR,
        ...built,
      });
    });
  }

  return { tableCols, rows };
};

// ============================================================================
// 1. EXCEL EXPORT (.xlsx)
// ============================================================================
export const exportBrFabricExcel = (payload: BrFabricExportPayload): { rowCount: number } => {
  const { tableCols, rows } = buildUnifiedRows(payload);
  const wb = XLSX.utils.book_new();

  const sheetRows: (string | number)[][] = [
    ['FELIX FASHIONS LTD (Four H Group) — Store Department'],
    [payload.reportTitle],
    [`Filters: ${payload.filterSummary}`],
    [
      `Generated: ${payload.generatedAt.toLocaleString()}   |   Total Req: ${fmtNum(
        payload.totals.totalReq
      )} Kg   |   Store Rcvd: ${fmtNum(payload.totals.storeRcvd)} Kg   |   Rcvd Bal: ${fmtNum(
        payload.totals.rcvdBal
      )} Kg   |   Cutting Supply: ${fmtNum(payload.totals.cuttingSupply)} Kg   |   Store In Hand: ${fmtNum(
        payload.totals.storeInHand
      )} Kg`,
    ],
    [`Exported Columns (${tableCols.length}): ${tableCols.map((c) => c.label).join(', ')}`],
    [],
    tableCols.map((c) => c.label),
  ];

  rows.forEach((r) => {
    if (r.kind === 'section') {
      sheetRows.push([`${r.bannerTitle || ''}   —   ${r.bannerMeta || ''}`]);
    } else {
      sheetRows.push(tableCols.map((c) => r.values[c.key] ?? '-'));
    }
  });

  // Grand Totals footer row
  if (rows.length > 0) {
    sheetRows.push([]);
    sheetRows.push(
      tableCols.map((c, idx) => {
        if (idx === 0) return 'GRAND TOTAL';
        if (c.key === 'totalReq') return round2(payload.totals.totalReq);
        if (c.key === 'storeRcvd') return round2(payload.totals.storeRcvd);
        if (c.key === 'rcvdBal') return round2(payload.totals.rcvdBal);
        if (c.key === 'cuttingSupply') return round2(payload.totals.cuttingSupply);
        if (c.key === 'storeInHand') return round2(payload.totals.storeInHand);
        if (c.key === 'reqSupBal') return round2(payload.totals.reqSupBal);
        return '';
      })
    );
  }

  const ws = XLSX.utils.aoa_to_sheet(sheetRows);
  const colWidths = tableCols.map((col, idx) => {
    let maxLen = col.label.length + 2;
    sheetRows.slice(6).forEach((row) => {
      if (row.length > 1) {
        const valLen = String(row[idx] ?? '').length;
        if (valLen > maxLen) maxLen = valLen;
      }
    });
    return { wch: Math.min(38, Math.max(10, maxLen + 2)) };
  });
  ws['!cols'] = colWidths;

  const sheetName =
    payload.mode === 'summary'
      ? 'Color Summary'
      : payload.mode === 'grouped'
        ? 'Color Sections'
        : 'BR Fabric Sheet';
  XLSX.utils.book_append_sheet(wb, ws, sheetName);

  const fileName = `${sanitizeFilename(payload.reportTitle)}_${getDateTag(payload.generatedAt)}.xlsx`;
  XLSX.writeFile(wb, fileName);
  return { rowCount: rows.filter((r) => r.kind !== 'section').length };
};

// ============================================================================
// 2. PDF EXPORT (.pdf)
// ============================================================================
export const exportBrFabricPdf = (payload: BrFabricExportPayload): { rowCount: number } => {
  const { tableCols, rows } = buildUnifiedRows(payload);
  const orientation = tableCols.length <= 8 ? 'portrait' : 'landscape';
  const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  // KPI strip before table
  doc.setFillColor(241, 245, 249);
  doc.roundedRect(10, 21, pageWidth - 20, 12, 1.5, 1.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  const kpiLine = `POs: ${payload.totals.blockCount}   |   Colors: ${payload.totals.colorCount}   |   Total Req: ${fmtNum(
    payload.totals.totalReq
  )} Kg   |   Store Rcvd: ${fmtNum(payload.totals.storeRcvd)} Kg   |   Rcvd Bal: ${fmtNum(
    payload.totals.rcvdBal
  )} Kg   |   Cut Sup: ${fmtNum(payload.totals.cuttingSupply)} Kg   |   In Hand: ${fmtNum(
    payload.totals.storeInHand
  )} Kg`;
  doc.text(kpiLine, 13, 28.5);

  const bodyRows: any[] = [];
  const rowMeta: Array<{ kind: UnifiedRowKind; colorHex?: string }> = [];

  rows.forEach((r) => {
    if (r.kind === 'section') {
      rowMeta.push({ kind: 'section', colorHex: getColorHex(r.colorName || '') });
      bodyRows.push([
        {
          content: `${r.bannerTitle || ''}   (${r.bannerMeta || ''})`,
          colSpan: tableCols.length,
          styles: {
            halign: 'left',
            fontStyle: 'bold',
            fillColor: hexToRgb(getColorHex(r.colorName || '')),
            textColor: [255, 255, 255],
            fontSize: 8,
            cellPadding: { top: 2.2, bottom: 2.2, left: 3, right: 3 },
          },
        },
      ]);
    } else {
      rowMeta.push({ kind: r.kind, colorHex: getColorHex(r.colorName || '') });
      bodyRows.push(
        tableCols.map((c) => {
          const v = r.values[c.key];
          if (c.numeric && typeof v === 'number') {
            return fmtNum(v);
          }
          return String(v ?? '-');
        })
      );
    }
  });

  if (rows.length > 0) {
    rowMeta.push({ kind: 'total' });
    bodyRows.push(
      tableCols.map((c, idx) => {
        if (idx === 0) return 'GRAND TOTAL';
        if (c.key === 'totalReq') return fmtNum(payload.totals.totalReq);
        if (c.key === 'storeRcvd') return fmtNum(payload.totals.storeRcvd);
        if (c.key === 'rcvdBal') return fmtNum(payload.totals.rcvdBal);
        if (c.key === 'cuttingSupply') return fmtNum(payload.totals.cuttingSupply);
        if (c.key === 'storeInHand') return fmtNum(payload.totals.storeInHand);
        if (c.key === 'reqSupBal') return fmtNum(payload.totals.reqSupBal);
        return '';
      })
    );
  }

  const fontSize = tableCols.length >= 13 ? 6.8 : tableCols.length >= 10 ? 7.5 : 8.2;

  autoTable(doc, {
    startY: 36,
    margin: { top: 21, bottom: 14, left: 10, right: 10 },
    head: [tableCols.map((c) => c.shortLabel)],
    body: bodyRows,
    theme: 'grid',
    styles: {
      fontSize,
      cellPadding: 1.8,
      lineColor: [203, 213, 225],
      lineWidth: 0.15,
      textColor: [15, 23, 42],
      overflow: 'linebreak',
      valign: 'middle',
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center',
      fontSize,
    },
    columnStyles: Object.fromEntries(
      tableCols.map((col, idx) => [
        idx,
        {
          halign: col.align,
          fontStyle: col.numeric ? 'bold' : 'normal',
        },
      ])
    ),
    didParseCell: (data) => {
      if (data.section !== 'body') return;
      const meta = rowMeta[data.row.index];
      if (!meta || meta.kind === 'section') return;
      if (meta.kind === 'total') {
        data.cell.styles.fillColor = [226, 232, 240];
        data.cell.styles.fontStyle = 'bold';
      } else if (meta.kind === 'binding') {
        data.cell.styles.fillColor = [254, 243, 199];
        data.cell.styles.fontStyle = 'bold';
      }
      const col = tableCols[data.column.index];
      if (col && (col.key === 'rcvdBal' || col.key === 'reqSupBal' || col.key === 'addReplace')) {
        const rawText = String(data.cell.raw ?? '').replace(/,/g, '');
        const num = parseFloat(rawText);
        if (Number.isFinite(num) && num < 0) {
          data.cell.styles.textColor = [159, 18, 57];
          data.cell.styles.fillColor = [255, 228, 230];
          data.cell.styles.fontStyle = 'bold';
        }
      }
    },
  });

  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, pageWidth, 18, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text('FELIX FASHIONS LTD (Four H Group) — BR FABRIC UPDATE', 10, 7.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(203, 213, 225);
    doc.text(payload.filterSummary.slice(0, 120), 10, 13.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(251, 191, 36);
    doc.text(payload.reportTitle.slice(0, 50), pageWidth - 10, 7.5, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(203, 213, 225);
    doc.text(`Generated: ${payload.generatedAt.toLocaleString()}`, pageWidth - 10, 13.5, {
      align: 'right',
    });

    doc.setDrawColor(203, 213, 225);
    doc.line(10, pageHeight - 9, pageWidth - 10, pageHeight - 9);
    doc.setFontSize(7.2);
    doc.setTextColor(100, 116, 139);
    doc.text('Felix Store App · BR Fabric Report', 10, pageHeight - 4.8);
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - 10, pageHeight - 4.8, { align: 'right' });
  }

  const fileName = `${sanitizeFilename(payload.reportTitle)}_${getDateTag(payload.generatedAt)}.pdf`;
  doc.save(fileName);
  return { rowCount: rows.filter((r) => r.kind !== 'section').length };
};

// ============================================================================
// 3. JPEG EXPORT (.jpg) — High-DPI Canvas Renderer (No CSS oklch issues)
// ============================================================================
export const exportBrFabricJpeg = (
  payload: BrFabricExportPayload
): { pageCount: number; rowCount: number } => {
  const { tableCols, rows } = buildUnifiedRows(payload);
  const scale = 1.6;
  const marginX = 28;
  const colWeights: Record<BrFabricColumnKey, number> = {
    fileNo: 82,
    po: 112,
    style: 120,
    color: 118,
    size: 98,
    dia: 72,
    fileReq: 84,
    overCon: 84,
    addReplace: 86,
    totalReq: 92,
    storeRcvd: 92,
    rcvdBal: 92,
    cuttingSupply: 92,
    storeInHand: 92,
    reqSupBal: 92,
    remarks: 155,
  };

  const rawTableW = tableCols.reduce((sum, c) => sum + (colWeights[c.key] || 90), 0);
  const canvasWidth = Math.max(1120, Math.min(1860, rawTableW + marginX * 2));
  const tableWidth = canvasWidth - marginX * 2;
  const colWidths = tableCols.map((c) => ((colWeights[c.key] || 90) / rawTableW) * tableWidth);

  const headerBandH = 82;
  const kpiBandH = 54;
  const tableHeadH = 34;
  const footerH = 32;
  const sectionRowH = 30;
  const dataRowH = 29;
  const totalRowH = 33;
  const maxCanvasCssHeight = 2300; // Safe below mobile Safari 4096px physical height @ 1.6x

  // Append Grand Total row at the end of rows list for rendering
  const renderRows: UnifiedExportRow[] = [...rows];
  if (rows.length > 0) {
    renderRows.push({
      kind: 'total',
      values: Object.fromEntries(
        tableCols.map((c, idx) => {
          if (idx === 0) return [c.key, 'GRAND TOTAL'];
          if (c.key === 'totalReq') return [c.key, round2(payload.totals.totalReq)];
          if (c.key === 'storeRcvd') return [c.key, round2(payload.totals.storeRcvd)];
          if (c.key === 'rcvdBal') return [c.key, round2(payload.totals.rcvdBal)];
          if (c.key === 'cuttingSupply') return [c.key, round2(payload.totals.cuttingSupply)];
          if (c.key === 'storeInHand') return [c.key, round2(payload.totals.storeInHand)];
          if (c.key === 'reqSupBal') return [c.key, round2(payload.totals.reqSupBal)];
          return [c.key, ''];
        })
      ) as Record<BrFabricColumnKey, string | number>,
      numericFlags: {
        rcvdBal: payload.totals.rcvdBal,
        reqSupBal: payload.totals.reqSupBal,
      },
    });
  }

  // Paginate rows cleanly across JPEG images if large
  const pages: UnifiedExportRow[][] = [];
  let currentPage: UnifiedExportRow[] = [];
  let currentY = headerBandH + kpiBandH + tableHeadH + 16;

  renderRows.forEach((row) => {
    const rowH =
      row.kind === 'section' ? sectionRowH : row.kind === 'total' ? totalRowH : dataRowH;
    if (currentPage.length > 0 && currentY + rowH + footerH + 16 > maxCanvasCssHeight) {
      pages.push(currentPage);
      currentPage = [];
      currentY = headerBandH + tableHeadH + 16;
    }
    currentPage.push(row);
    currentY += rowH;
  });
  if (currentPage.length > 0 || pages.length === 0) {
    pages.push(currentPage);
  }

  const fitText = (ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string => {
    if (ctx.measureText(text).width <= maxWidth) return text;
    let t = text;
    while (t.length > 1 && ctx.measureText(`${t}…`).width > maxWidth) {
      t = t.slice(0, -1);
    }
    return `${t}…`;
  };

  const baseFileName = `${sanitizeFilename(payload.reportTitle)}_${getDateTag(payload.generatedAt)}`;

  pages.forEach((pageRows, pageIdx) => {
    const showKpi = pageIdx === 0;
    const rowsHeight = pageRows.reduce(
      (s, r) => s + (r.kind === 'section' ? sectionRowH : r.kind === 'total' ? totalRowH : dataRowH),
      0
    );
    const canvasHeight =
      headerBandH +
      (showKpi ? kpiBandH + 14 : 14) +
      tableHeadH +
      rowsHeight +
      footerH +
      16;

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(canvasWidth * scale);
    canvas.height = Math.round(canvasHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.scale(scale, scale);

    // White page background
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);

    // Top Header Band
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, canvasWidth, headerBandH);

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 20px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('FELIX FASHIONS LTD — BR FABRIC UPDATE', marginX, 28);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 12.5px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(
      fitText(ctx, `Filters: ${payload.filterSummary}`, canvasWidth - marginX * 2 - 310),
      marginX,
      56
    );

    ctx.textAlign = 'right';
    ctx.fillStyle = '#fbbf24';
    ctx.font = '800 15px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(fitText(ctx, payload.reportTitle, 320), canvasWidth - marginX, 28);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 12px "JetBrains Mono", monospace';
    ctx.fillText(
      `Generated: ${payload.generatedAt.toLocaleString()}`,
      canvasWidth - marginX,
      56
    );

    let y = headerBandH + 14;

    // KPI Summary Strip on page 1
    if (showKpi) {
      const kpis = [
        { label: 'PO / COLORS', value: `${payload.totals.blockCount} PO · ${payload.totals.colorCount} Clr`, bg: '#f8fafc', fg: '#0f172a' },
        { label: 'TOTAL REQ QTY', value: `${fmtNum(payload.totals.totalReq)} Kg`, bg: '#eff6ff', fg: '#1e3a8a' },
        { label: 'STORE RCVD', value: `${fmtNum(payload.totals.storeRcvd)} Kg`, bg: '#ecfdf5', fg: '#065f46' },
        { label: 'RCVD BALANCE', value: `${fmtNum(payload.totals.rcvdBal)} Kg`, bg: payload.totals.rcvdBal < 0 ? '#fff1f2' : '#fffbeb', fg: payload.totals.rcvdBal < 0 ? '#9f1239' : '#92400e' },
        { label: 'CUTTING SUPPLY', value: `${fmtNum(payload.totals.cuttingSupply)} Kg`, bg: '#f8fafc', fg: '#0f172a' },
        { label: 'STORE IN HAND', value: `${fmtNum(payload.totals.storeInHand)} Kg`, bg: '#eef2ff', fg: '#312e81' },
      ];
      const gap = 10;
      const boxW = (tableWidth - gap * (kpis.length - 1)) / kpis.length;
      kpis.forEach((k, i) => {
        const x = marginX + i * (boxW + gap);
        ctx.fillStyle = k.bg;
        ctx.fillRect(x, y, boxW, kpiBandH);
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 1;
        ctx.strokeRect(x, y, boxW, kpiBandH);

        ctx.textAlign = 'left';
        ctx.fillStyle = '#64748b';
        ctx.font = '700 10px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(k.label, x + 10, y + 17);

        ctx.fillStyle = k.fg;
        ctx.font = '800 14.5px "JetBrains Mono", monospace';
        ctx.fillText(fitText(ctx, k.value, boxW - 20), x + 10, y + 37);
      });
      y += kpiBandH + 14;
    }

    // Table Header Row
    let xCursor = marginX;
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(marginX, y, tableWidth, tableHeadH);
    tableCols.forEach((col, i) => {
      const w = colWidths[i];
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1;
      ctx.strokeRect(xCursor, y, w, tableHeadH);

      ctx.fillStyle = '#ffffff';
      ctx.font = '800 11.5px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(fitText(ctx, col.shortLabel.toUpperCase(), w - 10), xCursor + w / 2, y + tableHeadH / 2);
      xCursor += w;
    });
    y += tableHeadH;

    // Table Body Rows
    pageRows.forEach((row, rIdx) => {
      if (row.kind === 'section') {
        const bgHex = getColorHex(row.colorName || '');
        ctx.fillStyle = bgHex;
        ctx.fillRect(marginX, y, tableWidth, sectionRowH);
        ctx.strokeStyle = bgHex;
        ctx.strokeRect(marginX, y, tableWidth, sectionRowH);

        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'left';
        ctx.font = '800 12.5px "Plus Jakarta Sans", system-ui, sans-serif';
        const titleStr = row.bannerTitle || '';
        ctx.fillText(fitText(ctx, titleStr, tableWidth * 0.44), marginX + 12, y + sectionRowH / 2);

        ctx.fillStyle = '#e2e8f0';
        ctx.textAlign = 'right';
        ctx.font = '700 11.5px "JetBrains Mono", monospace';
        ctx.fillText(
          fitText(ctx, row.bannerMeta || '', tableWidth * 0.54),
          marginX + tableWidth - 12,
          y + sectionRowH / 2
        );
        y += sectionRowH;
        return;
      }

      const rowH = row.kind === 'total' ? totalRowH : dataRowH;
      const baseBg =
        row.kind === 'total'
          ? '#e2e8f0'
          : row.kind === 'binding'
            ? '#fef3c7'
            : rIdx % 2 === 0
              ? '#ffffff'
              : '#f8fafc';

      xCursor = marginX;
      tableCols.forEach((col, cIdx) => {
        const w = colWidths[cIdx];
        const rawVal = row.values[col.key];
        const numVal = typeof rawVal === 'number' ? rawVal : Number(row.numericFlags[col.key]);

        let cellBg = baseBg;
        let textColor = '#0f172a';
        if (col.numeric && Number.isFinite(numVal)) {
          if (numVal < 0) {
            cellBg = '#ffe4e6';
            textColor = '#9f1239';
          } else if (row.kind === 'data' && numVal > 0) {
            if (col.key === 'totalReq') {
              cellBg = '#dbeafe';
              textColor = '#1e3a8a';
            } else if (col.key === 'storeRcvd') {
              cellBg = '#d1fae5';
              textColor = '#065f46';
            } else if (col.key === 'storeInHand') {
              cellBg = '#e0e7ff';
              textColor = '#312e81';
            }
          }
        }

        ctx.fillStyle = cellBg;
        ctx.fillRect(xCursor, y, w, rowH);
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 1;
        ctx.strokeRect(xCursor, y, w, rowH);

        const displayStr =
          col.numeric && typeof rawVal === 'number' ? fmtNum(rawVal) : String(rawVal ?? '-');

        ctx.fillStyle = textColor;
        ctx.font =
          row.kind === 'total' || row.kind === 'binding' || col.numeric
            ? '700 12px "JetBrains Mono", monospace'
            : '600 12px "Plus Jakarta Sans", system-ui, sans-serif';

        if (col.align === 'right') {
          ctx.textAlign = 'right';
          ctx.fillText(fitText(ctx, displayStr, w - 12), xCursor + w - 7, y + rowH / 2);
        } else if (col.align === 'left') {
          ctx.textAlign = 'left';
          ctx.fillText(fitText(ctx, displayStr, w - 12), xCursor + 7, y + rowH / 2);
        } else {
          ctx.textAlign = 'center';
          ctx.fillText(fitText(ctx, displayStr, w - 10), xCursor + w / 2, y + rowH / 2);
        }

        xCursor += w;
      });
      y += rowH;
    });

    // Footer bar
    ctx.strokeStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.moveTo(marginX, canvasHeight - footerH);
    ctx.lineTo(canvasWidth - marginX, canvasHeight - footerH);
    ctx.stroke();

    ctx.fillStyle = '#64748b';
    ctx.font = '600 11px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(
      `Felix Store App · BR FABRIC UPDATE (${tableCols.length} selected column(s))`,
      marginX,
      canvasHeight - 14
    );

    ctx.textAlign = 'right';
    ctx.fillText(
      pages.length > 1 ? `Page ${pageIdx + 1} of ${pages.length}` : 'Exported as JPEG',
      canvasWidth - marginX,
      canvasHeight - 14
    );

    const dataUrl = canvas.toDataURL('image/jpeg', 0.94);
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download =
      pages.length > 1
        ? `${baseFileName}_Part${pageIdx + 1}.jpg`
        : `${baseFileName}.jpg`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  });

  return {
    pageCount: pages.length,
    rowCount: rows.filter((r) => r.kind !== 'section').length,
  };
};

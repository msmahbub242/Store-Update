import type ExcelJS from 'exceljs';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { BrFabricUpdateRow } from '../components/BrFabricUpdateView';
import { FabricDelivery, FabricReceiving, FabricRequirement } from '../firebase';

export interface PoReportOrderRow {
  buyer: string;
  fileNo: string;
  po: string;
  style: string;
  item: string;
  dznStr: string;
  dznNum: number;
  pcsNum: number;
  shipDate: string;
  fabricUpdate: string;
  sewingUpdate: string;
  finishingUpdate: string;
  remarks: string;
  fabricOk: boolean;
  sewingOk: boolean;
  finishingOk: boolean;
  isReady: boolean;
  assignedLines: string[];
}

export interface PoReportData {
  calledPos: string[];
  generatedAt: Date;
  orderRows: PoReportOrderRow[];
  brFabricRows: BrFabricUpdateRow[];
  requirements: FabricRequirement[];
  receivings: FabricReceiving[];
  deliveries: FabricDelivery[];
  summary: {
    totalOrderRows: number;
    totalDzn: number;
    totalPcs: number;
    readyCount: number;
    pendingCount: number;
    storeRequiredKg: number;
    storeReceivedKg: number;
    storeDeliveredKg: number;
    storeInHandKg: number;
    activeRacks: string[];
  };
}

export interface LineReportSlot {
  lineName: string;
  slotNo: number;
  isRunning: boolean;
  statusLabel?: string;
  buyer: string;
  po: string;
  fileNo: string;
  style: string;
  item: string;
  dznStr: string;
  dznNum: number;
  planQtyPcs: number;
  sewingQty: number;
  balanceQty: number;
  inputDate: string;
  shipDate: string;
  fabricUpdate: string;
  sewingUpdate: string;
  finishingUpdate: string;
  remarks: string;
  fabricOk: boolean;
  sewingOk: boolean;
  finishingOk: boolean;
  isReady: boolean;
  storeRequiredKg: number;
  storeReceivedKg: number;
  storeDeliveredKg: number;
  storeInHandKg: number;
}

export interface LineReportLineSummary {
  lineName: string;
  allocatedCount: number;
  readyCount: number;
  pendingCount: number;
  readinessPct: number;
  totalDzn: number;
  totalPlanPcs: number;
  totalSewingQty: number;
  totalBalanceQty: number;
  runningPo: string;
  runningStyle: string;
  runningBuyer: string;
  slots: LineReportSlot[];
}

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

const sanitizeFilenamePart = (val: string) =>
  val
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40) || 'Report';

const rgbToArgb = ([r, g, b]: [number, number, number]) =>
  'FF' + [r, g, b].map((v) => v.toString(16).padStart(2, '0').toUpperCase()).join('');

const thinBorder = (argb = 'FFCBD5E1'): Partial<ExcelJS.Borders> => ({
  top: { style: 'thin', color: { argb } },
  left: { style: 'thin', color: { argb } },
  bottom: { style: 'thin', color: { argb } },
  right: { style: 'thin', color: { argb } },
});

const solidFill = (argb: string): ExcelJS.Fill => ({
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb },
});

const configurePrintAndFreeze = (
  ws: ExcelJS.Worksheet,
  freezeRow: number,
  colCount: number
) => {
  ws.views = [{ state: 'frozen', ySplit: freezeRow, showGridLines: true }];
  ws.pageSetup = {
    orientation: 'landscape',
    paperSize: 9, // A4
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    margins: {
      left: 0.35,
      right: 0.35,
      top: 0.4,
      bottom: 0.4,
      header: 0.2,
      footer: 0.2,
    },
  };
  void colCount;
};

const addExcelBrandBanner = (
  ws: ExcelJS.Worksheet,
  colCount: number,
  title: string,
  subtitle: string,
  generatedAt: Date
) => {
  const lastColLetter = ws.getColumn(colCount).letter;

  const r1 = ws.addRow(['FELIX FASHIONS LTD (Four H Group) — Store & Planning Department']);
  r1.height = 26;
  ws.mergeCells(`A${r1.number}:${lastColLetter}${r1.number}`);
  for (let c = 1; c <= colCount; c++) {
    const cell = r1.getCell(c);
    cell.fill = solidFill('FF0F172A');
    cell.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  }

  const r2 = ws.addRow([`${title}   |   ${subtitle}   |   Generated: ${generatedAt.toLocaleString()}`]);
  r2.height = 20;
  ws.mergeCells(`A${r2.number}:${lastColLetter}${r2.number}`);
  for (let c = 1; c <= colCount; c++) {
    const cell = r2.getCell(c);
    cell.fill = solidFill('FF1E293B');
    cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FFFBBF24' } };
    cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  }
};

const addExcelKpiStrip = (
  ws: ExcelJS.Worksheet,
  blocks: { label: string; value: string | number; numFmt?: string; startCol: number; endCol: number }[],
  totalCols: number
) => {
  const labelRow = ws.addRow(new Array(totalCols).fill(''));
  labelRow.height = 18;
  const valRow = ws.addRow(new Array(totalCols).fill(''));
  valRow.height = 22;

  blocks.forEach((b) => {
    const startLetter = ws.getColumn(b.startCol).letter;
    const endLetter = ws.getColumn(b.endCol).letter;
    if (b.endCol > b.startCol) {
      ws.mergeCells(`${startLetter}${labelRow.number}:${endLetter}${labelRow.number}`);
      ws.mergeCells(`${startLetter}${valRow.number}:${endLetter}${valRow.number}`);
    }
    labelRow.getCell(b.startCol).value = b.label;
    valRow.getCell(b.startCol).value = b.value;

    for (let c = b.startCol; c <= b.endCol; c++) {
      const lc = labelRow.getCell(c);
      lc.fill = solidFill('FFF1F5F9');
      lc.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FF475569' } };
      lc.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      lc.border = thinBorder('FF94A3B8');

      const vc = valRow.getCell(c);
      vc.fill = solidFill('FFFFFFFF');
      vc.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF0F172A' } };
      vc.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      vc.border = thinBorder('FF94A3B8');
      if (b.numFmt && c === b.startCol) {
        vc.numFmt = b.numFmt;
      }
    }
  });
};

const autoSizeExcelColumns = (
  ws: ExcelJS.Worksheet,
  minWidths: number[],
  maxWidths: number[] = [],
  startDataRow = 4
) => {
  const colCount = minWidths.length;
  const widths = [...minWidths];

  ws.eachRow({ includeEmpty: false }, (row, rowNum) => {
    if (rowNum < startDataRow) return;
    // Skip merged full-width section/banner rows when computing column widths
    let mergedSpan = 0;
    const firstCell = row.getCell(1);
    if (firstCell.isMerged) {
      mergedSpan = colCount;
    }
    if (mergedSpan >= colCount - 1) return;

    for (let c = 1; c <= colCount; c++) {
      const cell = row.getCell(c);
      if (cell.isMerged && cell.master !== cell) continue;
      const val = cell.value;
      if (val === null || val === undefined) continue;
      const text = String(val);
      const longestLine = text
        .split('\n')
        .reduce((max, part) => Math.max(max, part.length), 0);
      const cap = maxWidths[c - 1] ?? 36;
      widths[c - 1] = Math.min(cap, Math.max(widths[c - 1], longestLine + 3));
    }
  });

  widths.forEach((w, idx) => {
    ws.getColumn(idx + 1).width = w;
  });
};

const downloadExcelWorkbook = async (wb: ExcelJS.Workbook, filename: string) => {
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

const addPdfPageChrome = (
  doc: jsPDF,
  title: string,
  subtitle: string,
  generatedAt: Date
) => {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const totalPages = doc.getNumberOfPages();

  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);

    // Top Header Band
    doc.setFillColor(15, 23, 42); // slate-900
    doc.rect(0, 0, pageWidth, 18, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text('FELIX FASHIONS LTD (Four H Group) — Store Department', 12, 7.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(203, 213, 225); // slate-300
    doc.text(subtitle, 12, 13.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(251, 191, 36); // amber-400
    doc.text(title, pageWidth - 12, 7.5, { align: 'right' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(203, 213, 225);
    doc.text(`Generated: ${generatedAt.toLocaleString()}`, pageWidth - 12, 13.5, {
      align: 'right',
    });

    // Bottom Footer
    doc.setDrawColor(203, 213, 225);
    doc.line(12, pageHeight - 10, pageWidth - 12, pageHeight - 10);
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text('Felix Store App · Store & Production Planning Report', 12, pageHeight - 5.5);
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - 12, pageHeight - 5.5, {
      align: 'right',
    });
  }
};

const loadExcelJS = async () => {
  const mod = await import('exceljs');
  return mod.default ?? (mod as unknown as typeof ExcelJS);
};

export const exportPoReportExcel = async (data: PoReportData) => {
  const ExcelJSLib = await loadExcelJS();
  const wb = new ExcelJSLib.Workbook();
  wb.creator = 'Felix Store App';
  wb.created = data.generatedAt;

  const poLabel =
    data.calledPos.length === 1
      ? data.calledPos[0]
      : `${data.calledPos.length}_POs`;
  const calledDisplay =
    data.calledPos.length === 1
      ? `PO #${data.calledPos[0]}`
      : `${data.calledPos.length} POs (${data.calledPos.slice(0, 4).join(', ')}${data.calledPos.length > 4 ? '...' : ''})`;

  // =========================================================================
  // SHEET 1: PO SUMMARY (14 columns)
  // =========================================================================
  const wsSummary = wb.addWorksheet('PO Summary');
  const summaryCols = 14;
  addExcelBrandBanner(
    wsSummary,
    summaryCols,
    `PO-Wise Material & Readiness Report · ${calledDisplay}`,
    'Buyer Sheet + Line Queue + Readiness',
    data.generatedAt
  );

  const spacer1 = wsSummary.addRow([]);
  spacer1.height = 8;

  addExcelKpiStrip(
    wsSummary,
    [
      { label: 'Called PO(s)', value: data.calledPos.join(', '), startCol: 1, endCol: 3 },
      { label: 'Order Rows', value: data.summary.totalOrderRows, numFmt: '#,##0', startCol: 4, endCol: 5 },
      {
        label: 'Total Qty (DZN / PCS)',
        value: `${fmtNum(data.summary.totalDzn)} DZN / ${fmtNum(data.summary.totalPcs, 0)} PCS`,
        startCol: 6,
        endCol: 8,
      },
      {
        label: 'Ready / Pending',
        value: `${data.summary.readyCount} Ready / ${data.summary.pendingCount} Pending`,
        startCol: 9,
        endCol: 10,
      },
      {
        label: 'Store Stock (Req / Rcvd / Del / Bal Kg)',
        value: `${fmtKg(data.summary.storeRequiredKg)} / ${fmtKg(data.summary.storeReceivedKg)} / ${fmtKg(data.summary.storeDeliveredKg)} / ${fmtKg(data.summary.storeInHandKg)}`,
        startCol: 11,
        endCol: 14,
      },
    ],
    summaryCols
  );

  const spacer2 = wsSummary.addRow([]);
  spacer2.height = 8;

  const secRow = wsSummary.addRow(['1. PO Order Details, Line Assignment & Material Readiness']);
  secRow.height = 20;
  wsSummary.mergeCells(`A${secRow.number}:N${secRow.number}`);
  secRow.getCell(1).font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF0F172A' } };
  secRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'left' };

  const summaryHeader = wsSummary.addRow([
    'Buyer',
    'File No',
    'PO No',
    'Style',
    'Item',
    'Qty (DZN)',
    'Qty (PCS)',
    'Ship Date',
    'Assigned Line(s)',
    'Fabric Update',
    'Sewing Acc. Update',
    'Finishing Acc. Update',
    'Sewing Readiness',
    'Remarks',
  ]);
  summaryHeader.height = 26;
  summaryHeader.eachCell((cell) => {
    cell.fill = solidFill('FF1E293B');
    cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = thinBorder('FF475569');
  });

  data.orderRows.forEach((r, idx) => {
    const row = wsSummary.addRow([
      r.buyer,
      r.fileNo || '-',
      r.po,
      r.style,
      r.item,
      Number((r.dznNum || 0).toFixed(2)),
      Math.round(r.pcsNum || 0),
      r.shipDate || 'TBA',
      r.assignedLines.length > 0 ? r.assignedLines.join(' | ') : 'Unassigned',
      r.fabricUpdate || 'Pending',
      r.sewingUpdate || 'Pending',
      r.finishingUpdate || 'Pending',
      r.isReady ? 'READY FOR SEWING' : 'PENDING',
      r.remarks || '',
    ]);

    const maxText = Math.max(
      String(r.style || '').length,
      String(r.item || '').length,
      String(r.fabricUpdate || '').length,
      String(r.sewingUpdate || '').length,
      String(r.finishingUpdate || '').length,
      String(r.remarks || '').length
    );
    row.height = maxText > 32 ? 28 : 21;
    const zebraFill = idx % 2 === 1 ? 'FFF8FAFC' : 'FFFFFFFF';

    row.eachCell((cell, colNumber) => {
      cell.fill = solidFill(zebraFill);
      cell.font = { name: 'Calibri', size: 9.5, color: { argb: 'FF0F172A' } };
      cell.border = thinBorder('FFCBD5E1');
      cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };

      if (colNumber === 1) {
        cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF1E3A8A' } };
      } else if (colNumber === 3) {
        cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF0F172A' } };
      } else if (colNumber === 6) {
        cell.numFmt = '#,##0.00';
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
        cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF0F172A' } };
      } else if (colNumber === 7) {
        cell.numFmt = '#,##0';
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
        cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF0F172A' } };
      } else if (colNumber === 8) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      } else if (colNumber === 10) {
        cell.fill = solidFill(r.fabricOk ? 'FFF0FDF4' : 'FFFFF1F2');
        cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: r.fabricOk ? 'FF166534' : 'FF9F1239' } };
      } else if (colNumber === 11) {
        cell.fill = solidFill(r.sewingOk ? 'FFF0FDF4' : 'FFFFF1F2');
        cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: r.sewingOk ? 'FF166534' : 'FF9F1239' } };
      } else if (colNumber === 12) {
        cell.fill = solidFill(r.finishingOk ? 'FFF0FDF4' : 'FFFFF1F2');
        cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: r.finishingOk ? 'FF166534' : 'FF9F1239' } };
      } else if (colNumber === 13) {
        cell.fill = solidFill(r.isReady ? 'FFDCFCE7' : 'FFFEF3C7');
        cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: r.isReady ? 'FF166534' : 'FF92400E' } };
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      }
    });
  });

  if (data.orderRows.length > 0) {
    const totalRow = wsSummary.addRow([
      'TOTAL',
      '',
      `${data.orderRows.length} Order(s)`,
      '',
      '',
      Number(data.summary.totalDzn.toFixed(2)),
      Math.round(data.summary.totalPcs),
      '',
      '',
      '',
      '',
      '',
      `${data.summary.readyCount} Ready / ${data.summary.pendingCount} Pending`,
      '',
    ]);
    totalRow.height = 22;
    totalRow.eachCell((cell, colNumber) => {
      cell.fill = solidFill('FFE2E8F0');
      cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF0F172A' } };
      cell.border = thinBorder('FF94A3B8');
      cell.alignment = {
        vertical: 'middle',
        horizontal: colNumber === 6 || colNumber === 7 ? 'right' : colNumber === 13 ? 'center' : 'left',
      };
      if (colNumber === 6) cell.numFmt = '#,##0.00';
      if (colNumber === 7) cell.numFmt = '#,##0';
    });
  }

  autoSizeExcelColumns(
    wsSummary,
    [13, 11, 14, 22, 16, 11, 12, 12, 22, 18, 18, 18, 18, 20],
    [18, 14, 20, 32, 26, 14, 15, 14, 30, 26, 26, 26, 20, 32],
    summaryHeader.number
  );
  configurePrintAndFreeze(wsSummary, summaryHeader.number, summaryCols);

  // =========================================================================
  // SHEET 2: BR FABRIC BREAKDOWN (if present)
  // =========================================================================
  if (data.brFabricRows.length > 0) {
    const wsBr = wb.addWorksheet('BR Fabric Breakdown');
    const brCols = 16;
    addExcelBrandBanner(
      wsBr,
      brCols,
      `BR FABRIC UPDATE — Color & Size Fabric Breakdown · ${calledDisplay}`,
      'Color/Size Consumption, Receiving & Cutting Supply',
      data.generatedAt
    );

    const sp = wsBr.addRow([]);
    sp.height = 8;

    const brHeader = wsBr.addRow([
      'File No',
      'PO',
      'Style',
      'Color',
      'Size / Type',
      'Dia',
      'File Req',
      'Over Con',
      'Need Add/Replace',
      'Total Req Qty',
      'Store Rcvd',
      'Rcvd Balance',
      'Cutting Supply',
      'Store In Hand',
      'Req-Sup Balance',
      'Remarks',
    ]);
    brHeader.height = 26;
    brHeader.eachCell((cell) => {
      cell.fill = solidFill('FF0F172A');
      cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      cell.border = thinBorder('FF475569');
    });

    const parseBrVal = (v: unknown): string | number => {
      const s = String(v ?? '').trim();
      if (!s || s === '-') return '-';
      const n = Number(s.replace(/,/g, ''));
      return Number.isFinite(n) ? n : s;
    };

    data.brFabricRows.forEach((r, idx) => {
      const sizeLabel = r._isTotalRow ? 'TOTAL (S-2XL)' : r.SIZE;
      const isTotal = Boolean(r._isTotalRow);
      const isBinding = /BINDING|CROSS/i.test(String(sizeLabel || ''));

      const row = wsBr.addRow([
        r['File No'] || '-',
        r.PO || '-',
        r.STYLE || '-',
        r.COLOR || '-',
        sizeLabel || '-',
        r.DIA || '-',
        parseBrVal(r['FILE REQ']),
        parseBrVal(r['OVER CON']),
        parseBrVal(r['Need Additional/ Replace']),
        parseBrVal(r['TOTAL REQ QTY']),
        parseBrVal(r['STORE RCVD']),
        parseBrVal(r['RCVD BALANCE']),
        parseBrVal(r['CUTTING SUPPLY']),
        parseBrVal(r['STORE IN HAND']),
        parseBrVal(r['REQ-SUP BALANCE']),
        r.REMARKS || '',
      ]);
      row.height = 20;

      const rowFill = isTotal
        ? 'FFE2E8F0'
        : isBinding
          ? 'FFFEF9C3'
          : idx % 2 === 1
            ? 'FFF8FAFC'
            : 'FFFFFFFF';

      row.eachCell((cell, colNumber) => {
        cell.fill = solidFill(rowFill);
        cell.font = {
          name: 'Calibri',
          size: 9.5,
          bold: isTotal || isBinding || colNumber === 2 || colNumber === 10 || colNumber === 14,
          color: { argb: 'FF0F172A' },
        };
        cell.border = thinBorder(isTotal ? 'FF94A3B8' : 'FFCBD5E1');
        if (colNumber >= 7 && colNumber <= 15) {
          cell.alignment = { vertical: 'middle', horizontal: 'right' };
          if (typeof cell.value === 'number') {
            cell.numFmt = '#,##0.00';
          }
        } else {
          cell.alignment = { vertical: 'middle', horizontal: colNumber === 5 || colNumber === 6 ? 'center' : 'left', wrapText: true };
        }
      });
    });

    autoSizeExcelColumns(
      wsBr,
      [10, 14, 18, 16, 14, 9, 11, 11, 14, 12, 12, 12, 13, 12, 13, 18],
      [14, 20, 26, 22, 18, 12, 14, 14, 18, 15, 15, 15, 15, 15, 16, 28],
      brHeader.number
    );
    configurePrintAndFreeze(wsBr, brHeader.number, brCols);
  }

  // =========================================================================
  // SHEET 3: FABRIC STORE LOTS (if present)
  // =========================================================================
  if (
    data.requirements.length > 0 ||
    data.receivings.length > 0 ||
    data.deliveries.length > 0
  ) {
    const wsStore = wb.addWorksheet('Fabric Store Lots');
    const storeCols = 13;
    addExcelBrandBanner(
      wsStore,
      storeCols,
      `FABRIC STORE — Rack Stock, Receiving & Cutting Delivery · ${calledDisplay}`,
      'Live Store Ledger & Rack Inventory',
      data.generatedAt
    );

    const sp1 = wsStore.addRow([]);
    sp1.height = 8;

    addExcelKpiStrip(
      wsStore,
      [
        { label: 'Booked Req (Kg)', value: Number(data.summary.storeRequiredKg.toFixed(2)), numFmt: '#,##0.00', startCol: 1, endCol: 3 },
        { label: 'Store Received (Kg)', value: Number(data.summary.storeReceivedKg.toFixed(2)), numFmt: '#,##0.00', startCol: 4, endCol: 6 },
        { label: 'Cutting Delivered (Kg)', value: Number(data.summary.storeDeliveredKg.toFixed(2)), numFmt: '#,##0.00', startCol: 7, endCol: 9 },
        { label: 'Store In-Hand (Kg)', value: Number(data.summary.storeInHandKg.toFixed(2)), numFmt: '#,##0.00', startCol: 10, endCol: 13 },
      ],
      storeCols
    );

    const sp2 = wsStore.addRow([]);
    sp2.height = 10;

    // RECEIVING LOTS
    const recSec = wsStore.addRow(['RECEIVING LOTS']);
    recSec.height = 20;
    wsStore.mergeCells(`A${recSec.number}:M${recSec.number}`);
    recSec.getCell(1).font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF065F46' } };

    const recHeader = wsStore.addRow([
      'Receive Date',
      'PO',
      'Buyer',
      'Style',
      'Rack Code',
      'Fabric Type',
      'Color',
      'GSM',
      'Lot No',
      'Challan No',
      'Rolls',
      'Weight (Kg)',
      'Supplier',
    ]);
    recHeader.height = 24;
    recHeader.eachCell((cell) => {
      cell.fill = solidFill('FF065F46');
      cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      cell.border = thinBorder('FF047857');
    });

    data.receivings.forEach((rec, idx) => {
      const row = wsStore.addRow([
        rec.receiveDate,
        rec.po,
        rec.buyer,
        rec.style || '-',
        rec.rackCode,
        rec.fabricType,
        rec.color,
        rec.gsm || '-',
        rec.lotNo,
        rec.challanNo,
        rec.rollCount ?? 0,
        Number(rec.weightKg.toFixed(2)),
        rec.supplier,
      ]);
      row.height = 20;
      const fill = idx % 2 === 1 ? 'FFF0FDF4' : 'FFFFFFFF';
      row.eachCell((cell, colNumber) => {
        cell.fill = solidFill(fill);
        cell.font = { name: 'Calibri', size: 9.5, color: { argb: 'FF0F172A' }, bold: colNumber === 5 || colNumber === 12 };
        cell.border = thinBorder('FFCBD5E1');
        if (colNumber === 11) {
          cell.numFmt = '#,##0';
          cell.alignment = { vertical: 'middle', horizontal: 'right' };
        } else if (colNumber === 12) {
          cell.numFmt = '#,##0.00';
          cell.alignment = { vertical: 'middle', horizontal: 'right' };
        } else {
          cell.alignment = { vertical: 'middle', horizontal: colNumber === 5 ? 'center' : 'left', wrapText: true };
        }
      });
    });

    const sp3 = wsStore.addRow([]);
    sp3.height = 10;

    // CUTTING DELIVERIES
    const delSec = wsStore.addRow(['CUTTING DELIVERIES']);
    delSec.height = 20;
    wsStore.mergeCells(`A${delSec.number}:M${delSec.number}`);
    delSec.getCell(1).font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF1E40AF' } };

    const delHeader = wsStore.addRow([
      'Delivery Date',
      'Supply No',
      'PO',
      'Rack Code',
      'Fabric Type',
      'Color',
      'Lot No',
      'Issued To',
      'Type',
      'Rolls',
      'Weight (Kg)',
      'Receiver',
      '',
    ]);
    delHeader.height = 24;
    delHeader.eachCell((cell) => {
      cell.fill = solidFill('FF1E40AF');
      cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      cell.border = thinBorder('FF1D4ED8');
    });

    data.deliveries.forEach((del, idx) => {
      const row = wsStore.addRow([
        del.deliveryDate,
        del.supplyNo,
        del.po,
        del.rackCode || '-',
        del.fabricType || '-',
        del.color || '-',
        del.lotNo || '-',
        del.issuedTo,
        del.deliveryType,
        del.rollCount ?? 0,
        Number(del.weightKg.toFixed(2)),
        del.receiverName || '-',
        '',
      ]);
      row.height = 20;
      const fill = idx % 2 === 1 ? 'FFEFF6FF' : 'FFFFFFFF';
      row.eachCell((cell, colNumber) => {
        cell.fill = solidFill(fill);
        cell.font = { name: 'Calibri', size: 9.5, color: { argb: 'FF0F172A' }, bold: colNumber === 2 || colNumber === 11 };
        cell.border = thinBorder('FFCBD5E1');
        if (colNumber === 10) {
          cell.numFmt = '#,##0';
          cell.alignment = { vertical: 'middle', horizontal: 'right' };
        } else if (colNumber === 11) {
          cell.numFmt = '#,##0.00';
          cell.alignment = { vertical: 'middle', horizontal: 'right' };
        } else {
          cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
        }
      });
    });

    autoSizeExcelColumns(
      wsStore,
      [13, 14, 13, 18, 12, 18, 15, 10, 13, 14, 10, 14, 18],
      [16, 20, 18, 24, 16, 24, 20, 14, 18, 18, 14, 16, 26],
      recHeader.number
    );
    configurePrintAndFreeze(wsStore, recHeader.number, storeCols);
  }

  const dateTag = data.generatedAt.toISOString().slice(0, 10);
  await downloadExcelWorkbook(
    wb,
    `Felix_PO_Report_${sanitizeFilenamePart(poLabel)}_${dateTag}.xlsx`
  );
};

export const exportPoReportPdf = (data: PoReportData) => {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const poLabel =
    data.calledPos.length === 1
      ? `PO #${data.calledPos[0]}`
      : `${data.calledPos.length} POs (${data.calledPos.slice(0, 3).join(', ')}${data.calledPos.length > 3 ? '...' : ''})`;

  let currentY = 24;

  // Executive KPI Strip
  autoTable(doc, {
    startY: currentY,
    margin: { top: 22, left: 12, right: 12, bottom: 14 },
    head: [
      [
        'Called PO(s)',
        'Order Rows',
        'Total Qty (DZN / PCS)',
        'Ready / Pending',
        'Store Stock (Req / Rcvd / Del / Bal Kg)',
      ],
    ],
    body: [
      [
        data.calledPos.join(', '),
        String(data.summary.totalOrderRows),
        `${fmtNum(data.summary.totalDzn)} DZN / ${fmtNum(data.summary.totalPcs, 0)} PCS`,
        `${data.summary.readyCount} Ready / ${data.summary.pendingCount} Pending`,
        `${fmtKg(data.summary.storeRequiredKg)} / ${fmtKg(data.summary.storeReceivedKg)} / ${fmtKg(data.summary.storeDeliveredKg)} / ${fmtKg(data.summary.storeInHandKg)}`,
      ],
    ],
    theme: 'grid',
    headStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      fontSize: 8,
    },
    bodyStyles: {
      fontSize: 8.5,
      fontStyle: 'bold',
      textColor: [15, 23, 42],
    },
  });

  currentY = ((doc as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 42) + 6;

  // Section 1: Buyer Order & Readiness Table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text('1. PO Order Details, Line Assignment & Material Readiness', 12, currentY);
  currentY += 3;

  autoTable(doc, {
    startY: currentY,
    margin: { top: 22, left: 12, right: 12, bottom: 14 },
    head: [
      [
        'Buyer',
        'File',
        'PO No',
        'Style',
        'Item',
        'DZN',
        'Ship Date',
        'Assigned Line',
        'Fabric Update',
        'Sewing Acc.',
        'Finishing Acc.',
        'Status',
      ],
    ],
    body: data.orderRows.map((r) => [
      r.buyer,
      r.fileNo,
      r.po,
      r.style,
      r.item,
      fmtNum(r.dznNum),
      r.shipDate,
      r.assignedLines.length > 0 ? r.assignedLines.join(', ') : 'Unassigned',
      r.fabricUpdate,
      r.sewingUpdate,
      r.finishingUpdate,
      r.isReady ? 'READY' : 'PENDING',
    ]),
    theme: 'grid',
    styles: {
      fontSize: 7.5,
      cellPadding: 2,
      valign: 'middle',
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [30, 41, 59],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.5,
    },
    columnStyles: {
      5: { halign: 'right', fontStyle: 'bold' },
      11: { halign: 'center', fontStyle: 'bold' },
    },
    didParseCell: (hook) => {
      if (hook.section === 'body' && hook.column.index === 11) {
        const val = String(hook.cell.raw || '');
        if (val === 'READY') {
          hook.cell.styles.fillColor = [220, 252, 231];
          hook.cell.styles.textColor = [22, 101, 52];
        } else {
          hook.cell.styles.fillColor = [254, 243, 199];
          hook.cell.styles.textColor = [146, 64, 14];
        }
      }
    },
  });

  currentY = ((doc as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || currentY) + 7;

  // Section 2: BR FABRIC UPDATE breakdown if present
  if (data.brFabricRows.length > 0) {
    if (currentY > doc.internal.pageSize.getHeight() - 35) {
      doc.addPage();
      currentY = 24;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text('2. BR Fabric Update — Color & Size Fabric Breakdown', 12, currentY);
    currentY += 3;

    autoTable(doc, {
      startY: currentY,
      margin: { top: 22, left: 12, right: 12, bottom: 14 },
      head: [
        [
          'File',
          'PO',
          'Style',
          'Color',
          'Size',
          'Dia',
          'File Req',
          'Add/Rep',
          'Total Req',
          'Store Rcvd',
          'Rcvd Bal',
          'Cut Supply',
          'In Hand',
          'Req-Sup Bal',
        ],
      ],
      body: data.brFabricRows.map((r) => [
        r['File No'],
        r.PO,
        r.STYLE,
        r.COLOR,
        r._isTotalRow ? 'TOTAL' : r.SIZE,
        r.DIA,
        r['FILE REQ'],
        r['Need Additional/ Replace'],
        r['TOTAL REQ QTY'],
        r['STORE RCVD'],
        r['RCVD BALANCE'],
        r['CUTTING SUPPLY'],
        r['STORE IN HAND'],
        r['REQ-SUP BALANCE'],
      ]),
      theme: 'grid',
      styles: {
        fontSize: 7,
        cellPadding: 1.8,
        lineColor: [203, 213, 225],
        lineWidth: 0.2,
      },
      headStyles: {
        fillColor: [15, 23, 42],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      didParseCell: (hook) => {
        if (hook.section === 'body') {
          const sizeCell = String(hook.row.cells[4]?.raw || '').toUpperCase();
          if (sizeCell === 'TOTAL') {
            hook.cell.styles.fillColor = [226, 232, 240];
            hook.cell.styles.fontStyle = 'bold';
          } else if (sizeCell.includes('BINDING') || sizeCell === 'CROSS') {
            hook.cell.styles.fillColor = [254, 249, 195];
            hook.cell.styles.fontStyle = 'bold';
          }
        }
      },
    });

    currentY = ((doc as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || currentY) + 7;
  }

  // Section 3: Fabric Store Rack Lots / Deliveries if present
  if (data.receivings.length > 0 || data.deliveries.length > 0) {
    if (currentY > doc.internal.pageSize.getHeight() - 35) {
      doc.addPage();
      currentY = 24;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text('3. Fabric Store Rack Lots & Cutting Supply Activity', 12, currentY);
    currentY += 3;

    if (data.receivings.length > 0) {
      autoTable(doc, {
        startY: currentY,
        margin: { top: 22, left: 12, right: 12, bottom: 14 },
        head: [
          [
            'Date',
            'PO',
            'Rack',
            'Fabric Type',
            'Color',
            'Lot No',
            'Challan',
            'Rolls',
            'Received (Kg)',
            'Supplier',
          ],
        ],
        body: data.receivings.map((r) => [
          r.receiveDate,
          r.po,
          r.rackCode,
          r.fabricType,
          r.color,
          r.lotNo,
          r.challanNo,
          String(r.rollCount ?? '-'),
          fmtKg(r.weightKg),
          r.supplier,
        ]),
        theme: 'grid',
        styles: { fontSize: 7.2, cellPadding: 1.8 },
        headStyles: { fillColor: [6, 95, 70], textColor: [255, 255, 255] },
      });
      currentY =
        ((doc as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || currentY) + 5;
    }

    if (data.deliveries.length > 0) {
      if (currentY > doc.internal.pageSize.getHeight() - 30) {
        doc.addPage();
        currentY = 24;
      }
      autoTable(doc, {
        startY: currentY,
        margin: { top: 22, left: 12, right: 12, bottom: 14 },
        head: [
          [
            'Delivery Date',
            'Supply No',
            'PO',
            'Rack',
            'Fabric / Color',
            'Lot No',
            'Issued To',
            'Type',
            'Rolls',
            'Delivered (Kg)',
          ],
        ],
        body: data.deliveries.map((d) => [
          d.deliveryDate,
          d.supplyNo,
          d.po,
          d.rackCode || '-',
          `${d.fabricType || '-'} / ${d.color || '-'}`,
          d.lotNo || '-',
          d.issuedTo,
          d.deliveryType,
          String(d.rollCount ?? '-'),
          fmtKg(d.weightKg),
        ]),
        theme: 'grid',
        styles: { fontSize: 7.2, cellPadding: 1.8 },
        headStyles: { fillColor: [30, 64, 175], textColor: [255, 255, 255] },
      });
    }
  }

  addPdfPageChrome(
    doc,
    `PO-Wise Report · ${poLabel}`,
    'PO Call & Material Readiness Report (Buyer Sheet + BR Fabric + Store Racks)',
    data.generatedAt
  );

  const fileTag =
    data.calledPos.length === 1 ? data.calledPos[0] : `${data.calledPos.length}_POs`;
  const dateTag = data.generatedAt.toISOString().slice(0, 10);
  doc.save(`Felix_PO_Report_${sanitizeFilenamePart(fileTag)}_${dateTag}.pdf`);
};

const PDF_LINE_PALETTES: {
  bannerBg: [number, number, number];
  rowTint: [number, number, number];
  badgeTint: [number, number, number];
}[] = [
  { bannerBg: [30, 64, 175], rowTint: [239, 246, 255], badgeTint: [219, 234, 254] }, // Blue
  { bannerBg: [6, 95, 70], rowTint: [236, 253, 245], badgeTint: [209, 250, 229] }, // Emerald
  { bannerBg: [180, 83, 9], rowTint: [255, 251, 235], badgeTint: [254, 243, 199] }, // Amber
  { bannerBg: [55, 48, 163], rowTint: [238, 242, 255], badgeTint: [224, 231, 255] }, // Indigo
  { bannerBg: [17, 94, 89], rowTint: [240, 253, 250], badgeTint: [204, 251, 241] }, // Teal
  { bannerBg: [159, 18, 57], rowTint: [255, 241, 242], badgeTint: [255, 228, 230] }, // Rose
  { bannerBg: [91, 33, 182], rowTint: [245, 243, 255], badgeTint: [237, 233, 254] }, // Violet
  { bannerBg: [7, 89, 133], rowTint: [240, 249, 255], badgeTint: [224, 242, 254] }, // Sky
];

const getPdfLinePalette = (lineName: string, fallbackIdx = 0) => {
  const m = lineName.match(/\d+/);
  const idx = m ? Math.max(0, parseInt(m[0], 10) - 1) : fallbackIdx;
  return PDF_LINE_PALETTES[idx % PDF_LINE_PALETTES.length];
};

export const exportLineReportExcel = async (
  lines: LineReportLineSummary[],
  scopeLabel: string,
  generatedAt: Date
) => {
  const ExcelJSLib = await loadExcelJS();
  const wb = new ExcelJSLib.Workbook();
  wb.creator = 'Felix Store App';
  wb.created = generatedAt;

  const totalAllocated = lines.reduce((s, l) => s + l.slots.length, 0);
  const totalReady = lines.reduce((s, l) => s + l.readyCount, 0);
  const totalPending = totalAllocated - totalReady;
  const totalDzn = lines.reduce((s, l) => s + l.totalDzn, 0);
  const totalPlanPcs = lines.reduce((s, l) => s + l.totalPlanPcs, 0);
  const totalSewingQty = lines.reduce((s, l) => s + l.totalSewingQty, 0);
  const totalBalanceQty = lines.reduce((s, l) => s + l.totalBalanceQty, 0);
  const readinessPct = totalAllocated > 0 ? Math.round((totalReady / totalAllocated) * 100) : 0;

  // =========================================================================
  // SHEET 1: LINE QUEUE & STATUS (17 columns matching PDF layout)
  // =========================================================================
  const wsDetails = wb.addWorksheet('Line Queue & Status');
  const detailCols = 17;
  addExcelBrandBanner(
    wsDetails,
    detailCols,
    `Line-Wise Report · ${scopeLabel}`,
    '15 Sewing Lines Detailed Queue & Material Readiness Report',
    generatedAt
  );

  const sp1 = wsDetails.addRow([]);
  sp1.height = 8;

  addExcelKpiStrip(
    wsDetails,
    [
      { label: 'Report Scope', value: scopeLabel, startCol: 1, endCol: 3 },
      { label: 'Lines Covered', value: `${lines.length} Line(s)`, startCol: 4, endCol: 5 },
      { label: 'Total Queue POs', value: totalAllocated, numFmt: '#,##0', startCol: 6, endCol: 7 },
      { label: 'Ready / Pending', value: `${totalReady} Ready (${readinessPct}%) / ${totalPending} Pending`, startCol: 8, endCol: 11 },
      { label: 'Plan Qty (PCS)', value: totalPlanPcs, numFmt: '#,##0', startCol: 12, endCol: 13 },
      { label: 'Sewing Qty', value: totalSewingQty, numFmt: '#,##0', startCol: 14, endCol: 15 },
      { label: 'Balance QTY', value: totalBalanceQty, numFmt: '#,##0', startCol: 16, endCol: 17 },
    ],
    detailCols
  );

  const sp2 = wsDetails.addRow([]);
  sp2.height = 8;

  const secTitle = wsDetails.addRow(['Detailed Line Queue & Material Status (Segregated by Line Color)']);
  secTitle.height = 20;
  wsDetails.mergeCells(`A${secTitle.number}:Q${secTitle.number}`);
  secTitle.getCell(1).font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF0F172A' } };
  secTitle.getCell(1).alignment = { vertical: 'middle', horizontal: 'left' };

  const headerRow = wsDetails.addRow([
    'Line',
    'Serial & Status',
    'Buyer',
    'File No',
    'PO No',
    'Style',
    'Item',
    'Qty (DZN)',
    'Plan Qty',
    'Sewing Qty',
    'Balance QTY',
    'Input Date',
    'Ship Date',
    'Fabric Update',
    'Sewing Acc.',
    'Finishing Acc.',
    'Status',
  ]);
  headerRow.height = 26;
  headerRow.eachCell((cell) => {
    cell.fill = solidFill('FF0F172A');
    cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = thinBorder('FF475569');
  });

  const nonEmptyLines = lines.filter((l) => l.slots.length > 0);
  nonEmptyLines.forEach((lineGroup, gIdx) => {
    const palette = getPdfLinePalette(lineGroup.lineName, gIdx);
    const bannerArgb = rgbToArgb(palette.bannerBg);
    const badgeArgb = rgbToArgb(palette.badgeTint);
    const rowTintArgb = rgbToArgb(palette.rowTint);

    // Line Group Color Banner Row (merged across A..Q, matching PDF banner)
    const bannerRow = wsDetails.addRow([
      `${lineGroup.lineName}   ·   ${lineGroup.slots.length} PO(s)   ·   Plan: ${lineGroup.totalPlanPcs.toLocaleString()}   ·   Sewing Qty: ${lineGroup.totalSewingQty.toLocaleString()}   ·   Balance: ${lineGroup.totalBalanceQty.toLocaleString()}   ·   Ready: ${lineGroup.readyCount}/${lineGroup.slots.length}`,
    ]);
    bannerRow.height = 22;
    wsDetails.mergeCells(`A${bannerRow.number}:Q${bannerRow.number}`);
    for (let c = 1; c <= detailCols; c++) {
      const cell = bannerRow.getCell(c);
      cell.fill = solidFill(bannerArgb);
      cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
      cell.border = thinBorder('FF64748B');
    }

    lineGroup.slots.forEach((slot) => {
      const serialText = slot.statusLabel
        ? `#${slot.slotNo} · ${slot.statusLabel}`
        : slot.isRunning
          ? `#${slot.slotNo} · RUN`
          : `#${slot.slotNo}`;

      const row = wsDetails.addRow([
        slot.lineName,
        serialText,
        slot.buyer || '-',
        slot.fileNo || '-',
        slot.po || '-',
        slot.style || '-',
        slot.item || '-',
        Number((slot.dznNum || 0).toFixed(2)),
        slot.planQtyPcs,
        slot.sewingQty,
        slot.balanceQty,
        slot.inputDate || '-',
        slot.shipDate || 'TBA',
        slot.fabricUpdate || 'Pending',
        slot.sewingUpdate || 'Pending',
        slot.finishingUpdate || 'Pending',
        slot.isReady ? 'READY' : 'PENDING',
      ]);

      const estLines = Math.max(
        1,
        Math.ceil(String(slot.style || '').length / 13),
        Math.ceil(String(slot.item || '').length / 12),
        Math.ceil(String(slot.fabricUpdate || '').length / 32),
        Math.ceil(String(slot.sewingUpdate || '').length / 22),
        Math.ceil(String(slot.finishingUpdate || '').length / 22)
      );
      row.height = Math.max(21, estLines * 14);

      row.eachCell((cell, colNumber) => {
        cell.border = thinBorder('FF64748B');
        cell.fill = solidFill(rowTintArgb);
        cell.font = { name: 'Calibri', size: 9.5, color: { argb: 'FF0F172A' } };
        cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };

        if (colNumber === 1) {
          cell.fill = solidFill(badgeArgb);
          cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF0F172A' } };
          cell.alignment = { vertical: 'middle', horizontal: 'center' };
        } else if (colNumber === 2) {
          if (slot.isRunning) {
            cell.fill = solidFill('FFF59E0B');
            cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FF0F172A' } };
          } else {
            cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FF334155' } };
          }
          cell.alignment = { vertical: 'middle', horizontal: 'center' };
        } else if (colNumber === 3) {
          cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF1E3A8A' } };
        } else if (colNumber === 4) {
          cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF334155' } };
          cell.alignment = { vertical: 'middle', horizontal: 'center' };
        } else if (colNumber === 5) {
          cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF0F172A' } };
        } else if (colNumber === 8) {
          cell.numFmt = '#,##0.00';
          cell.alignment = { vertical: 'middle', horizontal: 'right' };
        } else if (colNumber === 9) {
          cell.numFmt = '#,##0';
          cell.alignment = { vertical: 'middle', horizontal: 'right' };
          cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF0F172A' } };
        } else if (colNumber === 10) {
          cell.numFmt = '#,##0';
          cell.alignment = { vertical: 'middle', horizontal: 'right' };
          cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF065F46' } };
        } else if (colNumber === 11) {
          cell.numFmt = '#,##0';
          cell.alignment = { vertical: 'middle', horizontal: 'right' };
          cell.font = {
            name: 'Calibri',
            size: 9.5,
            bold: true,
            color: { argb: slot.balanceQty < 0 ? 'FF9F1239' : 'FF312E81' },
          };
        } else if (colNumber === 12 || colNumber === 13) {
          cell.alignment = { vertical: 'middle', horizontal: 'center' };
        } else if (colNumber === 14) {
          cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: slot.fabricOk ? 'FF166534' : 'FF9F1239' } };
        } else if (colNumber === 15) {
          cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: slot.sewingOk ? 'FF166534' : 'FF9F1239' } };
        } else if (colNumber === 16) {
          cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: slot.finishingOk ? 'FF166534' : 'FF9F1239' } };
        } else if (colNumber === 17) {
          cell.fill = solidFill(slot.isReady ? 'FFDCFCE7' : 'FFFEF3C7');
          cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: slot.isReady ? 'FF166534' : 'FF92400E' } };
          cell.alignment = { vertical: 'middle', horizontal: 'center' };
        }
      });
    });
  });

  if (nonEmptyLines.length > 0) {
    const grandTotalRow = wsDetails.addRow([
      'GRAND TOTAL',
      `${totalAllocated} PO(s)`,
      '',
      '',
      '',
      '',
      '',
      Number(totalDzn.toFixed(2)),
      totalPlanPcs,
      totalSewingQty,
      totalBalanceQty,
      '',
      '',
      '',
      '',
      '',
      `${totalReady} READY / ${totalPending} PENDING`,
    ]);
    grandTotalRow.height = 24;
    grandTotalRow.eachCell((cell, colNumber) => {
      cell.fill = solidFill('FFE2E8F0');
      cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F172A' } };
      cell.border = thinBorder('FF475569');
      if (colNumber === 8) {
        cell.numFmt = '#,##0.00';
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      } else if (colNumber >= 9 && colNumber <= 11) {
        cell.numFmt = '#,##0';
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      } else if (colNumber === 1 || colNumber === 2 || colNumber === 17) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
      }
    });
  }

  autoSizeExcelColumns(
    wsDetails,
    [10, 15, 11, 10, 13, 12, 11, 10, 11, 11, 12, 11, 11, 26, 16, 16, 14],
    [12, 20, 16, 13, 18, 16, 14, 12, 13, 13, 14, 13, 13, 40, 24, 24, 18],
    headerRow.number
  );
  configurePrintAndFreeze(wsDetails, headerRow.number, detailCols);

  // =========================================================================
  // SHEET 2: LINE SUMMARY OVERVIEW (12 columns)
  // =========================================================================
  const wsOverview = wb.addWorksheet('Line Summary');
  const overviewCols = 12;
  addExcelBrandBanner(
    wsOverview,
    overviewCols,
    `Line-Wise Executive Summary · ${scopeLabel}`,
    'Per-Line Queue Count, Running Style & Sewing Balance',
    generatedAt
  );

  const spO = wsOverview.addRow([]);
  spO.height = 8;

  const ovHeader = wsOverview.addRow([
    'Line',
    'PO Slots',
    'Running PO',
    'Running Buyer',
    'Running Style',
    'Ready',
    'Pending',
    'Readiness %',
    'Total DZN',
    'Plan Qty (PCS)',
    'Sewing Qty',
    'Balance QTY',
  ]);
  ovHeader.height = 25;
  ovHeader.eachCell((cell) => {
    cell.fill = solidFill('FF0F172A');
    cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = thinBorder('FF475569');
  });

  lines.forEach((lineGroup, gIdx) => {
    const palette = getPdfLinePalette(lineGroup.lineName, gIdx);
    const badgeArgb = rgbToArgb(palette.badgeTint);
    const row = wsOverview.addRow([
      lineGroup.lineName,
      lineGroup.allocatedCount,
      lineGroup.runningPo || '-',
      lineGroup.runningBuyer || '-',
      lineGroup.runningStyle || '-',
      lineGroup.readyCount,
      lineGroup.pendingCount,
      `${lineGroup.readinessPct}%`,
      Number(lineGroup.totalDzn.toFixed(2)),
      lineGroup.totalPlanPcs,
      lineGroup.totalSewingQty,
      lineGroup.totalBalanceQty,
    ]);
    row.height = 21;
    const zebra = gIdx % 2 === 1 ? 'FFF8FAFC' : 'FFFFFFFF';
    row.eachCell((cell, colNumber) => {
      cell.fill = solidFill(colNumber === 1 ? badgeArgb : zebra);
      cell.border = thinBorder('FFCBD5E1');
      cell.font = {
        name: 'Calibri',
        size: 9.5,
        bold: colNumber === 1 || colNumber === 3 || colNumber >= 10,
        color: {
          argb:
            colNumber === 6
              ? 'FF166534'
              : colNumber === 7
                ? 'FF92400E'
                : colNumber === 11
                  ? 'FF065F46'
                  : colNumber === 12
                    ? lineGroup.totalBalanceQty < 0
                      ? 'FF9F1239'
                      : 'FF312E81'
                    : 'FF0F172A',
        },
      };
      if (colNumber === 1 || colNumber === 8) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      } else if (colNumber === 2 || colNumber === 6 || colNumber === 7 || (colNumber >= 10 && colNumber <= 12)) {
        cell.numFmt = '#,##0';
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      } else if (colNumber === 9) {
        cell.numFmt = '#,##0.00';
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
      }
    });
  });

  if (lines.length > 0) {
    const ovTotal = wsOverview.addRow([
      'TOTAL',
      totalAllocated,
      '',
      '',
      '',
      totalReady,
      totalPending,
      `${readinessPct}%`,
      Number(totalDzn.toFixed(2)),
      totalPlanPcs,
      totalSewingQty,
      totalBalanceQty,
    ]);
    ovTotal.height = 23;
    ovTotal.eachCell((cell, colNumber) => {
      cell.fill = solidFill('FFE2E8F0');
      cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F172A' } };
      cell.border = thinBorder('FF475569');
      if (colNumber === 1 || colNumber === 8) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      } else if (colNumber === 2 || colNumber === 6 || colNumber === 7 || (colNumber >= 10 && colNumber <= 12)) {
        cell.numFmt = '#,##0';
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      } else if (colNumber === 9) {
        cell.numFmt = '#,##0.00';
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
      }
    });
  }

  autoSizeExcelColumns(
    wsOverview,
    [12, 10, 15, 14, 24, 9, 10, 13, 12, 14, 13, 13],
    [14, 12, 20, 20, 34, 11, 12, 15, 15, 16, 16, 16],
    ovHeader.number
  );
  configurePrintAndFreeze(wsOverview, ovHeader.number, overviewCols);

  const dateTag = generatedAt.toISOString().slice(0, 10);
  await downloadExcelWorkbook(
    wb,
    `Felix_Line_Wise_Report_${sanitizeFilenamePart(scopeLabel)}_${dateTag}.xlsx`
  );
};

export const exportLineReportPdf = (
  lines: LineReportLineSummary[],
  scopeLabel: string,
  generatedAt: Date
) => {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

  const totalAllocated = lines.reduce((s, l) => s + l.slots.length, 0);
  const totalReady = lines.reduce((s, l) => s + l.readyCount, 0);
  const totalPending = totalAllocated - totalReady;
  const totalDzn = lines.reduce((s, l) => s + l.totalDzn, 0);
  const readinessPct = totalAllocated > 0 ? Math.round((totalReady / totalAllocated) * 100) : 0;

  let currentY = 24;

  // KPI Strip
  autoTable(doc, {
    startY: currentY,
    margin: { top: 22, left: 12, right: 12, bottom: 14 },
    head: [['Report Scope', 'Lines Covered', 'Total Queue POs', 'Ready / Pending', 'Total Queue Qty']],
    body: [
      [
        scopeLabel,
        `${lines.length} Line(s)`,
        String(totalAllocated),
        `${totalReady} Ready (${readinessPct}%) / ${totalPending} Pending`,
        `${fmtNum(totalDzn)} DZN`,
      ],
    ],
    theme: 'grid',
    styles: { lineColor: [148, 163, 184], lineWidth: 0.25 },
    headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontSize: 8 },
    bodyStyles: { fontSize: 8.5, fontStyle: 'bold', textColor: [15, 23, 42] },
  });

  currentY = ((doc as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 42) + 6;

  // Detailed Line Queue & Material Status (Segregated by Line Color)
  const nonEmptyLines = lines.filter((l) => l.slots.length > 0);
  if (nonEmptyLines.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text('Detailed Line Queue & Material Status', 12, currentY);
    currentY += 3;

    type PdfRowMeta =
      | { kind: 'banner'; paletteIdx: number }
      | { kind: 'slot'; paletteIdx: number; isReady: boolean };

    const bodyRows: any[] = [];
    const rowMeta: PdfRowMeta[] = [];

    nonEmptyLines.forEach((lineGroup, gIdx) => {
      const m = lineGroup.lineName.match(/\d+/);
      const paletteIdx = m ? Math.max(0, parseInt(m[0], 10) - 1) : gIdx;
      const palette = getPdfLinePalette(lineGroup.lineName, gIdx);

      bodyRows.push([
        {
          content: `${lineGroup.lineName}   ·   ${lineGroup.slots.length} PO(s)   ·   Sewing Qty: ${lineGroup.totalSewingQty.toLocaleString()}   ·   Balance: ${lineGroup.totalBalanceQty.toLocaleString()}   ·   Ready: ${lineGroup.readyCount}/${lineGroup.slots.length}`,
          colSpan: 16,
          styles: {
            fillColor: palette.bannerBg,
            textColor: [255, 255, 255],
            fontStyle: 'bold',
            fontSize: 7.5,
            halign: 'left',
          },
        },
      ]);
      rowMeta.push({ kind: 'banner', paletteIdx });

      lineGroup.slots.forEach((s) => {
        bodyRows.push([
          s.lineName,
          s.isRunning ? `#${s.slotNo} RUN` : `#${s.slotNo}`,
          s.buyer,
          s.fileNo || '-',
          s.po,
          s.style,
          s.item,
          s.planQtyPcs.toLocaleString(),
          s.sewingQty.toLocaleString(),
          s.balanceQty.toLocaleString(),
          s.inputDate || '-',
          s.shipDate,
          s.fabricUpdate,
          s.sewingUpdate,
          s.finishingUpdate,
          s.isReady ? 'READY' : 'PENDING',
        ]);
        rowMeta.push({ kind: 'slot', paletteIdx, isReady: s.isReady });
      });
    });

    autoTable(doc, {
      startY: currentY,
      margin: { top: 22, left: 12, right: 12, bottom: 14 },
      head: [
        [
          'Line',
          'Serial',
          'Buyer',
          'File No',
          'PO No',
          'Style',
          'Item',
          'Plan Qty',
          'Sewing Qty',
          'Balance QTY',
          'Input Date',
          'Ship Date',
          'Fabric',
          'Sewing Acc.',
          'Finishing Acc.',
          'Status',
        ],
      ],
      body: bodyRows,
      theme: 'grid',
      styles: {
        fontSize: 6.7,
        cellPadding: 1.5,
        lineColor: [100, 116, 139],
        lineWidth: 0.25,
        textColor: [15, 23, 42],
        overflow: 'linebreak',
      },
      headStyles: {
        fillColor: [15, 23, 42],
        textColor: [255, 255, 255],
        lineColor: [71, 85, 105],
        lineWidth: 0.28,
      },
      columnStyles: {
        0: { cellWidth: 12, fontStyle: 'bold' },
        1: { cellWidth: 13 },
        2: { cellWidth: 15 },
        3: { cellWidth: 13, halign: 'center' },
        4: { cellWidth: 19 },
        5: { cellWidth: 17 },
        6: { cellWidth: 15 },
        7: { cellWidth: 13, halign: 'right', fontStyle: 'bold' },
        8: { cellWidth: 13, halign: 'right', fontStyle: 'bold' },
        9: { cellWidth: 13, halign: 'right', fontStyle: 'bold' },
        10: { cellWidth: 15, halign: 'center' },
        11: { cellWidth: 15, halign: 'center' },
        12: { cellWidth: 36 },
        13: { cellWidth: 21 },
        14: { cellWidth: 21 },
        15: { cellWidth: 12, halign: 'center', fontStyle: 'bold' },
      },
      didParseCell: (hook) => {
        if (hook.section !== 'body') return;
        const meta = rowMeta[hook.row.index];
        if (!meta || meta.kind === 'banner') return;

        const palette = PDF_LINE_PALETTES[meta.paletteIdx % PDF_LINE_PALETTES.length];
        if (hook.column.index === 15) {
          if (meta.isReady) {
            hook.cell.styles.fillColor = [220, 252, 231];
            hook.cell.styles.textColor = [22, 101, 52];
          } else {
            hook.cell.styles.fillColor = [254, 243, 199];
            hook.cell.styles.textColor = [146, 64, 14];
          }
        } else if (hook.column.index === 0) {
          hook.cell.styles.fillColor = palette.badgeTint;
          hook.cell.styles.fontStyle = 'bold';
        } else {
          hook.cell.styles.fillColor = palette.rowTint;
        }
      },
    });
  }

  addPdfPageChrome(
    doc,
    `Line-Wise Report · ${scopeLabel}`,
    '15 Sewing Lines Detailed Queue & Material Status Report',
    generatedAt
  );

  const dateTag = generatedAt.toISOString().slice(0, 10);
  doc.save(`Felix_Line_Wise_Report_${sanitizeFilenamePart(scopeLabel)}_${dateTag}.pdf`);
};

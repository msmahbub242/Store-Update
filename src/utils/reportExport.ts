import * as XLSX from 'xlsx';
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

const applyAutoColWidths = (ws: XLSX.WorkSheet, rows: (string | number)[][]) => {
  const colWidths: number[] = [];
  rows.forEach((row) => {
    row.forEach((cell, idx) => {
      const len = String(cell ?? '').length;
      colWidths[idx] = Math.min(44, Math.max(colWidths[idx] || 10, len + 3));
    });
  });
  ws['!cols'] = colWidths.map((wch) => ({ wch }));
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

export const exportPoReportExcel = (data: PoReportData) => {
  const wb = XLSX.utils.book_new();
  const poLabel =
    data.calledPos.length === 1
      ? data.calledPos[0]
      : `${data.calledPos.length}_POs`;

  // Sheet 1: PO Order & Readiness Summary
  const summaryRows: (string | number)[][] = [
    ['FELIX FASHIONS LTD (Four H Group) — Store Department'],
    ['PO-Wise Material & Production Report'],
    ['Called PO(s)', data.calledPos.join(', '), 'Generated At', data.generatedAt.toLocaleString()],
    [
      'Total Order Rows',
      data.summary.totalOrderRows,
      'Total Order Qty (DZN)',
      Number(data.summary.totalDzn.toFixed(2)),
      'Total Pcs',
      Math.round(data.summary.totalPcs),
    ],
    [
      'Ready for Sewing',
      data.summary.readyCount,
      'Pending Material',
      data.summary.pendingCount,
      'Store In-Hand (Kg)',
      Number(data.summary.storeInHandKg.toFixed(2)),
    ],
    [],
    [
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
    ],
    ...data.orderRows.map((r) => [
      r.buyer,
      r.fileNo,
      r.po,
      r.style,
      r.item,
      r.dznNum || r.dznStr,
      r.pcsNum || 0,
      r.shipDate,
      r.assignedLines.length > 0 ? r.assignedLines.join(' | ') : 'Unassigned',
      r.fabricUpdate,
      r.sewingUpdate,
      r.finishingUpdate,
      r.isReady ? 'READY FOR SEWING' : 'PENDING',
      r.remarks,
    ]),
  ];

  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  applyAutoColWidths(wsSummary, summaryRows);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'PO Summary');

  // Sheet 2: BR FABRIC UPDATE breakdown (if present)
  if (data.brFabricRows.length > 0) {
    const brRows: (string | number)[][] = [
      ['BR FABRIC UPDATE — Color & Size Fabric Breakdown'],
      ['Called PO(s)', data.calledPos.join(', ')],
      [],
      [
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
      ],
      ...data.brFabricRows.map((r) => [
        r['File No'],
        r.PO,
        r.STYLE,
        r.COLOR,
        r._isTotalRow ? 'TOTAL (S-2XL)' : r.SIZE,
        r.DIA,
        r['FILE REQ'],
        r['OVER CON'],
        r['Need Additional/ Replace'],
        r['TOTAL REQ QTY'],
        r['STORE RCVD'],
        r['RCVD BALANCE'],
        r['CUTTING SUPPLY'],
        r['STORE IN HAND'],
        r['REQ-SUP BALANCE'],
        r.REMARKS,
      ]),
    ];
    const wsBr = XLSX.utils.aoa_to_sheet(brRows);
    applyAutoColWidths(wsBr, brRows);
    XLSX.utils.book_append_sheet(wb, wsBr, 'BR Fabric Breakdown');
  }

  // Sheet 3: Fabric Store Rack Receiving & Delivery Movement (if present)
  if (
    data.requirements.length > 0 ||
    data.receivings.length > 0 ||
    data.deliveries.length > 0
  ) {
    const storeRows: (string | number)[][] = [
      ['FABRIC STORE — Rack Stock, Receiving & Cutting Delivery'],
      ['Called PO(s)', data.calledPos.join(', ')],
      [
        'Booked Req (Kg)',
        Number(data.summary.storeRequiredKg.toFixed(2)),
        'Store Received (Kg)',
        Number(data.summary.storeReceivedKg.toFixed(2)),
        'Cutting Delivered (Kg)',
        Number(data.summary.storeDeliveredKg.toFixed(2)),
        'Store In-Hand (Kg)',
        Number(data.summary.storeInHandKg.toFixed(2)),
      ],
      [],
      ['RECEIVING LOTS'],
      [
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
      ],
      ...data.receivings.map((rec) => [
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
      ]),
      [],
      ['CUTTING DELIVERIES'],
      [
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
      ],
      ...data.deliveries.map((del) => [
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
      ]),
    ];
    const wsStore = XLSX.utils.aoa_to_sheet(storeRows);
    applyAutoColWidths(wsStore, storeRows);
    XLSX.utils.book_append_sheet(wb, wsStore, 'Fabric Store Lots');
  }

  const dateTag = data.generatedAt.toISOString().slice(0, 10);
  XLSX.writeFile(wb, `Felix_PO_Report_${sanitizeFilenamePart(poLabel)}_${dateTag}.xlsx`);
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

export const exportLineReportExcel = (
  lines: LineReportLineSummary[],
  scopeLabel: string,
  generatedAt: Date
) => {
  const wb = XLSX.utils.book_new();

  const totalAllocated = lines.reduce((s, l) => s + l.slots.length, 0);
  const totalReady = lines.reduce((s, l) => s + l.readyCount, 0);
  const totalDzn = lines.reduce((s, l) => s + l.totalDzn, 0);

  const detailRows: (string | number)[][] = [
    ['FELIX FASHIONS LTD (Four H Group) — Store & Planning Department'],
    ['Detailed Line Queue & Material Status Report'],
    [
      'Scope',
      scopeLabel,
      'Generated At',
      generatedAt.toLocaleString(),
      'Total PO Slots',
      totalAllocated,
      'Ready',
      totalReady,
      'Total DZN',
      Number(totalDzn.toFixed(2)),
    ],
    [],
    [
      'Sewing Line',
      'Serial & Status',
      'Buyer',
      'PO No',
      'File No',
      'Style',
      'Item',
      'Qty (DZN)',
      'Plan Qty (PCS)',
      'Sewing Qty',
      'Balance QTY',
      'Ship Date',
      'Fabric Update',
      'Sewing Acc. Update',
      'Finishing Acc. Update',
      'Sewing Readiness',
      'Store Req (Kg)',
      'Store Rcvd (Kg)',
      'Store In-Hand (Kg)',
      'Remarks',
    ],
  ];

  lines.forEach((line) => {
    if (line.slots.length === 0) return;
    detailRows.push([
      `>>> ${line.lineName}`,
      `${line.slots.length} PO(s)`,
      `Ready: ${line.readyCount}/${line.slots.length}`,
      `Sewing: ${line.totalSewingQty.toLocaleString()} | Bal: ${line.totalBalanceQty.toLocaleString()}`,
    ]);
    line.slots.forEach((slot) => {
      detailRows.push([
        slot.lineName,
        slot.statusLabel ? `#${slot.slotNo} (${slot.statusLabel})` : (slot.isRunning ? `#${slot.slotNo} (RUNNING)` : `#${slot.slotNo}`),
        slot.buyer,
        slot.po,
        slot.fileNo,
        slot.style,
        slot.item,
        slot.dznNum || slot.dznStr,
        slot.planQtyPcs,
        slot.sewingQty,
        slot.balanceQty,
        slot.shipDate,
        slot.fabricUpdate,
        slot.sewingUpdate,
        slot.finishingUpdate,
        slot.isReady ? 'READY FOR SEWING' : 'PENDING',
        Number(slot.storeRequiredKg.toFixed(2)),
        Number(slot.storeReceivedKg.toFixed(2)),
        Number(slot.storeInHandKg.toFixed(2)),
        slot.remarks,
      ]);
    });
  });

  const wsDetails = XLSX.utils.aoa_to_sheet(detailRows);
  applyAutoColWidths(wsDetails, detailRows);
  XLSX.utils.book_append_sheet(wb, wsDetails, 'Line Queue & Status');

  const dateTag = generatedAt.toISOString().slice(0, 10);
  XLSX.writeFile(wb, `Felix_Line_Wise_Report_${sanitizeFilenamePart(scopeLabel)}_${dateTag}.xlsx`);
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
          colSpan: 14,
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
          s.po,
          s.style,
          s.item,
          s.planQtyPcs.toLocaleString(),
          s.sewingQty.toLocaleString(),
          s.balanceQty.toLocaleString(),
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
          'PO No',
          'Style',
          'Item',
          'Plan Qty',
          'Sewing Qty',
          'Balance QTY',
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
        fontSize: 7,
        cellPadding: 1.8,
        lineColor: [100, 116, 139],
        lineWidth: 0.25,
        textColor: [15, 23, 42],
      },
      headStyles: {
        fillColor: [15, 23, 42],
        textColor: [255, 255, 255],
        lineColor: [71, 85, 105],
        lineWidth: 0.28,
      },
      columnStyles: {
        0: { fontStyle: 'bold' },
        6: { halign: 'right', fontStyle: 'bold' },
        7: { halign: 'right', fontStyle: 'bold' },
        8: { halign: 'right', fontStyle: 'bold' },
        13: { halign: 'center', fontStyle: 'bold' },
      },
      didParseCell: (hook) => {
        if (hook.section !== 'body') return;
        const meta = rowMeta[hook.row.index];
        if (!meta || meta.kind === 'banner') return;

        const palette = PDF_LINE_PALETTES[meta.paletteIdx % PDF_LINE_PALETTES.length];
        if (hook.column.index === 13) {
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

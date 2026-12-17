import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import html2canvas from 'html2canvas';

/**
 * Neutralize spreadsheet formula injection (=, +, -, @, tab, CR) and RFC-4180 escape CSV cells.
 */
export function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function downloadCsvFile(filename: string, headers: string[], rows: unknown[][]): void {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(','))
  ];
  const csvContent = '\uFEFF' + lines.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(objectUrl);
}

export function createBrandedPdf(options: {
  title: string;
  subtitle: string;
  generatedBy?: string;
  filtersLabel?: string;
  orientation?: 'portrait' | 'landscape';
}): { doc: jsPDF; startY: number } {
  const doc = new jsPDF({
    orientation: options.orientation || 'portrait',
    unit: 'pt',
    format: 'a4'
  });

  const pageWidth = doc.internal.pageSize.getWidth();

  // UC Blue Header Banner
  doc.setFillColor(0, 43, 127);
  doc.rect(0, 0, pageWidth, 68, 'F');
  // UC Gold Accent Strip
  doc.setFillColor(255, 199, 44);
  doc.rect(0, 68, pageWidth, 4, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('University of Cebu — TradeLink Admin', 32, 29);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(options.title, 32, 47);

  doc.setFontSize(8.5);
  doc.text(`Generated: ${new Date().toLocaleString('en-PH')}`, pageWidth - 32, 29, { align: 'right' });
  if (options.generatedBy) {
    doc.text(`Moderator: ${options.generatedBy}`, pageWidth - 32, 43, { align: 'right' });
  }
  if (options.filtersLabel) {
    doc.text(options.filtersLabel, pageWidth - 32, 57, { align: 'right' });
  }

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(options.subtitle, 32, 92);

  return { doc, startY: 106 };
}

export function appendPdfPageNumbers(doc: jsPDF): void {
  const pageCount = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.text(
      `TradeLink UC Administration Portal • Confidential Official Report • Page ${i} of ${pageCount}`,
      pageWidth / 2,
      pageHeight - 16,
      { align: 'center' }
    );
  }
}

export interface SummaryReportPayload {
  generatedAt: string;
  filters: { startDate: string; endDate: string; campus: string };
  kpi: {
    totalStudents: number;
    verifiedStudents: number;
    verificationRate: number;
    bannedUsers: number;
    totalAdmins: number;
    totalListings: number;
    activeListings: number;
    completedListings: number;
    grossInventoryValue: number;
    totalTransactions: number;
    completedTrades: number;
    pendingTrades: number;
    cancelledTrades: number;
    disputedTrades: number;
    completedVolume: number;
    uniqueVisitors: number;
  };
  moderation: {
    verifications: { total: number; pending: number; approved: number; rejected: number };
    flags: { total: number; pending: number; dismissed: number; removed: number };
    disputes: { total: number; open: number; resolved: number; dismissed: number };
  };
  campusDistribution: Array<{
    campus: string;
    students: number;
    verifiedStudents: number;
    verifiedRate: number;
    activeListings: number;
    inventoryValue: number;
    completedTrades: number;
    tradeVolume: number;
  }>;
  categoryDistribution: Array<{
    category: string;
    total: number;
    active: number;
    sold: number;
    avgPrice: number;
  }>;
  monthlyTimeline: Array<{
    label: string;
    year: number;
    volume: number;
    trades: number;
    newListings: number;
    newUsers: number;
  }>;
}

/**
 * 1. DASHBOARD REPORT (PDF ONLY)
 * Captures live dashboard KPI + analytics charts container and appends structured Campus & Category tables.
 */
export async function exportDashboardPdfReport(params: {
  summary: SummaryReportPayload;
  chartsElement?: HTMLElement | null;
  generatedBy?: string;
}): Promise<void> {
  const { summary, chartsElement, generatedBy } = params;
  const dateTag = new Date().toISOString().slice(0, 10);
  const { doc, startY } = createBrandedPdf({
    title: 'Executive Dashboard Report (Visual Analytics & Live KPIs)',
    subtitle: 'Platform Operations & Marketplace Snapshot',
    generatedBy,
    filtersLabel: `Campus: ${summary.filters.campus} | Period: ${summary.filters.startDate} to ${summary.filters.endDate}`,
    orientation: 'portrait'
  });

  let cursorY = startY;
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  // KPI Overview Table
  autoTable(doc, {
    startY: cursorY,
    head: [['Metric', 'Value', 'Metric', 'Value']],
    body: [
      ['Registered Students', summary.kpi.totalStudents.toLocaleString(), 'Verified Students', `${summary.kpi.verifiedStudents.toLocaleString()} (${summary.kpi.verificationRate}%)`],
      ['Active Listings', summary.kpi.activeListings.toLocaleString(), 'Gross Inventory Value', `PHP ${summary.kpi.grossInventoryValue.toLocaleString()}`],
      ['Completed Trades', summary.kpi.completedTrades.toLocaleString(), 'Completed Volume', `PHP ${summary.kpi.completedVolume.toLocaleString()}`],
      ['Unique Visitors', summary.kpi.uniqueVisitors.toLocaleString(), 'Pending KYC / Flags / Disputes', `${summary.moderation.verifications.pending} / ${summary.moderation.flags.pending} / ${summary.moderation.disputes.open}`]
    ],
    styles: { fontSize: 8.5, cellPadding: 5 },
    headStyles: { fillColor: [0, 43, 127], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    margin: { left: 32, right: 32 }
  });

  cursorY = (doc as any).lastAutoTable.finalY + 16;

  // Capture live visual charts if element is mounted
  if (chartsElement) {
    try {
      const canvas = await html2canvas(chartsElement, {
        scale: 2,
        backgroundColor: '#FFFFFF',
        useCORS: true,
        logging: false
      });
      const imgData = canvas.toDataURL('image/png');
      const maxImgWidth = pageWidth - 64;
      const imgHeight = (canvas.height * maxImgWidth) / canvas.width;

      if (cursorY + imgHeight > pageHeight - 40) {
        doc.addPage();
        cursorY = 36;
      }

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(0, 43, 127);
      doc.text('Live Analytics Visualizations', 32, cursorY);
      cursorY += 10;

      const availableH = pageHeight - cursorY - 36;
      const renderH = Math.min(imgHeight, availableH);
      const renderW = (renderH / imgHeight) * maxImgWidth;
      doc.addImage(imgData, 'PNG', 32, cursorY, renderW, renderH);
      cursorY += renderH + 18;
    } catch {
      // Proceed cleanly with tables if visual snapshot fails
    }
  }

  // Campus Distribution Table
  if (cursorY > pageHeight - 180) {
    doc.addPage();
    cursorY = 36;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(0, 43, 127);
  doc.text('8 Official UC Campuses Distribution', 32, cursorY);

  autoTable(doc, {
    startY: cursorY + 8,
    head: [['Campus', 'Students', 'Verified', 'Active Listings', 'Inventory Value', 'Completed Trades']],
    body: summary.campusDistribution.map((c) => [
      c.campus,
      c.students,
      `${c.verifiedStudents} (${c.verifiedRate}%)`,
      c.activeListings,
      `PHP ${c.inventoryValue.toLocaleString()}`,
      c.completedTrades
    ]),
    styles: { fontSize: 8, cellPadding: 4.5 },
    headStyles: { fillColor: [0, 43, 127], textColor: 255 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    margin: { left: 32, right: 32 }
  });

  cursorY = (doc as any).lastAutoTable.finalY + 18;
  if (cursorY > pageHeight - 150) {
    doc.addPage();
    cursorY = 36;
  }
  doc.text('Marketplace Category Breakdown', 32, cursorY);
  autoTable(doc, {
    startY: cursorY + 8,
    head: [['Category', 'Active', 'Sold/Completed', 'Total', 'Average Price']],
    body: summary.categoryDistribution.slice(0, 15).map((cat) => [
      cat.category,
      cat.active,
      cat.sold,
      cat.total,
      `PHP ${cat.avgPrice.toLocaleString()}`
    ]),
    styles: { fontSize: 8, cellPadding: 4.5 },
    headStyles: { fillColor: [0, 43, 127], textColor: 255 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    margin: { left: 32, right: 32 }
  });

  appendPdfPageNumbers(doc);
  doc.save(`UC_TradeLink_Dashboard_Report_${dateTag}.pdf`);
}

/**
 * 2. SUMMARY REPORT (PDF or CSV)
 */
export function exportSummaryReport(params: {
  summary: SummaryReportPayload;
  format: 'pdf' | 'csv';
  generatedBy?: string;
}): void {
  const { summary, format, generatedBy } = params;
  const dateTag = new Date().toISOString().slice(0, 10);

  if (format === 'csv') {
    const headers = ['Section', 'Dimension / Metric', 'Primary Value', 'Secondary Value', 'Tertiary Value', 'Extra'];
    const rows: unknown[][] = [
      ['Metadata', 'Generated At', summary.generatedAt, 'Campus Filter', summary.filters.campus, `${summary.filters.startDate} to ${summary.filters.endDate}`],
      ['KPI', 'Total Students', summary.kpi.totalStudents, 'Verified Students', summary.kpi.verifiedStudents, `${summary.kpi.verificationRate}%`],
      ['KPI', 'Banned Users', summary.kpi.bannedUsers, 'Admin Accounts', summary.kpi.totalAdmins, ''],
      ['KPI', 'Active Listings', summary.kpi.activeListings, 'Completed Listings', summary.kpi.completedListings, `PHP ${summary.kpi.grossInventoryValue}`],
      ['KPI', 'Completed Trades', summary.kpi.completedTrades, 'Completed Volume (PHP)', summary.kpi.completedVolume, `Pending: ${summary.kpi.pendingTrades}`],
      ['KPI', 'Unique Visitors', summary.kpi.uniqueVisitors, 'Cancelled Trades', summary.kpi.cancelledTrades, `Disputed: ${summary.kpi.disputedTrades}`],
      ['Moderation', 'KYC Verifications', summary.moderation.verifications.total, `Pending: ${summary.moderation.verifications.pending}`, `Approved: ${summary.moderation.verifications.approved}`, `Rejected: ${summary.moderation.verifications.rejected}`],
      ['Moderation', 'Flagged Listings', summary.moderation.flags.total, `Pending: ${summary.moderation.flags.pending}`, `Dismissed: ${summary.moderation.flags.dismissed}`, `Removed: ${summary.moderation.flags.removed}`],
      ['Moderation', 'Trade Disputes', summary.moderation.disputes.total, `Open: ${summary.moderation.disputes.open}`, `Resolved: ${summary.moderation.disputes.resolved}`, `Dismissed: ${summary.moderation.disputes.dismissed}`],
      ...summary.campusDistribution.map((c) => [
        'Campus Hub', c.campus, `Students: ${c.students}`, `Verified: ${c.verifiedStudents} (${c.verifiedRate}%)`, `Listings: ${c.activeListings} (PHP ${c.inventoryValue})`, `Trades: ${c.completedTrades} (PHP ${c.tradeVolume})`
      ]),
      ...summary.categoryDistribution.map((cat) => [
        'Category', cat.category, `Total: ${cat.total}`, `Active: ${cat.active}`, `Sold: ${cat.sold}`, `Avg Price: PHP ${cat.avgPrice}`
      ]),
      ...summary.monthlyTimeline.map((m) => [
        'Monthly Timeline', `${m.label} ${m.year}`, `Volume: PHP ${m.volume}`, `Trades: ${m.trades}`, `New Listings: ${m.newListings}`, `New Users: ${m.newUsers}`
      ])
    ];

    downloadCsvFile(`UC_TradeLink_Summary_Report_${dateTag}.csv`, headers, rows);
    return;
  }

  const { doc, startY } = createBrandedPdf({
    title: 'Platform Operations Summary Report',
    subtitle: 'Aggregated KPIs, Campus Hubs, Categories & Moderation Disposition',
    generatedBy,
    filtersLabel: `Campus: ${summary.filters.campus} | Period: ${summary.filters.startDate} to ${summary.filters.endDate}`,
    orientation: 'portrait'
  });

  autoTable(doc, {
    startY,
    head: [['Category', 'Metric', 'Value', 'Notes']],
    body: [
      ['Accounts', 'Registered Students', summary.kpi.totalStudents.toLocaleString(), `Verified: ${summary.kpi.verifiedStudents} (${summary.kpi.verificationRate}%)`],
      ['Accounts', 'Banned / Admin Accounts', `${summary.kpi.bannedUsers} Banned`, `${summary.kpi.totalAdmins} Administrators`],
      ['Marketplace', 'Listings Inventory', `${summary.kpi.activeListings} Active / ${summary.kpi.completedListings} Sold`, `Gross Value: PHP ${summary.kpi.grossInventoryValue.toLocaleString()}`],
      ['Transactions', 'Completed Trades & Volume', `${summary.kpi.completedTrades} Trades`, `PHP ${summary.kpi.completedVolume.toLocaleString()} (Pending: ${summary.kpi.pendingTrades}, Cancelled: ${summary.kpi.cancelledTrades})`],
      ['Traffic', 'Unique Visitors', summary.kpi.uniqueVisitors.toLocaleString(), 'Anonymous daily unique browser hashes'],
      ['Moderation', 'KYC Verifications', `${summary.moderation.verifications.total} Total`, `Pending: ${summary.moderation.verifications.pending} | Approved: ${summary.moderation.verifications.approved} | Rejected: ${summary.moderation.verifications.rejected}`],
      ['Moderation', 'Flagged Items & Disputes', `${summary.moderation.flags.total} Flags / ${summary.moderation.disputes.total} Disputes`, `Pending Flags: ${summary.moderation.flags.pending} | Open Disputes: ${summary.moderation.disputes.open}`]
    ],
    styles: { fontSize: 8.5, cellPadding: 5 },
    headStyles: { fillColor: [0, 43, 127], textColor: 255 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    margin: { left: 32, right: 32 }
  });

  let nextY = (doc as any).lastAutoTable.finalY + 18;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(0, 43, 127);
  doc.text('Campus Hub Breakdown', 32, nextY);

  autoTable(doc, {
    startY: nextY + 8,
    head: [['Campus', 'Students', 'Verified', 'Active Listings', 'Inventory PHP', 'Completed Trades', 'Volume PHP']],
    body: summary.campusDistribution.map((c) => [
      c.campus, c.students, `${c.verifiedStudents} (${c.verifiedRate}%)`, c.activeListings,
      c.inventoryValue.toLocaleString(), c.completedTrades, c.tradeVolume.toLocaleString()
    ]),
    styles: { fontSize: 8, cellPadding: 4.5 },
    headStyles: { fillColor: [0, 43, 127], textColor: 255 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    margin: { left: 32, right: 32 }
  });

  nextY = (doc as any).lastAutoTable.finalY + 18;
  if (nextY > doc.internal.pageSize.getHeight() - 160) {
    doc.addPage();
    nextY = 36;
  }
  doc.text('6-Month Activity Timeline', 32, nextY);
  autoTable(doc, {
    startY: nextY + 8,
    head: [['Month', 'Trade Volume (PHP)', 'Completed Trades', 'New Listings', 'New Students']],
    body: summary.monthlyTimeline.map((m) => [
      `${m.label} ${m.year}`, m.volume.toLocaleString(), m.trades, m.newListings, m.newUsers
    ]),
    styles: { fontSize: 8, cellPadding: 4.5 },
    headStyles: { fillColor: [0, 43, 127], textColor: 255 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    margin: { left: 32, right: 32 }
  });

  appendPdfPageNumbers(doc);
  doc.save(`UC_TradeLink_Summary_Report_${dateTag}.pdf`);
}

/**
 * 3. DETAILS REPORT (PDF or CSV)
 */
export function exportDetailsReport(params: {
  dataset: string;
  rows: Record<string, any>[];
  filters: { startDate: string; endDate: string; campus: string; status: string };
  format: 'pdf' | 'csv';
  generatedBy?: string;
}): void {
  const { dataset, rows, filters, format, generatedBy } = params;
  const dateTag = new Date().toISOString().slice(0, 10);
  const cleanName = dataset.replace(/[^a-z0-9_-]/gi, '_');

  const keys = rows.length > 0 ? Object.keys(rows[0]) : ['notice'];
  const headerLabels = keys.map((k) =>
    k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()).trim()
  );

  const normalizedRows = rows.length > 0
    ? rows.map((row) => keys.map((k) => {
        const v = row[k];
        if (v === null || v === undefined) return '';
        if (typeof v === 'boolean') return v ? 'Yes' : 'No';
        return String(v);
      }))
    : [['No records matched the selected filters.']];

  if (format === 'csv') {
    downloadCsvFile(
      `UC_TradeLink_Details_${cleanName}_${dateTag}.csv`,
      headerLabels,
      normalizedRows
    );
    return;
  }

  const { doc, startY } = createBrandedPdf({
    title: `Granular Details Report — ${dataset.toUpperCase()}`,
    subtitle: `${rows.length.toLocaleString()} Detailed Record(s)`,
    generatedBy,
    filtersLabel: `Campus: ${filters.campus} | Status: ${filters.status} | Period: ${filters.startDate} to ${filters.endDate}`,
    orientation: 'landscape'
  });

  autoTable(doc, {
    startY,
    head: [headerLabels],
    body: normalizedRows,
    styles: { fontSize: 7.2, cellPadding: 3.5, overflow: 'linebreak' },
    headStyles: { fillColor: [0, 43, 127], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    margin: { left: 24, right: 24 }
  });

  appendPdfPageNumbers(doc);
  doc.save(`UC_TradeLink_Details_${cleanName}_${dateTag}.pdf`);
}

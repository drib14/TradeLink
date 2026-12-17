import React, { useEffect, useState } from 'react';
import {
  FileText, FileSpreadsheet, Download, RefreshCw, BarChart3,
  Layers, Table2, Calendar, Building2
} from 'lucide-react';
import { adminService } from '../../services/admin.service';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { useToast } from '../common/Toast';
import { Campus } from '../../types';
import {
  SummaryReportPayload,
  exportDashboardPdfReport,
  exportSummaryReport,
  exportDetailsReport
} from '../../utils/reportExporters';

const CAMPUSES: Array<'All' | Campus> = [
  'All',
  'UC Main',
  'UC Banilad',
  'UC LM',
  'UC METC',
  'UC PRI',
  'UC Pardo-Talisay',
  'UC South Campus',
  'UC Medical Center'
];

const DATASETS = [
  { value: 'all', label: 'All Platform Datasets' },
  { value: 'transactions', label: 'Transactions Ledger' },
  { value: 'listings', label: 'Listings Directory' },
  { value: 'users', label: 'Student Accounts' },
  { value: 'admins', label: 'Admin Accounts' },
  { value: 'verifications', label: 'KYC Verifications' },
  { value: 'flags', label: 'Flagged Listings' },
  { value: 'disputes', label: 'Trade Disputes' },
  { value: 'audit_logs', label: 'Admin Audit Logs' }
];

interface AdminReportsProps {
  onExportDashboardPdf?: () => Promise<void>;
}

export const AdminReports: React.FC<AdminReportsProps> = ({ onExportDashboardPdf }) => {
  const { adminUser } = useAdminAuth();
  const { showToast } = useToast();

  // Shared Date & Campus Filters
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [campus, setCampus] = useState<'All' | Campus>('All');

  // Summary State
  const [summary, setSummary] = useState<SummaryReportPayload | null>(null);
  const [loadingSummary, setLoadingSummary] = useState(false);

  // Details State
  const [dataset, setDataset] = useState('transactions');
  const [statusFilter, setStatusFilter] = useState('all');
  const [detailsRows, setDetailsRows] = useState<Record<string, any>[]>([]);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [exportingKey, setExportingKey] = useState<string | null>(null);

  const loadSummary = async () => {
    setLoadingSummary(true);
    try {
      const data = await adminService.getSummaryReport({
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        campus
      });
      setSummary(data);
    } catch (err: any) {
      showToast('Load Failed', err?.message || 'Unable to load summary report.', 'error');
    } finally {
      setLoadingSummary(false);
    }
  };

  const loadDetails = async () => {
    setLoadingDetails(true);
    try {
      const data = await adminService.getDetailsReport({
        dataset,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        campus,
        status: statusFilter,
        limit: 1500
      });
      setDetailsRows(data?.rows || []);
    } catch (err: any) {
      showToast('Load Failed', err?.message || 'Unable to load details report.', 'error');
    } finally {
      setLoadingDetails(false);
    }
  };

  useEffect(() => {
    void loadSummary();
  }, [startDate, endDate, campus]);

  useEffect(() => {
    void loadDetails();
  }, [dataset, statusFilter, startDate, endDate, campus]);

  const moderatorLabel = adminUser ? `${adminUser.name} (${adminUser.email})` : 'UC Admin';

  const handleDashboardPdf = async () => {
    setExportingKey('dashboard-pdf');
    try {
      if (onExportDashboardPdf) {
        await onExportDashboardPdf();
      } else if (summary) {
        await exportDashboardPdfReport({ summary, generatedBy: moderatorLabel });
        await adminService.auditReportExport({
          reportType: 'dashboard',
          format: 'pdf',
          rowCount: summary.campusDistribution.length,
          filters: { startDate, endDate, campus }
        }).catch(() => {});
        showToast('Exported Dashboard PDF', 'Downloaded Dashboard report as PDF.', 'success');
      }
    } catch (err: any) {
      showToast('Export Failed', err?.message || 'Failed to generate Dashboard PDF.', 'error');
    } finally {
      setExportingKey(null);
    }
  };

  const handleSummaryExport = async (format: 'pdf' | 'csv') => {
    if (!summary) return;
    setExportingKey(`summary-${format}`);
    try {
      exportSummaryReport({ summary, format, generatedBy: moderatorLabel });
      await adminService.auditReportExport({
        reportType: 'summary',
        format,
        rowCount: summary.campusDistribution.length + summary.categoryDistribution.length,
        filters: { startDate, endDate, campus }
      }).catch(() => {});
      showToast('Summary Exported', `Downloaded Summary report as ${format.toUpperCase()}.`, 'success');
    } catch (err: any) {
      showToast('Export Failed', err?.message || 'Failed to export summary report.', 'error');
    } finally {
      setExportingKey(null);
    }
  };

  const handleDetailsExport = async (format: 'pdf' | 'csv') => {
    setExportingKey(`details-${format}`);
    try {
      exportDetailsReport({
        dataset,
        rows: detailsRows,
        filters: {
          startDate: startDate || 'All Time',
          endDate: endDate || 'Present',
          campus,
          status: statusFilter
        },
        format,
        generatedBy: moderatorLabel
      });
      await adminService.auditReportExport({
        reportType: 'details',
        format,
        dataset,
        rowCount: detailsRows.length,
        filters: { startDate, endDate, campus, status: statusFilter }
      }).catch(() => {});
      showToast('Details Exported', `Downloaded ${dataset} Details report as ${format.toUpperCase()}.`, 'success');
    } catch (err: any) {
      showToast('Export Failed', err?.message || 'Failed to export details report.', 'error');
    } finally {
      setExportingKey(null);
    }
  };

  const previewColumns = detailsRows.length > 0 ? Object.keys(detailsRows[0]).slice(0, 6) : [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.35rem' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.85rem' }}>
        <div>
          <span className="admin-eyebrow">OFFICIAL EXPORTS &amp; COMPLIANCE</span>
          <h2 style={{ margin: '0.25rem 0 0', fontSize: '1.45rem', fontWeight: 900, color: '#0F172A' }}>
            Reports &amp; Exports Center
          </h2>
          <p style={{ margin: '0.25rem 0 0', fontSize: '0.82rem', color: '#64748B' }}>
            Generate and download official <strong>Dashboard (.pdf)</strong>, <strong>Summary (.pdf / .csv)</strong>, and <strong>Details (.pdf / .csv)</strong> reports. All exports are logged to the audit trail.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            void loadSummary();
            void loadDetails();
          }}
          disabled={loadingSummary || loadingDetails}
          className="admin-secondary-button"
          style={{ fontSize: '0.8rem' }}
        >
          <RefreshCw size={14} className={loadingSummary || loadingDetails ? 'admin-spin' : ''} /> Sync Live Data
        </button>
      </div>

      {/* Shared Filters Bar */}
      <div className="clean-card" style={{ padding: '1rem 1.25rem', display: 'flex', flexWrap: 'wrap', gap: '0.85rem', alignItems: 'flex-end' }}>
        <div>
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.74rem', fontWeight: 700, color: '#475569', marginBottom: '0.25rem' }}>
            <Calendar size={12} /> Start Date
          </label>
          <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="clean-input" style={{ fontSize: '0.8rem', padding: '0.45rem 0.7rem' }} />
        </div>
        <div>
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.74rem', fontWeight: 700, color: '#475569', marginBottom: '0.25rem' }}>
            <Calendar size={12} /> End Date
          </label>
          <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="clean-input" style={{ fontSize: '0.8rem', padding: '0.45rem 0.7rem' }} />
        </div>
        <div>
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.74rem', fontWeight: 700, color: '#475569', marginBottom: '0.25rem' }}>
            <Building2 size={12} /> Campus Hub
          </label>
          <select
            value={campus}
            onChange={(e) => setCampus(e.target.value as 'All' | Campus)}
            style={{ padding: '0.48rem 0.85rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.8rem', fontWeight: 600, backgroundColor: '#FFFFFF' }}
          >
            {CAMPUSES.map((c) => <option key={c} value={c}>{c === 'All' ? 'All 8 UC Campuses' : c}</option>)}
          </select>
        </div>
        {(startDate || endDate || campus !== 'All') && (
          <button
            type="button"
            onClick={() => {
              setStartDate('');
              setEndDate('');
              setCampus('All');
            }}
            style={{ padding: '0.48rem 0.85rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.78rem', fontWeight: 700, color: '#64748B', backgroundColor: '#F8FAFC' }}
          >
            Reset Filters
          </button>
        )}
      </div>

      {/* The 3 Designated Report Export Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: '1.15rem' }}>
        {/* 1. DASHBOARD REPORT (PDF) */}
        <div className="clean-card" style={{ padding: '1.3rem', display: 'flex', flexDirection: 'column', gap: '0.85rem', borderTop: '3px solid #002B7F' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', color: '#002B7F', fontWeight: 800, fontSize: '0.96rem' }}>
              <BarChart3 size={18} /> 1. Dashboard Report
            </div>
            <span style={{ fontSize: '0.68rem', fontWeight: 800, backgroundColor: '#FEF2F2', color: '#DC2626', padding: '0.15rem 0.5rem', borderRadius: '9999px' }}>
              .PDF ONLY
            </span>
          </div>
          <p style={{ margin: 0, fontSize: '0.78rem', color: '#64748B', lineHeight: 1.5 }}>
            Executive snapshot containing live platform KPIs, visual charts, 8-campus distribution, and top category metrics formatted for presentation.
          </p>
          <div style={{ marginTop: 'auto', paddingTop: '0.5rem' }}>
            <button
              type="button"
              onClick={() => void handleDashboardPdf()}
              disabled={exportingKey === 'dashboard-pdf' || loadingSummary}
              className="btn-primary"
              style={{ width: '100%', padding: '0.6rem 1rem', fontSize: '0.8rem', fontWeight: 800, justifyContent: 'center' }}
            >
              <FileText size={15} />
              <span>{exportingKey === 'dashboard-pdf' ? 'Generating PDF...' : 'Export Dashboard (PDF)'}</span>
            </button>
          </div>
        </div>

        {/* 2. SUMMARY REPORT (PDF / CSV) */}
        <div className="clean-card" style={{ padding: '1.3rem', display: 'flex', flexDirection: 'column', gap: '0.85rem', borderTop: '3px solid #FFC72C' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', color: '#0F172A', fontWeight: 800, fontSize: '0.96rem' }}>
              <Layers size={18} color="#D97706" /> 2. Summary Report
            </div>
            <span style={{ fontSize: '0.68rem', fontWeight: 800, backgroundColor: '#EBF1FC', color: '#002B7F', padding: '0.15rem 0.5rem', borderRadius: '9999px' }}>
              .PDF / .CSV
            </span>
          </div>
          <p style={{ margin: 0, fontSize: '0.78rem', color: '#64748B', lineHeight: 1.5 }}>
            Aggregated metrics across Students, Listings, Completed Trade Volume, 8 Campuses, Categories, and Moderation Queue dispositions.
          </p>
          <div style={{ marginTop: 'auto', paddingTop: '0.5rem', display: 'flex', gap: '0.5rem' }}>
            <button
              type="button"
              onClick={() => void handleSummaryExport('pdf')}
              disabled={!summary || exportingKey === 'summary-pdf'}
              className="btn-primary"
              style={{ flex: 1, padding: '0.55rem 0.75rem', fontSize: '0.78rem', fontWeight: 800, justifyContent: 'center' }}
            >
              <FileText size={14} /> PDF
            </button>
            <button
              type="button"
              onClick={() => void handleSummaryExport('csv')}
              disabled={!summary || exportingKey === 'summary-csv'}
              className="btn-gold"
              style={{ flex: 1, padding: '0.55rem 0.75rem', fontSize: '0.78rem', fontWeight: 800, justifyContent: 'center' }}
            >
              <FileSpreadsheet size={14} /> CSV
            </button>
          </div>
        </div>

        {/* 3. DETAILS REPORT (PDF / CSV) */}
        <div className="clean-card" style={{ padding: '1.3rem', display: 'flex', flexDirection: 'column', gap: '0.85rem', borderTop: '3px solid #059669' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', color: '#0F172A', fontWeight: 800, fontSize: '0.96rem' }}>
              <Table2 size={18} color="#059669" /> 3. Details Report
            </div>
            <span style={{ fontSize: '0.68rem', fontWeight: 800, backgroundColor: '#ECFDF5', color: '#059669', padding: '0.15rem 0.5rem', borderRadius: '9999px' }}>
              .PDF / .CSV
            </span>
          </div>
          <p style={{ margin: 0, fontSize: '0.78rem', color: '#64748B', lineHeight: 1.5 }}>
            Row-level audit &amp; operational records for any selected dataset ({detailsRows.length.toLocaleString()} rows loaded). Sensitive credentials are strictly redacted.
          </p>
          <div style={{ marginTop: 'auto', paddingTop: '0.5rem', display: 'flex', gap: '0.5rem' }}>
            <button
              type="button"
              onClick={() => void handleDetailsExport('pdf')}
              disabled={loadingDetails || exportingKey === 'details-pdf'}
              className="btn-primary"
              style={{ flex: 1, padding: '0.55rem 0.75rem', fontSize: '0.78rem', fontWeight: 800, justifyContent: 'center' }}
            >
              <FileText size={14} /> PDF
            </button>
            <button
              type="button"
              onClick={() => void handleDetailsExport('csv')}
              disabled={loadingDetails || exportingKey === 'details-csv'}
              className="btn-gold"
              style={{ flex: 1, padding: '0.55rem 0.75rem', fontSize: '0.78rem', fontWeight: 800, justifyContent: 'center' }}
            >
              <Download size={14} /> CSV
            </button>
          </div>
        </div>
      </div>

      {/* Live Summary Preview */}
      {summary && (
        <div className="clean-card" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: '#0F172A' }}>
            Summary Report Preview ({summary.filters.campus})
          </h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(155px, 1fr))', gap: '0.85rem' }}>
            {[
              ['Students', `${summary.kpi.totalStudents} (${summary.kpi.verifiedStudents} verified)`],
              ['Active Listings', `${summary.kpi.activeListings} (₱${summary.kpi.grossInventoryValue.toLocaleString()})`],
              ['Completed Trades', `${summary.kpi.completedTrades} (₱${summary.kpi.completedVolume.toLocaleString()})`],
              ['Moderation Queue', `${summary.moderation.verifications.pending} KYC • ${summary.moderation.flags.pending} Flags • ${summary.moderation.disputes.open} Disputes`]
            ].map(([label, val]) => (
              <div key={label} style={{ backgroundColor: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '10px', padding: '0.75rem' }}>
                <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#64748B', textTransform: 'uppercase' }}>{label}</div>
                <div style={{ fontSize: '0.92rem', fontWeight: 800, color: '#002B7F', marginTop: '0.2rem' }}>{val}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Details Dataset Selector & Live Preview */}
      <div className="clean-card" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: '#0F172A' }}>
              Details Report Dataset Preview ({detailsRows.length.toLocaleString()} records)
            </h3>
            <p style={{ margin: '0.15rem 0 0', fontSize: '0.76rem', color: '#64748B' }}>
              Choose the dataset and optional status filter to inspect and export.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <select
              value={dataset}
              onChange={(e) => setDataset(e.target.value)}
              style={{ padding: '0.45rem 0.8rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.8rem', fontWeight: 700, backgroundColor: '#FFFFFF' }}
            >
              {DATASETS.map((ds) => <option key={ds.value} value={ds.value}>{ds.label}</option>)}
            </select>
            <input
              type="text"
              value={statusFilter === 'all' ? '' : statusFilter}
              onChange={(e) => setStatusFilter(e.target.value.trim() || 'all')}
              placeholder="Status filter (e.g. completed, pending)"
              className="clean-input"
              style={{ width: '210px', fontSize: '0.8rem', padding: '0.45rem 0.7rem' }}
            />
          </div>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', minWidth: '720px', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.78rem' }}>
            <thead>
              <tr style={{ borderBottom: '2px solid #E2E8F0', color: '#64748B' }}>
                {previewColumns.length === 0 ? (
                  <th style={{ padding: '0.55rem' }}>Preview</th>
                ) : (
                  previewColumns.map((col) => (
                    <th key={col} style={{ padding: '0.55rem 0.65rem', textTransform: 'capitalize' }}>
                      {col.replace(/([A-Z])/g, ' $1')}
                    </th>
                  ))
                )}
              </tr>
            </thead>
            <tbody>
              {loadingDetails ? (
                <tr>
                  <td colSpan={Math.max(1, previewColumns.length)} style={{ padding: '1.75rem', textAlign: 'center', color: '#64748B' }}>
                    Loading dataset preview...
                  </td>
                </tr>
              ) : detailsRows.length === 0 ? (
                <tr>
                  <td colSpan={Math.max(1, previewColumns.length)} style={{ padding: '1.75rem', textAlign: 'center', color: '#64748B' }}>
                    No records matched the selected dataset and filters.
                  </td>
                </tr>
              ) : (
                detailsRows.slice(0, 10).map((row, idx) => (
                  <tr key={idx} style={{ borderBottom: '1px solid #F1F5F9' }}>
                    {previewColumns.map((col) => (
                      <td key={col} style={{ padding: '0.55rem 0.65rem', color: '#334155', maxWidth: '220px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {typeof row[col] === 'boolean' ? (row[col] ? 'Yes' : 'No') : String(row[col] ?? '')}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
          {detailsRows.length > 10 && (
            <div style={{ fontSize: '0.74rem', color: '#64748B', padding: '0.55rem 0.25rem 0' }}>
              Showing first 10 of {detailsRows.length.toLocaleString()} records. Exporting PDF or CSV includes all {detailsRows.length.toLocaleString()} records.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

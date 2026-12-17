const db = require('../../config/db');
const asyncHandler = require('../../utils/asyncHandler');
const { logAdminAction } = require('./verification.controller');

const OFFICIAL_CAMPUSES = [
  'UC Main',
  'UC Banilad',
  'UC LM',
  'UC METC',
  'UC PRI',
  'UC Pardo-Talisay',
  'UC South Campus',
  'UC Medical Center'
];

function parseDateBounds(startDate, endDate) {
  const start = startDate && /^\d{4}-\d{2}-\d{2}$/.test(startDate)
    ? new Date(`${startDate}T00:00:00.000Z`)
    : null;
  const end = endDate && /^\d{4}-\d{2}-\d{2}$/.test(endDate)
    ? new Date(`${endDate}T23:59:59.999Z`)
    : null;
  return {
    start: start && !Number.isNaN(start.getTime()) ? start : null,
    end: end && !Number.isNaN(end.getTime()) ? end : null,
    startStr: startDate || null,
    endStr: endDate || null
  };
}

function applyDateRange(query, column, bounds) {
  if (bounds.start) query.where(column, '>=', bounds.start);
  if (bounds.end) query.where(column, '<=', bounds.end);
  return query;
}

/**
 * Aggregated platform Summary Report (KPIs, Timeline, 8-Campus breakdown, Categories, Moderation disposition)
 * GET /api/admin/reports/summary
 */
const getSummaryReport = asyncHandler(async (req, res) => {
  const { startDate = '', endDate = '', campus = 'All' } = req.query;
  const cleanCampus = campus && campus !== 'All' ? String(campus).trim() : null;
  const bounds = parseDateBounds(startDate, endDate);

  // 1. Users summary
  const usersQuery = db('users');
  if (cleanCampus) usersQuery.where('campus', cleanCampus);
  applyDateRange(usersQuery, 'created_at', bounds);
  const usersRows = await usersQuery.select('id', 'role', 'campus', 'is_verified', 'is_banned', 'created_at');

  const studentRows = usersRows.filter((u) => u.role !== 'admin');
  const adminRows = usersRows.filter((u) => u.role === 'admin');
  const verifiedStudents = studentRows.filter((u) => Boolean(u.is_verified)).length;
  const bannedUsers = usersRows.filter((u) => Boolean(u.is_banned)).length;

  // 2. Listings summary (excluding soft-deleted/banned from active inventory)
  const hasListingDeletedAt = await db.schema.hasColumn('listings', 'deleted_at').catch(() => false);
  const listingsQuery = db('listings')
    .leftJoin('users as seller', 'listings.seller_id', 'seller.id')
    .select(
      'listings.id',
      'listings.title',
      'listings.category',
      'listings.trade_mode',
      'listings.price',
      'listings.quantity',
      'listings.status',
      'listings.campus',
      'seller.campus as seller_campus',
      'listings.created_at',
      ...(hasListingDeletedAt ? ['listings.deleted_at'] : [])
    );
  if (cleanCampus) {
    listingsQuery.where((b) => b.where('listings.campus', cleanCampus).orWhere('seller.campus', cleanCampus));
  }
  applyDateRange(listingsQuery, 'listings.created_at', bounds);
  const allListings = await listingsQuery;
  const validListings = allListings.filter((l) => !l.deleted_at && !['deleted', 'banned'].includes(l.status));
  const activeListings = validListings.filter((l) => ['active', 'reserved'].includes(l.status));
  const completedListings = validListings.filter((l) => ['sold', 'swapped', 'donated'].includes(l.status));
  const grossInventoryValue = activeListings.reduce(
    (sum, l) => sum + (Number(l.price) || 0) * Math.max(1, Number(l.quantity) || 1),
    0
  );

  // 3. Transactions summary
  const txQuery = db('transactions')
    .leftJoin('listings', 'transactions.listing_id', 'listings.id')
    .leftJoin('users as seller', 'transactions.seller_id', 'seller.id')
    .select(
      'transactions.id',
      'transactions.trade_mode',
      'transactions.amount',
      'transactions.status',
      'transactions.created_at',
      'transactions.completed_at',
      'listings.campus as listing_campus',
      'seller.campus as seller_campus'
    );
  if (cleanCampus) {
    txQuery.where((b) => b.where('listings.campus', cleanCampus).orWhere('seller.campus', cleanCampus));
  }
  applyDateRange(txQuery, 'transactions.created_at', bounds);
  const txRows = await txQuery;

  const completedTxs = txRows.filter((t) => t.status === 'completed');
  const pendingTxs = txRows.filter((t) => t.status === 'pending');
  const cancelledTxs = txRows.filter((t) => t.status === 'cancelled');
  const disputedTxs = txRows.filter((t) => t.status === 'disputed');
  const completedVolume = completedTxs.reduce((sum, t) => sum + (Number(t.amount) || 0), 0);

  // 4. Moderation & Safety disposition
  const [verifs, flags, disputes, visitorsRow] = await Promise.all([
    applyDateRange(db('verification_requests').select('status'), 'created_at', bounds),
    applyDateRange(db('flagged_listings').select('status'), 'created_at', bounds),
    applyDateRange(db('trade_disputes').select('status'), 'created_at', bounds),
    (() => {
      const q = db('site_visits').countDistinct({ count: 'visitor_hash' });
      if (bounds.startStr) q.where('visit_date', '>=', bounds.startStr);
      if (bounds.endStr) q.where('visit_date', '<=', bounds.endStr);
      return q.first().catch(() => ({ count: 0 }));
    })()
  ]);

  // 5. Campus breakdown (always covers all 8 campuses or selected campus)
  const targetCampuses = cleanCampus ? [cleanCampus] : OFFICIAL_CAMPUSES;
  const campusDistribution = targetCampuses.map((cName) => {
    const cStudents = studentRows.filter((u) => (u.campus || '').toLowerCase() === cName.toLowerCase());
    const cVerified = cStudents.filter((u) => Boolean(u.is_verified)).length;
    const cListings = activeListings.filter((l) => ((l.campus || l.seller_campus || '').toLowerCase() === cName.toLowerCase()));
    const cTxs = completedTxs.filter((t) => ((t.listing_campus || t.seller_campus || '').toLowerCase() === cName.toLowerCase()));
    const cVolume = cTxs.reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
    const invVal = cListings.reduce((sum, l) => sum + (Number(l.price) || 0) * Math.max(1, Number(l.quantity) || 1), 0);

    return {
      campus: cName,
      students: cStudents.length,
      verifiedStudents: cVerified,
      verifiedRate: cStudents.length > 0 ? Math.round((cVerified / cStudents.length) * 100) : 0,
      activeListings: cListings.length,
      inventoryValue: Math.round(invVal),
      completedTrades: cTxs.length,
      tradeVolume: Math.round(cVolume)
    };
  });

  // 6. Category breakdown
  const categoryMap = new Map();
  validListings.forEach((l) => {
    const cat = l.category || 'General';
    if (!categoryMap.has(cat)) {
      categoryMap.set(cat, { category: cat, total: 0, active: 0, sold: 0, priceSum: 0 });
    }
    const entry = categoryMap.get(cat);
    entry.total += 1;
    if (['active', 'reserved'].includes(l.status)) entry.active += 1;
    if (['sold', 'swapped', 'donated'].includes(l.status)) entry.sold += 1;
    entry.priceSum += Number(l.price) || 0;
  });
  const categoryDistribution = Array.from(categoryMap.values())
    .map((c) => ({
      category: c.category,
      total: c.total,
      active: c.active,
      sold: c.sold,
      avgPrice: c.total > 0 ? Math.round(c.priceSum / c.total) : 0
    }))
    .sort((a, b) => b.total - a.total);

  // 7. Monthly Timeline (past 6 months or anchored to endDate)
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const anchor = bounds.end || new Date();
  const monthlyTimeline = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(anchor.getUTCFullYear(), anchor.getUTCMonth() - i, 1);
    monthlyTimeline.push({
      label: monthNames[d.getUTCMonth()],
      year: d.getUTCFullYear(),
      monthIndex: d.getUTCMonth(),
      volume: 0,
      trades: 0,
      newListings: 0,
      newUsers: 0
    });
  }

  completedTxs.forEach((tx) => {
    const d = new Date(tx.completed_at || tx.created_at);
    const slot = monthlyTimeline.find((m) => m.monthIndex === d.getUTCMonth() && m.year === d.getUTCFullYear());
    if (slot) {
      slot.volume += Number(tx.amount) || 0;
      slot.trades += 1;
    }
  });
  validListings.forEach((l) => {
    const d = new Date(l.created_at);
    const slot = monthlyTimeline.find((m) => m.monthIndex === d.getUTCMonth() && m.year === d.getUTCFullYear());
    if (slot) slot.newListings += 1;
  });
  studentRows.forEach((u) => {
    const d = new Date(u.created_at);
    const slot = monthlyTimeline.find((m) => m.monthIndex === d.getUTCMonth() && m.year === d.getUTCFullYear());
    if (slot) slot.newUsers += 1;
  });

  res.status(200).json({
    status: 'success',
    data: {
      generatedAt: new Date().toISOString(),
      filters: {
        startDate: bounds.startStr || 'All Time',
        endDate: bounds.endStr || 'Present',
        campus: cleanCampus || 'All Campuses'
      },
      kpi: {
        totalStudents: studentRows.length,
        verifiedStudents,
        verificationRate: studentRows.length > 0 ? Math.round((verifiedStudents / studentRows.length) * 100) : 0,
        bannedUsers,
        totalAdmins: adminRows.length,
        totalListings: validListings.length,
        activeListings: activeListings.length,
        completedListings: completedListings.length,
        grossInventoryValue: Math.round(grossInventoryValue),
        totalTransactions: txRows.length,
        completedTrades: completedTxs.length,
        pendingTrades: pendingTxs.length,
        cancelledTrades: cancelledTxs.length,
        disputedTrades: disputedTxs.length,
        completedVolume: Math.round(completedVolume),
        uniqueVisitors: Number(visitorsRow?.count || 0)
      },
      moderation: {
        verifications: {
          total: verifs.length,
          pending: verifs.filter((v) => v.status === 'pending').length,
          approved: verifs.filter((v) => v.status === 'approved').length,
          rejected: verifs.filter((v) => v.status === 'rejected').length
        },
        flags: {
          total: flags.length,
          pending: flags.filter((f) => f.status === 'pending').length,
          dismissed: flags.filter((f) => ['dismissed', 'resolved', 'reviewed'].includes(f.status)).length,
          removed: flags.filter((f) => f.status === 'removed').length
        },
        disputes: {
          total: disputes.length,
          open: disputes.filter((d) => ['open', 'pending', 'under_review'].includes(d.status)).length,
          resolved: disputes.filter((d) => d.status === 'resolved').length,
          dismissed: disputes.filter((d) => d.status === 'dismissed').length
        }
      },
      campusDistribution,
      categoryDistribution,
      monthlyTimeline: monthlyTimeline.map((m) => ({
        label: m.label,
        year: m.year,
        volume: Math.round(m.volume),
        trades: m.trades,
        newListings: m.newListings,
        newUsers: m.newUsers
      }))
    }
  });
});

/**
 * Granular Details Report for CSV / PDF Export (strictly redacts secrets, hashes, and raw KYC media URLs)
 * GET /api/admin/reports/details
 */
const getDetailsReport = asyncHandler(async (req, res) => {
  const { dataset = 'all', startDate = '', endDate = '', campus = 'All', status = '', limit = 1000 } = req.query;
  const cleanCampus = campus && campus !== 'All' ? String(campus).trim() : null;
  const cleanStatus = status && status !== 'all' ? String(status).trim().toLowerCase() : null;
  const maxRows = Math.min(5000, Math.max(1, parseInt(limit, 10) || 1000));
  const bounds = parseDateBounds(startDate, endDate);

  const fetchDataset = async (name, perLimit) => {
    if (name === 'transactions') {
      const q = db('transactions')
        .leftJoin('listings', 'transactions.listing_id', 'listings.id')
        .leftJoin('users as buyer', 'transactions.buyer_id', 'buyer.id')
        .leftJoin('users as seller', 'transactions.seller_id', 'seller.id')
        .select(
          'transactions.reference_no',
          'listings.title as listing_title',
          'listings.campus as campus',
          'transactions.trade_mode',
          'transactions.amount',
          'transactions.payment_method',
          'transactions.payment_status',
          'transactions.status',
          'buyer.name as buyer_name',
          'seller.name as seller_name',
          'transactions.created_at',
          'transactions.completed_at'
        );
      if (cleanCampus) q.where((b) => b.where('listings.campus', cleanCampus).orWhere('seller.campus', cleanCampus));
      if (cleanStatus) q.where('transactions.status', cleanStatus);
      applyDateRange(q, 'transactions.created_at', bounds);
      const rows = await q.orderBy('transactions.created_at', 'desc').limit(perLimit);
      return rows.map((r) => ({
        referenceNo: r.reference_no,
        item: r.listing_title || 'Campus Item',
        campus: r.campus || 'UC Main',
        tradeMode: r.trade_mode,
        amountPhp: Number(r.amount || 0),
        paymentMethod: r.payment_method,
        paymentStatus: r.payment_status,
        status: r.status,
        buyer: r.buyer_name || 'Student',
        seller: r.seller_name || 'Student',
        createdAt: r.created_at,
        completedAt: r.completed_at || ''
      }));
    }

    if (name === 'listings') {
      const q = db('listings')
        .leftJoin('users as seller', 'listings.seller_id', 'seller.id')
        .select(
          'listings.id',
          'listings.title',
          'listings.category',
          'listings.trade_mode',
          'listings.condition',
          'listings.price',
          'listings.quantity',
          'listings.status',
          'listings.campus',
          'listings.views_count',
          'seller.name as seller_name',
          'listings.created_at'
        );
      if (cleanCampus) q.where((b) => b.where('listings.campus', cleanCampus).orWhere('seller.campus', cleanCampus));
      if (cleanStatus) q.where('listings.status', cleanStatus);
      applyDateRange(q, 'listings.created_at', bounds);
      const rows = await q.orderBy('listings.created_at', 'desc').limit(perLimit);
      return rows.map((r) => ({
        listingId: r.id,
        title: r.title,
        category: r.category,
        tradeMode: r.trade_mode,
        condition: r.condition,
        pricePhp: Number(r.price || 0),
        quantity: Number(r.quantity || 0),
        status: r.status,
        campus: r.campus,
        views: Number(r.views_count || 0),
        seller: r.seller_name || 'Student',
        createdAt: r.created_at
      }));
    }

    if (name === 'users' || name === 'admins') {
      const q = db('users')
        .where('role', name === 'admins' ? 'admin' : 'student')
        .select(
          'id',
          'name',
          'email',
          'student_id',
          'role',
          'campus',
          'department',
          'is_verified',
          'trust_score',
          'completed_trades',
          'warnings_count',
          'is_banned',
          'created_at'
        );
      if (cleanCampus) q.where('campus', cleanCampus);
      if (cleanStatus === 'banned') q.where('is_banned', true);
      else if (cleanStatus === 'verified') q.where('is_verified', true);
      else if (cleanStatus === 'active') q.where('is_banned', false);
      applyDateRange(q, 'created_at', bounds);
      const rows = await q.orderBy('created_at', 'desc').limit(perLimit);
      return rows.map((r) => ({
        id: r.id,
        name: r.name,
        email: r.email,
        idNumber: String(r.student_id || ''),
        role: r.role,
        campus: r.campus,
        department: r.department || '',
        verified: Boolean(r.is_verified),
        trustScore: Number(r.trust_score || 0),
        completedTrades: Number(r.completed_trades || 0),
        warnings: Number(r.warnings_count || 0),
        status: r.is_banned ? 'banned' : 'active',
        joinedAt: r.created_at
      }));
    }

    if (name === 'verifications') {
      const q = db('verification_requests')
        .join('users', 'verification_requests.user_id', 'users.id')
        .select(
          'verification_requests.id',
          'users.name as student_name',
          'verification_requests.student_id_number',
          'users.campus',
          'verification_requests.verification_method',
          'verification_requests.confidence_score',
          'verification_requests.is_suspicious',
          'verification_requests.status',
          'verification_requests.rejection_reason',
          'verification_requests.created_at',
          'verification_requests.reviewed_at'
        );
      if (cleanCampus) q.where('users.campus', cleanCampus);
      if (cleanStatus) q.where('verification_requests.status', cleanStatus);
      applyDateRange(q, 'verification_requests.created_at', bounds);
      const rows = await q.orderBy('verification_requests.created_at', 'desc').limit(perLimit);
      return rows.map((r) => ({
        requestId: r.id,
        studentName: r.student_name,
        studentIdNumber: String(r.student_id_number || ''),
        campus: r.campus,
        method: r.verification_method || 'admin_kyc',
        confidenceScore: Number(r.confidence_score || 0),
        suspicious: Boolean(r.is_suspicious),
        status: r.status,
        rejectionReason: r.rejection_reason || '',
        submittedAt: r.created_at,
        reviewedAt: r.reviewed_at || ''
      }));
    }

    if (name === 'flags') {
      const q = db('flagged_listings')
        .leftJoin('listings', 'flagged_listings.listing_id', 'listings.id')
        .leftJoin('users as seller', 'listings.seller_id', 'seller.id')
        .leftJoin('users as reporter', 'flagged_listings.reporter_id', 'reporter.id')
        .select(
          'flagged_listings.id',
          'listings.title as listing_title',
          'seller.name as seller_name',
          'seller.campus as campus',
          'reporter.name as reporter_name',
          'flagged_listings.reason',
          'flagged_listings.status',
          'flagged_listings.action_taken',
          'flagged_listings.created_at'
        );
      if (cleanCampus) q.where('seller.campus', cleanCampus);
      if (cleanStatus) q.where('flagged_listings.status', cleanStatus);
      applyDateRange(q, 'flagged_listings.created_at', bounds);
      const rows = await q.orderBy('flagged_listings.created_at', 'desc').limit(perLimit);
      return rows.map((r) => ({
        flagId: r.id,
        listingTitle: r.listing_title || 'Removed Listing',
        seller: r.seller_name || 'Student',
        campus: r.campus || 'UC Main',
        reporter: r.reporter_name || 'Anonymous',
        reason: r.reason,
        status: r.status,
        actionTaken: r.action_taken || '',
        reportedAt: r.created_at
      }));
    }

    if (name === 'disputes') {
      const q = db('trade_disputes')
        .leftJoin('users as complainant', 'trade_disputes.complainant_id', 'complainant.id')
        .leftJoin('users as respondent', 'trade_disputes.respondent_id', 'respondent.id')
        .leftJoin('transactions', 'trade_disputes.transaction_id', 'transactions.id')
        .leftJoin('listings', 'transactions.listing_id', 'listings.id')
        .select(
          'trade_disputes.id',
          'transactions.reference_no',
          'listings.title as listing_title',
          'complainant.name as buyer_name',
          'complainant.campus as campus',
          'respondent.name as seller_name',
          'trade_disputes.reason',
          'trade_disputes.status',
          'trade_disputes.verdict',
          'trade_disputes.notes',
          'trade_disputes.created_at',
          'trade_disputes.resolved_at'
        );
      if (cleanCampus) q.where('complainant.campus', cleanCampus);
      if (cleanStatus) q.where('trade_disputes.status', cleanStatus);
      applyDateRange(q, 'trade_disputes.created_at', bounds);
      const rows = await q.orderBy('trade_disputes.created_at', 'desc').limit(perLimit);
      return rows.map((r) => ({
        disputeId: r.id,
        transactionRef: r.reference_no || '',
        listingTitle: r.listing_title || 'Campus Trade',
        campus: r.campus || 'UC Main',
        buyer: r.buyer_name || 'Student',
        seller: r.seller_name || 'Student',
        reason: r.reason,
        status: r.status,
        verdict: r.verdict || '',
        verdictNote: r.notes || '',
        filedAt: r.created_at,
        resolvedAt: r.resolved_at || ''
      }));
    }

    if (name === 'audit_logs') {
      const q = db('admin_audit_logs')
        .leftJoin('users', 'admin_audit_logs.admin_id', 'users.id')
        .select(
          'admin_audit_logs.id',
          'users.name as user_name',
          'admin_audit_logs.admin_name',
          'admin_audit_logs.action',
          'admin_audit_logs.target_type',
          'admin_audit_logs.target_id',
          'admin_audit_logs.details',
          'admin_audit_logs.created_at'
        );
      applyDateRange(q, 'admin_audit_logs.created_at', bounds);
      const rows = await q.orderBy('admin_audit_logs.created_at', 'desc').limit(perLimit);
      return rows.map((r) => ({
        logId: r.id,
        adminName: r.user_name || r.admin_name || 'System Admin',
        action: r.action,
        targetType: r.target_type,
        targetId: r.target_id,
        details: r.details || '',
        timestamp: r.created_at
      }));
    }

    return [];
  };

  if (dataset === 'all') {
    const perLimit = Math.min(300, maxRows);
    const [transactions, listings, users, admins, verifications, flags, disputes, audit_logs] = await Promise.all([
      fetchDataset('transactions', perLimit),
      fetchDataset('listings', perLimit),
      fetchDataset('users', perLimit),
      fetchDataset('admins', perLimit),
      fetchDataset('verifications', perLimit),
      fetchDataset('flags', perLimit),
      fetchDataset('disputes', perLimit),
      fetchDataset('audit_logs', perLimit)
    ]);
    const combined = [
      ...transactions.map((r) => ({ recordType: 'Transaction', ref: r.referenceNo, title: r.item, actor: `${r.buyer} -> ${r.seller}`, campus: r.campus, amountOrScore: r.amountPhp, status: r.status, timestamp: r.createdAt })),
      ...listings.map((r) => ({ recordType: 'Listing', ref: r.listingId, title: r.title, actor: r.seller, campus: r.campus, amountOrScore: r.pricePhp, status: r.status, timestamp: r.createdAt })),
      ...users.map((r) => ({ recordType: 'Student', ref: r.idNumber, title: r.name, actor: r.email, campus: r.campus, amountOrScore: r.trustScore, status: r.status, timestamp: r.joinedAt })),
      ...admins.map((r) => ({ recordType: 'Admin', ref: r.idNumber, title: r.name, actor: r.email, campus: r.campus, amountOrScore: r.trustScore, status: r.status, timestamp: r.joinedAt })),
      ...verifications.map((r) => ({ recordType: 'KYC Verification', ref: r.studentIdNumber, title: r.studentName, actor: r.method, campus: r.campus, amountOrScore: r.confidenceScore, status: r.status, timestamp: r.submittedAt })),
      ...flags.map((r) => ({ recordType: 'Flagged Item', ref: r.flagId, title: r.listingTitle, actor: r.reporter, campus: r.campus, amountOrScore: '', status: r.status, timestamp: r.reportedAt })),
      ...disputes.map((r) => ({ recordType: 'Trade Dispute', ref: r.transactionRef || r.disputeId, title: r.listingTitle, actor: `${r.buyer} vs ${r.seller}`, campus: r.campus, amountOrScore: r.verdict || '', status: r.status, timestamp: r.filedAt })),
      ...audit_logs.map((r) => ({ recordType: 'Audit Log', ref: r.targetType, title: r.action, actor: r.adminName, campus: 'System', amountOrScore: '', status: r.targetId, timestamp: r.timestamp }))
    ].sort((a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime());

    return res.status(200).json({
      status: 'success',
      data: {
        dataset: 'all',
        generatedAt: new Date().toISOString(),
        filters: {
          startDate: bounds.startStr || 'All Time',
          endDate: bounds.endStr || 'Present',
          campus: cleanCampus || 'All Campuses',
          status: cleanStatus || 'All'
        },
        totalRows: combined.length,
        rows: combined
      }
    });
  }

  const rows = await fetchDataset(dataset, maxRows);
  return res.status(200).json({
    status: 'success',
    data: {
      dataset,
      generatedAt: new Date().toISOString(),
      filters: {
        startDate: bounds.startStr || 'All Time',
        endDate: bounds.endStr || 'Present',
        campus: cleanCampus || 'All Campuses',
        status: cleanStatus || 'All'
      },
      totalRows: rows.length,
      rows
    }
  });
});

/**
 * Audit trail recording whenever an administrator exports a Dashboard, Summary, or Details report
 * POST /api/admin/reports/audit-export
 */
const auditReportExport = asyncHandler(async (req, res) => {
  const { reportType, format, dataset = '', rowCount = 0, filters = {} } = req.body;
  const labelMap = {
    dashboard: 'Dashboard',
    summary: 'Summary',
    details: `Details (${dataset || 'all'})`
  };
  const details = `Exported ${labelMap[reportType] || reportType} report as ${String(format).toUpperCase()} (${rowCount} rows) | Filters: ${JSON.stringify(filters)}`;
  await logAdminAction(req.user, `Exported ${labelMap[reportType] || 'Admin'} Report`, 'system', `report-${reportType}`, details, req);

  res.status(200).json({
    status: 'success',
    message: 'Report export logged in audit trail.'
  });
});

module.exports = {
  getSummaryReport,
  getDetailsReport,
  auditReportExport
};

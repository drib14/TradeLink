const express = require('express');
const router = express.Router();
const adminController = require('../controllers/admin.controller');
const flashMarketController = require('../controllers/flashMarket.controller');
const transactionsController = require('../controllers/transactions.controller');
const { authenticateAdmin } = require('../middleware/auth');
const decodeParams = require('../middleware/decodeParams');
const validate = require('../middleware/validate');
const validateUUID = require('../middleware/validateUUID');
const {
  banUserSchema,
  warnUserSchema,
  adjustTrustScoreSchema,
  resolveDisputeSchema,
  addKeywordSchema,
  updateSystemConfigSchema,
  adminCreateListingSchema,
  adminUpdateListingSchema,
  createAdminSchema,
  reportSummaryQuerySchema,
  reportDetailsQuerySchema,
  reportAuditSchema
} = require('../validations/admin.validation');

decodeParams.bindRouter(router);

// Public system configuration remains readable without admin authentication.
router.get('/config', adminController.getSystemConfig);

// All protected admin routes strictly require dedicated administrator authentication
router.use(authenticateAdmin);

// Stats & Overview
router.get('/stats', adminController.getStats);
router.get('/metrics', adminController.getStats);
router.get('/analytics', adminController.getAnalytics);

// Administrator-only marketplace moderation and transaction management.
// These endpoints use the dedicated admin JWT, not the student auth middleware.
router.get('/flash-market', flashMarketController.getFlashRequests);
router.delete('/flash-market/:id', validateUUID('id'), flashMarketController.deleteFlashRequest);
router.get('/transactions', transactionsController.getTransactions);
router.patch('/transactions/:id/status', validateUUID('id'), transactionsController.updateTransactionStatus);

// Listings Full Admin CRUD
router.get('/listings', adminController.getAllListingsAdmin);
router.post('/listings', validate(adminCreateListingSchema), adminController.createListingAdmin);
router.put('/listings/:id', validateUUID('id'), validate(adminUpdateListingSchema), adminController.updateListingAdmin);
router.delete('/listings/:id', validateUUID('id'), adminController.deleteListingAdmin);

// Student Verifications
router.get('/verifications', adminController.getVerifications);
router.get('/verifications/:id/document/:slot', validateUUID('id'), adminController.streamVerificationDocument);
router.patch('/verifications/:id/approve', validateUUID('id'), adminController.approveVerification);
router.patch('/verifications/:id/reject', validateUUID('id'), adminController.rejectVerification);

// Password Reset Requests (Admin Confirmation / Refusal)
router.get('/password-resets', adminController.getPasswordResetRequests);
router.patch('/password-resets/:id/approve', validateUUID('id'), adminController.approvePasswordReset);
router.patch('/password-resets/:id/reject', validateUUID('id'), adminController.rejectPasswordReset);

// Flagged Listings
router.get('/flags', adminController.getFlaggedListings);
router.patch('/flags/:id/resolve', validateUUID('id'), adminController.resolveFlag);
router.delete('/flags/:id/remove', validateUUID('id'), adminController.removeListingByAdmin);

// Trade Disputes
router.get('/disputes', adminController.getDisputes);
router.patch('/disputes/:id/resolve', validateUUID('id'), validate(resolveDisputeSchema), adminController.resolveDispute);

// Reports (Dashboard PDF, Summary PDF/CSV, Details PDF/CSV)
router.get('/reports/summary', validate(reportSummaryQuerySchema, 'query'), adminController.getSummaryReport);
router.get('/reports/details', validate(reportDetailsQuerySchema, 'query'), adminController.getDetailsReport);
router.post('/reports/audit-export', validate(reportAuditSchema), adminController.auditReportExport);

// Visitor analytics and direct-to-user email campaigns
router.get('/visits', adminController.getVisitAnalytics);
router.get('/email-campaigns/audience', adminController.getEmailAudience);
router.get('/email-campaigns', adminController.getEmailCampaigns);
router.post('/email-campaigns', adminController.createEmailCampaign);
router.post('/email-campaigns/:id/process', validateUUID('id'), adminController.processEmailCampaignBatch);

// Audit Logs
router.get('/audit-logs', adminController.getAuditLogs);

// Admin Moderation (Separate Admin Management & Creation)
router.get('/admins', adminController.getAdmins);
router.post('/admins', validate(createAdminSchema), adminController.createAdmin);
router.post('/admins/:id/send-reset-code', validateUUID('id'), adminController.sendAdminResetCodeToRoot);

// User Management
router.get('/users', adminController.getAllUsers);
router.patch('/users/:id/ban', validateUUID('id'), validate(banUserSchema), adminController.banUser);
router.patch('/users/:id/unban', validateUUID('id'), adminController.unbanUser);
router.patch('/users/:id/warn', validateUUID('id'), validate(warnUserSchema), adminController.warnUser);
router.patch('/users/:id/toggle-verify', validateUUID('id'), adminController.toggleVerifyUser);
router.patch('/users/:id/adjust-trust', validateUUID('id'), validate(adjustTrustScoreSchema), adminController.adjustUserTrustScore);
router.delete('/users/:id', validateUUID('id'), adminController.deleteUser);
router.patch('/users/:id/promote', validateUUID('id'), adminController.promoteToAdmin);
router.patch('/users/:id/demote', validateUUID('id'), adminController.demoteAdmin);

// Prohibited Keywords
router.get('/keywords', adminController.getKeywords);
router.post('/keywords', validate(addKeywordSchema), adminController.addKeyword);
router.delete('/keywords/:keyword', adminController.removeKeyword);

// System Configuration & Feature Flags
router.patch('/config', validate(updateSystemConfigSchema), adminController.updateSystemConfig);
router.patch('/feature-flags/:id/toggle', adminController.toggleFeatureFlag);
router.post('/system/test-email', adminController.testEmail);

module.exports = router;

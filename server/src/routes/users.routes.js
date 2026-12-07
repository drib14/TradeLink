const express = require('express');
const router = express.Router();
const usersController = require('../controllers/users.controller');
const { authenticate, optionalAuth } = require('../middleware/auth');
const { requireStudent } = require('../middleware/rbac');
const decodeParams = require('../middleware/decodeParams');
const validate = require('../middleware/validate');
const validateUUID = require('../middleware/validateUUID');
const upload = require('../middleware/upload');
const { checkUploadQuota } = require('../middleware/uploadQuota');
const { userReviewsLimiter, verificationLimiter, uploadLimiter } = require('../middleware/rateLimiter');
const { updateProfileSchema } = require('../validations/auth.validation');

decodeParams.bindRouter(router);

// Profile routes (supports both /me and mobile /profile)
router.patch('/me', authenticate, requireStudent, validate(updateProfileSchema), usersController.updateProfile);
router.patch('/profile', authenticate, requireStudent, validate(updateProfileSchema), usersController.updateProfile);

// RA 10173 Data Subject Rights: Personal data export and account deletion
router.get('/me/export', authenticate, requireStudent, usersController.exportMyData);
router.delete('/me', authenticate, requireStudent, usersController.deleteMyAccount);

router.get('/me/analytics', authenticate, usersController.getUserAnalytics);
router.get('/me/verification-session', authenticate, requireStudent, usersController.getVerificationSession);
router.get('/verification-session', authenticate, requireStudent, usersController.getVerificationSession);
router.get('/me/verification-status', authenticate, usersController.getVerificationStatus);

// Dedicated private verification document upload (ID card photos & studyload PDFs)
router.post(
  '/me/verification-upload',
  authenticate,
  requireStudent,
  checkUploadQuota,
  uploadLimiter,
  upload.array('image', 1),
  usersController.uploadVerificationDocument
);

// Real-time student ID card OCR scanning
router.post('/me/scan-id', authenticate, requireStudent, verificationLimiter, usersController.scanStudentIdCard);
router.post('/scan-id', authenticate, requireStudent, verificationLimiter, usersController.scanStudentIdCard);

// Verification submission (supports both /me/verify-id and mobile /verify-id)
router.post('/me/verify-id', authenticate, requireStudent, verificationLimiter, usersController.submitIdVerification);
router.post('/verify-id', authenticate, requireStudent, verificationLimiter, usersController.submitIdVerification);

router.get('/:id/analytics', authenticate, validateUUID('id'), usersController.getUserAnalytics);
router.get('/:id', validateUUID('id'), optionalAuth, usersController.getUserProfile);
router.get('/:id/reviews', validateUUID('id'), userReviewsLimiter, usersController.getUserReviews);

module.exports = router;

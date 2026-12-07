const crypto = require('crypto');

const db = require('../config/db');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { serializeUser } = require('../serializers/userSerializer');
const { serializeListing } = require('../serializers/listingSerializer');
const { serializeReview } = require('../serializers');
const storageService = require('../services/storage.service');
const verificationSessionService = require('../services/verificationSession.service');
const studentVerificationEngine = require('../services/studentVerificationEngine');
const studentDocumentOcr = require('../services/studentDocumentOcr.service');
const emailService = require('../services/email.service');

/**
 * Get public profile of a student
 */
const getUserProfile = asyncHandler(async (req, res, next) => {
  const { id } = req.params;
  const user = await db('users').where({ id }).first();

  if (!user || user.is_banned) {
    return next(new AppError('User profile not found or account is deactivated.', 404));
  }

  // Get user's active listings (exclude soft-deleted)
  const hasListingDeletedAt = await db.schema.hasColumn('listings', 'deleted_at').catch(() => false);
  let listingsQuery = db('listings')
    .where({ seller_id: id })
    .whereNot('status', 'deleted');
  if (hasListingDeletedAt) {
    listingsQuery = listingsQuery.whereNull('deleted_at');
  }
  const listings = await listingsQuery
    .orderBy('created_at', 'desc')
    .limit(12);

  const listingIds = listings.map((l) => l.id);
  const mediaRows = listingIds.length > 0
    ? await db('listing_media').whereIn('listing_id', listingIds).orderBy('display_order', 'asc')
    : [];

  const formattedListings = listings.map((l) => {
    const lMedia = mediaRows.filter((m) => m.listing_id === l.id);
    return serializeListing(l, lMedia);
  });

  // Get user's reviews
  const hasTargetCol = await db.schema.hasColumn('reviews', 'target_user_id').catch(() => true);
  const targetUserCol = hasTargetCol ? 'reviews.target_user_id' : 'reviews.reviewee_id';

  const reviews = await db('reviews')
    .join('users as reviewer', 'reviews.reviewer_id', 'reviewer.id')
    .select(
      'reviews.*',
      'reviewer.name as reviewer_name',
      'reviewer.avatar_url as reviewer_avatar',
      'reviewer.campus as reviewer_campus',
      'reviewer.trust_score as reviewer_trust_score'
    )
    .where(targetUserCol, id)
    .orderBy('reviews.created_at', 'desc')
    .limit(10);

  const formattedReviews = reviews.map(serializeReview);

  const isSelf = Boolean(req.user && req.user.id === id);
  const isAdmin = Boolean(req.user && req.user.role === 'admin');

  res.status(200).json({
    status: 'success',
    data: {
      user: serializeUser(user, { isSelf, isAdmin }),
      listings: formattedListings,
      reviews: formattedReviews
    }
  });
});

/**
 * Update current user's profile
 */
const updateProfile = asyncHandler(async (req, res, next) => {
  const updates = {};

  if (req.body.name) updates.name = req.body.name.trim();
  if (req.body.bio !== undefined) updates.bio = req.body.bio ? req.body.bio.trim() : null;
  if (req.body.avatar) {
    updates.avatar_url = await storageService.uploadBase64(req.body.avatar, 'avatars');
  }
  if (req.body.campus) updates.campus = req.body.campus;
  if (req.body.department || req.body.college) {
    const deptVal = (req.body.department || req.body.college).trim();
    updates.department = deptVal;
    updates.college = deptVal;
  }

  await db('users').where({ id: req.user.id }).update(updates);
  const updatedUser = await db('users').where({ id: req.user.id }).first();

  res.status(200).json({
    status: 'success',
    message: 'Profile updated successfully.',
    data: {
      user: serializeUser(updatedUser)
    }
  });
});

/**
 * Create a secure, single-use 5-minute cryptographic session challenge for ID verification
 */
const getVerificationSession = asyncHandler(async (req, res) => {
  const sessionData = verificationSessionService.createSession(req.user.id);
  res.status(200).json({
    status: 'success',
    data: sessionData
  });
});

/**
 * Get current user's detailed verification status and history
 */
const getVerificationStatus = asyncHandler(async (req, res) => {
  const latest = await db('verification_requests')
    .where({ user_id: req.user.id })
    .orderBy('created_at', 'desc')
    .first();

  const user = await db('users').where({ id: req.user.id }).first();

  let status = 'unverified';
  if (user?.is_verified) {
    status = 'approved';
  } else if (latest) {
    status = latest.status;
  }

  res.status(200).json({
    status: 'success',
    data: {
      status,
      isVerified: Boolean(user?.is_verified),
      studentIdNumber: latest?.student_id_number || user?.student_id || '',
      rejectionReason: latest?.rejection_reason || null,
      submittedAt: latest?.created_at || null,
      reviewedAt: latest?.reviewed_at || null,
      idPhotoUrl: latest?.id_photo_url || user?.id_photo_url || null,
      selfiePhotoUrl: latest?.selfie_photo_url || null,
      verificationMethod: latest?.verification_method || null
    }
  });
});

/**
 * Real-time OCR scanner for student ID card upload
 */
const scanStudentIdCard = asyncHandler(async (req, res, next) => {
  const { idPhotoUrl, studentId } = req.body;
  if (!idPhotoUrl) {
    return next(new AppError('Student ID card photo is required for OCR scanning.', 400));
  }

  const result = await studentDocumentOcr.verifyStudentDocuments({
    idPhotoUrl,
    studentId: studentId || req.user?.student_id || '',
    studentName: req.user?.name || ''
  });

  res.status(200).json({
    status: 'success',
    data: result
  });
});

/**
 * Upload private student verification document (ID card photo or studyload PDF)
 */
const uploadVerificationDocument = asyncHandler(async (req, res, next) => {
  const uploadedFiles = req.files && req.files.length > 0 ? req.files : (req.file ? [req.file] : []);
  if (uploadedFiles.length === 0) {
    return next(new AppError('No verification file uploaded.', 400));
  }

  const folder = String(req.body.folder || req.query.folder || 'id-photos').trim();
  if (folder !== 'id-photos' && folder !== 'studyloads') {
    return next(new AppError('Invalid verification document folder.', 400));
  }

  const file = uploadedFiles[0];
  if (folder === 'studyloads' && file.mimetype !== 'application/pdf') {
    return next(new AppError('Studyload verification accepts PDF documents only.', 400));
  }
  if (folder === 'id-photos' && !String(file.mimetype || '').startsWith('image/')) {
    return next(new AppError('Student ID and selfie uploads accept image files only.', 400));
  }

  const result = await storageService.uploadBuffer(file.buffer, file.originalname, file.mimetype, folder);

  res.status(201).json({
    status: 'success',
    data: {
      url: result.url,
      key: result.key,
      filename: result.filename,
      mediaType: result.mediaType || 'image',
      size: result.size,
      storage: result.storage
    }
  });
});

/**
 * Submit student ID verification request with Sharp image security validation and anti-duplicate hashing
 */
const submitIdVerification = asyncHandler(async (req, res, next) => {
  const {
    studentIdNumber,
    idPhotoUrl,
    idCardImageUrl,
    selfiePhotoUrl,
    enrollmentProofUrl,
    sessionToken,
    telemetry
  } = req.body;

  const rawIdPhoto = idPhotoUrl || idCardImageUrl;
  const isStudyloadFallback = Boolean(enrollmentProofUrl && !selfiePhotoUrl && !sessionToken);
  const secondaryProof = selfiePhotoUrl || enrollmentProofUrl || null;

  if (!studentIdNumber || !rawIdPhoto) {
    return next(new AppError('Student ID number and student ID card photo are required.', 400));
  }
  if (!sessionToken && !isStudyloadFallback && !selfiePhotoUrl) return next(new AppError('A live selfie session or an uploaded studyload PDF is required to continue verification.', 400));
  if (sessionToken && !selfiePhotoUrl) return next(new AppError('A live selfie is required for biometric verification.', 400));
  if (isStudyloadFallback) {
    const isLocalPdf = typeof enrollmentProofUrl === 'string' && enrollmentProofUrl.startsWith('/uploads/studyloads/') && enrollmentProofUrl.toLowerCase().endsWith('.pdf');
    if (!isLocalPdf) {
      try {
        const proofUrl = new URL(enrollmentProofUrl);
        const isCloudRaw = proofUrl.pathname.includes('/raw/upload/') || proofUrl.pathname.includes('/raw/authenticated/');
        if (proofUrl.hostname !== 'res.cloudinary.com' || !isCloudRaw || !proofUrl.pathname.toLowerCase().endsWith('.pdf')) {
          return next(new AppError('Please upload a valid PDF studyload using the TradeLink upload form.', 400));
        }
      } catch {
        return next(new AppError('Invalid studyload document URL.', 400));
      }
    }
  }

  // Check if current user is already verified
  const currentUserRecord = await db('users').where({ id: req.user.id }).first();
  if (currentUserRecord && currentUserRecord.is_verified) {
    return next(new AppError('Your student account is already verified.', 400));
  }

  // Basic image data sanity check
  const isDataUrl = (str) => typeof str === 'string' && (str.startsWith('data:image/') || str.startsWith('http') || str.startsWith('/uploads/'));
  if (!isDataUrl(rawIdPhoto)) {
    return next(new AppError('Invalid student ID card photo format. Please upload a clear JPEG, PNG, or WebP photo.', 400));
  }
  if (secondaryProof && !isDataUrl(secondaryProof)) {
    return next(new AppError(isStudyloadFallback ? 'Invalid studyload document URL.' : 'Invalid live selfie format. Please capture your selfie again using your device camera.', 400));
  }

  // Check rate limiting: max 5 verification submissions per 24 hours
  const recentSubmissions = await db('verification_requests')
    .where({ user_id: req.user.id })
    .andWhere('created_at', '>', new Date(Date.now() - 24 * 60 * 60 * 1000));

  if (recentSubmissions.length >= 5) {
    return next(new AppError('Verification submission limit reached (maximum 5 attempts per 24 hours). Please contact campus administration if you require assistance.', 429));
  }

  // Validate UC Student ID format (e.g. 2024-12345 or 12345678)
  const rawId = String(studentIdNumber).trim();
  const cleanId = rawId.replace(/[^0-9A-Za-z-]/g, '');
  const digitsOnly = cleanId.replace(/\D/g, '');

  if (digitsOnly.length < 6 || digitsOnly.length > 20) {
    return next(new AppError('Student ID must contain between 6 and 20 characters (e.g. 2024-12345 or 12345678).', 400));
  }

  // Check if another account is already registered with this student ID
  const existingAccountWithId = await db('users')
    .where({ student_id: cleanId })
    .andWhereNot({ id: req.user.id })
    .first();

  if (existingAccountWithId) {
    return next(new AppError('This Student ID number is already registered to another student account.', 409));
  }

  // Check if an active approved or pending verification exists for this student ID on another user
  const duplicatePending = await db('verification_requests')
    .where({ student_id_number: cleanId })
    .andWhereNot({ user_id: req.user.id })
    .whereIn('status', ['approved', 'pending'])
    .first();

  if (duplicatePending) {
    return next(new AppError('A verification request with this Student ID is already active on another account.', 409));
  }

  // Compute cryptographic SHA-256 hash of the submitted images for duplicate detection and audit.
  const computeHash = (dataUrl) => {
    if (!dataUrl || typeof dataUrl !== 'string') return '';
    const pure = dataUrl.includes('base64,') ? dataUrl.split('base64,')[1] : dataUrl;
    return crypto.createHash('sha256').update(pure).digest('hex');
  };

  const idPhotoHash = computeHash(rawIdPhoto);
  const secondaryHash = computeHash(secondaryProof || rawIdPhoto);

  if (idPhotoHash) {
    const duplicatePhoto = await db('verification_requests')
      .where({ id_photo_hash: idPhotoHash })
      .andWhereNot({ user_id: req.user.id })
      .whereIn('status', ['approved', 'pending'])
      .first();

    if (duplicatePhoto) {
      return next(new AppError('This Student ID photo has already been submitted by another account. Contact campus administration if you believe this is an error.', 409));
    }
  }

  if (secondaryProof && secondaryHash) {
    const duplicateSelfie = await db('verification_requests')
      .where({ selfie_photo_hash: secondaryHash })
      .andWhereNot({ user_id: req.user.id })
      .whereIn('status', ['approved', 'pending'])
      .first();

    if (duplicateSelfie) {
      return next(new AppError('This live selfie image has already been submitted by another account. Contact campus administration if you believe this is an error.', 409));
    }
  }

  // Process and sanitize photos using Sharp via storageService (strips EXIF, enforces dimensions & magic bytes)
  const [resolvedIdPhoto, resolvedSecondaryProof] = await Promise.all([
    storageService.uploadBase64(rawIdPhoto, 'id-photos'),
    secondaryProof ? storageService.uploadBase64(secondaryProof, 'id-photos') : Promise.resolve(null)
  ]);

  // Check if user already has a pending or rejected request (update record or insert new)
  const existingPending = await db('verification_requests')
    .where({ user_id: req.user.id })
    .andWhere({ status: 'pending' })
    .first();

  const targetVerifId = existingPending ? existingPending.id : require('crypto').randomUUID();

  // Default fallback values (Admin KYC)
  let status = 'pending';
  let confidenceScore = 100;
  let isSuspicious = 0;
  let suspiciousReasons = null;
  let verificationMethod = isStudyloadFallback ? 'studyload_manual_kyc' : 'admin_kyc';
  let credentialDiagnostics = {
    verifiedFormat: cleanId,
    submittedAt: new Date().toISOString(),
    secondaryProofProvided: Boolean(resolvedSecondaryProof),
    verificationMethod: isStudyloadFallback ? 'studyload_manual_kyc' : 'admin_kyc',
    studyloadProvided: isStudyloadFallback,
    liveSelfieRequired: !isStudyloadFallback
  };

  // Evaluate on the server when a signed session is supplied. Browser facial
  // match and liveness telemetry are untrusted and ignored for approval.
  if (sessionToken) {
    try {
      const evaluation = await studentVerificationEngine.evaluateVerification({
        user: req.user,
        studentId: cleanId,
        idPhotoUrl: rawIdPhoto,
        selfiePhotoUrl: secondaryProof || rawIdPhoto,
        sessionToken,
        telemetry
      });
      if (!evaluation.credentialDiagnostics?.sessionChallenge?.passed) {
        return next(new AppError('Your live verification session is invalid or expired. Please restart the selfie verification process.', 400));
      }

      status = evaluation.status || (evaluation.isApproved ? 'approved' : 'pending');
      confidenceScore = evaluation.confidenceScore ?? 85;
      isSuspicious = evaluation.isSuspicious ? 1 : 0;
      if (evaluation.suspiciousReasons && evaluation.suspiciousReasons.length > 0) {
        suspiciousReasons = JSON.stringify(evaluation.suspiciousReasons);
      }
      credentialDiagnostics = evaluation.credentialDiagnostics || credentialDiagnostics;
      verificationMethod = evaluation.documentVerification?.configured ? 'local_ocr_assisted_kyc' : 'admin_kyc';
    } catch (evalErr) {
      console.warn('[submitIdVerification] Verification session evaluation failed:', evalErr.message);
      return next(new AppError('Could not validate your live verification session. Please restart and try again.', 503));
    }
  }

  const verifData = {
    student_id_number: cleanId,
    id_photo_url: resolvedIdPhoto,
    selfie_photo_url: resolvedSecondaryProof || null,
    status,
    confidence_score: confidenceScore,
    is_suspicious: isSuspicious,
    suspicious_reasons: suspiciousReasons,
    credential_diagnostics: typeof credentialDiagnostics === 'string' ? credentialDiagnostics : JSON.stringify(credentialDiagnostics),
    id_photo_hash: idPhotoHash,
    selfie_photo_hash: secondaryProof ? secondaryHash : null,
    verification_method: verificationMethod,
    reviewed_by: null,
    reviewed_at: status === 'approved' ? new Date() : null,
    rejection_reason: null,
    updated_at: new Date()
  };

  if (existingPending) {
    await db('verification_requests').where({ id: existingPending.id }).update(verifData);
  } else {
    await db('verification_requests').insert({
      id: targetVerifId,
      user_id: req.user.id,
      created_at: new Date(),
      ...verifData
    });
  }

  // Update user's student_id and verification status in users table
  const userUpdates = {
    student_id: cleanId,
    id_photo_url: resolvedIdPhoto,
    updated_at: new Date()
  };
  if (status === 'approved') {
    userUpdates.is_verified = true;
    userUpdates.trust_score = db.raw('LEAST(100, trust_score + 25)');
  }
  await db('users').where({ id: req.user.id }).update(userUpdates);

  // Record audit log
  const clientIp = req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '127.0.0.1';
  const verifLog = {
    id: `log_${Date.now()}_verif`,
    admin_id: req.user.id,
    action: 'Verification Request Submitted',
    target_type: 'verification',
    target_id: targetVerifId,
    details: `Student ID verification submitted for [${cleanId}]. Queued for admin KYC review.`,
    ip_address: typeof clientIp === 'string' ? clientIp.split(',')[0].trim() : clientIp,
    created_at: new Date()
  };
  const hasAdminName = await db.schema.hasColumn('admin_audit_logs', 'admin_name').catch(() => false);
  if (hasAdminName) {
    verifLog.admin_name = req.user.name || 'Student';
  }
  await db('admin_audit_logs').insert(verifLog).catch(() => {});

  const isAutoApproved = status === 'approved';
  // Send transactional email after persistence. Delivery failures must not undo a valid verification submission.
  try {
    const student = currentUserRecord || await db('users').where({ id: req.user.id }).first();
    const verificationNotice = { status, method: verificationMethod };
    const notifications = [emailService.sendVerificationSubmittedEmail(student, verificationNotice, req)];
    if (!isAutoApproved) {
      const administrators = await db('users').where({ role: 'admin' }).whereNotNull('email').select('id', 'name', 'email');
      for (const administrator of administrators) {
        notifications.push(emailService.sendAdminVerificationSubmittedEmail(administrator, student, verificationNotice, req));
      }
    }
    await Promise.allSettled(notifications);
  } catch (emailErr) {
    console.error('[VERIFICATION EMAIL] Could not dispatch verification notifications:', emailErr.message);
  }

  res.status(200).json({
    status: 'success',
    message: isAutoApproved
      ? 'Instant University of Cebu biometric verification approved! Your student badge is now active.'
      : 'Your student verification documents have been securely submitted. An authorized UC campus administrator will review your credentials shortly.',
    data: {
      status,
      autoApproved: isAutoApproved,
      studentIdNumber: cleanId,
      submittedAt: new Date().toISOString()
    }
  });
});

/**
 * Get reviews for a specific user
 */
const getUserReviews = asyncHandler(async (req, res, next) => {
  const { id } = req.params;

  const hasTargetCol = await db.schema.hasColumn('reviews', 'target_user_id').catch(() => true);
  const targetUserCol = hasTargetCol ? 'reviews.target_user_id' : 'reviews.reviewee_id';

  const reviews = await db('reviews')
    .where(targetUserCol, id)
    .join('users as reviewer', 'reviews.reviewer_id', 'reviewer.id')
    .select(
      'reviews.*',
      'reviewer.name as reviewer_name',
      'reviewer.avatar_url as reviewer_avatar',
      'reviewer.campus as reviewer_campus'
    )
    .orderBy('reviews.created_at', 'desc');

  const reviewIds = reviews.map((r) => r.id);
  const hasBadgesCol = await db.schema.hasColumn('reviews', 'badges').catch(() => false);
  let legacyBadges = [];
  if (!hasBadgesCol) {
    const hasBadgesTable = await db.schema.hasTable('review_badges').catch(() => false);
    if (hasBadgesTable && reviewIds.length > 0) {
      legacyBadges = await db('review_badges').whereIn('review_id', reviewIds).catch(() => []);
    }
  }

  const formatted = reviews.map((r) => {
    let rBadges = [];
    if (r.badges) {
      try {
        rBadges = typeof r.badges === 'string' ? JSON.parse(r.badges) : r.badges;
      } catch (e) {
        rBadges = [];
      }
    } else if (legacyBadges.length > 0) {
      rBadges = legacyBadges.filter((b) => b.review_id === r.id).map((b) => b.badge);
    }
    return serializeReview(r, rBadges);
  });

  res.status(200).json({
    status: 'success',
    data: {
      reviews: formatted
    }
  });
});

/**
 * Get dynamic personal trading analytics and monthly volume for profile graphs
 */
const getUserAnalytics = asyncHandler(async (req, res, next) => {
  const targetUserId = req.params.id || req.user?.id;

  if (!targetUserId) {
    return next(new AppError('User ID is required.', 400));
  }

  const user = await db('users').where({ id: targetUserId }).first();
  if (!user) {
    return next(new AppError('User not found.', 404));
  }

  // Authorization: Only the user themselves or an administrator can view full trading volume and transaction details
  const isSelf = req.user?.id === targetUserId;
  const isAdmin = req.user?.role === 'admin';

  if (!isSelf && !isAdmin) {
    return res.status(200).json({
      status: 'success',
      data: {
        userId: targetUserId,
        completedTradesCount: Number(user.completed_trades || 0),
        rating: parseFloat(user.rating ?? 0.0),
        totalReviewsCount: Number(user.total_reviews || 0)
      }
    });
  }

  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const now = new Date();

  // Generate 6-month timeline
  const months = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push({
      label: monthNames[d.getMonth()],
      year: d.getFullYear(),
      monthIndex: d.getMonth(),
      volume: 0,
      trades: 0
    });
  }

  const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1);

  // Fetch all analytics data concurrently in a single batch
  // Older production databases may use reviews.reviewee_id instead of target_user_id.
  const hasTargetUserColumn = await db.schema.hasColumn('reviews', 'target_user_id').catch(() => false);
  const reviewUserColumn = hasTargetUserColumn ? 'target_user_id' : 'reviewee_id';

  const [
    completedTxs,
    soldListings,
    activeListings,
    totalCompletedTrades,
    totalSoldListings,
    reviewStats
  ] = await Promise.all([
    // Completed transactions involving this user (either buyer or seller) in past 6 months
    db('transactions')
      .where(function() {
        this.where('seller_id', targetUserId).orWhere('buyer_id', targetUserId);
      })
      .andWhere('status', 'completed')
      .andWhere('created_at', '>=', sixMonthsAgo)
      .select('amount', 'created_at', 'completed_at'),

    // Sold listings in past 6 months
    db('listings')
      .where({ seller_id: targetUserId, status: 'sold' })
      .andWhere('updated_at', '>=', sixMonthsAgo)
      .select('price', 'updated_at'),

    // Active inventory
    db('listings')
      .where({ seller_id: targetUserId })
      .whereNot({ status: 'sold' })
      .select('price', 'quantity'),

    // Total completed trades all-time
    db('transactions')
      .where(function() {
        this.where('seller_id', targetUserId).orWhere('buyer_id', targetUserId);
      })
      .where({ status: 'completed' })
      .count('id as count')
      .first(),

    // Total sold listings all-time
    db('listings')
      .where({ seller_id: targetUserId, status: 'sold' })
      .count('id as count')
      .first(),

    // Reviews summary
    db('reviews')
      .where(reviewUserColumn, targetUserId)
      .avg('rating as avgRating')
      .count('id as count')
      .first()
  ]);

  completedTxs.forEach((tx) => {
    const d = new Date(tx.completed_at || tx.created_at);
    const m = months.find((m) => m.monthIndex === d.getMonth() && m.year === d.getFullYear());
    if (m) {
      m.volume += Number(tx.amount) || 0;
      m.trades += 1;
    }
  });

  soldListings.forEach((l) => {
    const d = new Date(l.updated_at);
    const m = months.find((m) => m.monthIndex === d.getMonth() && m.year === d.getFullYear());
    if (m && m.trades === 0) {
      m.volume += Number(l.price) || 0;
      m.trades += 1;
    }
  });

  const activeInventoryValue = activeListings.reduce(
    (sum, item) => sum + (Number(item.price) || 0) * (Number(item.quantity) || 1),
    0
  );

  const allTimeTrades = Math.max(
    Number(totalCompletedTrades?.count || 0),
    Number(totalSoldListings?.count || 0),
    Number(user.completed_trades || 0)
  );

  const reviewsCount = Number(reviewStats?.count || 0);
  const avgRating = reviewsCount > 0
    ? Number(Number(reviewStats?.avgRating || 0).toFixed(1))
    : (Number(user.total_reviews || 0) > 0 ? Number(Number(user.rating || 0).toFixed(1)) : 0.0);

  res.status(200).json({
    status: 'success',
    data: {
      userId: targetUserId,
      activeInventoryCount: activeListings.length,
      activeInventoryValue: Math.round(activeInventoryValue),
      completedTradesCount: allTimeTrades,
      rating: avgRating,
      totalReviewsCount: reviewsCount,
      monthlyData: months.map((m) => ({
        label: m.label,
        year: m.year,
        volume: Math.round(m.volume),
        trades: m.trades
      }))
    }
  });
});

/**
 * RA 10173 Right to Access / Data Portability:
 * Export the authenticated student's own personal profile, listings, swaps, and transaction records.
 */
const exportMyData = asyncHandler(async (req, res) => {
  const userId = req.user.id;
  const [userRow, listings, verificationHistory, transactions, swaps, reviewsWritten, reviewsReceived] = await Promise.all([
    db('users').where({ id: userId }).first(),
    db('listings').where({ seller_id: userId }).orderBy('created_at', 'desc'),
    db('verification_requests')
      .where({ user_id: userId })
      .select('id', 'student_id_number', 'status', 'verification_method', 'rejection_reason', 'created_at', 'reviewed_at')
      .orderBy('created_at', 'desc'),
    db('transactions')
      .where(function () {
        this.where('buyer_id', userId).orWhere('seller_id', userId);
      })
      .select('id', 'reference_no', 'listing_id', 'buyer_id', 'seller_id', 'trade_mode', 'amount', 'payment_method', 'status', 'created_at', 'completed_at')
      .orderBy('created_at', 'desc'),
    db('swap_offers')
      .where(function () {
        this.where('proposer_id', userId).orWhere('receiver_id', userId);
      })
      .orderBy('created_at', 'desc')
      .catch(() => []),
    db('reviews').where({ reviewer_id: userId }).orderBy('created_at', 'desc').catch(() => []),
    db('reviews').where({ target_user_id: userId }).orderBy('created_at', 'desc').catch(() => [])
  ]);

  res.status(200).json({
    status: 'success',
    data: {
      exportedAt: new Date().toISOString(),
      legalBasis: 'Republic Act No. 10173 (Philippine Data Privacy Act of 2012) - Data Subject Access Request',
      account: serializeUser(userRow, { isSelf: true }),
      listings: listings.map((l) => serializeListing(l)),
      verificationHistory,
      transactions,
      swaps,
      reviewsWritten,
      reviewsReceived
    }
  });
});

/**
 * RA 10173 Right to Erasure / Account Deactivation:
 * Requires current password verification. Purges verification documents, avatar, and active listings.
 * If the account has completed/historical transactions, anonymizes personal identifiers instead of breaking ledger integrity.
 */
const deleteMyAccount = asyncHandler(async (req, res, next) => {
  const bcrypt = require('bcryptjs');
  const { password } = req.body || {};

  if (!password || typeof password !== 'string') {
    return next(new AppError('Please enter your current password to confirm account deletion.', 400));
  }

  const user = await db('users').where({ id: req.user.id }).first();
  if (!user) {
    return next(new AppError('Account not found.', 404));
  }

  const isMatch = await bcrypt.compare(password, user.password_hash);
  if (!isMatch) {
    return next(new AppError('Incorrect password. Account deletion cancelled.', 401));
  }

  // Delete stored private verification media & avatar from cloud/local storage
  const verifs = await db('verification_requests').where({ user_id: user.id }).catch(() => []);
  for (const v of verifs) {
    if (v.id_photo_url) await storageService.deleteFile(v.id_photo_url);
    if (v.selfie_photo_url && v.selfie_photo_url !== v.id_photo_url) {
      await storageService.deleteFile(v.selfie_photo_url);
    }
  }
  if (user.id_photo_url) await storageService.deleteFile(user.id_photo_url);
  if (user.avatar_url) await storageService.deleteFile(user.avatar_url);

  const userListings = await db('listings').where({ seller_id: user.id }).select('id');
  const listingIds = userListings.map((l) => l.id);
  if (listingIds.length > 0) {
    const media = await db('listing_media').whereIn('listing_id', listingIds).catch(() => []);
    for (const m of media) {
      await storageService.deleteFile(m.media_url);
    }
  }

  const relatedTx = await db('transactions')
    .where(function () {
      this.where('buyer_id', user.id).orWhere('seller_id', user.id);
    })
    .first();

  await db.transaction(async (trx) => {
    await trx('verification_requests').where({ user_id: user.id }).delete().catch(() => {});

    if (relatedTx) {
      // Preserve transaction ledger integrity while anonymizing PII and locking credentials
      const anonSuffix = require('crypto').randomUUID().slice(0, 8);
      if (listingIds.length > 0) {
        await trx('listing_media').whereIn('listing_id', listingIds).delete().catch(() => {});
        await trx('listings').whereIn('id', listingIds).update({
          status: 'deleted',
          updated_at: new Date()
        });
      }
      await trx('users').where({ id: user.id }).update({
        name: 'Deleted Student Account',
        email: `deleted_${anonSuffix}@removed.local`,
        student_id: `DEL_${anonSuffix}`,
        avatar_url: null,
        id_photo_url: null,
        bio: '',
        is_verified: false,
        is_banned: true,
        ban_reason: 'Account deleted by student user under Data Privacy Act request',
        refresh_token_hash: null,
        reset_code_hash: null,
        token_version: (user.token_version || 1) + 1,
        updated_at: new Date()
      });
    } else {
      if (listingIds.length > 0) {
        await trx('listing_media').whereIn('listing_id', listingIds).delete().catch(() => {});
        await trx('flagged_listings').whereIn('listing_id', listingIds).delete().catch(() => {});
        await trx('listings').whereIn('id', listingIds).delete();
      }
      await trx('users').where({ id: user.id }).delete();
    }
  });

  res.clearCookie('refreshToken', { path: '/api' });
  res.status(200).json({
    status: 'success',
    message: 'Your TradeLink account and private verification documents have been removed.'
  });
});

module.exports = {
  getUserProfile,
  updateProfile,
  uploadVerificationDocument,
  getVerificationSession,
  getVerificationStatus,
  scanStudentIdCard,
  submitIdVerification,
  getUserReviews,
  getUserAnalytics,
  exportMyData,
  deleteMyAccount
};

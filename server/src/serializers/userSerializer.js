const { isRootAdmin, getRootAdminEmail } = require('../utils/adminRoles');

/**
 * User Serializer
 * Returns sanitized, normalized camelCase student profile
 */
function serializeUser(user, options = {}) {
  if (!user) return null;

  const isVerified = Boolean(user.is_verified ?? user.isVerified);
  const verificationStatus = isVerified ? 'verified' : (user.verification_status || user.verificationStatus || 'unverified');

  const isSelf = Boolean(options.isSelf);
  const isAdmin = Boolean(options.isAdmin);

  const completedTrades = Number(user.completed_trades ?? user.completedTrades ?? 0);
  const totalReviews = Number(user.total_reviews ?? user.totalReviews ?? 0);
  const hasTransactions = completedTrades > 0 || totalReviews > 0;

  const base = {
    id: user.id,
    name: user.name,
    studentId: (isSelf || isAdmin)
      ? (user.student_id != null ? String(user.student_id) : (user.studentId != null ? String(user.studentId) : ''))
      : (user.student_id != null || user.studentId != null ? '••••••••' : ''),
    role: user.role || 'student',
    campus: user.campus,
    department: user.department || user.college || '',
    avatar: user.avatar_url || user.avatar || null,
    isVerified,
    verificationStatus,
    idPhotoUrl: isSelf || isAdmin ? (user.id_photo_url || user.idPhotoUrl || null) : null,
    trustScore: Number(user.trust_score ?? user.trustScore ?? 0),
    rating: hasTransactions ? parseFloat(user.rating ?? 0.0) : 0.0,
    totalReviews,
    completedTrades,
    punctualityRate: hasTransactions ? Number(user.punctuality_rate ?? user.punctualityRate ?? 0) : 0,
    bio: user.bio || '',
    joinedDate: user.created_at || user.joinedDate || new Date().toISOString()
  };

  // Only expose email, ban details, and warnings to the user themselves or administrators
  if (isSelf || isAdmin) {
    base.email = user.email;
    base.isBanned = Boolean(user.is_banned ?? user.isBanned);
    base.banReason = user.ban_reason || user.banReason || null;
    base.bannedAt = user.banned_at || user.bannedAt || null;
    base.warningsCount = user.warnings_count ?? user.warningsCount ?? 0;
    base.verificationRejectionReason = user.rejection_reason || user.verification_rejection_reason || user.rejectionReason || null;
    if (isAdmin) {
      const rootFlag = isRootAdmin(user);
      base.isRootAdmin = rootFlag;
      base.createdByAdminId = user.created_by_admin_id || user.createdByAdminId || null;
      base.createdByAdminName = user.created_by_admin_name || user.createdByAdminName || null;
      base.passwordRecoveryTarget = rootFlag ? (user.email || getRootAdminEmail()) : getRootAdminEmail();
      base.lockedUntil = user.locked_until || user.lockedUntil || null;
    }
  }

  return base;
}

module.exports = {
  serializeUser
};

export type Campus = 
  | 'UC Main' 
  | 'UC Banilad' 
  | 'UC LM' 
  | 'UC METC' 
  | 'UC Pardo-Talisay' 
  | 'UC South Campus' 
  | 'UC Medical Center'
  | 'UC PRI';

export type College = string;
export type Department = string;

export type TradeMode = 'buy_sell' | 'swap' | 'free_donation';

export type ItemCategory = string;

export type ConditionGrade = 
  | 'Brand New' 
  | 'Like New' 
  | 'Gently Used' 
  | 'Lightly Used'
  | 'Well Used'
  | 'Heavily Used'
  | 'Fair / Academic Usable';

export interface User {
  id: string;
  name: string;
  email: string;
  studentId: string;
  role: 'student' | 'admin';
  campus: Campus;
  department?: string;
  college?: string;
  avatar: string;
  isVerified: boolean;
  verificationStatus?: 'unverified' | 'pending' | 'verified' | 'rejected';
  idPhotoUrl?: string;
  trustScore: number; // 0 - 100
  rating: number; // 1.0 - 5.0
  totalReviews: number;
  completedTrades: number;
  punctualityRate: number; // 0 - 100%
  bio: string;
  joinedDate: string;
  password?: string;
  isBanned?: boolean;
  banReason?: string;
  bannedAt?: string;
  warningsCount?: number;
  isRootAdmin?: boolean;
  createdByAdminId?: string | null;
  createdByAdminName?: string | null;
  passwordRecoveryTarget?: string;
  lockedUntil?: string | null;
}

export interface TradeDispute {
  id: string;
  transactionId?: string;
  listingTitle: string;
  buyerName: string;
  sellerName: string;
  sellerId: string;
  buyerId: string;
  campus: Campus;
  reason: string;
  status: 'pending' | 'resolved' | 'dismissed';
  filedAt: string;
  verdictNote?: string;
  verdictAction?: 'refund' | 'warning' | 'dismissed' | 'ban';
}

export interface FlaggedListingItem {
  id: string;
  listingId: string;
  listingTitle: string;
  listingImage: string;
  sellerName: string;
  reporterName?: string;
  campus?: Campus;
  reason: string;
  flaggedBy?: string;
  reportedAt?: string;
  flaggedAt?: string;
  status: 'pending' | 'resolved' | 'dismissed' | 'removed';
}

export interface RegisterData {
  name: string;
  studentId: string;
  email: string;
  password?: string;
  campus: Campus;
  department?: string;
  college?: string;
  avatar?: string;
  idPhotoUrl?: string;
}

export interface AdminAuditLog {
  id: string;
  adminName: string;
  action: string;
  targetType: 'user' | 'listing' | 'verification' | 'flash' | 'wanted' | 'meetup' | 'email_campaign' | 'dispute' | 'system';
  targetId: string;
  details: string;
  timestamp: string;
}

export interface ListingMediaItem {
  id?: string;
  url: string;
  mediaType: 'image' | 'video';
  thumbnailUrl?: string | null;
  isPrimary?: boolean;
}

export interface Listing {
  id: string;
  title: string;
  description: string;
  price: number;
  originalSrp?: number;
  tradeMode: TradeMode;
  swapPreference?: string;
  category: string;
  condition: ConditionGrade;
  media?: ListingMediaItem[];
  images: string[];
  hasVideo?: boolean;
  sellerId: string;
  sellerName: string;
  sellerAvatar: string;
  sellerCampus: Campus;
  sellerDepartment?: string;
  sellerCollege?: string;
  sellerIsVerified: boolean;
  sellerTrustScore: number;
  isBoosted?: boolean;
  is_featured?: boolean;
  isSold: boolean;
  status?: 'active' | 'sold' | string;
  quantity: number;
  createdAt: string;
  views: number;
}

export interface SwapOffer {
  id: string;
  targetListingId: string;
  targetListingTitle: string;
  targetListingImage: string;
  targetSellerId: string;
  targetSellerName: string;
  offererId: string;
  offererName: string;
  offererAvatar: string;
  offererCampus: Campus;
  offeredListingId?: string;
  offeredListingTitle?: string;
  offeredListingImage?: string;
  offeredDescription: string;
  cashTopUp: number;
  status: 'pending' | 'accepted' | 'declined' | 'completed';
  createdAt: string;
}

export interface Transaction {
  id: string;
  referenceNo: string;
  listingId: string;
  listingTitle: string;
  listingImage?: string;
  sellerId: string;
  sellerName: string;
  buyerId: string;
  buyerName: string;
  tradeMode: TradeMode;
  amount: number;
  paymentMethod: 'cash' | 'gcash' | 'maya' | 'barter' | 'free';
  paymentStatus: 'unpaid' | 'paid' | 'refunded';
  status: 'pending' | 'completed' | 'cancelled' | 'disputed';
  notes?: string;
  completedAt?: string;
  cancelledAt?: string;
  cancellationReason?: string;
  createdAt: string;
  // Backward compatibility properties
  finalPrice?: number;
  verificationCode?: string;
  campus?: Campus;
  landmarkSpot?: string;
  scheduledDateTime?: string;
}

export type MeetupTransaction = Transaction;

export interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  receiverId: string;
  content: string;
  timestamp: string;
  isSystemMessage?: boolean;
  swapOfferId?: string;
  transactionId?: string;
  mediaUrl?: string | null;
  mediaType?: 'image' | 'video' | null;
}

export interface Conversation {
  id: string;
  participantIds: string[];
  otherParticipant: {
    id: string;
    name: string;
    avatar: string;
    campus: Campus;
    department?: string;
    college?: string;
    isVerified: boolean;
  };
  listingId: string;
  listingTitle: string;
  listingImage: string;
  lastMessage: string;
  lastMessageTimestamp: string;
  unreadCount: number;
}

export interface VerificationRequest {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  studentIdNumber: string;
  campus: Campus;
  department?: string;
  college?: string;
  idCardImageUrl: string;
  selfiePhotoUrl?: string;
  idDocumentIsPdf?: boolean;
  secondaryDocumentIsPdf?: boolean;
  status: 'pending' | 'approved' | 'rejected';
  confidenceScore?: number;
  isSuspicious?: boolean;
  suspiciousReasons?: string[];
  credentialDiagnostics?: any;
  verificationMethod?: string;
  rejectionReason?: string | null;
  reviewedBy?: string | null;
  submittedAt: string;
  reviewedAt?: string;
}

export interface PasswordResetRequest {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  studentId: string;
  campus: Campus;
  department?: string;
  college?: string;
  avatarUrl?: string | null;
  status: 'pending' | 'approved' | 'rejected' | 'completed';
  adminNote?: string | null;
  createdAt: string;
  reviewedAt?: string | null;
}

export interface Review {
  id: string;
  transactionId: string;
  reviewerId: string;
  reviewerName: string;
  reviewerAvatar: string;
  reviewerCampus: Campus;
  targetUserId: string;
  rating: number;
  comment: string;
  itemTitle: string;
  tradeType: string;
  wasPunctual: boolean;
  traitBadges?: string[];
  createdAt: string;
}

export interface FlashRequest {
  id: string;
  requesterId: string;
  requesterName: string;
  requesterAvatar: string;
  requesterCampus: Campus;
  requesterDepartment?: string;
  requesterCollege?: string;
  itemTitle: string;
  category: string;
  targetBudget: number;
  urgency: 'Immediate / Urgent' | 'This Week' | 'Flexible';
  description: string;
  preferredCampus: Campus;
  status: 'open' | 'fulfilled' | 'cancelled' | 'expired';
  offersCount: number;
  durationHours?: number;
  expiresAt?: string;
  isExpired?: boolean;
  createdAt: string;
}

export type WantedRequest = FlashRequest;

export interface AppNotification {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: 'swap' | 'meetup' | 'price_drop' | 'flash_response' | 'system';
  isRead: boolean;
  linkView?: string;
  linkParams?: any;
  createdAt: string;
}

export interface ToastNotification {
  id: string;
  type: 'success' | 'info' | 'warning' | 'error';
  title: string;
  message: string;
}


export interface FeatureFlag {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  updatedAt?: string;
}

export interface SystemConfig {
  maintenanceMode?: boolean;
  maintenanceMessage?: string;
  allowNewRegistrations?: boolean;
  requireStrictStudentEmail?: boolean;
  globalCommissionRate?: number;
  maxListingPrice?: number;
  maxImagesPerListing?: number;
  swapModeEnabled?: boolean;
  flashMarketEnabled?: boolean;
  freeDonationEnabled?: boolean;
  maxListingsPerUser?: number;
  maxDailyListingsPerUser?: number;
  autoVerifyTrustScoreThreshold?: number;
  featureFlags?: FeatureFlag[];
  lastUpdatedBy?: string;
  lastUpdatedAt?: string;
}

export type SuperAdminConfig = SystemConfig;


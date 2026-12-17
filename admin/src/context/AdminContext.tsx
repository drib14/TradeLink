import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { adminService } from '../services/admin.service';
import { Listing, FlashRequest, WantedRequest, MeetupTransaction, VerificationRequest, TradeDispute, AdminAuditLog } from '../types';

export interface FlaggedListingItem {
  id: string;
  listingId: string;
  listingTitle: string;
  listingImage: string;
  sellerName: string;
  reporterName: string;
  reason: string;
  campus: string;
  reportedAt: string;
  status: 'pending' | 'resolved' | 'removed';
}

export interface AdminAnalytics {
  kpi: {
    totalUsers: number;
    verifiedUsers: number;
    activeListings: number;
    completedTrades: number;
    totalVolume: number;
    grossInventoryValue: number;
    pendingVerifications: number;
    pendingFlags: number;
    pendingDisputes: number;
  };
  monthlyTimeline: Array<{
    label: string;
    year: number;
    volume: number;
    trades: number;
    newListings: number;
    newUsers: number;
  }>;
  campusDistribution: Array<{
    campus: string;
    users: number;
    verifiedUsers: number;
    verifiedRate: number;
    listings: number;
    inventoryValue: number;
  }>;
  categoryDistribution: Array<{
    category: string;
    total: number;
    active: number;
    sold: number;
    avgPrice: number;
  }>;
}

interface AdminContextType {
  verificationRequests: VerificationRequest[];
  flaggedListings: FlaggedListingItem[];
  auditLogs: AdminAuditLog[];
  prohibitedKeywords: string[];
  disputes: TradeDispute[];
  allUsers: any[];
  adminAccounts: any[];
  rootAdminEmail: string;
  listings: Listing[];
  flashRequests: FlashRequest[];
  wantedRequests: FlashRequest[];
  transactions: MeetupTransaction[];
  meetups: MeetupTransaction[];
  systemConfig: any;
  stats: any;
  analytics: AdminAnalytics | null;
  pendingVerificationsCount: number;
  pendingFlagsCount: number;
  pendingDisputesCount: number;
  isLoading: boolean;
  approveVerification: (requestId: string) => Promise<void>;
  rejectVerification: (requestId: string, reason?: string) => Promise<void>;
  resolveFlag: (flagId: string) => Promise<void>;
  createListingByAdmin: (data: any) => Promise<void>;
  updateListingByAdmin: (id: string, updates: any) => Promise<void>;
  deleteListingByAdmin: (id: string) => Promise<void>;
  removeListingByAdmin: (flagId: string, listingId: string, reason?: string) => Promise<void>;
  deleteFlashRequest: (requestId: string, reason?: string) => Promise<void>;
  removeWantedByAdmin: (wantedId: string, reason?: string) => Promise<void>;
  deleteWantedRequest: (wantedId: string, reason?: string) => Promise<void>;
  completeTransactionByAdmin: (transactionId: string) => Promise<void>;
  cancelTransactionByAdmin: (transactionId: string, reason?: string) => Promise<void>;
  completeMeetupByAdmin: (meetupId: string) => Promise<void>;
  cancelMeetupByAdmin: (meetupId: string, reason?: string) => Promise<void>;
  banUserByAdmin: (userId: string, reason: string) => Promise<void>;
  unbanUserByAdmin: (userId: string) => Promise<void>;
  warnUserByAdmin: (userId: string, note?: string) => Promise<void>;
  toggleVerifyByAdmin: (userId: string) => Promise<void>;
  deleteUserByAdmin: (userId: string) => Promise<void>;
  promoteToAdmin: (userId: string) => Promise<void>;
  demoteAdmin: (userId: string) => Promise<void>;
  createAdminAccount: (data: { name: string; email: string; adminId?: string; password: string; campus: string; department?: string }) => Promise<any>;
  sendAdminResetCode: (adminId: string) => Promise<{ message?: string }>;
  adjustUserTrustScore: (userId: string, delta: number, reason: string) => Promise<void>;
  addProhibitedKeyword: (word: string) => Promise<void>;
  removeProhibitedKeyword: (word: string) => Promise<void>;
  resolveDispute: (disputeId: string, action: string, note: string) => Promise<void>;
  updateSystemConfig: (updates: any) => Promise<void>;
  refreshAdminData: () => Promise<void>;
}

const AdminContext = createContext<AdminContextType | undefined>(undefined);

export const AdminProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [verificationRequests, setVerificationRequests] = useState<VerificationRequest[]>([]);
  const [flaggedListings, setFlaggedListings] = useState<FlaggedListingItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLog[]>([]);
  const [prohibitedKeywords, setProhibitedKeywords] = useState<string[]>([]);
  const [disputes, setDisputes] = useState<TradeDispute[]>([]);
  const [allUsers, setAllUsers] = useState<any[]>([]);
  const [adminAccounts, setAdminAccounts] = useState<any[]>([]);
  const [rootAdminEmail, setRootAdminEmail] = useState<string>('uc.tradelink@gmail.com');
  const [listings, setListings] = useState<Listing[]>([]);
  const [flashRequests, setFlashRequests] = useState<FlashRequest[]>([]);
  const [meetups, setMeetups] = useState<MeetupTransaction[]>([]);
  const [systemConfig, setSystemConfig] = useState<any>({});
  const [stats, setStats] = useState<any>({
    totalUsers: 0,
    totalListings: 0,
    completedTrades: 0,
    pendingVerifications: 0,
    pendingFlags: 0,
    pendingDisputes: 0
  });
  const [analytics, setAnalytics] = useState<AdminAnalytics | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);

  const fetchAdminData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [
        statsData,
        analyticsData,
        verifs,
        flags,
        disputeData,
        logs,
        usersList,
        adminsList,
        keywords,
        configData,
        listingsData,
        flashData,
        meetupsData
      ] = await Promise.allSettled([
        adminService.getStats(),
        adminService.getAnalytics(),
        adminService.getVerifications(),
        adminService.getFlags(),
        adminService.getDisputes(),
        adminService.getAuditLogs(),
        adminService.getAllUsers(),
        adminService.getAdmins(),
        adminService.getKeywords(),
        adminService.getSystemConfig(),
        adminService.getListings(),
        adminService.getFlashRequests(),
        adminService.getMeetups()
      ]);

      if (statsData.status === 'fulfilled' && statsData.value) setStats(statsData.value);
      if (analyticsData.status === 'fulfilled' && analyticsData.value) setAnalytics(analyticsData.value);
      if (verifs.status === 'fulfilled') setVerificationRequests(verifs.value || []);
      if (flags.status === 'fulfilled') setFlaggedListings(flags.value || []);
      if (disputeData.status === 'fulfilled') setDisputes(disputeData.value || []);
      if (logs.status === 'fulfilled') setAuditLogs(logs.value || []);
      if (usersList.status === 'fulfilled') setAllUsers(usersList.value || []);
      if (adminsList.status === 'fulfilled' && adminsList.value) {
        setAdminAccounts(adminsList.value.admins || []);
        if (adminsList.value.rootAdminEmail) setRootAdminEmail(adminsList.value.rootAdminEmail);
      }
      if (keywords.status === 'fulfilled') setProhibitedKeywords(keywords.value || []);
      if (configData.status === 'fulfilled') setSystemConfig(configData.value || {});
      if (listingsData.status === 'fulfilled') setListings(listingsData.value || []);
      if (flashData.status === 'fulfilled') setFlashRequests(flashData.value || []);
      if (meetupsData.status === 'fulfilled') setMeetups(meetupsData.value || []);
    } catch (e) {
      console.warn('Failed to load admin data:', e);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAdminData();
  }, [fetchAdminData]);

  const approveVerification = async (requestId: string) => {
    await adminService.approveVerification(requestId);
    fetchAdminData();
  };

  const rejectVerification = async (requestId: string, reason?: string) => {
    await adminService.rejectVerification(requestId, reason);
    fetchAdminData();
  };

  const resolveFlag = async (flagId: string) => {
    await adminService.resolveFlag(flagId);
    fetchAdminData();
  };

  const removeListingByAdmin = async (flagId: string, listingId: string, reason?: string) => {
    if (!listingId) {
      throw new Error('A listing ID is required to remove a listing.');
    }

    // Persist the action before changing local state so a failed API request
    // never makes a listing disappear only in the dashboard.
    if (flagId && flagId !== 'direct' && flagId !== 'scanner') {
      await adminService.removeListing(flagId, reason);
    } else {
      await adminService.deleteListing(listingId);
    }

    await fetchAdminData();
  };

  const createListingByAdmin = async (data: any) => {
    const created = await adminService.createListing(data);
    if (created) {
      setListings((prev) => [created, ...prev]);
    }
    fetchAdminData();
  };

  const updateListingByAdmin = async (id: string, updates: any) => {
    const updated = await adminService.updateListing(id, updates);
    if (updated) {
      setListings((prev) => prev.map((l) => (l.id === id ? updated : l)));
    }
    fetchAdminData();
  };

  const deleteListingByAdmin = async (id: string) => {
    await adminService.deleteListing(id);
    await fetchAdminData();
  };

  const deleteFlashRequest = async (requestId: string, reason?: string) => {
    await adminService.deleteFlashRequest(requestId, reason);
    fetchAdminData();
  };

  const removeWantedByAdmin = deleteFlashRequest;
  const deleteWantedRequest = deleteFlashRequest;

  const completeTransactionByAdmin = async (transactionId: string) => {
    await adminService.updateTransactionStatus(transactionId, 'completed');
    fetchAdminData();
  };

  const cancelTransactionByAdmin = async (transactionId: string, reason?: string) => {
    await adminService.updateTransactionStatus(transactionId, 'cancelled', reason);
    fetchAdminData();
  };

  const completeMeetupByAdmin = completeTransactionByAdmin;
  const cancelMeetupByAdmin = cancelTransactionByAdmin;

  const banUserByAdmin = async (userId: string, reason: string) => {
    await adminService.banUser(userId, reason);
    fetchAdminData();
  };

  const unbanUserByAdmin = async (userId: string) => {
    await adminService.unbanUser(userId);
    fetchAdminData();
  };

  const warnUserByAdmin = async (userId: string, note?: string) => {
    await adminService.warnUser(userId, note);
    fetchAdminData();
  };

  const toggleVerifyByAdmin = async (userId: string) => {
    await adminService.toggleVerifyUser(userId);
    fetchAdminData();
  };

  const deleteUserByAdmin = async (userId: string) => {
    await adminService.deleteUser(userId);
    fetchAdminData();
  };

  const promoteToAdmin = async (userId: string) => {
    await adminService.promoteToAdmin(userId);
    fetchAdminData();
  };

  const demoteAdmin = async (userId: string) => {
    await adminService.demoteAdmin(userId);
    fetchAdminData();
  };

  const createAdminAccount = async (data: { name: string; email: string; adminId?: string; password: string; campus: string; department?: string }) => {
    const created = await adminService.createAdmin(data);
    await fetchAdminData();
    return created;
  };

  const sendAdminResetCode = async (adminId: string) => {
    const res = await adminService.sendAdminResetCode(adminId);
    await fetchAdminData();
    return res;
  };

  const adjustUserTrustScore = async (userId: string, delta: number, reason: string) => {
    await adminService.adjustTrustScore(userId, delta, reason);
    fetchAdminData();
  };

  const addProhibitedKeyword = async (word: string) => {
    await adminService.addKeyword(word);
    fetchAdminData();
  };

  const removeProhibitedKeyword = async (word: string) => {
    await adminService.removeKeyword(word);
    fetchAdminData();
  };

  const resolveDispute = async (disputeId: string, action: string, note: string) => {
    await adminService.resolveDispute(disputeId, action, note);
    fetchAdminData();
  };

  const updateSystemConfig = async (updates: any) => {
    await adminService.updateSystemConfig(updates);
    fetchAdminData();
  };

  const pendingVerificationsCount = verificationRequests.filter((r) => r.status === 'pending').length;
  const pendingFlagsCount = flaggedListings.filter((f) => f.status === 'pending').length;
  const pendingDisputesCount = disputes.filter((d) => d.status === 'pending').length;

  return (
    <AdminContext.Provider
      value={{
        verificationRequests,
        flaggedListings,
        auditLogs,
        prohibitedKeywords,
        disputes,
        allUsers,
        adminAccounts,
        rootAdminEmail,
        listings,
        flashRequests,
        wantedRequests: flashRequests,
        transactions: meetups,
        meetups,
        systemConfig,
        stats,
        analytics,
        pendingVerificationsCount,
        pendingFlagsCount,
        pendingDisputesCount,
        isLoading,
        approveVerification,
        rejectVerification,
        resolveFlag,
        createListingByAdmin,
        updateListingByAdmin,
        deleteListingByAdmin,
        removeListingByAdmin,
        deleteFlashRequest,
        removeWantedByAdmin,
        deleteWantedRequest,
        completeTransactionByAdmin,
        cancelTransactionByAdmin,
        completeMeetupByAdmin,
        cancelMeetupByAdmin,
        banUserByAdmin,
        unbanUserByAdmin,
        warnUserByAdmin,
        toggleVerifyByAdmin,
        deleteUserByAdmin,
        promoteToAdmin,
        demoteAdmin,
        createAdminAccount,
        sendAdminResetCode,
        adjustUserTrustScore,
        addProhibitedKeyword,
        removeProhibitedKeyword,
        resolveDispute,
        updateSystemConfig,
        refreshAdminData: fetchAdminData
      }}
    >
      {children}
    </AdminContext.Provider>
  );
};

export const useAdmin = () => {
  const context = useContext(AdminContext);
  if (!context) {
    throw new Error('useAdmin must be used within an AdminProvider');
  }
  return context;
};

import { api } from './api';

export const adminService = {
  async getStats() {
    const res = await api.get('/admin/stats');
    return res.data;
  },

  async getAnalytics() {
    const res = await api.get('/admin/analytics');
    return res.data;
  },

  async getVerifications(page = 1, limit = 50) {
    const res = await api.get('/admin/verifications', { page, limit });
    return res.data?.verifications || [];
  },

  async approveVerification(id: string) {
    const res = await api.patch(`/admin/verifications/${id}/approve`);
    return res;
  },

  async rejectVerification(id: string, reason?: string) {
    const res = await api.patch(`/admin/verifications/${id}/reject`, { reason });
    return res;
  },

  async getPasswordResets(page = 1, limit = 50, status?: string) {
    const res = await api.get('/admin/password-resets', { page, limit, status });
    return res.data || { requests: [], pendingCount: 0 };
  },

  async approvePasswordReset(id: string) {
    const res = await api.patch(`/admin/password-resets/${id}/approve`);
    return res;
  },

  async rejectPasswordReset(id: string, reason?: string) {
    const res = await api.patch(`/admin/password-resets/${id}/reject`, { reason });
    return res;
  },

  async getFlags(page = 1, limit = 50) {
    const res = await api.get('/admin/flags', { page, limit });
    return res.data?.flags || [];
  },

  async resolveFlag(id: string) {
    const res = await api.patch(`/admin/flags/${id}/resolve`);
    return res;
  },

  async removeListing(flagId: string, reason?: string) {
    const res = await api.delete(`/admin/flags/${flagId}/remove`, { reason });
    return res;
  },

  async getDisputes(page = 1, limit = 50) {
    const res = await api.get('/admin/disputes', { page, limit });
    return res.data?.disputes || [];
  },

  async resolveDispute(id: string, action: string, note: string) {
    const res = await api.patch(`/admin/disputes/${id}/resolve`, { action, note });
    return res;
  },

  async getVisits(params: { period: 'day' | 'week' | 'month' | 'year'; date: string }) {
    const res = await api.get('/admin/visits', params);
    return res.data || { totalVisitors: 0, selectedDayVisitors: 0, daily: [] };
  },

  async getEmailAudience(params: { audience: string; campus?: string }) {
    const res = await api.get('/admin/email-campaigns/audience', params);
    return res.data || { count: 0 };
  },

  async getEmailCampaigns() {
    const res = await api.get('/admin/email-campaigns');
    return res.data?.campaigns || [];
  },

  async createEmailCampaign(data: { title: string; subject: string; message: string; audience: string; campus?: string }) {
    const res = await api.post('/admin/email-campaigns', data);
    return res.data;
  },

  async processEmailCampaignBatch(id: string) {
    const res = await api.post(`/admin/email-campaigns/${id}/process`);
    return res.data;
  },

  async getAuditLogs(page = 1, limit = 50) {
    const res = await api.get('/admin/audit-logs', { page, limit });
    return res.data?.auditLogs || [];
  },

  async getAllUsers(page = 1, limit = 100, params?: { role?: string; campus?: string; search?: string }) {
    const res = await api.get('/admin/users', { page, limit, ...params });
    return res.data?.users || [];
  },

  async getAdmins(page = 1, limit = 100, params?: { search?: string; status?: string }) {
    const res = await api.get('/admin/admins', { page, limit, ...params });
    return res.data || { admins: [], rootAdminEmail: 'uc.tradelink@gmail.com', total: 0 };
  },

  async createAdmin(data: { name: string; email: string; adminId?: string; password: string; campus: string; department?: string }) {
    const res = await api.post('/admin/admins', data);
    return res.data?.admin;
  },

  async sendAdminResetCode(id: string) {
    const res = await api.post(`/admin/admins/${id}/send-reset-code`, {});
    return res;
  },

  async getSummaryReport(params?: { startDate?: string; endDate?: string; campus?: string }) {
    const res = await api.get('/admin/reports/summary', params);
    return res.data;
  },

  async getDetailsReport(params?: { dataset?: string; startDate?: string; endDate?: string; campus?: string; status?: string; limit?: number }) {
    const res = await api.get('/admin/reports/details', params);
    return res.data;
  },

  async auditReportExport(data: { reportType: 'dashboard' | 'summary' | 'details'; format: 'pdf' | 'csv'; dataset?: string; rowCount?: number; filters?: Record<string, any> }) {
    const res = await api.post('/admin/reports/audit-export', data);
    return res;
  },

  async banUser(id: string, reason: string) {
    const res = await api.patch(`/admin/users/${id}/ban`, { reason });
    return res;
  },

  async unbanUser(id: string) {
    const res = await api.patch(`/admin/users/${id}/unban`);
    return res;
  },

  async warnUser(id: string, note?: string) {
    const res = await api.patch(`/admin/users/${id}/warn`, { note });
    return res;
  },

  async toggleVerifyUser(id: string) {
    const res = await api.patch(`/admin/users/${id}/toggle-verify`);
    return res;
  },

  async deleteUser(id: string) {
    const res = await api.delete(`/admin/users/${id}`);
    return res;
  },

  async promoteToAdmin(id: string) {
    const res = await api.patch(`/admin/users/${id}/promote`);
    return res;
  },

  async demoteAdmin(id: string) {
    const res = await api.patch(`/admin/users/${id}/demote`);
    return res;
  },

  async adjustTrustScore(id: string, delta: number, reason: string) {
    const res = await api.patch(`/admin/users/${id}/adjust-trust`, { delta, reason });
    return res;
  },

  async getKeywords() {
    const res = await api.get('/admin/keywords');
    return res.data?.keywords || [];
  },

  async addKeyword(keyword: string) {
    const res = await api.post('/admin/keywords', { keyword });
    return res;
  },

  async removeKeyword(keyword: string) {
    const res = await api.delete(`/admin/keywords/${encodeURIComponent(keyword)}`);
    return res;
  },

  async getSystemConfig() {
    const res = await api.get('/admin/config');
    return res.data?.config || {};
  },

  async updateSystemConfig(config: any) {
    const res = await api.patch('/admin/config', config);
    return res;
  },

  async getListings(page = 1, limit = 100, params?: { status?: string; search?: string; campus?: string; category?: string; tradeMode?: string }) {
    const res = await api.get('/admin/listings', { page, limit, status: params?.status || 'All', ...params });
    return res.data?.listings || [];
  },

  async createListing(data: any) {
    const res = await api.post('/admin/listings', data);
    return res.data?.listing;
  },

  async updateListing(id: string, updates: any) {
    const res = await api.put(`/admin/listings/${id}`, updates);
    return res.data?.listing;
  },

  async markListingAsSold(id: string) {
    const res = await api.put(`/admin/listings/${id}`, { status: 'sold', quantity: 0 });
    return res.data?.listing;
  },

  async deleteListing(id: string) {
    const res = await api.delete(`/admin/listings/${id}`);
    return res;
  },

  async getFlashRequests(page = 1, limit = 100) {
    const res = await api.get('/admin/flash-market', { page, limit });
    return res.data?.requests || res.data || [];
  },

  async deleteFlashRequest(id: string, _reason?: string) {
    const res = await api.delete(`/admin/flash-market/${id}`);
    return res;
  },

  // Backward compatibility aliases
  async getWantedRequests(page = 1, limit = 100) {
    return this.getFlashRequests(page, limit);
  },

  async deleteWanted(id: string, _reason?: string) {
    return this.deleteFlashRequest(id, _reason);
  },

  async getTransactions(page = 1, limit = 100) {
    const res = await api.get('/admin/transactions', { page, limit });
    return res.data?.transactions || res.data || [];
  },

  async updateTransactionStatus(id: string, status: string, notes?: string) {
    const res = await api.patch(`/admin/transactions/${id}/status`, { status, reason: notes });
    return res;
  },

  async getMeetups(page = 1, limit = 100) {
    return this.getTransactions(page, limit);
  },

  async updateMeetupStatus(id: string, status: string, notes?: string) {
    return this.updateTransactionStatus(id, status, notes);
  }
};

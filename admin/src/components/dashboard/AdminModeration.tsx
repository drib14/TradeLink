import React, { useState } from 'react';
import {
  ShieldCheck, UserPlus, KeyRound, Search, UserX, UserCheck,
  ArrowDownCircle, Trash2, Lock, Mail, X, Check, AlertTriangle, RefreshCw, Copy
} from 'lucide-react';
import { useAdmin } from '../../context/AdminContext';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { useToast } from '../common/Toast';
import { UserAvatar } from '../common/UserAvatar';
import { CampusBadge } from '../common/CampusBadge';
import { ConfirmModal } from '../common/ConfirmModal';
import { Campus, User } from '../../types';

const CAMPUSES: Campus[] = [
  'UC Main',
  'UC Banilad',
  'UC LM',
  'UC METC',
  'UC PRI',
  'UC Pardo-Talisay',
  'UC South Campus',
  'UC Medical Center'
];

function generateStrongAdminPassword(): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnpqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%^&*';
  const all = upper + lower + digits + symbols;
  const pick = (pool: string) => pool[Math.floor(Math.random() * pool.length)];
  const chars = [pick(upper), pick(lower), pick(digits), pick(symbols)];
  for (let i = 0; i < 10; i++) chars.push(pick(all));
  return chars.sort(() => Math.random() - 0.5).join('');
}

interface AdminModerationProps {
  onSwitchToStudents?: () => void;
}

export const AdminModeration: React.FC<AdminModerationProps> = ({ onSwitchToStudents }) => {
  const {
    adminAccounts,
    rootAdminEmail,
    createAdminAccount,
    sendAdminResetCode,
    banUserByAdmin,
    unbanUserByAdmin,
    demoteAdmin,
    deleteUserByAdmin,
    refreshAdminData,
    isLoading
  } = useAdmin();
  const { adminUser: currentUser } = useAdminAuth();
  const { showToast } = useToast();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'banned'>('all');

  // Create Admin Modal State
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [form, setForm] = useState({
    name: '',
    email: '',
    adminId: '',
    campus: 'UC Main' as Campus,
    department: 'Administration',
    password: ''
  });
  const [createdNotice, setCreatedNotice] = useState<{ name: string; email: string; studentId: string; password: string } | null>(null);

  // Action Modals
  const [banTarget, setBanTarget] = useState<User | null>(null);
  const [banReason, setBanReason] = useState('Administrative access suspended pending security review');
  const [demoteTarget, setDemoteTarget] = useState<User | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<User | null>(null);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);

  const filteredAdmins = adminAccounts.filter((a) => {
    const q = search.toLowerCase().trim();
    const matchesSearch =
      !q ||
      a.name?.toLowerCase().includes(q) ||
      a.email?.toLowerCase().includes(q) ||
      String(a.studentId || '').toLowerCase().includes(q);
    const matchesStatus =
      statusFilter === 'all' ||
      (statusFilter === 'banned' ? Boolean(a.isBanned) : !a.isBanned);
    return matchesSearch && matchesStatus;
  });

  const activeCount = adminAccounts.filter((a) => !a.isBanned).length;
  const suspendedCount = adminAccounts.filter((a) => Boolean(a.isBanned)).length;
  const createdAdminsCount = adminAccounts.filter((a) => !a.isRootAdmin).length;

  const passwordChecks = {
    length: form.password.length >= 10,
    upper: /[A-Z]/.test(form.password),
    lower: /[a-z]/.test(form.password),
    digit: /\d/.test(form.password),
    symbol: /[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(form.password)
  };
  const isPasswordStrong = Object.values(passwordChecks).every(Boolean);

  const handleCreateAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isPasswordStrong) {
      showToast('Weak Password', 'Admin password must meet all 10+ character complexity rules.', 'warning');
      return;
    }
    setIsCreating(true);
    try {
      const created = await createAdminAccount({
        name: form.name.trim(),
        email: form.email.trim(),
        adminId: form.adminId.trim() || undefined,
        password: form.password,
        campus: form.campus,
        department: form.department.trim() || 'Administration'
      });
      setCreatedNotice({
        name: created?.name || form.name.trim(),
        email: created?.email || form.email.trim(),
        studentId: String(created?.studentId || form.adminId || ''),
        password: form.password
      });
      showToast('Administrator Created', `${form.name} has been provisioned. Password resets will route to ${rootAdminEmail}.`, 'success');
      setForm({ name: '', email: '', adminId: '', campus: 'UC Main', department: 'Administration', password: '' });
      setIsCreateOpen(false);
    } catch (err: any) {
      showToast('Creation Failed', err?.message || 'Unable to create administrator account.', 'error');
    } finally {
      setIsCreating(false);
    }
  };

  const handleDispatchResetToRoot = async (admin: User) => {
    setActionBusyId(admin.id);
    try {
      const res = await sendAdminResetCode(admin.id);
      showToast('Reset Code Dispatched', res?.message || `6-digit reset code sent to ${rootAdminEmail}.`, 'success');
    } catch (err: any) {
      showToast('Dispatch Failed', err?.message || 'Failed to dispatch admin reset code.', 'error');
    } finally {
      setActionBusyId(null);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Sub-page Header & Switcher */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.85rem' }}>
        <div>
          <span className="admin-eyebrow">ACCESS CONTROL &amp; PRIVILEGED ACCOUNTS</span>
          <h2 style={{ margin: '0.25rem 0 0', fontSize: '1.45rem', fontWeight: 900, color: '#0F172A' }}>
            Admin Moderation &amp; Provisioning
          </h2>
          <p style={{ margin: '0.25rem 0 0', fontSize: '0.82rem', color: '#64748B' }}>
            Create and moderate secondary administrator accounts. Created admin password resets are securely routed to{' '}
            <strong style={{ color: '#002B7F' }}>{rootAdminEmail}</strong>.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
          {onSwitchToStudents && (
            <button
              type="button"
              onClick={onSwitchToStudents}
              className="admin-secondary-button"
              style={{ fontSize: '0.8rem' }}
            >
              Student Moderation
            </button>
          )}
          <button
            type="button"
            onClick={() => void refreshAdminData()}
            disabled={isLoading}
            className="admin-secondary-button"
            style={{ fontSize: '0.8rem' }}
          >
            <RefreshCw size={14} className={isLoading ? 'admin-spin' : ''} /> Refresh
          </button>
          <button
            type="button"
            onClick={() => {
              setCreatedNotice(null);
              setIsCreateOpen(true);
            }}
            className="admin-primary-button"
            style={{ fontSize: '0.82rem' }}
          >
            <UserPlus size={15} /> Create Admin
          </button>
        </div>
      </div>

      {/* Root Admin Recovery Policy Banner */}
      <div
        style={{
          backgroundColor: '#EBF1FC',
          border: '1px solid #BCD1F7',
          borderRadius: '12px',
          padding: '0.95rem 1.2rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.75rem'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div style={{ width: '38px', height: '38px', borderRadius: '10px', backgroundColor: '#002B7F', color: '#FFC72C', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <Mail size={18} />
          </div>
          <div>
            <div style={{ fontSize: '0.86rem', fontWeight: 800, color: '#002B7F' }}>
              Root Admin Password Recovery Hub: {rootAdminEmail}
            </div>
            <div style={{ fontSize: '0.76rem', color: '#334155', marginTop: '2px' }}>
              When any created admin triggers "Forgot Password", their 6-digit verification code is dispatched directly to the Root Administrator email instead of their personal inbox.
            </div>
          </div>
        </div>
        <span style={{ fontSize: '0.72rem', fontWeight: 800, backgroundColor: '#FFFFFF', color: '#002B7F', padding: '0.25rem 0.65rem', borderRadius: '9999px', border: '1px solid #BCD1F7' }}>
          Root Protected
        </span>
      </div>

      {/* One-time Created Admin Credentials Summary */}
      {createdNotice && (
        <div
          style={{
            backgroundColor: '#ECFDF5',
            border: '1.5px solid #A7F3D0',
            borderRadius: '12px',
            padding: '1rem 1.25rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem'
          }}
        >
          <div>
            <div style={{ fontSize: '0.86rem', fontWeight: 800, color: '#065F46', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <Check size={16} /> New Administrator Provisioned — Share Credentials Securely
            </div>
            <div style={{ fontSize: '0.78rem', color: '#047857', marginTop: '0.3rem', fontFamily: 'monospace' }}>
              Name: <strong>{createdNotice.name}</strong> | Email: <strong>{createdNotice.email}</strong> | Admin ID: <strong>{createdNotice.studentId}</strong> | Temp Password: <strong>{createdNotice.password}</strong>
            </div>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(
                  `TradeLink Admin Login\nEmail: ${createdNotice.email}\nAdmin ID: ${createdNotice.studentId}\nPassword: ${createdNotice.password}\nNote: Password resets route to ${rootAdminEmail}`
                );
                showToast('Copied', 'Admin credentials copied to clipboard.', 'info');
              }}
              style={{ padding: '0.4rem 0.75rem', borderRadius: '8px', backgroundColor: '#059669', color: '#FFFFFF', fontSize: '0.76rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
            >
              <Copy size={13} /> Copy Credentials
            </button>
            <button
              type="button"
              onClick={() => setCreatedNotice(null)}
              style={{ padding: '0.4rem 0.65rem', borderRadius: '8px', backgroundColor: '#FFFFFF', color: '#065F46', border: '1px solid #A7F3D0', fontSize: '0.76rem', fontWeight: 700 }}
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* KPI Strip */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.9rem' }}>
        <div className="clean-card" style={{ padding: '0.95rem 1.15rem' }}>
          <span style={{ fontSize: '0.7rem', fontWeight: 800, color: '#64748B', textTransform: 'uppercase' }}>Total Admins</span>
          <div style={{ fontSize: '1.5rem', fontWeight: 900, color: '#002B7F', marginTop: '0.15rem' }}>{adminAccounts.length}</div>
        </div>
        <div className="clean-card" style={{ padding: '0.95rem 1.15rem' }}>
          <span style={{ fontSize: '0.7rem', fontWeight: 800, color: '#64748B', textTransform: 'uppercase' }}>Active Admins</span>
          <div style={{ fontSize: '1.5rem', fontWeight: 900, color: '#059669', marginTop: '0.15rem' }}>{activeCount}</div>
        </div>
        <div className="clean-card" style={{ padding: '0.95rem 1.15rem' }}>
          <span style={{ fontSize: '0.7rem', fontWeight: 800, color: '#64748B', textTransform: 'uppercase' }}>Created Admins</span>
          <div style={{ fontSize: '1.5rem', fontWeight: 900, color: '#0F172A', marginTop: '0.15rem' }}>{createdAdminsCount}</div>
        </div>
        <div className="clean-card" style={{ padding: '0.95rem 1.15rem' }}>
          <span style={{ fontSize: '0.7rem', fontWeight: 800, color: '#64748B', textTransform: 'uppercase' }}>Suspended</span>
          <div style={{ fontSize: '1.5rem', fontWeight: 900, color: suspendedCount > 0 ? '#DC2626' : '#64748B', marginTop: '0.15rem' }}>{suspendedCount}</div>
        </div>
      </div>

      {/* Filters */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div style={{ position: 'relative', flex: 1, maxWidth: '380px' }}>
          <Search size={15} color="#64748B" style={{ position: 'absolute', left: '0.85rem', top: '50%', transform: 'translateY(-50%)' }} />
          <input
            type="text"
            placeholder="Search admin name, email, or ID..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="clean-input"
            style={{ paddingLeft: '2.5rem', fontSize: '0.82rem' }}
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'banned')}
          style={{ padding: '0.45rem 0.85rem', borderRadius: '8px', border: '1px solid #CBD5E1', fontSize: '0.82rem', fontWeight: 600, backgroundColor: '#FFFFFF', color: '#334155' }}
        >
          <option value="all">All Admin Statuses</option>
          <option value="active">Active Only</option>
          <option value="banned">Suspended Only</option>
        </select>
      </div>

      {/* Admins Table */}
      <div className="clean-card" style={{ padding: '1rem', overflowX: 'auto' }}>
        <table style={{ width: '100%', minWidth: '820px', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.82rem' }}>
          <thead>
            <tr style={{ borderBottom: '2px solid #E2E8F0', color: '#64748B' }}>
              <th style={{ padding: '0.65rem 0.75rem' }}>Administrator</th>
              <th style={{ padding: '0.65rem 0.75rem' }}>Campus &amp; Dept</th>
              <th style={{ padding: '0.65rem 0.75rem' }}>Role Tier</th>
              <th style={{ padding: '0.65rem 0.75rem' }}>Reset Routing</th>
              <th style={{ padding: '0.65rem 0.75rem' }}>Status</th>
              <th style={{ padding: '0.65rem 0.75rem', textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredAdmins.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ padding: '2.25rem', textAlign: 'center', color: '#64748B' }}>
                  No administrator accounts match the current filter.
                </td>
              </tr>
            ) : (
              filteredAdmins.map((admin) => {
                const isRoot = Boolean(admin.isRootAdmin || admin.email?.toLowerCase() === rootAdminEmail.toLowerCase());
                const isSelf = currentUser?.id === admin.id;
                const isLocked = admin.lockedUntil && new Date(admin.lockedUntil) > new Date();
                const isProtected = isRoot || isSelf;

                return (
                  <tr key={admin.id} style={{ borderBottom: '1px solid #F1F5F9', backgroundColor: admin.isBanned ? '#FEF2F2' : 'transparent' }}>
                    <td style={{ padding: '0.75rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                        <UserAvatar src={admin.avatar} name={admin.name} size={36} />
                        <div>
                          <div style={{ fontWeight: 800, color: '#0F172A', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                            <span>{admin.name}</span>
                            {isSelf && (
                              <span style={{ fontSize: '0.65rem', fontWeight: 800, backgroundColor: '#EBF1FC', color: '#002B7F', padding: '1px 6px', borderRadius: '4px' }}>
                                YOU
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: '0.72rem', color: '#64748B' }}>
                            ID: {admin.studentId} • {admin.email}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td style={{ padding: '0.75rem' }}>
                      <CampusBadge campus={(admin.campus || 'UC Main') as Campus} size="sm" />
                      <div style={{ fontSize: '0.72rem', color: '#64748B', marginTop: '0.2rem' }}>
                        {admin.department || 'Administration'}
                      </div>
                    </td>
                    <td style={{ padding: '0.75rem' }}>
                      {isRoot ? (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', padding: '0.2rem 0.55rem', borderRadius: '6px', fontSize: '0.7rem', fontWeight: 800, backgroundColor: '#FFFBEB', color: '#B45309', border: '1px solid #FDE68A' }}>
                          <ShieldCheck size={12} /> ROOT ADMIN
                        </span>
                      ) : (
                        <div>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', padding: '0.2rem 0.55rem', borderRadius: '6px', fontSize: '0.7rem', fontWeight: 800, backgroundColor: '#EBF1FC', color: '#002B7F' }}>
                            CREATED ADMIN
                          </span>
                          {admin.createdByAdminName && (
                            <div style={{ fontSize: '0.68rem', color: '#64748B', marginTop: '0.2rem' }}>
                              By: {admin.createdByAdminName}
                            </div>
                          )}
                        </div>
                      )}
                    </td>
                    <td style={{ padding: '0.75rem', fontSize: '0.74rem', color: '#334155' }}>
                      <div style={{ fontWeight: 700, color: '#002B7F' }}>{admin.passwordRecoveryTarget || rootAdminEmail}</div>
                      <div style={{ fontSize: '0.68rem', color: '#64748B' }}>
                        {isRoot ? 'Direct root inbox' : 'Routed via Root Admin'}
                      </div>
                    </td>
                    <td style={{ padding: '0.75rem' }}>
                      {admin.isBanned ? (
                        <span style={{ padding: '0.2rem 0.5rem', borderRadius: '4px', fontSize: '0.7rem', fontWeight: 800, backgroundColor: '#DC2626', color: '#FFFFFF' }}>
                          SUSPENDED
                        </span>
                      ) : isLocked ? (
                        <span style={{ padding: '0.2rem 0.5rem', borderRadius: '4px', fontSize: '0.7rem', fontWeight: 800, backgroundColor: '#FEF3C7', color: '#B45309' }}>
                          LOCKED
                        </span>
                      ) : (
                        <span style={{ padding: '0.2rem 0.5rem', borderRadius: '4px', fontSize: '0.7rem', fontWeight: 800, backgroundColor: '#ECFDF5', color: '#059669' }}>
                          ACTIVE
                        </span>
                      )}
                    </td>
                    <td style={{ padding: '0.75rem', textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                        {!admin.isBanned && (
                          <button
                            type="button"
                            onClick={() => void handleDispatchResetToRoot(admin)}
                            disabled={actionBusyId === admin.id}
                            title={`Send 6-digit password reset code to ${isRoot ? admin.email : rootAdminEmail}`}
                            style={{ padding: '0.35rem 0.6rem', borderRadius: '6px', fontSize: '0.72rem', fontWeight: 700, backgroundColor: '#EBF1FC', color: '#002B7F', border: '1px solid #BCD1F7', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                          >
                            <KeyRound size={12} /> Send Reset Code
                          </button>
                        )}
                        {isProtected ? (
                          <span style={{ fontSize: '0.7rem', fontWeight: 700, color: '#64748B', display: 'inline-flex', alignItems: 'center', gap: '0.25rem', padding: '0.3rem 0.55rem', backgroundColor: '#F1F5F9', borderRadius: '6px' }}>
                            <Lock size={11} /> Protected
                          </span>
                        ) : (
                          <>
                            {admin.isBanned ? (
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await unbanUserByAdmin(admin.id);
                                    showToast('Access Restored', `${admin.name} can now sign in again.`, 'success');
                                  } catch (err: any) {
                                    showToast('Failed', err?.message || 'Could not restore admin.', 'error');
                                  }
                                }}
                                style={{ padding: '0.35rem 0.6rem', borderRadius: '6px', fontSize: '0.72rem', fontWeight: 800, backgroundColor: '#059669', color: '#FFFFFF', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}
                              >
                                <UserCheck size={12} /> Restore
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setBanTarget(admin);
                                  setBanReason('Administrative access suspended pending security review');
                                }}
                                style={{ padding: '0.35rem 0.6rem', borderRadius: '6px', fontSize: '0.72rem', fontWeight: 800, backgroundColor: '#DC2626', color: '#FFFFFF', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}
                              >
                                <UserX size={12} /> Suspend
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setDemoteTarget(admin)}
                              title="Demote to Student Role"
                              style={{ padding: '0.35rem 0.55rem', borderRadius: '6px', fontSize: '0.72rem', fontWeight: 700, backgroundColor: '#FFFBEB', color: '#B45309', border: '1px solid #FDE68A' }}
                            >
                              <ArrowDownCircle size={13} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(admin)}
                              title="Delete Admin Account"
                              style={{ padding: '0.35rem 0.55rem', borderRadius: '6px', fontSize: '0.72rem', color: '#DC2626', backgroundColor: '#FEF2F2', border: '1px solid #FECACA' }}
                            >
                              <Trash2 size={13} />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Create Admin Modal */}
      {isCreateOpen && (
        <div
          style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0, 29, 89, 0.68)', backdropFilter: 'blur(6px)', zIndex: 3500, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}
          onClick={() => setIsCreateOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            style={{ backgroundColor: '#FFFFFF', borderRadius: '16px', border: '1.5px solid #CBD5E1', width: '100%', maxWidth: '520px', maxHeight: '92vh', overflowY: 'auto', padding: '1.6rem', display: 'flex', flexDirection: 'column', gap: '1rem', boxShadow: '0 25px 50px -12px rgba(0,0,0,0.3)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 900, color: '#002B7F' }}>
                  Create New Administrator
                </h3>
                <p style={{ margin: '0.2rem 0 0', fontSize: '0.76rem', color: '#64748B' }}>
                  Provision a secondary administrator account for campus moderation.
                </p>
              </div>
              <button type="button" onClick={() => setIsCreateOpen(false)} style={{ color: '#64748B' }}>
                <X size={19} />
              </button>
            </div>

            <div style={{ backgroundColor: '#FFFBEB', border: '1px solid #FDE68A', borderRadius: '10px', padding: '0.65rem 0.85rem', fontSize: '0.75rem', color: '#92400E', display: 'flex', gap: '0.5rem', alignItems: 'flex-start' }}>
              <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: '2px' }} />
              <span>
                Whenever this created admin requests a password reset, the 6-digit code will be sent to the Root Admin email (<strong>{rootAdminEmail}</strong>).
              </span>
            </div>

            <form onSubmit={handleCreateAdmin} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#334155', marginBottom: '0.25rem' }}>Full Name *</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. Maria Clara Santos"
                  className="clean-input"
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#334155', marginBottom: '0.25rem' }}>Email Address *</label>
                  <input
                    type="email"
                    required
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="admin.name@uc.edu.ph"
                    className="clean-input"
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#334155', marginBottom: '0.25rem' }}>Admin ID (optional, 6–15 digits)</label>
                  <input
                    type="text"
                    value={form.adminId}
                    onChange={(e) => setForm({ ...form, adminId: e.target.value.replace(/\D/g, '').slice(0, 15) })}
                    placeholder="Auto-generated if blank"
                    className="clean-input"
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#334155', marginBottom: '0.25rem' }}>Campus Hub</label>
                  <select
                    value={form.campus}
                    onChange={(e) => setForm({ ...form, campus: e.target.value as Campus })}
                    className="clean-input"
                  >
                    {CAMPUSES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#334155', marginBottom: '0.25rem' }}>Department / Office</label>
                  <input
                    type="text"
                    value={form.department}
                    onChange={(e) => setForm({ ...form, department: e.target.value })}
                    placeholder="Administration"
                    className="clean-input"
                  />
                </div>
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem' }}>
                  <label style={{ fontSize: '0.78rem', fontWeight: 700, color: '#334155' }}>Initial Password *</label>
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, password: generateStrongAdminPassword() })}
                    style={{ fontSize: '0.72rem', fontWeight: 700, color: '#002B7F', textDecoration: 'underline' }}
                  >
                    Generate Strong Password
                  </button>
                </div>
                <input
                  type="text"
                  required
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  placeholder="Min 10 chars, upper/lower/digit/symbol"
                  autoComplete="new-password"
                  className="clean-input"
                  style={{ fontFamily: 'monospace' }}
                />
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginTop: '0.4rem', fontSize: '0.68rem' }}>
                  {[
                    ['10+ chars', passwordChecks.length],
                    ['Uppercase', passwordChecks.upper],
                    ['Lowercase', passwordChecks.lower],
                    ['Number', passwordChecks.digit],
                    ['Symbol', passwordChecks.symbol]
                  ].map(([label, ok]) => (
                    <span
                      key={String(label)}
                      style={{
                        padding: '1px 6px',
                        borderRadius: '4px',
                        fontWeight: 700,
                        backgroundColor: ok ? '#ECFDF5' : '#F1F5F9',
                        color: ok ? '#059669' : '#64748B'
                      }}
                    >
                      {ok ? '✓' : '•'} {label}
                    </span>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', marginTop: '0.35rem' }}>
                <button type="button" onClick={() => setIsCreateOpen(false)} className="btn-secondary" style={{ padding: '0.55rem 1rem', fontSize: '0.82rem' }}>
                  Cancel
                </button>
                <button type="submit" disabled={isCreating} className="btn-primary" style={{ padding: '0.55rem 1.25rem', fontSize: '0.82rem', fontWeight: 800 }}>
                  {isCreating ? 'Creating...' : 'Create Administrator'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Suspend Admin Modal */}
      {banTarget && (
        <div
          style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0, 29, 89, 0.65)', backdropFilter: 'blur(6px)', zIndex: 3500, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}
          onClick={() => setBanTarget(null)}
        >
          <div
            style={{ backgroundColor: '#FFFFFF', borderRadius: '14px', border: '1.5px solid #FECACA', width: '100%', maxWidth: '440px', padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: '#DC2626' }}>Suspend Administrator</h3>
            <p style={{ margin: 0, fontSize: '0.82rem', color: '#475569' }}>
              Suspend <strong>{banTarget.name}</strong> ({banTarget.email})? Active tokens will be revoked immediately.
            </p>
            <textarea rows={3} value={banReason} onChange={(e) => setBanReason(e.target.value)} className="clean-input" />
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button type="button" onClick={() => setBanTarget(null)} style={{ flex: 1, padding: '0.55rem', borderRadius: '8px', backgroundColor: '#F1F5F9', fontWeight: 700 }}>Cancel</button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await banUserByAdmin(banTarget.id, banReason.trim() || 'Administrative suspension');
                    showToast('Suspended', `${banTarget.name} has been suspended.`, 'info');
                    setBanTarget(null);
                  } catch (err: any) {
                    showToast('Action Failed', err?.message || 'Unable to suspend admin.', 'error');
                  }
                }}
                style={{ flex: 1, padding: '0.55rem', borderRadius: '8px', backgroundColor: '#DC2626', color: '#FFFFFF', fontWeight: 800 }}
              >
                Confirm Suspend
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Demote Admin Confirm */}
      <ConfirmModal
        isOpen={Boolean(demoteTarget)}
        title="Demote Administrator to Student?"
        message={`Demote ${demoteTarget?.name} (${demoteTarget?.email}) back to a standard student account? Their active admin sessions will be revoked immediately.`}
        confirmText="Demote Admin"
        variant="danger"
        onConfirm={async () => {
          if (!demoteTarget) return;
          try {
            await demoteAdmin(demoteTarget.id);
            showToast('Admin Demoted', `${demoteTarget.name} is now a student account.`, 'info');
            setDemoteTarget(null);
          } catch (err: any) {
            showToast('Action Failed', err?.message || 'Unable to demote admin.', 'error');
          }
        }}
        onCancel={() => setDemoteTarget(null)}
      />

      {/* Delete Admin Confirm */}
      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="Delete Administrator Account?"
        message={`Permanently delete ${deleteTarget?.name} (${deleteTarget?.email})? This cannot be undone.`}
        confirmText="Delete Admin"
        variant="danger"
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            await deleteUserByAdmin(deleteTarget.id);
            showToast('Account Deleted', `${deleteTarget.name} removed.`, 'info');
            setDeleteTarget(null);
          } catch (err: any) {
            showToast('Action Failed', err?.message || 'Unable to delete admin.', 'error');
          }
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};

import React, { useCallback, useEffect, useState } from 'react';
import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import {
  Activity,
  BarChart3,
  Cpu,
  DatabaseBackup,
  FileBarChart2,
  FileSearch,
  History,
  KeyRound,
  LayoutDashboard,
  LogIn,
  Radio,
  RefreshCw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { db } from '../../firebase';
import { useAuth } from '../../hooks/useAuth';
import type { UserAccountRecord } from '../../types/lifemaster';
import { logFirestoreError, OperationType } from '../../utils/firestoreErrors';
import {
  AiUsageTab,
  AuditTable,
  BackupRecoveryTab,
  FounderOverviewTab,
  PasswordManagementTab,
  SecurityEventsTab,
  SystemConfigTab,
  UserManagementTab,
} from './admin/FounderTabs';
import { UserActivityCenter, type UACSubTab } from './admin/UserActivityCenter';
import type {
  ActivityLogEntry,
  AdminOverviewData,
  AiUsageResponse,
  FounderTabId,
  PendingAdminAction,
  SecurityAuditEntry,
  SystemConfigData,
} from './admin/adminTypes';

interface AdminViewProps {
  pushToast: (type: 'success' | 'error' | 'info', text: string) => void;
  initialTab?: FounderTabId;
}

type PermissionSubTab =
  | 'roles'
  | 'founder_lock'
  | 'passwords'
  | 'sessions'
  | 'analytics'
  | 'reports'
  | 'ai'
  | 'config'
  | 'backup'
  | 'audit';

const ADMIN_PANEL_TABS: Array<{
  id: FounderTabId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'overview', label: 'Tổng quan', icon: LayoutDashboard },
  { id: 'accounts', label: 'Tất cả người dùng', icon: Users },
  { id: 'online', label: 'Đang online', icon: Radio },
  { id: 'offline', label: 'Đang offline', icon: WifiOff },
  { id: 'logins', label: 'Lịch sử đăng nhập', icon: LogIn },
  { id: 'activities', label: 'Hoạt động sử dụng', icon: Activity },
  { id: 'profile', label: 'Chi tiết tài khoản', icon: UserCheck },
  { id: 'permissions', label: 'Quản lý quyền', icon: ShieldCheck },
];

const PERMISSION_SUBTABS: Array<{
  id: PermissionSubTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'roles', label: 'Phân quyền & Hạn mức', icon: Users },
  { id: 'founder_lock', label: 'Khóa Founder', icon: ShieldCheck },
  { id: 'passwords', label: 'Mật khẩu', icon: KeyRound },
  { id: 'sessions', label: 'Phiên & Bảo mật', icon: LogIn },
  { id: 'analytics', label: 'Thống kê chức năng', icon: BarChart3 },
  { id: 'reports', label: 'Báo cáo & Theo dõi', icon: FileBarChart2 },
  { id: 'ai', label: 'Sử dụng AI', icon: Cpu },
  { id: 'config', label: 'Cấu hình', icon: Settings },
  { id: 'backup', label: 'Sao lưu & Chuyển giao', icon: DatabaseBackup },
  { id: 'audit', label: 'Audit Logs', icon: FileSearch },
];

function parseFirestoreDate(raw: unknown): string | undefined {
  if (!raw) return undefined;
  if (typeof raw === 'string') return raw;
  if (
    typeof raw === 'object' &&
    raw !== null &&
    'toDate' in raw &&
    typeof (raw as { toDate: () => Date }).toDate === 'function'
  ) {
    try {
      return (raw as { toDate: () => Date }).toDate().toISOString();
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export const AdminView: React.FC<AdminViewProps> = ({ pushToast, initialTab = 'overview' }) => {
  const { isFounder, isSuperAdmin, access, user, getIdToken, refreshAccess } = useAuth();
  const canAccessAdminPanel = isFounder && isSuperAdmin;
  const [activeTab, setActiveTabState] = useState<FounderTabId>(initialTab);

  const setActiveTab = useCallback((tab: FounderTabId) => {
    setActiveTabState(tab);
    if (typeof window !== 'undefined') {
      const targetPath = tab === 'accounts' ? '/admin/users' : '/admin';
      if (window.location.pathname !== targetPath) {
        window.history.pushState({ tab: 'admin', adminTab: tab }, '', targetPath);
      }
    }
  }, []);

  useEffect(() => {
    setActiveTabState(initialTab);
  }, [initialTab]);
  const [permSubTab, setPermSubTab] = useState<PermissionSubTab>('roles');
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [users, setUsers] = useState<UserAccountRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<SecurityAuditEntry[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLogEntry[]>([]);
  const [aiUsage, setAiUsage] = useState<AiUsageResponse | null>(null);
  const [authListError, setAuthListError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState(false);
  const [backendDeniedStatus, setBackendDeniedStatus] = useState<number | null>(null);

  // Reason-required confirmation modal for sensitive account operations
  const [pendingAction, setPendingAction] = useState<PendingAdminAction | null>(null);
  const [actionReason, setActionReason] = useState('');

  // Founder transfer confirmation modal
  const [showTransfer, setShowTransfer] = useState(false);
  const [currentEmailInput, setCurrentEmailInput] = useState('');
  const [newEmailInput, setNewEmailInput] = useState('');
  const [confirmPhraseInput, setConfirmPhraseInput] = useState('');
  const [transferMsg, setTransferMsg] = useState<string | null>(null);

  // Enforce backend HTTP 403 verification when a non-Founder hits /admin directly.
  useEffect(() => {
    if (canAccessAdminPanel || !user) return;
    let cancelled = false;
    void getIdToken().then(async (token) => {
      try {
        const resp = await fetch('/api/admin/overview', {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (!cancelled) setBackendDeniedStatus(resp.status);
      } catch {
        if (!cancelled) setBackendDeniedStatus(403);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [canAccessAdminPanel, getIdToken, user]);

  const loadAll = useCallback(async () => {
    if (!canAccessAdminPanel) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const token = await getIdToken();
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};

      const [ovResp, usersResp, auditResp, actResp, aiUsageResp, fsSnap] = await Promise.all([
        fetch('/api/admin/overview', { headers }),
        fetch('/api/admin/users', { headers }),
        fetch('/api/admin/audit-logs?limit=120', { headers }),
        fetch('/api/admin/activity-logs?limit=120', { headers }),
        fetch('/api/admin/ai-usage?limit=100', { headers }),
        getDocs(query(collection(db, 'users'), orderBy('createdAt', 'desc'), limit(100))).catch((err) => {
          logFirestoreError(err, OperationType.LIST, 'users');
          return null;
        }),
      ]);

      if (ovResp.ok) {
        setOverview((await ovResp.json()) as AdminOverviewData);
      }
      if (!usersResp.ok) {
        const b = (await usersResp.json().catch(() => ({}))) as { error?: string };
        setAuthListError(b.error || 'Chưa thể liệt kê tài khoản Firebase Authentication.');
      } else {
        setAuthListError(null);
      }
      if (auditResp.ok) {
        const b = (await auditResp.json()) as { logs?: SecurityAuditEntry[] };
        setAuditLogs(Array.isArray(b.logs) ? b.logs : []);
      }
      if (actResp.ok) {
        const b = (await actResp.json()) as { logs?: ActivityLogEntry[] };
        setActivityLogs(Array.isArray(b.logs) ? b.logs : []);
      }
      if (aiUsageResp.ok) {
        setAiUsage((await aiUsageResp.json()) as AiUsageResponse);
      }
      if (fsSnap) {
        const list: UserAccountRecord[] = fsSnap.docs.map((d) => {
          const data = d.data() as Record<string, unknown>;
          return {
            uid: String(data.uid ?? d.id),
            email: String(data.email ?? ''),
            displayName: String(data.displayName ?? 'Người dùng'),
            avatarUrl: typeof data.avatarUrl === 'string' ? data.avatarUrl : '',
            role:
              data.role === 'super_admin' || data.role === 'admin' || data.role === 'moderator'
                ? data.role
                : 'user',
            dailyAiLimit: Number(data.dailyAiLimit ?? 60),
            dailyAiUsed: Number(data.dailyAiUsed ?? 0),
            dailyAiDate: String(data.dailyAiDate ?? ''),
            timezone: 'Asia/Ho_Chi_Minh',
            currency: 'VNĐ',
            theme: data.theme === 'dark' ? 'dark' : 'light',
            createdAt: parseFirestoreDate(data.createdAt),
            updatedAt: parseFirestoreDate(data.updatedAt),
          };
        });
        setUsers(list);
      }
    } catch {
      pushToast('error', 'Không thể tải dữ liệu Admin Panel.');
    } finally {
      setLoading(false);
    }
  }, [canAccessAdminPanel, getIdToken, pushToast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const callProtectedPost = async (url: string, payload: Record<string, unknown>) => {
    setBusyAction(true);
    try {
      const token = await getIdToken(true);
      const resp = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(payload),
      });
      const body = (await resp.json().catch(() => ({}))) as { message?: string; error?: string };
      pushToast(resp.ok ? 'success' : 'info', body.message || body.error || `HTTP ${resp.status}`);
      await loadAll();
    } finally {
      setBusyAction(false);
    }
  };

  const handleConfirmPendingAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingAction) return;
    if (actionReason.trim().length < 5) {
      pushToast('error', 'Vui lòng nhập lý do thực hiện (tối thiểu 5 ký tự).');
      return;
    }

    const reason = actionReason.trim();
    if (pendingAction.kind === 'role_admin' || pendingAction.kind === 'role_user') {
      await callProtectedPost('/api/admin/roles/update', {
        targetUid: pendingAction.targetUid,
        targetRole: pendingAction.kind === 'role_admin' ? 'admin' : 'user',
        reason,
      });
    } else if (pendingAction.kind === 'lock') {
      await callProtectedPost(`/api/admin/accounts/${pendingAction.targetUid}/lock`, {
        targetIsFounder: pendingAction.targetIsFounder,
        reason,
      });
    } else if (pendingAction.kind === 'unlock') {
      await callProtectedPost(`/api/admin/accounts/${pendingAction.targetUid}/unlock`, {
        reason,
      });
    } else if (pendingAction.kind === 'revoke') {
      await callProtectedPost(`/api/admin/sessions/${pendingAction.targetUid}/revoke`, {
        targetIsFounder: pendingAction.targetIsFounder,
        reason,
      });
    } else if (pendingAction.kind === 'reset_password') {
      await callProtectedPost('/api/admin/password/send-reset', {
        email: pendingAction.targetEmail,
        reason,
      });
    }

    setPendingAction(null);
    setActionReason('');
  };

  const handleUpdateLimit = async (target: UserAccountRecord, newLimit: number) => {
    const safeLimit = Math.max(5, Math.min(1000, Math.round(newLimit)));
    try {
      await updateDoc(doc(db, 'users', target.uid), {
        dailyAiLimit: safeLimit,
        updatedAt: serverTimestamp(),
      });
      setUsers((prev) =>
        prev.map((u) => (u.uid === target.uid ? { ...u, dailyAiLimit: safeLimit } : u)),
      );
      pushToast('success', `Đã cập nhật hạn mức AI của ${target.displayName} thành ${safeLimit}/ngày.`);
    } catch (err) {
      logFirestoreError(err, OperationType.UPDATE, `users/${target.uid}`);
      pushToast('error', 'Không thể cập nhật hạn mức.');
    }
  };

  const handleSaveConfig = async (patch: Partial<SystemConfigData>) => {
    const token = await getIdToken();
    const resp = await fetch('/api/admin/config', {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(patch),
    });
    const body = (await resp.json().catch(() => ({}))) as { error?: string };
    if (resp.ok) {
      pushToast('success', 'Đã lưu cấu hình vận hành và ghi nhật ký kiểm toán.');
      await loadAll();
    } else {
      pushToast('error', body.error || 'Không thể lưu cấu hình.');
    }
  };

  const handleDownloadBackup = async () => {
    const token = await getIdToken();
    const resp = await fetch('/api/admin/backup', {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!resp.ok) {
      pushToast('error', 'Không thể tải bản sao lưu.');
      return;
    }
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lifemaster-founder-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast('success', 'Đã tải xuống bản sao lưu quản trị.');
    await loadAll();
  };

  const handleTransferSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction(true);
    setTransferMsg(null);
    try {
      const token = await getIdToken(true);
      const resp = await fetch('/api/admin/founder/transfer', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          currentEmailConfirmation: currentEmailInput,
          newEmail: newEmailInput,
          confirmPhrase: confirmPhraseInput,
        }),
      });
      const body = (await resp.json().catch(() => ({}))) as { error?: string };
      setTransferMsg(body.error || 'Đã xử lý yêu cầu.');
      await loadAll();
    } finally {
      setBusyAction(false);
    }
  };

  const mapTabToUAC = (tab: FounderTabId): UACSubTab => {
    switch (tab) {
      case 'accounts':
        return 'accounts';
      case 'online':
        return 'online';
      case 'offline':
        return 'offline';
      case 'logins':
        return 'logins';
      case 'activities':
        return 'activities';
      case 'profile':
        return 'profile';
      default:
        return 'overview';
    }
  };

  const handleUACViewChange = (next: UACSubTab) => {
    if (next === 'accounts') setActiveTab('accounts');
    else if (next === 'online') setActiveTab('online');
    else if (next === 'offline') setActiveTab('offline');
    else if (next === 'logins') setActiveTab('logins');
    else if (next === 'activities') setActiveTab('activities');
    else if (next === 'profile') setActiveTab('profile');
    else if (next === 'features') {
      setActiveTab('permissions');
      setPermSubTab('analytics');
    } else if (next === 'reports' || next === 'settings') {
      setActiveTab('permissions');
      setPermSubTab('reports');
    } else if (next === 'admin_logs') {
      setActiveTab('permissions');
      setPermSubTab('audit');
    } else setActiveTab('overview');
  };

  if (!canAccessAdminPanel) {
    return (
      <div
        data-testid="founder-access-denied"
        className="mx-auto max-w-xl rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200"
      >
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <h2 className="text-base font-bold">
              HTTP {backendDeniedStatus ?? 403} — Truy cập bị từ chối
            </h2>
            <p className="mt-1 text-sm leading-relaxed">
              Chỉ tài khoản chủ sở hữu <strong>Nguyễn Phạm Đức Huy</strong> đã xác minh email trùng khớp{' '}
              <span className="font-mono text-xs">FOUNDER_ADMIN_EMAIL</span> và sở hữu quyền{' '}
              <span className="font-mono text-xs">role="super_admin"</span> (xác thực phía máy chủ) mới
              được truy cập <strong>LIFEMASTER ULTRA 4.0 – ADMIN PANEL</strong>.
            </p>
            {!access.founderEnvConfigured && (
              <p className="mt-2 rounded-lg border border-amber-300/70 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
                Lưu ý vận hành: Biến môi trường <span className="font-mono">FOUNDER_ADMIN_EMAIL</span> chưa được
                cấu hình trên máy chủ nên hệ thống từ chối cấp quyền Founder.
              </p>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5" data-testid="founder-control-center">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            LIFEMASTER ULTRA 4.0 – ADMIN PANEL
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Chủ sở hữu: Nguyễn Phạm Đức Huy · ULTIMATE SUPER ADMIN · Quản lý người dùng, Presence, hoạt động &amp; phân quyền.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadAll()}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Làm mới
        </button>
      </div>

      {/* Exact 8 Tabs */}
      <div
        role="tablist"
        aria-label="Các mục Admin Panel"
        className="flex gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1.5 dark:border-slate-800 dark:bg-slate-900"
      >
        {ADMIN_PANEL_TABS.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(t.id)}
              className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? 'bg-teal-700 text-white'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Tabs 1–7 */}
      {activeTab !== 'permissions' && (
        <UserActivityCenter
          users={users}
          auditLogs={auditLogs}
          authListError={authListError}
          pushToast={pushToast}
          activeView={mapTabToUAC(activeTab)}
          onChangeView={handleUACViewChange}
          hideSubTabs
        />
      )}

      {/* Tab 8: Quản lý quyền & Bảo mật hệ thống */}
      {activeTab === 'permissions' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {PERMISSION_SUBTABS.map((s) => {
              const Icon = s.icon;
              const active = permSubTab === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setPermSubTab(s.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? 'border-slate-900 bg-slate-900 text-white dark:border-teal-700 dark:bg-teal-700'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {s.label}
                </button>
              );
            })}
          </div>

          {permSubTab === 'roles' && (
            <UserManagementTab
              users={users}
              currentUid={user?.uid || ''}
              authListError={authListError}
              onAction={setPendingAction}
              onUpdateLimit={(t, val) => void handleUpdateLimit(t, val)}
            />
          )}
          {permSubTab === 'founder_lock' && (
            <FounderOverviewTab
              overview={overview}
              users={users}
              authListError={authListError}
              busy={busyAction}
              onVerify={() => {
                void refreshAccess(true);
                void callProtectedPost('/api/admin/security/verify-founder', {});
              }}
              onBootstrap={() => void callProtectedPost('/api/admin/bootstrap-founder', {})}
            />
          )}
          {permSubTab === 'passwords' && (
            <PasswordManagementTab
              users={users}
              currentUid={user?.uid || ''}
              onAction={setPendingAction}
              onOpenSecurityTab={() => setPermSubTab('sessions')}
            />
          )}
          {permSubTab === 'sessions' && (
            <SecurityEventsTab mode="sessions" auditLogs={auditLogs} activityLogs={activityLogs} />
          )}
          {permSubTab === 'analytics' && (
            <UserActivityCenter
              users={users}
              auditLogs={auditLogs}
              authListError={authListError}
              pushToast={pushToast}
              activeView="features"
              hideSubTabs
            />
          )}
          {permSubTab === 'reports' && (
            <UserActivityCenter
              users={users}
              auditLogs={auditLogs}
              authListError={authListError}
              pushToast={pushToast}
              activeView="reports"
              hideSubTabs
            />
          )}
          {permSubTab === 'ai' && <AiUsageTab users={users} overview={overview} aiUsage={aiUsage} />}
          {permSubTab === 'config' && (
            <SystemConfigTab config={overview?.config ?? null} onSave={handleSaveConfig} />
          )}
          {permSubTab === 'backup' && (
            <BackupRecoveryTab
              onDownloadBackup={handleDownloadBackup}
              onOpenTransfer={() => setShowTransfer(true)}
            />
          )}
          {permSubTab === 'audit' && <AuditTable logs={auditLogs} />}
        </div>
      )}

      {/* Reason-Required Sensitive Action Modal */}
      {pendingAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={(e) => void handleConfirmPendingAction(e)}
            className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">{pendingAction.title}</h3>
                <p className="mt-0.5 font-mono text-[11px] text-slate-500">{pendingAction.targetEmail}</p>
              </div>
              <button
                type="button"
                onClick={() => setPendingAction(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">{pendingAction.description}</p>
            <label className="block text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                Lý do thực hiện (bắt buộc cho Audit Log)
              </span>
              <textarea
                required
                minLength={5}
                value={actionReason}
                onChange={(e) => setActionReason(e.target.value)}
                rows={3}
                placeholder="Nhập mục đích / lý do cụ thể..."
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingAction(null)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium dark:border-slate-700"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={busyAction}
                className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
              >
                {busyAction ? 'Đang gửi...' : 'Xác nhận & ghi Audit Log'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Safe Founder Email Transfer Modal */}
      {showTransfer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={(e) => void handleTransferSubmit(e)}
            className="w-full max-w-md space-y-3 rounded-2xl border border-amber-200 bg-white p-5 shadow-xl dark:border-amber-900 dark:bg-slate-900"
          >
            <div className="flex items-start justify-between">
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-amber-900 dark:text-amber-300">
                <History className="h-4 w-4" /> Khôi phục / Chuyển giao Gmail Founder
              </h3>
              <button type="button" onClick={() => setShowTransfer(false)} className="text-slate-400">
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              type="email"
              required
              value={currentEmailInput}
              onChange={(e) => setCurrentEmailInput(e.target.value)}
              placeholder="Gmail chủ sở hữu hiện tại"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              type="email"
              required
              value={newEmailInput}
              onChange={(e) => setNewEmailInput(e.target.value)}
              placeholder="Gmail quản trị mới"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              type="text"
              required
              value={confirmPhraseInput}
              onChange={(e) => setConfirmPhraseInput(e.target.value)}
              placeholder="Nhập chính xác: CHUYEN QUYEN FOUNDER"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            {transferMsg && (
              <p className="rounded bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                {transferMsg}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowTransfer(false)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700"
              >
                Đóng
              </button>
              <button
                type="submit"
                disabled={busyAction}
                className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-60"
              >
                Xác nhận
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

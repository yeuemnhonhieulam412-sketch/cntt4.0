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
  Cpu,
  DatabaseBackup,
  FileSearch,
  History,
  KeyRound,
  LayoutDashboard,
  Lock,
  LogIn,
  RefreshCw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { db } from '../../firebase';
import { useAuth } from '../../hooks/useAuth';
import type { UserAccountRecord } from '../../types/lifemaster';
import { logFirestoreError, OperationType } from '../../utils/firestoreErrors';
import {
  ActivityLogsTab,
  AiUsageTab,
  AuditTable,
  BackupRecoveryTab,
  FounderOverviewTab,
  PasswordManagementTab,
  SecurityEventsTab,
  SystemConfigTab,
  UserManagementTab,
} from './admin/FounderTabs';
import type {
  ActivityLogEntry,
  AdminOverviewData,
  FounderTabId,
  PendingAdminAction,
  SecurityAuditEntry,
  SystemConfigData,
} from './admin/adminTypes';

interface AdminViewProps {
  pushToast: (type: 'success' | 'error' | 'info', text: string) => void;
}

const FOUNDER_TABS: Array<{ id: FounderTabId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Founder Overview', icon: LayoutDashboard },
  { id: 'users', label: 'User Management', icon: Users },
  { id: 'passwords', label: 'Password Management', icon: KeyRound },
  { id: 'security', label: 'Account Security', icon: ShieldCheck },
  { id: 'logins', label: 'Login History', icon: LogIn },
  { id: 'sessions', label: 'Session Management', icon: Lock },
  { id: 'activity', label: 'Activity Logs', icon: Activity },
  { id: 'ai_usage', label: 'AI Usage', icon: Cpu },
  { id: 'config', label: 'System Config', icon: Settings },
  { id: 'backup', label: 'Backup & Recovery', icon: DatabaseBackup },
  { id: 'audit', label: 'Audit Logs', icon: FileSearch },
];

export const AdminView: React.FC<AdminViewProps> = ({ pushToast }) => {
  const { isSuperAdmin, user, getIdToken, refreshAccess } = useAuth();
  const [activeTab, setActiveTab] = useState<FounderTabId>('overview');
  const [overview, setOverview] = useState<AdminOverviewData | null>(null);
  const [users, setUsers] = useState<UserAccountRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<SecurityAuditEntry[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLogEntry[]>([]);
  const [authListError, setAuthListError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState(false);

  // Reason-required confirmation modal for sensitive account operations
  const [pendingAction, setPendingAction] = useState<PendingAdminAction | null>(null);
  const [actionReason, setActionReason] = useState('');

  // Founder transfer confirmation modal
  const [showTransfer, setShowTransfer] = useState(false);
  const [currentEmailInput, setCurrentEmailInput] = useState('');
  const [newEmailInput, setNewEmailInput] = useState('');
  const [confirmPhraseInput, setConfirmPhraseInput] = useState('');
  const [transferMsg, setTransferMsg] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    if (!isSuperAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const token = await getIdToken();
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};

      const [ovResp, usersResp, auditResp, actResp, fsSnap] = await Promise.all([
        fetch('/api/admin/overview', { headers }),
        fetch('/api/admin/users', { headers }),
        fetch('/api/admin/audit-logs?limit=120', { headers }),
        fetch('/api/admin/activity-logs?limit=120', { headers }),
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
      if (fsSnap) {
        const list: UserAccountRecord[] = fsSnap.docs.map((d) => {
          const data = d.data() as Record<string, unknown>;
          return {
            uid: String(data.uid ?? d.id),
            email: String(data.email ?? ''),
            displayName: String(data.displayName ?? 'Người dùng'),
            avatarUrl: typeof data.avatarUrl === 'string' ? data.avatarUrl : '',
            role: data.role === 'super_admin' || data.role === 'admin' ? data.role : 'user',
            dailyAiLimit: Number(data.dailyAiLimit ?? 60),
            dailyAiUsed: Number(data.dailyAiUsed ?? 0),
            dailyAiDate: String(data.dailyAiDate ?? ''),
            timezone: 'Asia/Ho_Chi_Minh',
            currency: 'VNĐ',
            theme: data.theme === 'dark' ? 'dark' : 'light',
          };
        });
        setUsers(list);
      }
    } catch {
      pushToast('error', 'Không thể tải dữ liệu Founder Control Center.');
    } finally {
      setLoading(false);
    }
  }, [getIdToken, isSuperAdmin, pushToast]);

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

  if (!isSuperAdmin) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <h2 className="text-base font-bold">HTTP 403 — Truy cập bị từ chối</h2>
            <p className="mt-1 text-sm leading-relaxed">
              Chỉ tài khoản Founder / Ultimate Super Admin đã xác minh email trùng khớp{' '}
              <span className="font-mono text-xs">FOUNDER_ADMIN_EMAIL</span> hoặc sở hữu Firebase
              Custom Claim <span className="font-mono text-xs">role="super_admin"</span> mới được
              truy cập <strong>LIFE MASTER FOUNDER CONTROL CENTER</strong>.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            LIFE MASTER FOUNDER CONTROL CENTER
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Quản trị chủ sở hữu, bảo mật tài khoản, kiểm toán hoạt động và cấu hình vận hành hệ thống.
          </p>
        </div>
        <button
          onClick={() => void loadAll()}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Làm mới
        </button>
      </div>

      {/* 11-Tab Navigation Strip */}
      <div className="flex gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1.5 dark:border-slate-800 dark:bg-slate-900">
        {FOUNDER_TABS.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? 'bg-teal-700 text-white'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Active Tab Body */}
      {activeTab === 'overview' && (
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
      {activeTab === 'users' && (
        <UserManagementTab
          users={users}
          currentUid={user?.uid || ''}
          authListError={authListError}
          onAction={setPendingAction}
          onUpdateLimit={(t, val) => void handleUpdateLimit(t, val)}
        />
      )}
      {activeTab === 'passwords' && (
        <PasswordManagementTab
          users={users}
          currentUid={user?.uid || ''}
          onAction={setPendingAction}
          onOpenSecurityTab={() => setActiveTab('security')}
        />
      )}
      {(activeTab === 'security' || activeTab === 'logins' || activeTab === 'sessions') && (
        <SecurityEventsTab mode={activeTab} auditLogs={auditLogs} activityLogs={activityLogs} />
      )}
      {activeTab === 'activity' && <ActivityLogsTab logs={activityLogs} />}
      {activeTab === 'ai_usage' && <AiUsageTab users={users} overview={overview} />}
      {activeTab === 'config' && (
        <SystemConfigTab config={overview?.config ?? null} onSave={handleSaveConfig} />
      )}
      {activeTab === 'backup' && (
        <BackupRecoveryTab
          onDownloadBackup={handleDownloadBackup}
          onOpenTransfer={() => setShowTransfer(true)}
        />
      )}
      {activeTab === 'audit' && <AuditTable logs={auditLogs} />}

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

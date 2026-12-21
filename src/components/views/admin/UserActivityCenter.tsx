import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Download,
  FileSearch,
  FileText,
  Lock,
  LogIn,
  Radio,
  RefreshCw,
  Search,
  Settings,
  UserCheck,
  Users,
} from 'lucide-react';
import { useAuth } from '../../../hooks/useAuth';
import type { UserAccountRecord } from '../../../types/lifemaster';
import { AuditTable } from './FounderTabs';
import {
  formatVNTime,
  type ActivityLogEntry,
  type SecurityAuditEntry,
} from './adminTypes';

export type UACSubTab =
  | 'overview'
  | 'accounts'
  | 'online'
  | 'offline'
  | 'logins'
  | 'activities'
  | 'features'
  | 'profile'
  | 'reports'
  | 'settings'
  | 'admin_logs';

interface AnalyticsPayload {
  analytics: {
    rangeDays: number;
    todayKey: string;
    dau: number;
    wau: number;
    mau: number;
    returningUsers: number;
    totalEvents: number;
    loginSessions: number;
    newRegistrations: number;
    aiUsageCount: number;
    notesCreated?: number;
    todosCreated?: number;
    reportsExported?: number;
    featureUsage: Array<{ feature: string; count: number }>;
    dailySeries: Array<{ date: string; dau: number; events: number; sessions: number }>;
  };
  trackingSettings: TrackingSettingsData;
  presence: {
    rtdbConfigured: boolean;
    onlineCount: number | null;
    inactiveCount: number | null;
    offlineCount: number | null;
    activeSessionCount: number;
    status: string;
    note: string;
  };
}

interface AccountSummaryMeta {
  uid: string;
  emailMasked: string;
  provider: string;
  lastLoginAt: string | null;
  lastActiveAt?: string | null;
  recentModule?: string | null;
  activeSessions: number;
  totalSessions?: number;
  totalEvents: number;
}

interface SessionItem {
  sessionId: string;
  uid: string;
  emailMasked: string;
  provider: string;
  deviceCategory: string;
  browserCategory: string;
  startedAt: string;
  lastSeenAt: string;
  endedAt?: string;
  status: 'active' | 'ended' | 'unknown';
}

interface LoginHistoryItem {
  id: string;
  uid: string;
  emailMasked: string;
  sessionId: string;
  eventType: string;
  provider: string;
  timestamp: string;
  status: string;
  deviceCategory: string;
  browserCategory: string;
}

interface ActivityWithMeta extends ActivityLogEntry {
  verifiedByServer?: boolean;
  deviceCategory?: string;
  browserCategory?: string;
}

interface UserProfileDetail {
  uid: string;
  totalActions: number;
  activeDays: number;
  activeSessions: number;
  lastLoginAt: string | null;
  modulesOpened: Array<{ module: string; count: number }>;
  devices: string[];
  counts: { notesCreated: number; todosCreated: number; reportsExported: number; aiUsed: number };
  dailySeries: Array<{ date: string; count: number }>;
  recentLogins: LoginHistoryItem[];
  recentEvents: ActivityWithMeta[];
}

interface TrackingSettingsData {
  enabled: boolean;
  retentionDays: number;
  trackModuleOpens: boolean;
  trackExports: boolean;
  privacyNoticeVersion: string;
}

const SUB_TABS: Array<{ id: UACSubTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Tổng quan người dùng', icon: BarChart3 },
  { id: 'accounts', label: 'Tất cả tài khoản', icon: Users },
  { id: 'online', label: 'Đang Online', icon: Radio },
  { id: 'offline', label: 'Đang Offline', icon: Radio },
  { id: 'logins', label: 'Lịch sử đăng nhập', icon: LogIn },
  { id: 'activities', label: 'Hoạt động người dùng', icon: Activity },
  { id: 'features', label: 'Thống kê chức năng', icon: BarChart3 },
  { id: 'profile', label: 'Chi tiết tài khoản', icon: UserCheck },
  { id: 'reports', label: 'Báo cáo người dùng', icon: FileText },
  { id: 'settings', label: 'Cài đặt theo dõi', icon: Settings },
  { id: 'admin_logs', label: 'Nhật ký quản trị', icon: FileSearch },
];

export const UserActivityCenter: React.FC<{
  users: UserAccountRecord[];
  auditLogs: SecurityAuditEntry[];
  authListError: string | null;
  pushToast: (type: 'success' | 'error' | 'info', text: string) => void;
  activeView?: UACSubTab;
  onChangeView?: (tab: UACSubTab) => void;
  hideSubTabs?: boolean;
}> = ({
  users,
  auditLogs,
  authListError,
  pushToast,
  activeView,
  onChangeView,
  hideSubTabs = false,
}) => {
  const { getIdToken } = useAuth();
  const [internalSubTab, setInternalSubTab] = useState<UACSubTab>(activeView ?? 'overview');
  const subTab = activeView ?? internalSubTab;
  const setSubTab = (tab: UACSubTab) => {
    setInternalSubTab(tab);
    onChangeView?.(tab);
  };
  const [rangeDays, setRangeDays] = useState(30);
  const [loading, setLoading] = useState(true);
  const [analyticsData, setAnalyticsData] = useState<AnalyticsPayload | null>(null);
  const [accountSummaries, setAccountSummaries] = useState<Record<string, AccountSummaryMeta>>({});
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [logins, setLogins] = useState<LoginHistoryItem[]>([]);
  const [loginPage, setLoginPage] = useState(1);
  const [loginTotalPages, setLoginTotalPages] = useState(1);
  const [loginSearch, setLoginSearch] = useState('');
  const [activities, setActivities] = useState<ActivityWithMeta[]>([]);
  const [actFilter, setActFilter] = useState('');

  // Accounts list search/filter/sort/pagination
  const [accSearch, setAccSearch] = useState('');
  const [accRoleFilter, setAccRoleFilter] = useState<'all' | 'super_admin' | 'admin' | 'moderator' | 'user'>('all');
  const [userSegment, setUserSegment] = useState<
    'all' | 'logged_in' | 'never_logged_in' | 'app_user' | 'online' | 'offline' | 'new'
  >('all');
  const [accSort, setAccSort] = useState<'name' | 'limit' | 'lastLogin'>('name');
  const [accPage, setAccPage] = useState(1);
  const ACC_PAGE_SIZE = 10;

  // Selected user detail profile
  const [selectedUser, setSelectedUser] = useState<UserAccountRecord | null>(null);
  const [profileDetail, setProfileDetail] = useState<UserProfileDetail | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);

  // Tracking settings form
  const [settingsForm, setSettingsForm] = useState<TrackingSettingsData>({
    enabled: true,
    retentionDays: 90,
    trackModuleOpens: true,
    trackExports: true,
    privacyNoticeVersion: '1.0',
  });
  const [savingSettings, setSavingSettings] = useState(false);

  const loadCenterData = useCallback(async () => {
    setLoading(true);
    try {
      const token = await getIdToken();
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
      const [anResp, sumResp, sessResp, lgResp, acResp] = await Promise.all([
        fetch(`/api/admin/activity-center/analytics?days=${rangeDays}`, { headers }),
        fetch('/api/admin/activity-center/account-summaries', { headers }),
        fetch('/api/admin/activity-center/sessions?page=1&limit=50', { headers }),
        fetch(
          `/api/admin/activity-center/logins?page=${loginPage}&limit=20&q=${encodeURIComponent(loginSearch)}`,
          { headers },
        ),
        fetch('/api/admin/activity-logs?limit=150', { headers }),
      ]);
      if (anResp.ok) {
        const body = (await anResp.json()) as AnalyticsPayload;
        setAnalyticsData(body);
        if (body.trackingSettings) setSettingsForm(body.trackingSettings);
      }
      if (sumResp.ok) {
        const body = (await sumResp.json()) as { summaries?: Record<string, AccountSummaryMeta> };
        setAccountSummaries(body.summaries || {});
      }
      if (sessResp.ok) {
        const body = (await sessResp.json()) as { items?: SessionItem[] };
        setSessions(Array.isArray(body.items) ? body.items : []);
      }
      if (lgResp.ok) {
        const body = (await lgResp.json()) as {
          items?: LoginHistoryItem[];
          totalPages?: number;
        };
        setLogins(Array.isArray(body.items) ? body.items : []);
        setLoginTotalPages(body.totalPages || 1);
      }
      if (acResp.ok) {
        const body = (await acResp.json()) as { logs?: ActivityWithMeta[] };
        setActivities(Array.isArray(body.logs) ? body.logs : []);
      }
    } catch {
      pushToast('error', 'Không thể tải dữ liệu User & Activity Center.');
    } finally {
      setLoading(false);
    }
  }, [getIdToken, loginPage, loginSearch, pushToast, rangeDays]);

  useEffect(() => {
    void loadCenterData();
  }, [loadCenterData]);

  const openUserProfile = async (target: UserAccountRecord) => {
    setSelectedUser(target);
    setSubTab('profile');
    setProfileLoading(true);
    try {
      const token = await getIdToken();
      const resp = await fetch(`/api/admin/activity-center/user-profile/${target.uid}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (resp.ok) {
        const body = (await resp.json()) as { profile?: UserProfileDetail };
        setProfileDetail(body.profile || null);
      }
    } finally {
      setProfileLoading(false);
    }
  };

  const handleSaveTracking = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const token = await getIdToken();
      const resp = await fetch('/api/admin/activity-center/tracking-settings', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(settingsForm),
      });
      if (resp.ok) {
        pushToast('success', 'Đã lưu cài đặt theo dõi và thời gian lưu trữ.');
        await loadCenterData();
      } else {
        pushToast('error', 'Không thể lưu cài đặt theo dõi.');
      }
    } finally {
      setSavingSettings(false);
    }
  };

  const handleExport = async (format: 'csv' | 'xlsx' | 'pdf') => {
    const token = await getIdToken();
    const resp = await fetch(`/api/admin/activity-center/export?format=${format}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!resp.ok) {
      pushToast('error', `Không thể xuất báo cáo ${format.toUpperCase()}.`);
      return;
    }
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Bao-cao-Nguoi-dung-LifeMaster.${format}`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast('success', `Đã xuất báo cáo ${format.toUpperCase()} (email đã ẩn).`);
  };

  const handleExportAccounts = async (format: 'csv' | 'xlsx' | 'pdf') => {
    const token = await getIdToken();
    const rows = filteredAccounts.map((u) => ({
      uid: u.uid,
      email: u.email,
      displayName: u.displayName,
      role: u.role,
      provider: accountSummaries[u.uid]?.provider || 'google.com',
      lastLoginAt: accountSummaries[u.uid]?.lastLoginAt || '—',
      dailyAiLimit: u.dailyAiLimit,
    }));
    const resp = await fetch('/api/admin/activity-center/accounts-export', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ format, accounts: rows }),
    });
    if (!resp.ok) {
      pushToast('error', `Không thể xuất danh sách tài khoản ${format.toUpperCase()}.`);
      return;
    }
    const blob = await resp.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Danh-sach-Tai-khoan-LifeMaster.${format}`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast('success', `Đã xuất danh sách tài khoản (${format.toUpperCase()}, email đã ẩn).`);
  };

  const filteredAccounts = useMemo(() => {
    const q = accSearch.trim().toLowerCase();
    const rtdbOn = Boolean(analyticsData?.presence?.rtdbConfigured);
    const sevenDaysAgo = Date.now() - 7 * 86_400_000;
    const list = users.filter((u) => {
      if (accRoleFilter !== 'all' && u.role !== accRoleFilter) return false;
      const sum = accountSummaries[u.uid];
      const hasLogin = Boolean(sum?.lastLoginAt);
      const hasAppActivity = Boolean(sum && sum.totalEvents > 0);
      const isOnline = rtdbOn && Boolean(sum && sum.activeSessions > 0);
      const isOffline = rtdbOn && !isOnline;
      const createdMs = u.createdAt ? Date.parse(u.createdAt) : NaN;
      const isNew = !Number.isNaN(createdMs) && createdMs >= sevenDaysAgo;

      if (userSegment === 'logged_in' && !hasLogin) return false;
      if (userSegment === 'never_logged_in' && hasLogin) return false;
      if (userSegment === 'app_user' && !hasAppActivity) return false;
      if (userSegment === 'online' && !isOnline) return false;
      if (userSegment === 'offline' && !isOffline) return false;
      if (userSegment === 'new' && !isNew) return false;

      if (
        q &&
        !u.email.toLowerCase().includes(q) &&
        !u.displayName.toLowerCase().includes(q) &&
        !u.uid.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
    return [...list].sort((a, b) => {
      if (accSort === 'limit') return b.dailyAiLimit - a.dailyAiLimit;
      if (accSort === 'lastLogin') {
        const ta = accountSummaries[a.uid]?.lastLoginAt || '';
        const tb = accountSummaries[b.uid]?.lastLoginAt || '';
        return tb.localeCompare(ta);
      }
      return a.displayName.localeCompare(b.displayName);
    });
  }, [accRoleFilter, accSearch, accSort, accountSummaries, analyticsData?.presence?.rtdbConfigured, userSegment, users]);

  const accTotalPages = Math.max(1, Math.ceil(filteredAccounts.length / ACC_PAGE_SIZE));
  const pagedAccounts = filteredAccounts.slice((accPage - 1) * ACC_PAGE_SIZE, accPage * ACC_PAGE_SIZE);

  const filteredActivities = useMemo(() => {
    const q = actFilter.trim().toLowerCase();
    return activities.filter(
      (a) =>
        !q ||
        a.eventType.toLowerCase().includes(q) ||
        a.moduleName.toLowerCase().includes(q) ||
        a.uid.toLowerCase().includes(q) ||
        a.emailMasked.toLowerCase().includes(q),
    );
  }, [actFilter, activities]);

  const stats = analyticsData?.analytics;
  const presence = analyticsData?.presence;
  const topModule = stats?.featureUsage?.[0];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            User &amp; Activity Center · Lifemaster Ultra 4.0
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Thống kê người dùng thật theo UID phân biệt · Không giả lập lịch sử trước thời điểm triển khai.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            aria-label="Khoảng thời gian thống kê"
            value={rangeDays}
            onChange={(e) => setRangeDays(Number(e.target.value))}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
          >
            <option value={7}>7 ngày</option>
            <option value={30}>30 ngày</option>
            <option value={90}>90 ngày</option>
          </select>
          <button
            type="button"
            onClick={() => void loadCenterData()}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Tải lại
          </button>
        </div>
      </div>

      {/* Optional Sub-Tabs (hidden when driven directly by Founder Control Center top tabs) */}
      {!hideSubTabs && (
        <div
          role="tablist"
          aria-label="Các mục User & Activity Center"
          className="flex gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-slate-50 p-1 dark:border-slate-800 dark:bg-slate-950/60"
        >
          {SUB_TABS.map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSubTab(t.id)}
                className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-slate-900 text-white dark:bg-teal-700'
                    : 'text-slate-600 hover:bg-white dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                {t.label}
              </button>
            );
          })}
        </div>
      )}

      {/* 1. Overview */}
      {subTab === 'overview' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <MetricCard label="Tổng tài khoản (Firestore)" value={String(users.length)} sub="Chưa gồm Auth listUsers" />
            <MetricCard label="DAU (Hôm nay)" value={String(stats?.dau ?? 0)} sub="Distinct UID" />
            <MetricCard label="WAU (7 ngày)" value={String(stats?.wau ?? 0)} sub="Distinct UID" />
            <MetricCard label="MAU (30 ngày)" value={String(stats?.mau ?? 0)} sub="Distinct UID" />
            <MetricCard label="Đăng ký mới" value={String(stats?.newRegistrations ?? 0)} sub={`Trong ${rangeDays} ngày`} />
            <MetricCard label="Phiên đăng nhập" value={String(stats?.loginSessions ?? 0)} sub="Tách biệt số UID" />
            <MetricCard
              label="Online (RTDB)"
              value={presence?.rtdbConfigured && presence.onlineCount !== null ? String(presence.onlineCount) : 'Unknown'}
              sub={presence?.rtdbConfigured ? 'Theo Realtime DB' : 'Chưa bật Realtime DB'}
            />
            <MetricCard label="Quay lại (≥2 ngày)" value={String(stats?.returningUsers ?? 0)} sub={`Trong ${rangeDays} ngày`} />
            <MetricCard label="Lượt dùng LUMI AI" value={String(stats?.aiUsageCount ?? 0)} sub="Sự kiện ghi nhận thật" />
            <MetricCard
              label="Phân hệ phổ biến"
              value={topModule ? topModule.feature : 'Chưa có'}
              sub={topModule ? `${topModule.count} lượt mở/thao tác` : 'Chưa có dữ liệu'}
            />
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
              Biểu đồ DAU, phiên đăng nhập và sự kiện theo ngày
            </h3>
            {stats && stats.dailySeries.length > 0 ? (
              <div className="mt-3 h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={stats.dailySeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                    <Tooltip />
                    <Line type="monotone" dataKey="dau" name="DAU (UID)" stroke="#0f766e" strokeWidth={2} />
                    <Line type="monotone" dataKey="sessions" name="Phiên" stroke="#2563eb" strokeWidth={2} />
                    <Line type="monotone" dataKey="events" name="Sự kiện" stroke="#334155" strokeWidth={2} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="py-10 text-center text-xs text-slate-500">
                Chưa có sự kiện hoạt động thực tế nào được ghi nhận kể từ khi triển khai.
              </p>
            )}
          </div>
        </div>
      )}

      {/* 2. All Accounts — USER MANAGEMENT (/admin/users) */}
      {subTab === 'accounts' && (
        <div className="space-y-3" data-testid="user-management-page">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold uppercase tracking-wide text-slate-900 dark:text-white">
                USER MANAGEMENT · /admin/users
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Phân biệt rõ tài khoản đã đăng ký, đã đăng nhập, đã dùng ứng dụng và trạng thái Online/Offline.
                Lưu ý: Lịch sử đăng nhập chỉ ghi nhận từ thời điểm triển khai — không giả lập dữ liệu cũ.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['all', 'Tất cả tài khoản'],
                ['logged_in', 'Đã đăng nhập'],
                ['never_logged_in', 'Chưa từng đăng nhập'],
                ['app_user', 'Đã sử dụng app'],
                ['online', 'Đang Online'],
                ['offline', 'Đang Offline'],
                ['new', 'Mới đăng ký (7 ngày)'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setUserSegment(key);
                  setAccPage(1);
                }}
                className={`shrink-0 whitespace-nowrap rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  userSegment === key
                    ? 'border-teal-700 bg-teal-700 text-white'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-start gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
            <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-700 dark:text-teal-400" />
            <span>
              <strong>Quyền riêng tư (lưu trữ 90 ngày):</strong> Chỉ ghi nhận metadata bảo mật &amp; thống kê sử dụng
              (UID, loại sự kiện, phân hệ, thời gian). Không thu thập mật khẩu, token, API Key hay nội dung riêng tư.
            </span>
          </div>

          {authListError && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{authListError}</span>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex min-w-[220px] flex-1 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 dark:border-slate-800 dark:bg-slate-900">
              <Search className="h-3.5 w-3.5 text-slate-400" />
              <input
                aria-label="Tìm kiếm tài khoản"
                value={accSearch}
                onChange={(e) => {
                  setAccSearch(e.target.value);
                  setAccPage(1);
                }}
                placeholder="Tìm theo email, tên hiển thị hoặc UID..."
                className="w-full bg-transparent text-xs outline-none"
              />
            </div>
            <select
              aria-label="Lọc theo vai trò"
              value={accRoleFilter}
              onChange={(e) => {
                setAccRoleFilter(e.target.value as 'all' | 'super_admin' | 'admin' | 'moderator' | 'user');
                setAccPage(1);
              }}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-800 dark:bg-slate-900"
            >
              <option value="all">Tất cả vai trò</option>
              <option value="super_admin">Super Admin</option>
              <option value="admin">Admin</option>
              <option value="user">User</option>
            </select>
            <select
              aria-label="Sắp xếp tài khoản"
              value={accSort}
              onChange={(e) => setAccSort(e.target.value as 'name' | 'limit' | 'lastLogin')}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-800 dark:bg-slate-900"
            >
              <option value="name">Sắp xếp theo tên</option>
              <option value="lastLogin">Đăng nhập gần nhất</option>
              <option value="limit">Hạn mức AI</option>
            </select>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleExportAccounts('xlsx')}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800"
              >
                <Download className="h-3.5 w-3.5" />
                Xuất Excel
              </button>
              <button
                type="button"
                onClick={() => void handleExportAccounts('pdf')}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <Download className="h-3.5 w-3.5" />
                Xuất PDF
              </button>
              <button
                type="button"
                onClick={() => void handleExportAccounts('csv')}
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <Download className="h-3.5 w-3.5" />
                CSV
              </button>
            </div>
          </div>
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950/60">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">STT</th>
                    <th className="px-3 py-2.5 font-semibold">Tên người dùng</th>
                    <th className="px-3 py-2.5 font-semibold">Email</th>
                    <th className="px-3 py-2.5 font-semibold">UID</th>
                    <th className="px-3 py-2.5 font-semibold">Ngày đăng ký</th>
                    <th className="px-3 py-2.5 font-semibold">Lần đăng nhập gần nhất</th>
                    <th className="px-3 py-2.5 font-semibold">Phương thức đăng nhập</th>
                    <th className="px-3 py-2.5 font-semibold">Trạng thái Online/Offline</th>
                    <th className="px-3 py-2.5 font-semibold">Hoạt động gần nhất</th>
                    <th className="px-3 py-2.5 font-semibold">Chi tiết</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {pagedAccounts.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="px-4 py-6 text-center text-slate-500">
                        Chưa có tài khoản phù hợp bộ lọc.
                      </td>
                    </tr>
                  ) : (
                    pagedAccounts.map((u, idx) => {
                      const summary = accountSummaries[u.uid];
                      const initial = (u.displayName || u.email || 'U').slice(0, 1).toUpperCase();
                      const presenceLabel = !presence?.rtdbConfigured
                        ? 'UNKNOWN'
                        : summary && summary.activeSessions > 0
                          ? 'ONLINE'
                          : 'OFFLINE';
                      const stt = (accPage - 1) * ACC_PAGE_SIZE + idx + 1;
                      const lastActivityText = summary?.lastActiveAt
                        ? `${summary.recentModule || 'Hoạt động'} · ${formatVNTime(summary.lastActiveAt)}`
                        : 'Chưa ghi nhận';
                      return (
                        <tr key={u.uid} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="px-3 py-2.5 font-mono text-[11px] tabular-nums text-slate-500">
                            {stt}
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-2.5">
                              {u.avatarUrl ? (
                                <img
                                  src={u.avatarUrl}
                                  alt={u.displayName}
                                  referrerPolicy="no-referrer"
                                  className="h-7 w-7 shrink-0 rounded-full object-cover"
                                />
                              ) : (
                                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-200 text-[11px] font-semibold text-slate-700 dark:bg-slate-700 dark:text-slate-100">
                                  {initial}
                                </span>
                              )}
                              <div>
                                <p className="font-semibold text-slate-900 dark:text-white">{u.displayName}</p>
                                <p className="font-mono text-[10px] text-slate-400">{u.role}</p>
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-2.5 font-mono text-[11px]">{u.email}</td>
                          <td className="px-3 py-2.5 font-mono text-[10px] text-slate-500">{u.uid}</td>
                          <td className="px-3 py-2.5 font-mono text-[11px] tabular-nums text-slate-500">
                            {u.createdAt ? formatVNTime(u.createdAt) : 'Chưa ghi nhận'}
                          </td>
                          <td className="px-3 py-2.5 font-mono text-[11px] tabular-nums text-slate-500">
                            {summary?.lastLoginAt ? formatVNTime(summary.lastLoginAt) : 'Chưa ghi nhận'}
                          </td>
                          <td className="px-3 py-2.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                            {summary?.provider || 'google.com'}
                          </td>
                          <td className="px-3 py-2.5 font-mono text-[11px]">
                            <span
                              className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                presenceLabel === 'ONLINE'
                                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                  : presenceLabel === 'OFFLINE'
                                    ? 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                                    : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                              }`}
                            >
                              {presenceLabel}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-[11px] text-slate-600 dark:text-slate-300">
                            {lastActivityText}
                          </td>
                          <td className="px-3 py-2.5">
                            <button
                              type="button"
                              onClick={() => void openUserProfile(u)}
                              className="shrink-0 whitespace-nowrap rounded border border-teal-300 px-2.5 py-1 text-[11px] font-medium text-teal-800 hover:bg-teal-50 dark:border-teal-800 dark:text-teal-300 dark:hover:bg-teal-950/40"
                            >
                              Xem chi tiết
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between border-t border-slate-200 px-4 py-2 text-[11px] text-slate-500 dark:border-slate-800">
              <span className="tabular-nums">
                Trang {accPage}/{accTotalPages} · {filteredAccounts.length} hồ sơ Firestore
              </span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  disabled={accPage <= 1}
                  onClick={() => setAccPage((p) => p - 1)}
                  className="rounded border px-2 py-0.5 disabled:opacity-40"
                >
                  Trước
                </button>
                <button
                  type="button"
                  disabled={accPage >= accTotalPages}
                  onClick={() => setAccPage((p) => p + 1)}
                  className="rounded border px-2 py-0.5 disabled:opacity-40"
                >
                  Sau
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 3. Real-Time Online Presence */}
      {subTab === 'online' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <MetricCard
              label="Online (RTDB)"
              value={presence?.rtdbConfigured && presence.onlineCount !== null ? String(presence.onlineCount) : 'Unknown'}
              sub="Kết nối hoạt động"
            />
            <MetricCard
              label="Inactive (RTDB)"
              value={presence?.rtdbConfigured && presence.inactiveCount !== null ? String(presence.inactiveCount) : 'Unknown'}
              sub="Không tương tác >5 phút"
            />
            <MetricCard
              label="Offline (RTDB)"
              value={presence?.rtdbConfigured && presence.offlineCount !== null ? String(presence.offlineCount) : 'Unknown'}
              sub="Đã đóng toàn bộ phiên"
            />
            <MetricCard
              label="Phiên đang mở (Server)"
              value={String(presence?.activeSessionCount ?? sessions.filter((s) => s.status === 'active').length)}
              sub="Không thay thế RTDB Presence"
            />
          </div>

          <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
            <div className="flex items-start gap-3">
              <Radio className="mt-0.5 h-5 w-5 shrink-0" />
              <div className="space-y-2">
                <p className="text-sm font-bold">
                  Trạng thái Presence: {presence?.rtdbConfigured ? 'LIVE (RTDB đã bật)' : 'UNKNOWN (Realtime Database chưa kích hoạt)'}
                </p>
                {!presence?.rtdbConfigured ? (
                  <>
                    <p>
                      Mã nguồn theo dõi đa thiết bị (<code className="font-mono">.info/connected</code>,{' '}
                      <code className="font-mono">onDisconnect()</code>, heartbeat 60 giây và server timestamp)
                      đã sẵn sàng và tự kích hoạt khi cấu hình có <code className="font-mono">databaseURL</code>.
                      Hiện tại hệ thống <strong>không hiển thị số người đang online giả</strong>.
                    </p>
                    <ol className="list-decimal space-y-1 pl-4">
                      <li>Bật Firebase Realtime Database trên Firebase Console của dự án hiện tại.</li>
                      <li>Thêm <code className="font-mono">databaseURL</code> vào cấu hình Firebase.</li>
                      <li>Thiết lập quy tắc bảo mật RTDB để mỗi UID chỉ ghi nhánh <code className="font-mono">status/{'{uid}'}/connections/{'{sessionId}'}</code> của chính mình.</li>
                    </ol>
                  </>
                ) : (
                  <p>
                    Đang đọc kết nối đa thiết bị trực tiếp từ Realtime Database. Một tài khoản chỉ chuyển sang
                    Offline khi toàn bộ thiết bị hợp lệ đều ngắt kết nối hoặc hết hạn heartbeat.
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="border-b border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-900 dark:border-slate-800 dark:text-white">
              Phiên đăng nhập đa thiết bị đã ghi nhận trên máy chủ
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950/60">
                  <tr>
                    <th className="px-4 py-2 font-semibold">Session ID</th>
                    <th className="px-4 py-2 font-semibold">Email (ẩn)</th>
                    <th className="px-4 py-2 font-semibold">Thiết bị / Trình duyệt</th>
                    <th className="px-4 py-2 font-semibold">Bắt đầu</th>
                    <th className="px-4 py-2 font-semibold">Hoạt động cuối</th>
                    <th className="px-4 py-2 font-semibold">Trạng thái phiên</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {sessions.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                        Chưa có phiên đăng nhập nào được ghi nhận.
                      </td>
                    </tr>
                  ) : (
                    sessions.slice(0, 30).map((s) => (
                      <tr key={s.sessionId}>
                        <td className="px-4 py-2 font-mono text-[10px]">{s.sessionId}</td>
                        <td className="px-4 py-2 font-mono text-[11px]">{s.emailMasked}</td>
                        <td className="px-4 py-2">{s.deviceCategory} / {s.browserCategory}</td>
                        <td className="px-4 py-2 font-mono text-[11px] tabular-nums">{formatVNTime(s.startedAt)}</td>
                        <td className="px-4 py-2 font-mono text-[11px] tabular-nums">{formatVNTime(s.lastSeenAt)}</td>
                        <td className="px-4 py-2 font-mono text-[11px]">{s.status}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 3b. Offline Presence Tab */}
      {subTab === 'offline' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
            <div className="flex items-start gap-3">
              <Radio className="mt-0.5 h-5 w-5 shrink-0" />
              <div className="space-y-1.5">
                <p className="text-sm font-bold">
                  Trạng thái Offline:{' '}
                  {presence?.rtdbConfigured
                    ? 'Đang đọc trực tiếp từ Firebase Realtime Database'
                    : 'UNKNOWN — Realtime Database Presence chưa được kích hoạt'}
                </p>
                {!presence?.rtdbConfigured ? (
                  <p>
                    Hệ thống <strong>không suy đoán người dùng Offline</strong> chỉ từ thời điểm đăng nhập
                    cuối cùng để tránh sai lệch khi người dùng mở nhiều thiết bị. Sau khi bật Firebase
                    Realtime Database và thêm <code className="font-mono">databaseURL</code>, chỉ tài khoản
                    đã ngắt toàn bộ phiên hợp lệ mới hiển thị tại đây.
                  </p>
                ) : (
                  <p>
                    Hiển thị các tài khoản không còn phiên kết nối hợp lệ trên Realtime Database (toàn bộ
                    heartbeat đã hết hạn hoặc gọi <code className="font-mono">onDisconnect()</code>).
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="border-b border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-900 dark:border-slate-800 dark:text-white">
              Phiên đã kết thúc trên máy chủ
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950/60">
                  <tr>
                    <th className="px-4 py-2 font-semibold">Session ID</th>
                    <th className="px-4 py-2 font-semibold">Email (ẩn)</th>
                    <th className="px-4 py-2 font-semibold">Thiết bị / Trình duyệt</th>
                    <th className="px-4 py-2 font-semibold">Hoạt động cuối</th>
                    <th className="px-4 py-2 font-semibold">Kết thúc lúc</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {sessions.filter((s) => s.status === 'ended').length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                        Chưa có phiên nào kết thúc được ghi nhận.
                      </td>
                    </tr>
                  ) : (
                    sessions
                      .filter((s) => s.status === 'ended')
                      .slice(0, 30)
                      .map((s) => (
                        <tr key={s.sessionId}>
                          <td className="px-4 py-2 font-mono text-[10px]">{s.sessionId}</td>
                          <td className="px-4 py-2 font-mono text-[11px]">{s.emailMasked}</td>
                          <td className="px-4 py-2">{s.deviceCategory} / {s.browserCategory}</td>
                          <td className="px-4 py-2 font-mono text-[11px] tabular-nums">{formatVNTime(s.lastSeenAt)}</td>
                          <td className="px-4 py-2 font-mono text-[11px] tabular-nums">{s.endedAt ? formatVNTime(s.endedAt) : '—'}</td>
                        </tr>
                      ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 4. Login History */}
      {subTab === 'logins' && (
        <div className="space-y-3">
          <input
            aria-label="Tìm kiếm lịch sử đăng nhập"
            value={loginSearch}
            onChange={(e) => {
              setLoginSearch(e.target.value);
              setLoginPage(1);
            }}
            placeholder="Tìm theo email (ẩn), UID hoặc Session ID..."
            className="w-full max-w-sm rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-800 dark:bg-slate-900"
          />
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950/60">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Thời gian</th>
                    <th className="px-4 py-2.5 font-semibold">Sự kiện</th>
                    <th className="px-4 py-2.5 font-semibold">Email (ẩn)</th>
                    <th className="px-4 py-2.5 font-semibold">Provider</th>
                    <th className="px-4 py-2.5 font-semibold">Thiết bị / Trình duyệt</th>
                    <th className="px-4 py-2.5 font-semibold">Session ID</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {logins.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                        Chưa có lịch sử đăng nhập kể từ thời điểm triển khai (không giả lập dữ liệu cũ).
                      </td>
                    </tr>
                  ) : (
                    logins.map((l) => (
                      <tr key={l.id}>
                        <td className="px-4 py-2.5 font-mono text-[11px] tabular-nums">{formatVNTime(l.timestamp)}</td>
                        <td className="px-4 py-2.5 font-mono text-[11px]">{l.eventType}</td>
                        <td className="px-4 py-2.5 font-mono text-[11px]">{l.emailMasked}</td>
                        <td className="px-4 py-2.5">{l.provider}</td>
                        <td className="px-4 py-2.5">{l.deviceCategory} / {l.browserCategory}</td>
                        <td className="px-4 py-2.5 font-mono text-[10px] text-slate-400">{l.sessionId}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between border-t border-slate-200 px-4 py-2 text-[11px] text-slate-500 dark:border-slate-800">
              <span className="tabular-nums">Trang {loginPage}/{loginTotalPages}</span>
              <div className="flex gap-1.5">
                <button type="button" disabled={loginPage <= 1} onClick={() => setLoginPage((p) => p - 1)} className="rounded border px-2 py-0.5 disabled:opacity-40">Trước</button>
                <button type="button" disabled={loginPage >= loginTotalPages} onClick={() => setLoginPage((p) => p + 1)} className="rounded border px-2 py-0.5 disabled:opacity-40">Sau</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 5. Activities */}
      {subTab === 'activities' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <MetricCard
              label="Lượt dùng LUMI AI"
              value={String(stats?.aiUsageCount ?? 0)}
              sub={`Trong ${rangeDays} ngày`}
            />
            <MetricCard
              label="Ghi chú đã tạo"
              value={String(stats?.notesCreated ?? 0)}
              sub={`Trong ${rangeDays} ngày`}
            />
            <MetricCard
              label="Công việc đã tạo"
              value={String(stats?.todosCreated ?? 0)}
              sub={`Trong ${rangeDays} ngày`}
            />
            <MetricCard
              label="Báo cáo đã xuất"
              value={String(stats?.reportsExported ?? 0)}
              sub={`Trong ${rangeDays} ngày`}
            />
          </div>
          <input
            aria-label="Lọc hoạt động người dùng"
            value={actFilter}
            onChange={(e) => setActFilter(e.target.value)}
            placeholder="Lọc theo sự kiện, phân hệ, UID hoặc email (ẩn)..."
            className="w-full max-w-sm rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-800 dark:bg-slate-900"
          />
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950/60">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Thời gian</th>
                    <th className="px-4 py-2.5 font-semibold">Sự kiện</th>
                    <th className="px-4 py-2.5 font-semibold">Phân hệ</th>
                    <th className="px-4 py-2.5 font-semibold">Email (ẩn)</th>
                    <th className="px-4 py-2.5 font-semibold">Xác thực</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filteredActivities.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                        Chưa có sự kiện hoạt động nào.
                      </td>
                    </tr>
                  ) : (
                    filteredActivities.slice(0, 80).map((a) => (
                      <tr key={a.id}>
                        <td className="px-4 py-2.5 font-mono text-[11px] tabular-nums">{formatVNTime(a.timestamp)}</td>
                        <td className="px-4 py-2.5 font-mono text-[11px]">{a.eventType}</td>
                        <td className="px-4 py-2.5">{a.moduleName}</td>
                        <td className="px-4 py-2.5 font-mono text-[11px]">{a.emailMasked}</td>
                        <td className="px-4 py-2.5 text-[11px] text-slate-500">
                          {a.verifiedByServer ? 'Máy chủ xác nhận' : 'Ứng dụng (đã xác thực UID)'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 6. Feature Usage */}
      {subTab === 'features' && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
            Phân bổ sử dụng phân hệ / chức năng thực tế
          </h3>
          {stats && stats.featureUsage.length > 0 ? (
            <div className="mt-3 h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stats.featureUsage}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="feature" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="count" name="Số lượt" fill="#0f766e" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="py-10 text-center text-xs text-slate-500">Chưa có dữ liệu sử dụng phân hệ.</p>
          )}
        </div>
      )}

      {/* 7. User Detail & Activity Profile */}
      {subTab === 'profile' && (
        <div className="space-y-4">
          {!selectedUser ? (
            <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-900">
              Chọn một người dùng ở tab <strong>Tất cả tài khoản</strong> để xem hồ sơ chi tiết (mọi lượt xem đều được ghi vào Nhật ký quản trị).
            </div>
          ) : profileLoading ? (
            <div className="p-6 text-center text-xs text-slate-500">Đang tải hồ sơ hoạt động...</div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <h3 className="text-base font-bold text-slate-900 dark:text-white">{selectedUser.displayName}</h3>
                <p className="mt-0.5 font-mono text-xs text-slate-500">
                  {selectedUser.email} · UID: {selectedUser.uid} · Vai trò: {selectedUser.role}
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  Đăng nhập cuối:{' '}
                  <span className="font-mono tabular-nums">
                    {profileDetail?.lastLoginAt ? formatVNTime(profileDetail.lastLoginAt) : 'Chưa ghi nhận'}
                  </span>{' '}
                  · Phiên đang hoạt động:{' '}
                  <span className="font-mono tabular-nums">{profileDetail?.activeSessions ?? 0}</span>
                </p>
                <p className="mt-1 text-[11px] text-slate-400">
                  Chỉ hiển thị metadata &amp; thống kê tổng hợp — không đọc nội dung ghi chú, tài chính, tài liệu hay hội thoại AI riêng tư.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <MetricCard label="Tổng thao tác" value={String(profileDetail?.totalActions ?? 0)} sub="Sự kiện ghi nhận" />
                <MetricCard label="Số ngày hoạt động" value={String(profileDetail?.activeDays ?? 0)} sub="Distinct day" />
                <MetricCard label="Ghi chú / Công việc" value={`${profileDetail?.counts.notesCreated ?? 0} / ${profileDetail?.counts.todosCreated ?? 0}`} sub="Số lượt tạo" />
                <MetricCard label="Báo cáo / LUMI AI" value={`${profileDetail?.counts.reportsExported ?? 0} / ${profileDetail?.counts.aiUsed ?? 0}`} sub="Xuất & sử dụng AI" />
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <h4 className="text-xs font-semibold text-slate-900 dark:text-white">
                  Biểu đồ hoạt động theo thời gian
                </h4>
                {profileDetail && profileDetail.dailySeries.length > 0 ? (
                  <div className="mt-3 h-48 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={profileDetail.dailySeries}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar dataKey="count" name="Hoạt động" fill="#0f766e" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <p className="py-6 text-center text-xs text-slate-500">Chưa có chuỗi hoạt động cho tài khoản này.</p>
                )}
              </div>

              {profileDetail && profileDetail.modulesOpened.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
                  <h4 className="font-semibold text-slate-900 dark:text-white">Các phân hệ đã sử dụng</h4>
                  <p className="mt-1.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                    {profileDetail.modulesOpened.map((m) => `${m.module} (${m.count})`).join(' · ')}
                  </p>
                </div>
              )}

              {profileDetail && profileDetail.devices.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
                  <h4 className="font-semibold text-slate-900 dark:text-white">Thiết bị (mức phân loại)</h4>
                  <p className="mt-1 text-slate-600 dark:text-slate-300">{profileDetail.devices.join(' · ')}</p>
                </div>
              )}

              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                <div className="border-b border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-900 dark:border-slate-800 dark:text-white">
                  Lịch sử đăng nhập gần đây của tài khoản
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950/60">
                      <tr>
                        <th className="px-4 py-2 font-semibold">Thời gian</th>
                        <th className="px-4 py-2 font-semibold">Sự kiện</th>
                        <th className="px-4 py-2 font-semibold">Thiết bị / Trình duyệt</th>
                        <th className="px-4 py-2 font-semibold">Session ID</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {!profileDetail || profileDetail.recentLogins.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="px-4 py-5 text-center text-slate-500">
                            Chưa có lượt đăng nhập được ghi nhận.
                          </td>
                        </tr>
                      ) : (
                        profileDetail.recentLogins.map((l) => (
                          <tr key={l.id}>
                            <td className="px-4 py-2 font-mono text-[11px] tabular-nums">{formatVNTime(l.timestamp)}</td>
                            <td className="px-4 py-2 font-mono text-[11px]">{l.eventType}</td>
                            <td className="px-4 py-2">{l.deviceCategory} / {l.browserCategory}</td>
                            <td className="px-4 py-2 font-mono text-[10px] text-slate-400">{l.sessionId}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 8. Reports / Export */}
      {subTab === 'reports' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Xuất báo cáo hoạt động người dùng (đã ẩn email)
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Tệp xuất do backend tạo trực tiếp từ số liệu thực tế, đã kiểm soát quyền Super Admin và ghi vào Nhật ký quản trị.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {(['csv', 'xlsx', 'pdf'] as const).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => void handleExport(fmt)}
                  className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
                >
                  <Download className="h-3.5 w-3.5" />
                  Báo cáo {fmt.toUpperCase()}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Xuất danh sách tài khoản hiện có (đã ẩn email)
            </h3>
            <div className="mt-3 flex flex-wrap gap-2">
              {(['csv', 'xlsx', 'pdf'] as const).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => void handleExportAccounts(fmt)}
                  className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                >
                  <Download className="h-3.5 w-3.5" />
                  Danh sách {fmt.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 9. Tracking Settings & Privacy Notice */}
      {subTab === 'settings' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <form
            onSubmit={(e) => void handleSaveTracking(e)}
            className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 text-xs dark:border-slate-800 dark:bg-slate-900"
          >
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Cấu hình thu thập &amp; thời hạn lưu giữ
            </h3>
            <label className="flex items-center gap-2 font-medium">
              <input
                type="checkbox"
                checked={settingsForm.enabled}
                onChange={(e) => setSettingsForm((s) => ({ ...s, enabled: e.target.checked }))}
              />
              Bật ghi nhận hoạt động ứng dụng (đăng nhập/đăng xuất luôn được lưu phục vụ bảo mật)
            </label>
            <label className="flex items-center gap-2 font-medium">
              <input
                type="checkbox"
                checked={settingsForm.trackModuleOpens}
                onChange={(e) => setSettingsForm((s) => ({ ...s, trackModuleOpens: e.target.checked }))}
              />
              Ghi nhận lượt mở phân hệ (Dashboard, Sinh hoạt, Chi tiêu, Học tập, Công việc...)
            </label>
            <label className="flex items-center gap-2 font-medium">
              <input
                type="checkbox"
                checked={settingsForm.trackExports}
                onChange={(e) => setSettingsForm((s) => ({ ...s, trackExports: e.target.checked }))}
              />
              Ghi nhận sự kiện xuất PDF/DOCX/XLSX (xác nhận tại backend)
            </label>
            <label className="block">
              <span className="font-semibold">Thời hạn lưu trữ Activity Logs (mặc định 90 ngày)</span>
              <input
                type="number"
                min={7}
                max={365}
                value={settingsForm.retentionDays}
                onChange={(e) =>
                  setSettingsForm((s) => ({ ...s, retentionDays: Number(e.target.value) || 90 }))
                }
                className="mt-1 block w-28 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono tabular-nums dark:border-slate-700 dark:bg-slate-950"
              />
            </label>
            <button
              type="submit"
              disabled={savingSettings}
              className="rounded-lg bg-teal-700 px-4 py-2 font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              {savingSettings ? 'Đang lưu...' : 'Lưu cài đặt theo dõi'}
            </button>
          </form>

          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 text-xs leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <Lock className="h-4 w-4 text-teal-700" /> Chính sách dữ liệu &amp; quyền riêng tư
            </div>
            <p>
              <strong>Dữ liệu được ghi nhận:</strong> Loại sự kiện, UID, email đã ẩn, Session ID, thời gian,
              loại thiết bị và trình duyệt ở mức phân loại thô.
            </p>
            <p>
              <strong>Không bao giờ thu thập:</strong> Mật khẩu gốc, token, API Key, nội dung ghi chú cá nhân,
              thông tin tài chính, tài liệu riêng tư hay toàn bộ hội thoại AI.
            </p>
            <p>
              <strong>Thời gian lưu giữ:</strong> Mặc định <strong>{settingsForm.retentionDays} ngày</strong>{' '}
              (tự động dọn bản ghi hết hạn). Mọi lượt Founder/Admin xem hồ sơ chi tiết hoặc xuất dữ liệu đều
              được ghi nhận trong tab <strong>Nhật ký quản trị</strong>.
            </p>
          </div>
        </div>
      )}

      {/* 10. Admin Audit Logs */}
      {subTab === 'admin_logs' && (
        <div className="space-y-3">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Nhật ký kiểm toán mọi lượt truy cập quản trị, xem hồ sơ hoạt động, thay đổi cấu hình và xuất báo cáo.
          </p>
          <AuditTable logs={auditLogs} />
        </div>
      )}
    </div>
  );
};

const MetricCard: React.FC<{ label: string; value: string; sub: string }> = ({ label, value, sub }) => (
  <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
    <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">{label}</p>
    <p className="mt-1 truncate font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-white">{value}</p>
    <p className="truncate text-[10px] text-slate-400">{sub}</p>
  </div>
);

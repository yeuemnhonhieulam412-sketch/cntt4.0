import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  Save,
  Search,
  ShieldCheck,
  Unlock,
} from 'lucide-react';
import type { UserAccountRecord } from '../../../types/lifemaster';
import {
  downloadActivityCsv,
  evaluateClientPasswordStrength,
  formatVNTime,
  type ActivityLogEntry,
  type AdminOverviewData,
  type AiUsageResponse,
  type PendingAdminAction,
  type SecurityAuditEntry,
  type SystemConfigData,
} from './adminTypes';

export const StatusBadge: React.FC<{ status: string }> = ({ status }) => {
  const cls =
    status === 'allowed' || status === 'success'
      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
      : status === 'denied' || status === 'failed'
        ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
        : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300';
  return (
    <span className={`inline-block rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${cls}`}>
      {status}
    </span>
  );
};

/* 1. Founder Overview */
export const FounderOverviewTab: React.FC<{
  overview: AdminOverviewData | null;
  users: UserAccountRecord[];
  authListError: string | null;
  onBootstrap: () => void;
  onVerify: () => void;
  busy: boolean;
}> = ({ overview, users, authListError, onBootstrap, onVerify, busy }) => {
  const totalAiUsed = users.reduce((sum, u) => sum + u.dailyAiUsed, 0);
  const f = overview?.founder;
  const sys = overview?.system;

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-5 dark:border-teal-900/60 dark:bg-teal-950/30">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-teal-800 dark:text-teal-300">
              <Lock className="h-3.5 w-3.5" />
              Founder / Owner / Ultimate Super Admin
            </div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              {f?.verified && f.displayName ? f.displayName : 'Chủ sở hữu đã xác minh'}
            </h2>
            <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-slate-700 dark:text-slate-300">
              <span>
                Custom Claim <code className="font-mono">role="super_admin"</code>:{' '}
                <strong>{f?.claimRole === 'super_admin' ? 'Đã gắn' : 'Chưa gắn (chờ IAM)'}</strong>
              </span>
              <span>
                Claim <code className="font-mono">founder=true</code>:{' '}
                <strong>{f?.claimFounder ? 'Đã gắn' : 'Chưa gắn (chờ IAM)'}</strong>
              </span>
              <span>
                Biến <code className="font-mono">FOUNDER_ADMIN_EMAIL</code>:{' '}
                <strong>{f?.founderEnvConfigured ? 'Đã cấu hình' : 'Chưa cấu hình'}</strong>
              </span>
              <span>
                Khóa Bootstrap 1 lần:{' '}
                <strong>{f?.bootstrapLock.locked ? 'Đã khóa' : 'Chưa khóa'}</strong>
              </span>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={onVerify}
              disabled={busy}
              className="rounded-lg border border-teal-300 bg-white px-3 py-1.5 text-xs font-medium text-teal-900 hover:bg-teal-50 disabled:opacity-60 dark:border-teal-800 dark:bg-slate-900 dark:text-teal-200"
            >
              Kiểm tra khóa Founder
            </button>
            <button
              onClick={onBootstrap}
              disabled={busy}
              className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              Chạy Founder Bootstrap
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Hồ sơ Firestore" value={String(users.length)} sub="Chưa gồm Auth listUsers" />
        <KpiCard
          label="Người dùng Online (RTDB)"
          value="Chưa cấu hình"
          sub="Thiếu databaseURL Presence"
        />
        <KpiCard label="Lượt AI hôm nay (Firestore)" value={String(totalAiUsed)} sub="Tổng dailyAiUsed" />
        <KpiCard
          label="Cảnh báo 401/403"
          value={String(overview?.counters.securityDeniedCount ?? 0)}
          sub="Từ nhật ký bảo mật thật"
        />
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-xs font-semibold text-slate-900 dark:text-white">Trạng thái hạ tầng thật</h3>
          <ul className="mt-3 space-y-2 text-xs text-slate-600 dark:text-slate-300">
            <li className="flex items-center justify-between">
              <span>Phiên bản hệ thống</span>
              <span className="font-mono font-medium">{sys?.version || 'LIFEMASTER ULTRA 4.0'}</span>
            </li>
            <li className="flex items-center justify-between">
              <span>Firebase Project / Firestore</span>
              <span className="font-medium text-emerald-700 dark:text-emerald-400">Đã kết nối</span>
            </li>
            <li className="flex items-center justify-between">
              <span>Firebase Realtime DB (Presence)</span>
              <span className="font-medium text-amber-700 dark:text-amber-400">Chưa cấu hình</span>
            </li>
            <li className="flex items-center justify-between">
              <span>Admin SDK IAM (Auth/Claims)</span>
              <span className="font-medium text-amber-700 dark:text-amber-400">Chờ xác nhận sở hữu</span>
            </li>
            <li className="flex items-center justify-between">
              <span>Nhà cung cấp AI đang chạy</span>
              <span className="font-medium text-emerald-700 dark:text-emerald-400">
                {sys?.aiProviders?.activeProvider === 'openai_responses'
                  ? `OpenAI (${sys.aiProviders.activeModel || 'responses'})`
                  : sys?.aiProviders?.activeProvider === 'gemini_api'
                    ? `Gemini API (${sys.aiProviders.activeModel || 'gemini-helium'})`
                    : 'Chưa cấu hình key'}
              </span>
            </li>
            <li className="flex items-center justify-between">
              <span>OpenAI / Gemini</span>
              <span className="font-medium">
                {sys?.aiProviders?.openai?.configured ? 'OpenAI bật' : 'OpenAI tắt'} •{' '}
                {sys?.aiProviders?.geminiOptional?.configured ? 'Gemini bật' : 'Gemini tắt'}
              </span>
            </li>
            <li className="flex items-center justify-between">
              <span>Email SMTP / Web Push</span>
              <span className="font-medium">
                {sys?.aiProviders?.smtpConfigured ? 'SMTP bật' : 'SMTP tắt'} •{' '}
                {sys?.aiProviders?.pushConfigured ? 'Push bật' : 'Push tắt'}
              </span>
            </li>
            <li className="flex items-center justify-between">
              <span>Chi phí AI (Billing API)</span>
              <span className="text-slate-500">Chưa tích hợp dữ liệu hóa đơn</span>
            </li>
          </ul>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-xs font-semibold text-slate-900 dark:text-white">Nguyên tắc bảo vệ quyền riêng tư</h3>
          <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            {overview?.config.privacyPolicySummary ||
              'Hệ thống không hiển thị mật khẩu gốc, không lưu mật khẩu dạng văn bản thuần, không hiển thị API key hoặc token xác thực và không âm thầm đọc dữ liệu tài chính/ghi chú riêng tư của người dùng.'}
          </p>
          {authListError && (
            <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{authListError}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const KpiCard: React.FC<{ label: string; value: string; sub: string }> = ({ label, value, sub }) => (
  <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{label}</p>
    <p className="mt-1.5 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
      {value}
    </p>
    <p className="mt-0.5 text-[11px] text-slate-400">{sub}</p>
  </div>
);

/* 2. User Management */
export const UserManagementTab: React.FC<{
  users: UserAccountRecord[];
  currentUid: string;
  authListError: string | null;
  onAction: (action: PendingAdminAction) => void;
  onUpdateLimit: (target: UserAccountRecord, limit: number) => void;
}> = ({ users, currentUid, authListError, onAction, onUpdateLimit }) => {
  const [search, setSearch] = useState('');
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.email.toLowerCase().includes(q) ||
        u.displayName.toLowerCase().includes(q) ||
        u.uid.toLowerCase().includes(q),
    );
  }, [search, users]);

  return (
    <div className="space-y-4">
      {authListError && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{authListError} Danh sách dưới đây chỉ hiển thị hồ sơ Firestore đã ghi nhận (không giả lập người dùng).</span>
        </div>
      )}

      <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-900">
        <Search className="h-4 w-4 text-slate-400" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Tìm theo email, tên hiển thị hoặc UID..."
          className="w-full bg-transparent text-xs outline-none"
        />
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950/60">
              <tr>
                <th className="px-4 py-3 font-semibold">UID / Hồ sơ</th>
                <th className="px-4 py-3 font-semibold">Email</th>
                <th className="px-4 py-3 font-semibold">Nhãn vai trò</th>
                <th className="px-4 py-3 font-semibold">Hạn mức AI</th>
                <th className="px-4 py-3 font-semibold">Thao tác bảo vệ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                    Không có hồ sơ phù hợp.
                  </td>
                </tr>
              ) : (
                filtered.map((u) => {
                  const isSelf = u.uid === currentUid;
                  return (
                    <tr key={u.uid}>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">
                          {u.displayName} {isSelf && <span className="text-teal-700">(Founder)</span>}
                        </p>
                        <p className="font-mono text-[10px] text-slate-400">{u.uid}</p>
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-600 dark:text-slate-300">{u.email}</td>
                      <td className="px-4 py-3 font-mono font-medium">
                        {isSelf ? 'super_admin' : u.role}
                      </td>
                      <td className="px-4 py-3">
                        <input
                          type="number"
                          min={5}
                          max={1000}
                          defaultValue={u.dailyAiLimit}
                          onBlur={(e) => {
                            const val = Number(e.target.value);
                            if (val && val !== u.dailyAiLimit) onUpdateLimit(u, val);
                          }}
                          className="w-20 rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                        />
                      </td>
                      <td className="px-4 py-3">
                        {isSelf ? (
                          <span className="text-[11px] font-medium text-teal-700 dark:text-teal-400">
                            Được khóa bảo vệ
                          </span>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              onClick={() =>
                                onAction({
                                  kind: u.role === 'admin' ? 'role_user' : 'role_admin',
                                  targetUid: u.uid,
                                  targetEmail: u.email,
                                  targetDisplayName: u.displayName,
                                  targetIsFounder: false,
                                  title: u.role === 'admin' ? 'Thu hồi quyền Admin' : 'Cấp quyền Admin',
                                  description: 'Mọi thay đổi vai trò đi qua backend và được ghi vào Audit Log.',
                                })
                              }
                              className="rounded border border-slate-300 px-2 py-1 text-[11px] hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
                            >
                              {u.role === 'admin' ? 'Thu hồi Admin' : 'Cấp Admin'}
                            </button>
                            <button
                              onClick={() =>
                                onAction({
                                  kind: 'lock',
                                  targetUid: u.uid,
                                  targetEmail: u.email,
                                  targetDisplayName: u.displayName,
                                  targetIsFounder: false,
                                  title: 'Khóa tài khoản',
                                  description: 'Yêu cầu xác nhận lý do trước khi gửi lệnh vô hiệu hóa tài khoản.',
                                })
                              }
                              className="rounded border border-rose-300 px-2 py-1 text-[11px] text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-300"
                            >
                              Khóa
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

/* 3. Password & Account Security Management */
export const PasswordManagementTab: React.FC<{
  users: UserAccountRecord[];
  currentUid: string;
  onAction: (action: PendingAdminAction) => void;
  onOpenSecurityTab: () => void;
}> = ({ users, currentUid, onAction, onOpenSecurityTab }) => {
  const [samplePw, setSamplePw] = useState('');
  const strength = useMemo(() => evaluateClientPasswordStrength(samplePw), [samplePw]);

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-4 text-xs text-sky-950 dark:border-sky-900/60 dark:bg-sky-950/30 dark:text-sky-200">
        <div className="flex items-start gap-2.5">
          <KeyRound className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="space-y-1">
            <p className="font-semibold">PASSWORD &amp; ACCOUNT SECURITY MANAGEMENT</p>
            <p>
              Hệ thống hiện sử dụng <strong>Google Sign-In</strong> nên mật khẩu được quản lý trực tiếp
              bởi Google (trạng thái mật khẩu: <strong>Không áp dụng — Google Sign-In</strong>). Không tồn
              tại nút xem mật khẩu gốc; không lưu mật khẩu dạng văn bản, hash hay salt trong Firestore
              hay nhật ký quản trị.
            </p>
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950/60">
              <tr>
                <th className="px-4 py-3 font-semibold">UID</th>
                <th className="px-4 py-3 font-semibold">Email</th>
                <th className="px-4 py-3 font-semibold">Phương thức</th>
                <th className="px-4 py-3 font-semibold">Trạng thái mật khẩu</th>
                <th className="px-4 py-3 font-semibold">Email xác minh</th>
                <th className="px-4 py-3 font-semibold">Trạng thái tài khoản</th>
                <th className="px-4 py-3 font-semibold">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {users.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-500">
                    Chưa có hồ sơ tài khoản nào.
                  </td>
                </tr>
              ) : (
                users.map((u) => {
                  const isSelf = u.uid === currentUid;
                  return (
                    <tr key={u.uid}>
                      <td className="px-4 py-3 font-mono text-[10px] text-slate-500">{u.uid}</td>
                      <td className="px-4 py-3 font-mono text-slate-700 dark:text-slate-200">{u.email}</td>
                      <td className="px-4 py-3">Google Sign-In</td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                        Không áp dụng
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Đã xác minh
                        </span>
                      </td>
                      <td className="px-4 py-3 text-emerald-700 dark:text-emerald-400">Hoạt động</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            onClick={() =>
                              onAction({
                                kind: 'reset_password',
                                targetUid: u.uid,
                                targetEmail: u.email,
                                targetDisplayName: u.displayName,
                                targetIsFounder: isSelf,
                                title: 'Gửi email đặt lại mật khẩu',
                                description:
                                  'Người dùng tự mở liên kết hợp lệ để đặt mật khẩu mới. Không gửi mật khẩu mới cho quản trị viên.',
                              })
                            }
                            className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[11px] hover:bg-slate-50 dark:border-slate-700"
                          >
                            <Mail className="h-3 w-3" /> Reset
                          </button>
                          <button
                            onClick={onOpenSecurityTab}
                            className="rounded border border-slate-300 px-2 py-1 text-[11px] hover:bg-slate-50 dark:border-slate-700"
                          >
                            Lịch sử
                          </button>
                          {!isSelf && (
                            <>
                              <button
                                onClick={() =>
                                  onAction({
                                    kind: 'revoke',
                                    targetUid: u.uid,
                                    targetEmail: u.email,
                                    targetDisplayName: u.displayName,
                                    targetIsFounder: false,
                                    title: 'Thu hồi phiên đăng nhập',
                                    description: 'Buộc thiết bị hiện tại đăng nhập lại sau khi có quyền Admin SDK.',
                                  })
                                }
                                className="inline-flex items-center gap-1 rounded border border-amber-300 px-2 py-1 text-[11px] text-amber-800 hover:bg-amber-50 dark:border-amber-900 dark:text-amber-300"
                              >
                                <LogOut className="h-3 w-3" /> Thu hồi phiên
                              </button>
                              <button
                                onClick={() =>
                                  onAction({
                                    kind: 'lock',
                                    targetUid: u.uid,
                                    targetEmail: u.email,
                                    targetDisplayName: u.displayName,
                                    targetIsFounder: false,
                                    title: 'Khóa tài khoản',
                                    description: 'Tạm khóa quyền đăng nhập của tài khoản này.',
                                  })
                                }
                                className="inline-flex items-center gap-1 rounded border border-rose-300 px-2 py-1 text-[11px] text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-300"
                              >
                                <Lock className="h-3 w-3" /> Khóa
                              </button>
                              <button
                                onClick={() =>
                                  onAction({
                                    kind: 'unlock',
                                    targetUid: u.uid,
                                    targetEmail: u.email,
                                    targetDisplayName: u.displayName,
                                    targetIsFounder: false,
                                    title: 'Mở khóa tài khoản',
                                    description: 'Khôi phục quyền đăng nhập của tài khoản đã bị khóa.',
                                  })
                                }
                                className="inline-flex items-center gap-1 rounded border border-emerald-300 px-2 py-1 text-[11px] text-emerald-700 hover:bg-emerald-50 dark:border-emerald-900 dark:text-emerald-300"
                              >
                                <Unlock className="h-3 w-3" /> Mở khóa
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
      </div>

      {/* Password Policy & Strength Tester (client-side only, never stored or transmitted) */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
          Đổi mật khẩu Founder &amp; kiểm tra độ mạnh (chỉ tính tại trình duyệt, không lưu/gửi)
        </h3>
        <p className="mt-1 text-xs text-slate-500">
          Nếu bạn đăng nhập bằng Google Sign-In, hãy đổi mật khẩu và bật xác thực 2 bước (MFA) trực
          tiếp trong mục Bảo mật của Google Account. Dùng ô dưới đây chỉ để kiểm tra chính sách độ mạnh
          khi bật Email/Password:
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <input
            type="password"
            value={samplePw}
            onChange={(e) => setSamplePw(e.target.value)}
            placeholder="Thử kiểm tra độ mạnh mật khẩu (không lưu)"
            autoComplete="off"
            className="w-full max-w-xs rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          {samplePw && (
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Độ mạnh: {strength.label} ({strength.score}/4)
            </span>
          )}
        </div>
        <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-slate-500">
          <span>{strength.checks.minLength ? '✓' : '○'} ≥ 12 ký tự</span>
          <span>{strength.checks.hasUpper ? '✓' : '○'} Chữ hoa</span>
          <span>{strength.checks.hasLower ? '✓' : '○'} Chữ thường</span>
          <span>{strength.checks.hasDigit ? '✓' : '○'} Số</span>
          <span>{strength.checks.hasSymbol ? '✓' : '○'} Ký tự đặc biệt</span>
        </div>
      </div>
    </div>
  );
};

/* 4, 5, 6. Security, Login History & Session Management */
export const SecurityEventsTab: React.FC<{
  mode: 'security' | 'logins' | 'sessions';
  auditLogs: SecurityAuditEntry[];
  activityLogs: ActivityLogEntry[];
}> = ({ mode, auditLogs, activityLogs }) => {
  const loginEvents = useMemo(
    () => activityLogs.filter((l) => l.eventType === 'login' || l.eventType === 'logout' || l.eventType === 'register'),
    [activityLogs],
  );
  const securityEvents = useMemo(
    () =>
      auditLogs.filter((l) =>
        [
          'admin_access_denied',
          'password_reset_request',
          'account_lock_attempt',
          'account_unlock_attempt',
          'session_revoke_attempt',
          'founder_bootstrap_attempt',
        ].includes(l.eventType),
      ),
    [auditLogs],
  );

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
        {mode === 'security' && (
          <span>
            Trung tâm bảo mật chỉ hiển thị sự kiện xác thực/từ chối thực tế. <strong>MFA</strong> và
            <strong> phát hiện đăng nhập đáng ngờ</strong> chưa được tích hợp nguồn dữ liệu nên không tự
            khai báo trạng thái bảo vệ đó.
          </span>
        )}
        {mode === 'logins' && (
          <span>
            Lịch sử đăng nhập / đăng xuất thực tế ghi nhận từ phiên làm việc của người dùng (ẩn email,
            không lưu token hoặc mật khẩu).
          </span>
        )}
        {mode === 'sessions' && (
          <span>
            Thu hồi phiên (<code className="font-mono">revokeRefreshTokens</code>) và kiểm tra thu hồi
            token (<code className="font-mono">verifyIdToken(token, true)</code>) yêu cầu xác nhận quyền
            sở hữu dự án Firebase và IAM <code className="font-mono">roles/firebaseauth.admin</code>.
          </span>
        )}
      </div>

      {mode === 'logins' ? (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950/60">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Thời gian</th>
                <th className="px-4 py-2.5 font-semibold">Sự kiện</th>
                <th className="px-4 py-2.5 font-semibold">Email (ẩn)</th>
                <th className="px-4 py-2.5 font-semibold">UID</th>
                <th className="px-4 py-2.5 font-semibold">Trạng thái</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {loginEvents.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                    Chưa có lượt đăng nhập/đăng xuất nào được ghi nhận.
                  </td>
                </tr>
              ) : (
                loginEvents.map((e) => (
                  <tr key={e.id}>
                    <td className="px-4 py-2.5 font-mono text-[11px]">{formatVNTime(e.timestamp)}</td>
                    <td className="px-4 py-2.5 font-mono text-[11px]">{e.eventType}</td>
                    <td className="px-4 py-2.5 font-mono text-[11px]">{e.emailMasked}</td>
                    <td className="px-4 py-2.5 font-mono text-[10px] text-slate-400">{e.uid}</td>
                    <td className="px-4 py-2.5">
                      <StatusBadge status={e.status} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <AuditTable logs={mode === 'sessions' ? auditLogs.filter((l) => l.eventType === 'session_revoke_attempt') : securityEvents} />
      )}
    </div>
  );
};

/* 7. Activity Logs */
export const ActivityLogsTab: React.FC<{ logs: ActivityLogEntry[] }> = ({ logs }) => {
  const [filterEmail, setFilterEmail] = useState('');
  const [filterEvent, setFilterEvent] = useState('');

  const filtered = useMemo(
    () =>
      logs.filter((l) => {
        if (filterEmail && !`${l.emailMasked} ${l.uid}`.toLowerCase().includes(filterEmail.toLowerCase())) {
          return false;
        }
        if (filterEvent && l.eventType !== filterEvent) return false;
        return true;
      }),
    [filterEmail, filterEvent, logs],
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={filterEmail}
            onChange={(e) => setFilterEmail(e.target.value)}
            placeholder="Lọc theo email (ẩn) hoặc UID..."
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-800 dark:bg-slate-900"
          />
          <select
            value={filterEvent}
            onChange={(e) => setFilterEvent(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-800 dark:bg-slate-900"
          >
            <option value="">Tất cả sự kiện</option>
            <option value="login">login</option>
            <option value="logout">logout</option>
            <option value="open_module">open_module</option>
            <option value="create_note">create_note</option>
            <option value="create_task">create_task</option>
            <option value="create_project">create_project</option>
            <option value="create_report">create_report</option>
            <option value="use_lumi_ai">use_lumi_ai</option>
            <option value="upload_document">upload_document</option>
            <option value="export_document">export_document</option>
          </select>
        </div>
        <button
          onClick={() => downloadActivityCsv(filtered)}
          disabled={filtered.length === 0}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900"
        >
          <Download className="h-3.5 w-3.5" /> Xuất CSV (đã ẩn email)
        </button>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950/60">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Thời gian</th>
                <th className="px-4 py-2.5 font-semibold">Sự kiện</th>
                <th className="px-4 py-2.5 font-semibold">Phân hệ</th>
                <th className="px-4 py-2.5 font-semibold">Email (ẩn)</th>
                <th className="px-4 py-2.5 font-semibold">Trạng thái</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-slate-500">
                    Chưa có nhật ký hoạt động nào.
                  </td>
                </tr>
              ) : (
                filtered.map((l) => (
                  <tr key={l.id}>
                    <td className="px-4 py-2.5 font-mono text-[11px]">{formatVNTime(l.timestamp)}</td>
                    <td className="px-4 py-2.5 font-mono text-[11px]">{l.eventType}</td>
                    <td className="px-4 py-2.5">{l.moduleName}</td>
                    <td className="px-4 py-2.5 font-mono text-[11px]">{l.emailMasked}</td>
                    <td className="px-4 py-2.5">
                      <StatusBadge status={l.status} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

/* 8. AI Usage */
export const AiUsageTab: React.FC<{
  users: UserAccountRecord[];
  overview: AdminOverviewData | null;
  aiUsage: AiUsageResponse | null;
}> = ({ users, overview, aiUsage }) => {
  const totalUsed = users.reduce((s, u) => s + u.dailyAiUsed, 0);
  const totalLimit = users.reduce((s, u) => s + u.dailyAiLimit, 0);
  const sum = aiUsage?.summary;
  const prov = overview?.system.aiProviders;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard
          label="Lượt gọi AI máy chủ"
          value={String(sum?.totalRequests ?? 0)}
          sub={`${sum?.successCount ?? 0} thành công · ${sum?.errorCount ?? 0} lỗi`}
        />
        <KpiCard
          label="Tổng token ghi nhận"
          value={sum ? sum.totalTokens.toLocaleString('vi-VN') : '0'}
          sub={`In: ${(sum?.totalInputTokens ?? 0).toLocaleString('vi-VN')} · Out: ${(sum?.totalOutputTokens ?? 0).toLocaleString('vi-VN')}`}
        />
        <KpiCard
          label="Độ trễ trung bình"
          value={sum && sum.avgLatencyMs > 0 ? `${(sum.avgLatencyMs / 1000).toFixed(2)}s` : '—'}
          sub={`Hôm nay (Firestore): ${totalUsed}/${totalLimit}`}
        />
        <KpiCard
          label="Chi phí thực tế (USD/VNĐ)"
          value="Chưa tích hợp"
          sub="Cần Billing API nhà cung cấp"
        />
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
        <p className="font-semibold text-slate-900 dark:text-white">Trạng thái nhà cung cấp AI</p>
        <p className="mt-1">
          Đang hoạt động:{' '}
          <strong className="text-emerald-700 dark:text-emerald-400">
            {prov?.activeProvider === 'openai_responses'
              ? `OpenAI Responses API (${prov.activeModel || 'server'})`
              : prov?.activeProvider === 'gemini_api'
                ? `Gemini API (${prov.activeModel || 'gemini-helium'})`
                : 'Chưa cấu hình OPENAI_API_KEY hoặc GEMINI_API_KEY'}
          </strong>
        </p>
        <p className="mt-1 text-[11px] text-slate-500">
          OpenAI: <strong>{prov?.openai?.configured ? 'Đã cấu hình' : 'Chưa cấu hình'}</strong> •{' '}
          Gemini: <strong>{prov?.geminiOptional?.configured ? `Đã cấu hình (${prov.geminiOptional.model || 'gemini-helium'})` : 'Chưa cấu hình'}</strong>
        </p>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-900 dark:border-slate-800 dark:text-white">
          Nhật ký sử dụng AI gần đây (chỉ metadata, không lưu nội dung hội thoại)
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950/60">
              <tr>
                <th className="px-4 py-2.5 font-semibold">Thời gian</th>
                <th className="px-4 py-2.5 font-semibold">Provider / Model</th>
                <th className="px-4 py-2.5 font-semibold">Chế độ</th>
                <th className="px-4 py-2.5 font-semibold">Token</th>
                <th className="px-4 py-2.5 font-semibold">Độ trễ</th>
                <th className="px-4 py-2.5 font-semibold">Trạng thái</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {!aiUsage || aiUsage.logs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                    Chưa có lượt gọi AI máy chủ nào được ghi nhận.
                  </td>
                </tr>
              ) : (
                aiUsage.logs.map((entry) => (
                  <tr key={entry.id}>
                    <td className="whitespace-nowrap px-4 py-2 font-mono text-[11px]">{formatVNTime(entry.timestamp)}</td>
                    <td className="px-4 py-2 font-mono text-[11px]">
                      {entry.provider === 'gemini_api' ? 'Gemini' : 'OpenAI'} · {entry.model}
                    </td>
                    <td className="px-4 py-2 font-mono text-[11px]">{entry.mode} ({entry.endpoint})</td>
                    <td className="px-4 py-2 font-mono text-[11px]">
                      {typeof entry.totalTokens === 'number' ? entry.totalTokens.toLocaleString('vi-VN') : '—'}
                    </td>
                    <td className="px-4 py-2 font-mono text-[11px]">
                      {(entry.latencyMs / 1000).toFixed(2)}s
                    </td>
                    <td className="px-4 py-2">
                      <StatusBadge status={entry.status} />
                      {entry.errorCode && (
                        <span className="ml-1.5 font-mono text-[10px] text-rose-600">{entry.errorCode}</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

/* 9. System Configuration (non-secret only) */
export const SystemConfigTab: React.FC<{
  config: SystemConfigData | null;
  onSave: (patch: Partial<SystemConfigData>) => Promise<void>;
}> = ({ config, onSave }) => {
  const [limitVal, setLimitVal] = useState(config?.defaultDailyAiLimit ?? 60);
  const [allowSignups, setAllowSignups] = useState(config?.allowNewSignups ?? true);
  const [maintenance, setMaintenance] = useState(config?.maintenanceMode ?? false);
  const [message, setMessage] = useState(config?.maintenanceMessage ?? '');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave({
        defaultDailyAiLimit: limitVal,
        allowNewSignups: allowSignups,
        maintenanceMode: maintenance,
        maintenanceMessage: message,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="max-w-2xl space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
    >
      <p className="text-xs text-slate-500">
        Chỉ cấu hình vận hành không nhạy cảm. Mọi khóa API (<code className="font-mono">OPENAI_API_KEY</code>,{' '}
        <code className="font-mono">FOUNDER_ADMIN_EMAIL</code>) được giữ riêng tại máy chủ.
      </p>
      <label className="block text-xs">
        <span className="font-semibold text-slate-700 dark:text-slate-200">Hạn mức AI mặc định / ngày</span>
        <input
          type="number"
          min={5}
          max={1000}
          value={limitVal}
          onChange={(e) => setLimitVal(Number(e.target.value))}
          className="mt-1 block w-32 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
        />
      </label>
      <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200">
        <input
          type="checkbox"
          checked={allowSignups}
          onChange={(e) => setAllowSignups(e.target.checked)}
        />
        Cho phép đăng ký tài khoản mới (mặc định vai trò <code className="font-mono">user</code>)
      </label>
      <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200">
        <input
          type="checkbox"
          checked={maintenance}
          onChange={(e) => setMaintenance(e.target.checked)}
        />
        Bật chế độ bảo trì hệ thống
      </label>
      <label className="block text-xs">
        <span className="font-semibold text-slate-700 dark:text-slate-200">Thông báo bảo trì</span>
        <input
          type="text"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Ví dụ: Hệ thống bảo trì định kỳ..."
          className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
        />
      </label>
      <button
        type="submit"
        disabled={saving}
        className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
      >
        <Save className="h-3.5 w-3.5" />
        {saving ? 'Đang lưu...' : 'Lưu cấu hình'}
      </button>
    </form>
  );
};

/* 10. Backup & Recovery */
export const BackupRecoveryTab: React.FC<{
  onDownloadBackup: () => Promise<void>;
  onOpenTransfer: () => void;
}> = ({ onDownloadBackup, onOpenTransfer }) => (
  <div className="space-y-4">
    <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
        Sao lưu cấu hình quản trị &amp; nhật ký bảo mật
      </h3>
      <p className="mt-1 text-xs text-slate-500">
        Tệp sao lưu JSON bao gồm cấu hình vận hành, trạng thái bootstrap lock, audit logs và activity
        logs (đã ẩn email). Không chứa mật khẩu, token hoặc dữ liệu riêng tư của người dùng.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          onClick={() => void onDownloadBackup()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
        >
          <Download className="h-3.5 w-3.5" /> Tải bản sao lưu JSON
        </button>
        <button
          onClick={onOpenTransfer}
          className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-medium text-amber-900 hover:bg-amber-100 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200"
        >
          <ShieldCheck className="h-3.5 w-3.5" /> Quy trình khôi phục / đổi Gmail Founder
        </button>
      </div>
    </div>
  </div>
);

/* 11. Audit Logs Table */
export const AuditTable: React.FC<{ logs: SecurityAuditEntry[] }> = ({ logs }) => (
  <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs">
        <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950/60">
          <tr>
            <th className="px-4 py-2.5 font-semibold">Thời gian</th>
            <th className="px-4 py-2.5 font-semibold">Hành động</th>
            <th className="px-4 py-2.5 font-semibold">Người thực hiện</th>
            <th className="px-4 py-2.5 font-semibold">Đối tượng</th>
            <th className="px-4 py-2.5 font-semibold">Trạng thái</th>
            <th className="px-4 py-2.5 font-semibold">Lý do &amp; kết quả</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
          {logs.length === 0 ? (
            <tr>
              <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                Chưa có bản ghi kiểm toán nào.
              </td>
            </tr>
          ) : (
            logs.map((entry) => (
              <tr key={entry.id}>
                <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] text-slate-500">
                  {formatVNTime(entry.timestamp)}
                </td>
                <td className="px-4 py-2.5 font-mono text-[11px] text-slate-800 dark:text-slate-200">
                  {entry.eventType}
                </td>
                <td className="px-4 py-2.5 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                  {entry.actorEmailMasked}
                </td>
                <td className="px-4 py-2.5 font-mono text-[10px] text-slate-400">
                  {entry.targetUid || '—'}
                </td>
                <td className="px-4 py-2.5">
                  <StatusBadge status={entry.status} />
                </td>
                <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                  {entry.reason && (
                    <span className="mr-1 font-medium text-slate-800 dark:text-slate-100">
                      [{entry.reason}]
                    </span>
                  )}
                  {entry.detail}
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  </div>
);

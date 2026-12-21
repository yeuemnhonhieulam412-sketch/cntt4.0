export type FounderTabId =
  | 'overview'
  | 'accounts'
  | 'online'
  | 'offline'
  | 'logins'
  | 'activities'
  | 'profile'
  | 'permissions';

export interface SecurityAuditEntry {
  id: string;
  eventType: string;
  actorUid: string;
  actorEmailMasked: string;
  targetPath: string;
  targetUid?: string;
  reason?: string;
  status: 'allowed' | 'denied' | 'blocked_missing_iam' | 'invalid_request';
  detail: string;
  timestamp: string;
}

export interface ActivityLogEntry {
  id: string;
  uid: string;
  emailMasked: string;
  eventType: string;
  moduleName: string;
  status: 'success' | 'failed';
  meta: string;
  timestamp: string;
}

export interface SystemConfigData {
  defaultDailyAiLimit: number;
  allowNewSignups: boolean;
  requireEmailVerification: boolean;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  privacyPolicySummary: string;
  appVersion: string;
  updatedAt: string;
  updatedByUid: string;
}

export interface AdminOverviewData {
  founder: {
    verified: boolean;
    displayName: string | null;
    claimRole: string | null;
    claimFounder: boolean;
    claimSource: string;
    founderEnvConfigured: boolean;
    bootstrapLock: {
      locked: boolean;
      founderUid: string | null;
      lockedAt: string | null;
    };
  };
  system: {
    version: string;
    uptimeSeconds: number;
    timezone: string;
    currency: string;
    firebaseProjectConfigured: boolean;
    realtimeDatabaseConfigured: boolean;
    adminSdkIamStatus: string;
    aiProviders: {
      primary?: string;
      activeProvider?: 'openai_responses' | 'gemini_api' | 'none';
      activeModel?: string | null;
      openai?: { configured?: boolean; model?: string };
      geminiOptional?: { configured?: boolean; role?: string; model?: string };
      smtpConfigured?: boolean;
      pushConfigured?: boolean;
    };
  };
  counters: {
    securityDeniedCount: number;
    blockedIamCount: number;
    activityEventCount: number;
    auditEventCount: number;
  };
  config: SystemConfigData;
}

export interface PendingAdminAction {
  kind: 'role_admin' | 'role_user' | 'lock' | 'unlock' | 'revoke' | 'reset_password';
  targetUid: string;
  targetEmail: string;
  targetDisplayName: string;
  targetIsFounder: boolean;
  title: string;
  description: string;
}

export interface AiUsageLogEntry {
  id: string;
  uid: string;
  emailMasked: string;
  provider: 'openai_responses' | 'gemini_api';
  model: string;
  mode: string;
  endpoint: 'respond' | 'stream' | 'agent';
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
  latencyMs: number;
  status: 'success' | 'error' | 'aborted';
  errorCode?: string;
  timestamp: string;
}

export interface AiUsageResponse {
  ok: boolean;
  summary: {
    totalRequests: number;
    successCount: number;
    errorCount: number;
    abortedCount: number;
    totalInputTokens: number;
    totalOutputTokens: number;
    totalTokens: number;
    avgLatencyMs: number;
    byProvider: Record<string, { requests: number; errors: number; totalTokens: number }>;
    byModel: Record<string, { requests: number; errors: number; totalTokens: number }>;
    costStatus: 'billing_api_not_connected';
  };
  logs: AiUsageLogEntry[];
}

export function evaluateClientPasswordStrength(pw: string) {
  const checks = {
    minLength: pw.length >= 12,
    hasUpper: /[A-Z]/.test(pw),
    hasLower: /[a-z]/.test(pw),
    hasDigit: /\d/.test(pw),
    hasSymbol: /[^A-Za-z0-9]/.test(pw),
  };
  const passed = Object.values(checks).filter(Boolean).length;
  const score = pw.length < 8 ? 0 : passed >= 5 ? 4 : passed === 4 ? 3 : passed === 3 ? 2 : 1;
  const labels = ['Rất yếu', 'Yếu', 'Trung bình', 'Mạnh', 'Rất mạnh'];
  return { score, label: labels[score], checks };
}

export function formatVNTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
}

export function escapeCsvValue(value: string): string {
  const str = String(value ?? '');
  return /[",\r\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

export function downloadActivityCsv(logs: ActivityLogEntry[]) {
  const headers = ['ID', 'Thời gian', 'UID', 'Email (ẩn)', 'Sự kiện', 'Phân hệ', 'Trạng thái', 'Ghi chú'];
  const rows = logs.map((l) => [
    l.id,
    formatVNTime(l.timestamp),
    l.uid,
    l.emailMasked,
    l.eventType,
    l.moduleName,
    l.status,
    l.meta,
  ]);
  const csv = [headers, ...rows].map((r) => r.map(escapeCsvValue).join(',')).join('\n');
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `lifemaster-activity-logs-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

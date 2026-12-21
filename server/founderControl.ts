import { normalizeEmail, type CallerAccessResult } from './rbac.ts';

export type ActivityEventType =
  | 'register'
  | 'login'
  | 'logout'
  | 'open_module'
  | 'create_note'
  | 'create_task'
  | 'create_project'
  | 'create_report'
  | 'use_lumi_ai'
  | 'upload_document'
  | 'export_document';

export const ALLOWED_ACTIVITY_TYPES: ReadonlySet<ActivityEventType> = new Set([
  'register',
  'login',
  'logout',
  'open_module',
  'create_note',
  'create_task',
  'create_project',
  'create_report',
  'use_lumi_ai',
  'upload_document',
  'export_document',
]);

export interface NonSecretSystemConfig {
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

export const DEFAULT_SYSTEM_CONFIG: NonSecretSystemConfig = {
  defaultDailyAiLimit: 60,
  allowNewSignups: true,
  requireEmailVerification: true,
  maintenanceMode: false,
  maintenanceMessage: '',
  privacyPolicySummary:
    'Hệ thống chỉ thu thập siêu dữ liệu vận hành tối thiểu. Không lưu mật khẩu gốc, token xác thực, khóa API hoặc nội dung tài chính/ghi chú riêng tư trong nhật ký quản trị.',
  appVersion: 'LIFEMASTER ULTRA 4.0',
  updatedAt: new Date(0).toISOString(),
  updatedByUid: 'system',
};

const UID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

export function validateActionReason(raw: unknown): { ok: boolean; reason?: string; error?: string } {
  const clean = typeof raw === 'string' ? raw.trim().slice(0, 240) : '';
  if (clean.length < 5) {
    return {
      ok: false,
      error: 'Vui lòng nhập lý do thực hiện (tối thiểu 5 ký tự) để lưu vào nhật ký kiểm toán.',
    };
  }
  return { ok: true, reason: clean };
}

export function canActorManageTargetAccount(params: {
  actor: CallerAccessResult;
  targetUid: string;
  targetIsFounder: boolean;
}): { ok: boolean; error?: string } {
  if (!params.actor.isSuperAdmin) {
    return {
      ok: false,
      error: 'Chỉ Founder / Super Admin mới có quyền quản trị tài khoản người dùng.',
    };
  }
  const cleanUid = (params.targetUid || '').trim();
  if (!cleanUid || !UID_REGEX.test(cleanUid)) {
    return { ok: false, error: 'UID tài khoản không hợp lệ.' };
  }
  if (params.targetIsFounder || cleanUid === params.actor.uid) {
    return {
      ok: false,
      error: 'Không được phép khóa, hạ quyền hoặc chỉnh sửa trái phép tài khoản Founder.',
    };
  }
  return { ok: true };
}

export function getPasswordStatusLabel(providerIds: string[]): string {
  const normalized = providerIds.map((p) => p.trim().toLowerCase());
  if (normalized.includes('password')) return 'Đã thiết lập';
  if (normalized.includes('google.com')) return 'Không áp dụng (Google Sign-In)';
  return 'Chưa xác định';
}

export interface PasswordStrengthResult {
  score: 0 | 1 | 2 | 3 | 4;
  label: 'Rất yếu' | 'Yếu' | 'Trung bình' | 'Mạnh' | 'Rất mạnh';
  checks: {
    minLength: boolean;
    hasUpper: boolean;
    hasLower: boolean;
    hasDigit: boolean;
    hasSymbol: boolean;
  };
}

export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  const value = typeof password === 'string' ? password : '';
  const checks = {
    minLength: value.length >= 12,
    hasUpper: /[A-Z]/.test(value),
    hasLower: /[a-z]/.test(value),
    hasDigit: /\d/.test(value),
    hasSymbol: /[^A-Za-z0-9]/.test(value),
  };
  const passed = Object.values(checks).filter(Boolean).length;
  const score: 0 | 1 | 2 | 3 | 4 =
    value.length < 8
      ? 0
      : passed >= 5
        ? 4
        : passed === 4
          ? 3
          : passed === 3
            ? 2
            : 1;
  const labels: Record<0 | 1 | 2 | 3 | 4, PasswordStrengthResult['label']> = {
    0: 'Rất yếu',
    1: 'Yếu',
    2: 'Trung bình',
    3: 'Mạnh',
    4: 'Rất mạnh',
  };
  return { score, label: labels[score], checks };
}

export function sanitizeSystemConfigPatch(
  raw: unknown,
  current: NonSecretSystemConfig,
  actorUid: string,
): { ok: boolean; config?: NonSecretSystemConfig; error?: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Dữ liệu cấu hình không hợp lệ.' };
  }
  const input = raw as Record<string, unknown>;
  const limitRaw = Number(input.defaultDailyAiLimit ?? current.defaultDailyAiLimit);
  if (!Number.isFinite(limitRaw) || limitRaw < 5 || limitRaw > 1000) {
    return { ok: false, error: 'Hạn mức AI mặc định phải trong khoảng 5–1000 lượt/ngày.' };
  }
  const next: NonSecretSystemConfig = {
    defaultDailyAiLimit: Math.round(limitRaw),
    allowNewSignups:
      typeof input.allowNewSignups === 'boolean'
        ? input.allowNewSignups
        : current.allowNewSignups,
    requireEmailVerification: true, // Always enforced for security
    maintenanceMode:
      typeof input.maintenanceMode === 'boolean'
        ? input.maintenanceMode
        : current.maintenanceMode,
    maintenanceMessage:
      typeof input.maintenanceMessage === 'string'
        ? input.maintenanceMessage.trim().slice(0, 300)
        : current.maintenanceMessage,
    privacyPolicySummary:
      typeof input.privacyPolicySummary === 'string' && input.privacyPolicySummary.trim()
        ? input.privacyPolicySummary.trim().slice(0, 600)
        : current.privacyPolicySummary,
    appVersion: 'LIFEMASTER ULTRA 4.0',
    updatedAt: new Date().toISOString(),
    updatedByUid: actorUid.slice(0, 128),
  };
  return { ok: true, config: next };
}

export function validateResetEmailInput(email: unknown): { ok: boolean; email?: string; error?: string } {
  const clean = normalizeEmail(email);
  if (!clean || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean) || clean.length > 200) {
    return { ok: false, error: 'Địa chỉ email đặt lại mật khẩu không hợp lệ.' };
  }
  return { ok: true, email: clean };
}

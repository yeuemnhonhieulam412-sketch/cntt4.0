export const FOUNDER_FULL_NAME = 'Nguyễn Phạm Đức Huy';
export const FOUNDER_TRANSFER_PHRASE = 'CHUYEN QUYEN FOUNDER';

export type AppRole = 'super_admin' | 'admin' | 'moderator' | 'user';
export type ClaimSource = 'custom_claim' | 'founder_env_match' | 'none';

export interface DecodedTokenLike {
  uid?: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  role?: unknown;
  founder?: unknown;
}

export interface CallerAccessResult {
  uid: string;
  email: string;
  emailVerified: boolean;
  role: AppRole;
  claimRole: AppRole | null;
  claimFounder: boolean;
  claimSource: ClaimSource;
  isFounder: boolean;
  isSuperAdmin: boolean;
  isAdmin: boolean;
  isModerator: boolean;
  founderDisplayName?: string;
}

const UID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toLowerCase();
}

export function getConfiguredFounderEmail(env: NodeJS.ProcessEnv = process.env): string {
  const email = normalizeEmail(env.FOUNDER_ADMIN_EMAIL);
  if (!email || !EMAIL_REGEX.test(email) || email.length > 200) {
    return '';
  }
  return email;
}

/**
 * Evaluates RBAC access strictly from cryptographically verified Firebase ID token
 * claims (`role`, `founder`) and the server-only FOUNDER_ADMIN_EMAIL env variable.
 * Never trusts displayName, localStorage, request body UID, or Firestore role fields.
 */
export function evaluateCallerAccess(
  token: DecodedTokenLike | null | undefined,
  founderEnvEmail: string,
): CallerAccessResult {
  const uid = typeof token?.uid === 'string' ? token.uid : '';
  const email = normalizeEmail(token?.email);
  const emailVerified = token?.email_verified === true;
  const safeFounderEmail = normalizeEmail(founderEnvEmail);

  if (!uid || !emailVerified) {
    return {
      uid,
      email,
      emailVerified,
      role: 'user',
      claimRole: null,
      claimFounder: false,
      claimSource: 'none',
      isFounder: false,
      isSuperAdmin: false,
      isAdmin: false,
      isModerator: false,
    };
  }

  const rawClaimRole = token?.role;
  const claimRole: AppRole | null =
    rawClaimRole === 'super_admin' ||
    rawClaimRole === 'admin' ||
    rawClaimRole === 'moderator' ||
    rawClaimRole === 'user'
      ? rawClaimRole
      : null;
  const claimFounder = token?.founder === true;

  const envFounderMatch = Boolean(safeFounderEmail && email && email === safeFounderEmail);
  const isFounder = (claimRole === 'super_admin' && claimFounder) || envFounderMatch;
  const isSuperAdmin = claimRole === 'super_admin' || envFounderMatch;
  const isAdmin = isSuperAdmin || claimRole === 'admin';
  const isModerator = isAdmin || claimRole === 'moderator';

  let role: AppRole = 'user';
  if (isSuperAdmin) role = 'super_admin';
  else if (claimRole === 'admin') role = 'admin';
  else if (claimRole === 'moderator') role = 'moderator';

  let claimSource: ClaimSource = 'none';
  if (claimRole === 'super_admin') claimSource = 'custom_claim';
  else if (envFounderMatch) claimSource = 'founder_env_match';
  else if (claimRole === 'admin' || claimRole === 'moderator') claimSource = 'custom_claim';

  return {
    uid,
    email,
    emailVerified,
    role,
    claimRole,
    claimFounder,
    claimSource,
    isFounder,
    isSuperAdmin,
    isAdmin,
    isModerator,
    ...(isFounder ? { founderDisplayName: FOUNDER_FULL_NAME } : {}),
  };
}

export interface RoleChangeValidationResult {
  ok: boolean;
  error?: string;
  targetUid?: string;
  targetRole?: 'admin' | 'moderator' | 'user';
}

export function validateRoleChangeRequest(params: {
  caller: CallerAccessResult;
  targetUid: unknown;
  targetRole: unknown;
}): RoleChangeValidationResult {
  if (!params.caller.isSuperAdmin) {
    return {
      ok: false,
      error: 'Chỉ Super Admin (Founder) đã xác minh mới có quyền cấp hoặc thu hồi quyền Admin/Moderator.',
    };
  }
  const targetUid = typeof params.targetUid === 'string' ? params.targetUid.trim() : '';
  if (!targetUid || !UID_REGEX.test(targetUid)) {
    return { ok: false, error: 'UID tài khoản mục tiêu không hợp lệ.' };
  }
  if (targetUid === params.caller.uid) {
    return {
      ok: false,
      error: 'Không thể tự thay đổi hoặc tự hạ quyền Super Admin của tài khoản Founder.',
    };
  }
  if (
    params.targetRole !== 'admin' &&
    params.targetRole !== 'moderator' &&
    params.targetRole !== 'user'
  ) {
    return {
      ok: false,
      error: 'Vai trò hợp lệ gồm "admin", "moderator" hoặc "user". Quyền "super_admin" chỉ dành cho Founder.',
    };
  }
  return { ok: true, targetUid, targetRole: params.targetRole };
}

export interface FounderTransferValidationResult {
  ok: boolean;
  error?: string;
  newEmail?: string;
}

export function validateFounderTransferRequest(params: {
  caller: CallerAccessResult;
  configuredFounderEmail: string;
  currentEmailConfirmation: unknown;
  newEmail: unknown;
  confirmPhrase: unknown;
}): FounderTransferValidationResult {
  if (!params.caller.isSuperAdmin) {
    return {
      ok: false,
      error: 'Chỉ Super Admin mới được phép yêu cầu chuyển đổi email chủ sở hữu.',
    };
  }
  const currentEnv = normalizeEmail(params.configuredFounderEmail);
  if (!currentEnv) {
    return {
      ok: false,
      error: 'Biến môi trường FOUNDER_ADMIN_EMAIL chưa được thiết lập trên máy chủ.',
    };
  }
  const confirmedCurrent = normalizeEmail(params.currentEmailConfirmation);
  if (confirmedCurrent !== currentEnv) {
    return {
      ok: false,
      error: 'Email chủ sở hữu hiện tại không trùng khớp với FOUNDER_ADMIN_EMAIL.',
    };
  }
  const newEmail = normalizeEmail(params.newEmail);
  if (!newEmail || !EMAIL_REGEX.test(newEmail) || newEmail.length > 200) {
    return { ok: false, error: 'Email quản trị mới không hợp lệ.' };
  }
  if (newEmail === currentEnv) {
    return { ok: false, error: 'Email quản trị mới phải khác email hiện tại.' };
  }
  const phrase = typeof params.confirmPhrase === 'string' ? params.confirmPhrase.trim() : '';
  if (phrase !== FOUNDER_TRANSFER_PHRASE) {
    return {
      ok: false,
      error: `Vui lòng nhập chính xác cụm xác nhận: ${FOUNDER_TRANSFER_PHRASE}`,
    };
  }
  return { ok: true, newEmail };
}

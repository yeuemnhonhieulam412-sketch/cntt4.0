import fs from 'fs';
import path from 'path';

export type SecurityEventType =
  | 'admin_access_denied'
  | 'founder_verify_check'
  | 'founder_bootstrap_attempt'
  | 'admin_users_list_attempt'
  | 'role_change_attempt'
  | 'founder_transfer_request'
  | 'password_reset_request'
  | 'account_lock_attempt'
  | 'account_unlock_attempt'
  | 'session_revoke_attempt'
  | 'system_config_updated'
  | 'admin_backup_exported'
  | 'admin_data_viewed';

export interface SecurityAuditEntry {
  id: string;
  eventType: SecurityEventType;
  actorUid: string;
  actorEmailMasked: string;
  targetPath: string;
  targetUid?: string;
  reason?: string;
  status: 'allowed' | 'denied' | 'blocked_missing_iam' | 'invalid_request';
  detail: string;
  timestamp: string;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const AUDIT_FILE = path.join(DATA_DIR, 'security-audit.json');
const MAX_ENTRIES = 500;

function maskEmail(email: string): string {
  const clean = (email || '').trim().toLowerCase();
  const atIdx = clean.indexOf('@');
  if (atIdx <= 1) return clean ? '***' : 'anonymous';
  const local = clean.slice(0, atIdx);
  const domain = clean.slice(atIdx);
  return `${local.slice(0, 2)}***${domain}`;
}

function readEntries(): SecurityAuditEntry[] {
  try {
    if (!fs.existsSync(AUDIT_FILE)) return [];
    const parsed = JSON.parse(fs.readFileSync(AUDIT_FILE, 'utf-8'));
    return Array.isArray(parsed) ? (parsed as SecurityAuditEntry[]) : [];
  } catch {
    return [];
  }
}

function writeEntries(entries: SecurityAuditEntry[]): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const trimmed = entries.slice(0, MAX_ENTRIES);
  const tmp = `${AUDIT_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(trimmed, null, 2), 'utf-8');
  fs.renameSync(tmp, AUDIT_FILE);
}

/**
 * Records minimal security audit metadata without storing passwords, tokens,
 * API keys, private financial data, or personal notes.
 */
export function recordSecurityAudit(params: {
  eventType: SecurityEventType;
  actorUid?: string;
  actorEmail?: string;
  targetPath: string;
  targetUid?: string;
  reason?: string;
  status: SecurityAuditEntry['status'];
  detail: string;
}): SecurityAuditEntry {
  const entry: SecurityAuditEntry = {
    id: `sec-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    eventType: params.eventType,
    actorUid: (params.actorUid || 'unauthenticated').slice(0, 128),
    actorEmailMasked: maskEmail(params.actorEmail || ''),
    targetPath: params.targetPath.slice(0, 160),
    ...(params.targetUid ? { targetUid: params.targetUid.slice(0, 128) } : {}),
    ...(params.reason ? { reason: params.reason.slice(0, 240) } : {}),
    status: params.status,
    detail: params.detail.slice(0, 300),
    timestamp: new Date().toISOString(),
  };
  const next = [entry, ...readEntries()];
  writeEntries(next);
  return entry;
}

export function listSecurityAuditLogs(filters?: {
  eventType?: string;
  status?: string;
  query?: string;
  limit?: number;
}): SecurityAuditEntry[] {
  const safeLimit = Math.max(1, Math.min(200, Math.round(filters?.limit ?? 100)));
  const eventQ = (filters?.eventType || '').trim();
  const statusQ = (filters?.status || '').trim();
  const textQ = (filters?.query || '').trim().toLowerCase();

  return readEntries()
    .filter((entry) => {
      if (eventQ && entry.eventType !== eventQ) return false;
      if (statusQ && entry.status !== statusQ) return false;
      if (textQ) {
        const hay = `${entry.actorUid} ${entry.actorEmailMasked} ${entry.targetUid || ''} ${entry.reason || ''} ${entry.detail}`.toLowerCase();
        if (!hay.includes(textQ)) return false;
      }
      return true;
    })
    .slice(0, safeLimit);
}

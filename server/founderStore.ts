import fs from 'fs';
import path from 'path';
import {
  DEFAULT_SYSTEM_CONFIG,
  type ActivityEventType,
  type NonSecretSystemConfig,
} from './founderControl.ts';

export interface ActivityLogEntry {
  id: string;
  uid: string;
  emailMasked: string;
  eventType: ActivityEventType;
  moduleName: string;
  status: 'success' | 'failed';
  meta: string;
  timestamp: string;
}

interface FounderStoreData {
  config: NonSecretSystemConfig;
  activityLogs: ActivityLogEntry[];
  bootstrapLock: {
    locked: boolean;
    founderUid: string | null;
    lockedAt: string | null;
  };
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_FILE = path.join(DATA_DIR, 'founder-control.json');
const MAX_ACTIVITY_LOGS = 500;

function maskEmail(email: string): string {
  const clean = (email || '').trim().toLowerCase();
  const atIdx = clean.indexOf('@');
  if (atIdx <= 1) return clean ? '***' : 'anonymous';
  return `${clean.slice(0, 2)}***${clean.slice(atIdx)}`;
}

function defaultStore(): FounderStoreData {
  return {
    config: { ...DEFAULT_SYSTEM_CONFIG },
    activityLogs: [],
    bootstrapLock: {
      locked: false,
      founderUid: null,
      lockedAt: null,
    },
  };
}

function readStore(): FounderStoreData {
  try {
    if (!fs.existsSync(STORE_FILE)) return defaultStore();
    const raw = JSON.parse(fs.readFileSync(STORE_FILE, 'utf-8')) as Partial<FounderStoreData>;
    return {
      config: { ...DEFAULT_SYSTEM_CONFIG, ...(raw.config || {}) },
      activityLogs: Array.isArray(raw.activityLogs) ? raw.activityLogs : [],
      bootstrapLock: {
        locked: Boolean(raw.bootstrapLock?.locked),
        founderUid: typeof raw.bootstrapLock?.founderUid === 'string' ? raw.bootstrapLock.founderUid : null,
        lockedAt: typeof raw.bootstrapLock?.lockedAt === 'string' ? raw.bootstrapLock.lockedAt : null,
      },
    };
  } catch {
    return defaultStore();
  }
}

function writeStore(data: FounderStoreData): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmp = `${STORE_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmp, STORE_FILE);
}

export function getSystemConfig(): NonSecretSystemConfig {
  return readStore().config;
}

export function saveSystemConfig(next: NonSecretSystemConfig): NonSecretSystemConfig {
  const store = readStore();
  store.config = next;
  writeStore(store);
  return next;
}

export function getBootstrapLock() {
  return readStore().bootstrapLock;
}

/**
 * Records minimal, non-sensitive user activity metadata.
 * Never stores passwords, API keys, tokens, finance amounts, or private note contents.
 */
export function recordActivityLog(params: {
  uid: string;
  email: string;
  eventType: ActivityEventType;
  moduleName: string;
  status: 'success' | 'failed';
  meta?: string;
}): ActivityLogEntry {
  const store = readStore();
  const entry: ActivityLogEntry = {
    id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    uid: params.uid.slice(0, 128),
    emailMasked: maskEmail(params.email),
    eventType: params.eventType,
    moduleName: (params.moduleName || 'system').slice(0, 80),
    status: params.status === 'failed' ? 'failed' : 'success',
    meta: (params.meta || '').replace(/[\r\n]+/g, ' ').slice(0, 160),
    timestamp: new Date().toISOString(),
  };
  store.activityLogs = [entry, ...store.activityLogs].slice(0, MAX_ACTIVITY_LOGS);
  writeStore(store);
  return entry;
}

export function listActivityLogs(filters: {
  email?: string;
  uid?: string;
  eventType?: string;
  status?: string;
  date?: string;
  limit?: number;
}): ActivityLogEntry[] {
  const store = readStore();
  const safeLimit = Math.max(1, Math.min(200, Math.round(filters.limit || 100)));
  const emailQ = (filters.email || '').trim().toLowerCase();
  const uidQ = (filters.uid || '').trim().toLowerCase();
  const eventQ = (filters.eventType || '').trim();
  const statusQ = (filters.status || '').trim();
  const dateQ = (filters.date || '').trim();

  return store.activityLogs
    .filter((entry) => {
      if (emailQ && !entry.emailMasked.toLowerCase().includes(emailQ)) return false;
      if (uidQ && !entry.uid.toLowerCase().includes(uidQ)) return false;
      if (eventQ && entry.eventType !== eventQ) return false;
      if (statusQ && entry.status !== statusQ) return false;
      if (dateQ && !entry.timestamp.startsWith(dateQ)) return false;
      return true;
    })
    .slice(0, safeLimit);
}

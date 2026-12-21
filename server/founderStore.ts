import fs from 'fs';
import path from 'path';
import {
  DEFAULT_SYSTEM_CONFIG,
  type NonSecretSystemConfig,
} from './founderControl.ts';
import {
  DEFAULT_TRACKING_SETTINGS,
  maskEmailAddress,
  pruneByRetention,
  type ActivityEventRecord,
  type BrowserCategory,
  type DeviceCategory,
  type LoginHistoryRecord,
  type TrackedActivityEventType,
  type TrackingSettings,
  type UserSessionRecord,
} from './activityAnalytics.ts';
import type { AiErrorCode, AiUsageRecord } from './aiProvider.ts';
import type { LumiWorkMode } from '../src/types/lifemaster.ts';

export type ActivityLogEntry = ActivityEventRecord;

interface FounderStoreData {
  config: NonSecretSystemConfig;
  trackingSettings: TrackingSettings;
  activityLogs: ActivityEventRecord[];
  loginHistory: LoginHistoryRecord[];
  sessions: UserSessionRecord[];
  aiUsageLogs: AiUsageRecord[];
  bootstrapLock: {
    locked: boolean;
    founderUid: string | null;
    lockedAt: string | null;
  };
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_FILE = path.join(DATA_DIR, 'founder-control.json');
const MAX_RECORDS = 2000;

function defaultStore(): FounderStoreData {
  return {
    config: { ...DEFAULT_SYSTEM_CONFIG },
    trackingSettings: { ...DEFAULT_TRACKING_SETTINGS },
    activityLogs: [],
    loginHistory: [],
    sessions: [],
    aiUsageLogs: [],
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
      trackingSettings: { ...DEFAULT_TRACKING_SETTINGS, ...(raw.trackingSettings || {}) },
      activityLogs: Array.isArray(raw.activityLogs) ? raw.activityLogs : [],
      loginHistory: Array.isArray(raw.loginHistory) ? raw.loginHistory : [],
      sessions: Array.isArray(raw.sessions) ? raw.sessions : [],
      aiUsageLogs: Array.isArray(raw.aiUsageLogs) ? raw.aiUsageLogs : [],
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
  const retention = data.trackingSettings.retentionDays || 90;
  data.activityLogs = pruneByRetention(data.activityLogs, retention).slice(0, MAX_RECORDS);
  data.loginHistory = pruneByRetention(data.loginHistory, retention).slice(0, MAX_RECORDS);
  data.sessions = pruneByRetention(data.sessions, retention).slice(0, MAX_RECORDS);
  data.aiUsageLogs = pruneByRetention(data.aiUsageLogs, retention).slice(0, MAX_RECORDS);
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

export function getTrackingSettings(): TrackingSettings {
  return readStore().trackingSettings;
}

export function saveTrackingSettings(patch: Partial<TrackingSettings>, actorUid: string): TrackingSettings {
  const store = readStore();
  const safeRetention = Number.isFinite(Number(patch.retentionDays))
    ? Math.max(7, Math.min(365, Math.round(Number(patch.retentionDays))))
    : store.trackingSettings.retentionDays;
  const next: TrackingSettings = {
    enabled: typeof patch.enabled === 'boolean' ? patch.enabled : store.trackingSettings.enabled,
    retentionDays: safeRetention,
    trackModuleOpens:
      typeof patch.trackModuleOpens === 'boolean'
        ? patch.trackModuleOpens
        : store.trackingSettings.trackModuleOpens,
    trackExports:
      typeof patch.trackExports === 'boolean'
        ? patch.trackExports
        : store.trackingSettings.trackExports,
    privacyNoticeVersion: '1.0',
    updatedAt: new Date().toISOString(),
    updatedByUid: actorUid.slice(0, 128),
  };
  store.trackingSettings = next;
  writeStore(store);
  return next;
}

export function getBootstrapLock() {
  return readStore().bootstrapLock;
}

/**
 * Records minimal, non-sensitive user activity metadata (plus login_history and
 * user_sessions when eventType is register/login/logout/session_start/session_end).
 * Never stores passwords, API keys, tokens, finance amounts, or private note contents.
 */
export function recordActivityLog(params: {
  uid: string;
  email: string;
  eventType: TrackedActivityEventType;
  moduleName: string;
  status: 'success' | 'failed';
  sessionId?: string;
  provider?: string;
  deviceCategory?: DeviceCategory;
  browserCategory?: BrowserCategory;
  durationMs?: number;
  meta?: string;
  verifiedByServer?: boolean;
}): ActivityEventRecord {
  const store = readStore();
  const nowIso = new Date().toISOString();
  const safeEmailMasked = maskEmailAddress(params.email);
  const safeSessionId = (params.sessionId || `sess-${params.uid.slice(0, 8)}-${Date.now()}`).slice(0, 80);
  const devCat: DeviceCategory = params.deviceCategory || 'Unknown';
  const broCat: BrowserCategory = params.browserCategory || 'Unknown';

  const entry: ActivityEventRecord = {
    id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    uid: params.uid.slice(0, 128),
    emailMasked: safeEmailMasked,
    sessionId: safeSessionId,
    eventType: params.eventType,
    moduleName: (params.moduleName || 'workspace').slice(0, 80),
    status: params.status === 'failed' ? 'failed' : 'success',
    ...(typeof params.durationMs === 'number' && Number.isFinite(params.durationMs)
      ? { durationMs: Math.max(0, Math.round(params.durationMs)) }
      : {}),
    deviceCategory: devCat,
    browserCategory: broCat,
    meta: (params.meta || '').replace(/[\r\n]+/g, ' ').slice(0, 160),
    timestamp: nowIso,
    verifiedByServer: Boolean(params.verifiedByServer),
  };

  if (store.trackingSettings.enabled || ['login', 'logout', 'register'].includes(params.eventType)) {
    store.activityLogs = [entry, ...store.activityLogs];
  }

  // Record dedicated login_history & user_sessions entries for auth lifecycle events
  if (
    params.eventType === 'register' ||
    params.eventType === 'login' ||
    params.eventType === 'logout' ||
    params.eventType === 'session_start' ||
    params.eventType === 'session_end'
  ) {
    const loginEntry: LoginHistoryRecord = {
      id: `lgn-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      uid: params.uid.slice(0, 128),
      emailMasked: safeEmailMasked,
      sessionId: safeSessionId,
      eventType: params.eventType,
      provider: (params.provider || 'google.com').slice(0, 40),
      timestamp: nowIso,
      status: entry.status,
      deviceCategory: devCat,
      browserCategory: broCat,
    };
    store.loginHistory = [loginEntry, ...store.loginHistory];

    const existingIdx = store.sessions.findIndex((s) => s.sessionId === safeSessionId);
    if (params.eventType === 'logout' || params.eventType === 'session_end') {
      if (existingIdx >= 0) {
        store.sessions[existingIdx] = {
          ...store.sessions[existingIdx],
          endedAt: nowIso,
          lastSeenAt: nowIso,
          status: 'ended',
        };
      }
    } else if (existingIdx >= 0) {
      store.sessions[existingIdx] = {
        ...store.sessions[existingIdx],
        lastSeenAt: nowIso,
        status: 'active',
      };
    } else {
      store.sessions = [
        {
          sessionId: safeSessionId,
          uid: params.uid.slice(0, 128),
          emailMasked: safeEmailMasked,
          provider: (params.provider || 'google.com').slice(0, 40),
          deviceCategory: devCat,
          browserCategory: broCat,
          startedAt: nowIso,
          lastSeenAt: nowIso,
          status: 'active',
        },
        ...store.sessions,
      ];
    }
  } else if (params.sessionId) {
    const idx = store.sessions.findIndex((s) => s.sessionId === safeSessionId);
    if (idx >= 0) {
      store.sessions[idx] = { ...store.sessions[idx], lastSeenAt: nowIso };
    }
  }

  writeStore(store);
  return entry;
}

export function listAllActivityLogs(): ActivityEventRecord[] {
  return readStore().activityLogs;
}

export function listAllLoginHistory(): LoginHistoryRecord[] {
  return readStore().loginHistory;
}

export function listAllSessions(): UserSessionRecord[] {
  return readStore().sessions;
}

export function listActivityLogs(filters: {
  email?: string;
  uid?: string;
  eventType?: string;
  status?: string;
  date?: string;
  limit?: number;
}): ActivityEventRecord[] {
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

/**
 * Records minimal AI usage metadata (provider, model, token counts, latency, status).
 * Never stores prompt content, AI answers, API keys, or raw tokens.
 */
export function recordAiUsageLog(params: {
  uid: string;
  email: string;
  provider: 'openai_responses' | 'gemini_api';
  model: string;
  mode: LumiWorkMode;
  endpoint: 'respond' | 'stream' | 'agent';
  inputTokens?: number | null;
  outputTokens?: number | null;
  totalTokens?: number | null;
  latencyMs: number;
  status: 'success' | 'error' | 'aborted';
  errorCode?: AiErrorCode;
}): AiUsageRecord {
  const store = readStore();
  const entry: AiUsageRecord = {
    id: `aiu-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    uid: params.uid.slice(0, 128),
    emailMasked: maskEmailAddress(params.email || 'guest'),
    provider: params.provider,
    model: params.model.slice(0, 80),
    mode: params.mode,
    endpoint: params.endpoint,
    inputTokens: typeof params.inputTokens === 'number' && Number.isFinite(params.inputTokens) ? Math.max(0, Math.round(params.inputTokens)) : null,
    outputTokens: typeof params.outputTokens === 'number' && Number.isFinite(params.outputTokens) ? Math.max(0, Math.round(params.outputTokens)) : null,
    totalTokens: typeof params.totalTokens === 'number' && Number.isFinite(params.totalTokens) ? Math.max(0, Math.round(params.totalTokens)) : null,
    latencyMs: Math.max(0, Math.round(params.latencyMs || 0)),
    status: params.status,
    ...(params.errorCode ? { errorCode: params.errorCode } : {}),
    timestamp: new Date().toISOString(),
  };
  store.aiUsageLogs = [entry, ...store.aiUsageLogs];
  writeStore(store);
  return entry;
}

export function listAiUsageLogs(limit = 200): AiUsageRecord[] {
  const safeLimit = Math.max(1, Math.min(500, Math.round(limit)));
  return readStore().aiUsageLogs.slice(0, safeLimit);
}


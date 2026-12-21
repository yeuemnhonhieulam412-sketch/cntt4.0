export type TrackedActivityEventType =
  | 'register'
  | 'login'
  | 'logout'
  | 'session_start'
  | 'session_end'
  | 'open_dashboard'
  | 'open_routine'
  | 'open_finance'
  | 'open_study'
  | 'open_todos'
  | 'open_notes'
  | 'open_plans'
  | 'open_calendar'
  | 'use_lumi_ai'
  | 'create_note'
  | 'create_todo'
  | 'create_plan'
  | 'create_report'
  | 'upload_document'
  | 'export_pdf'
  | 'export_docx'
  | 'export_xlsx'
  | 'update_settings'
  | 'open_module'
  | 'create_task'
  | 'create_project'
  | 'export_document'
  | 'app_open'
  | 'create_transaction';

export const ALLOWED_TRACKED_EVENTS: ReadonlySet<TrackedActivityEventType> = new Set([
  'register',
  'login',
  'logout',
  'session_start',
  'session_end',
  'open_dashboard',
  'open_routine',
  'open_finance',
  'open_study',
  'open_todos',
  'open_notes',
  'open_plans',
  'open_calendar',
  'use_lumi_ai',
  'create_note',
  'create_todo',
  'create_plan',
  'create_report',
  'upload_document',
  'export_pdf',
  'export_docx',
  'export_xlsx',
  'update_settings',
  'open_module',
  'create_task',
  'create_project',
  'export_document',
  'app_open',
  'create_transaction',
]);

export type DeviceCategory = 'Desktop' | 'Mobile' | 'Tablet' | 'Unknown';
export type BrowserCategory = 'Chrome' | 'Edge' | 'Firefox' | 'Safari' | 'Other' | 'Unknown';

export interface ActivityEventRecord {
  id: string;
  uid: string;
  emailMasked: string;
  sessionId?: string;
  eventType: TrackedActivityEventType;
  moduleName: string;
  status: 'success' | 'failed';
  durationMs?: number;
  deviceCategory?: DeviceCategory;
  browserCategory?: BrowserCategory;
  meta: string;
  timestamp: string;
  verifiedByServer?: boolean;
}

export interface LoginHistoryRecord {
  id: string;
  uid: string;
  emailMasked: string;
  sessionId: string;
  eventType: 'register' | 'login' | 'logout' | 'session_start' | 'session_end';
  provider: string;
  timestamp: string;
  status: 'success' | 'failed';
  deviceCategory: DeviceCategory;
  browserCategory: BrowserCategory;
}

export interface UserSessionRecord {
  sessionId: string;
  uid: string;
  emailMasked: string;
  provider: string;
  deviceCategory: DeviceCategory;
  browserCategory: BrowserCategory;
  startedAt: string;
  lastSeenAt: string;
  endedAt?: string;
  status: 'active' | 'ended' | 'unknown';
}

export interface TrackingSettings {
  enabled: boolean;
  retentionDays: number;
  trackModuleOpens: boolean;
  trackExports: boolean;
  privacyNoticeVersion: string;
  updatedAt: string;
  updatedByUid: string;
}

export const DEFAULT_TRACKING_SETTINGS: TrackingSettings = {
  enabled: true,
  retentionDays: 90,
  trackModuleOpens: true,
  trackExports: true,
  privacyNoticeVersion: '1.0',
  updatedAt: new Date(0).toISOString(),
  updatedByUid: 'system',
};

export function classifyUserAgent(ua: string | undefined): {
  deviceCategory: DeviceCategory;
  browserCategory: BrowserCategory;
} {
  const s = (ua || '').toLowerCase();
  if (!s) return { deviceCategory: 'Unknown', browserCategory: 'Unknown' };

  let deviceCategory: DeviceCategory = 'Desktop';
  if (/ipad|tablet/.test(s)) deviceCategory = 'Tablet';
  else if (/mobi|android|iphone/.test(s)) deviceCategory = 'Mobile';

  let browserCategory: BrowserCategory = 'Other';
  if (/edg\//.test(s)) browserCategory = 'Edge';
  else if (/firefox\//.test(s)) browserCategory = 'Firefox';
  else if (/chrome\//.test(s) && !/edg\//.test(s)) browserCategory = 'Chrome';
  else if (/safari\//.test(s) && !/chrome\//.test(s)) browserCategory = 'Safari';

  return { deviceCategory, browserCategory };
}

export function maskEmailAddress(email: string): string {
  const clean = (email || '').trim().toLowerCase();
  const atIdx = clean.indexOf('@');
  if (atIdx <= 1) return clean ? '***' : 'anonymous';
  return `${clean.slice(0, 2)}***${clean.slice(atIdx)}`;
}

export function toVNDateKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

export function pruneByRetention<T extends { timestamp?: string; lastSeenAt?: string }>(
  items: T[],
  retentionDays: number,
  nowMs = Date.now(),
): T[] {
  const safeDays = Math.max(7, Math.min(365, Math.round(retentionDays || 90)));
  const cutoff = nowMs - safeDays * 86_400_000;
  return items.filter((item) => {
    const ts = item.timestamp || item.lastSeenAt || '';
    const t = Date.parse(ts);
    return Number.isNaN(t) ? true : t >= cutoff;
  });
}

export interface ComputedUserAnalytics {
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
  notesCreated: number;
  todosCreated: number;
  reportsExported: number;
  featureUsage: Array<{ feature: string; count: number }>;
  dailySeries: Array<{ date: string; dau: number; events: number; sessions: number }>;
}

/**
 * Computes exact distinct-UID DAU, WAU, MAU, returning users, sessions, and feature usage.
 * A single UID logged in across multiple devices/sessions counts as 1 unique user.
 */
export function computeUserAnalytics(
  events: ActivityEventRecord[],
  sessions: UserSessionRecord[],
  rangeDays = 30,
  nowIso = new Date().toISOString(),
): ComputedUserAnalytics {
  const safeRange = Math.max(1, Math.min(90, Math.round(rangeDays)));
  const nowMs = Date.parse(nowIso) || Date.now();
  const todayKey = toVNDateKey(new Date(nowMs).toISOString());

  const dayMs = 86_400_000;
  const wauCutoff = nowMs - 7 * dayMs;
  const mauCutoff = nowMs - 30 * dayMs;
  const rangeCutoff = nowMs - safeRange * dayMs;

  const dauUsers = new Set<string>();
  const wauUsers = new Set<string>();
  const mauUsers = new Set<string>();
  const userActiveDays = new Map<string, Set<string>>();
  const featureCounts = new Map<string, number>();
  const dailyMap = new Map<string, { users: Set<string>; events: number; sessions: Set<string> }>();

  let totalEvents = 0;
  let newRegistrations = 0;
  let aiUsageCount = 0;
  let notesCreated = 0;
  let todosCreated = 0;
  let reportsExported = 0;

  for (const ev of events) {
    if (ev.status !== 'success') continue;
    const t = Date.parse(ev.timestamp);
    if (Number.isNaN(t)) continue;
    const dayKey = toVNDateKey(ev.timestamp);
    if (dayKey === todayKey) dauUsers.add(ev.uid);
    if (t >= wauCutoff && t <= nowMs + 60_000) wauUsers.add(ev.uid);
    if (t >= mauCutoff && t <= nowMs + 60_000) mauUsers.add(ev.uid);

    if (t >= rangeCutoff && t <= nowMs + 60_000) {
      totalEvents += 1;
      if (ev.eventType === 'register') newRegistrations += 1;
      if (ev.eventType === 'use_lumi_ai') aiUsageCount += 1;
      if (ev.eventType === 'create_note') notesCreated += 1;
      if (ev.eventType === 'create_todo' || ev.eventType === 'create_task') todosCreated += 1;
      if (['export_pdf', 'export_docx', 'export_xlsx', 'export_document'].includes(ev.eventType)) {
        reportsExported += 1;
      }

      const fKey = ev.moduleName || ev.eventType;
      featureCounts.set(fKey, (featureCounts.get(fKey) || 0) + 1);

      let uDays = userActiveDays.get(ev.uid);
      if (!uDays) {
        uDays = new Set<string>();
        userActiveDays.set(ev.uid, uDays);
      }
      uDays.add(dayKey);

      let bucket = dailyMap.get(dayKey);
      if (!bucket) {
        bucket = { users: new Set<string>(), events: 0, sessions: new Set<string>() };
        dailyMap.set(dayKey, bucket);
      }
      bucket.users.add(ev.uid);
      bucket.events += 1;
      if (ev.sessionId) bucket.sessions.add(ev.sessionId);
    }
  }

  let returningUsers = 0;
  for (const days of userActiveDays.values()) {
    if (days.size >= 2) returningUsers += 1;
  }

  const sessionIdsInRange = new Set<string>();
  for (const s of sessions) {
    const t = Date.parse(s.startedAt);
    if (!Number.isNaN(t) && t >= rangeCutoff && t <= nowMs + 60_000) {
      sessionIdsInRange.add(s.sessionId);
      const dayKey = toVNDateKey(s.startedAt);
      let bucket = dailyMap.get(dayKey);
      if (!bucket) {
        bucket = { users: new Set<string>(), events: 0, sessions: new Set<string>() };
        dailyMap.set(dayKey, bucket);
      }
      bucket.sessions.add(s.sessionId);
    }
  }

  const featureUsage = Array.from(featureCounts.entries())
    .map(([feature, count]) => ({ feature, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 12);

  const dailySeries = Array.from(dailyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, b]) => ({
      date,
      dau: b.users.size,
      events: b.events,
      sessions: b.sessions.size,
    }));

  return {
    rangeDays: safeRange,
    todayKey,
    dau: dauUsers.size,
    wau: wauUsers.size,
    mau: mauUsers.size,
    returningUsers,
    totalEvents,
    loginSessions: sessionIdsInRange.size,
    newRegistrations,
    aiUsageCount,
    notesCreated,
    todosCreated,
    reportsExported,
    featureUsage,
    dailySeries,
  };
}

export interface UserDetailProfileMetrics {
  uid: string;
  totalActions: number;
  activeDays: number;
  activeSessions: number;
  lastLoginAt: string | null;
  modulesOpened: Array<{ module: string; count: number }>;
  devices: string[];
  counts: {
    notesCreated: number;
    todosCreated: number;
    reportsExported: number;
    aiUsed: number;
  };
  dailySeries: Array<{ date: string; count: number }>;
  recentLogins: LoginHistoryRecord[];
  recentEvents: ActivityEventRecord[];
}

export function computeUserDetailProfile(
  uid: string,
  events: ActivityEventRecord[],
  logins: LoginHistoryRecord[],
  sessions: UserSessionRecord[],
): UserDetailProfileMetrics {
  const userEvents = events.filter((e) => e.uid === uid);
  const userLogins = logins.filter((l) => l.uid === uid);
  const userSessions = sessions.filter((s) => s.uid === uid);

  const activeDaySet = new Set<string>();
  const moduleCounts = new Map<string, number>();
  const dailyCounts = new Map<string, number>();
  const deviceSet = new Set<string>();

  let notesCreated = 0;
  let todosCreated = 0;
  let reportsExported = 0;
  let aiUsed = 0;

  for (const e of userEvents) {
    const dk = toVNDateKey(e.timestamp);
    if (dk) {
      activeDaySet.add(dk);
      dailyCounts.set(dk, (dailyCounts.get(dk) || 0) + 1);
    }
    if (e.moduleName) moduleCounts.set(e.moduleName, (moduleCounts.get(e.moduleName) || 0) + 1);
    if (e.deviceCategory) {
      deviceSet.add(`${e.deviceCategory}${e.browserCategory ? ` (${e.browserCategory})` : ''}`);
    }
    if (e.eventType === 'create_note') notesCreated += 1;
    if (e.eventType === 'create_todo' || e.eventType === 'create_task') todosCreated += 1;
    if (['export_pdf', 'export_docx', 'export_xlsx', 'export_document'].includes(e.eventType)) {
      reportsExported += 1;
    }
    if (e.eventType === 'use_lumi_ai') aiUsed += 1;
  }

  for (const l of userLogins) {
    if (l.deviceCategory) {
      deviceSet.add(`${l.deviceCategory} (${l.browserCategory || 'Unknown'})`);
    }
  }

  const lastLoginAt =
    userLogins
      .filter((l) => l.eventType === 'login' || l.eventType === 'session_start')
      .map((l) => l.timestamp)
      .sort()
      .reverse()[0] || null;

  return {
    uid,
    totalActions: userEvents.length,
    activeDays: activeDaySet.size,
    activeSessions: userSessions.filter((s) => s.status === 'active').length,
    lastLoginAt,
    modulesOpened: Array.from(moduleCounts.entries())
      .map(([module, count]) => ({ module, count }))
      .sort((a, b) => b.count - a.count),
    devices: Array.from(deviceSet),
    counts: { notesCreated, todosCreated, reportsExported, aiUsed },
    dailySeries: Array.from(dailyCounts.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, count]) => ({ date, count })),
    recentLogins: userLogins.slice(0, 20),
    recentEvents: userEvents.slice(0, 30),
  };
}

export function paginateList<T>(items: T[], pageRaw: number, limitRaw: number) {
  const limit = Math.max(1, Math.min(100, Math.round(limitRaw || 25)));
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const page = Math.max(1, Math.min(totalPages, Math.round(pageRaw || 1)));
  const start = (page - 1) * limit;
  return {
    items: items.slice(start, start + limit),
    page,
    limit,
    total,
    totalPages,
  };
}

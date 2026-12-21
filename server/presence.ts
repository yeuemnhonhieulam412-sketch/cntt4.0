export type PresenceState = 'online' | 'inactive' | 'offline' | 'unknown';

export interface PresenceConnectionRecord {
  sessionId: string;
  state: 'online' | 'inactive' | 'offline';
  lastSeenMs: number;
  deviceCategory?: string;
  browserCategory?: string;
}

export interface AggregatedUserPresence {
  uid: string;
  state: PresenceState;
  activeConnectionCount: number;
  onlineConnectionCount: number;
  inactiveConnectionCount: number;
  lastSeenAt: string | null;
  devices: string[];
}

export const HEARTBEAT_TIMEOUT_MS = 3 * 60 * 1000; // 3 minutes without heartbeat => stale/offline
export const INACTIVE_THRESHOLD_MS = 5 * 60 * 1000; // 5 minutes idle => inactive

/**
 * Aggregates multi-device presence connections for a single UID.
 * Rules:
 * - If RTDB is not configured, returns `unknown` honestly (never guesses online/offline).
 * - Never marks a user `offline` if at least one valid (non-stale) connection is `online` or `inactive`.
 * - Priority: online > inactive > offline.
 */
export function aggregateUserPresence(params: {
  uid: string;
  rtdbConfigured: boolean;
  connections: PresenceConnectionRecord[];
  nowMs?: number;
  heartbeatTimeoutMs?: number;
}): AggregatedUserPresence {
  const { uid, rtdbConfigured, connections } = params;
  const nowMs = params.nowMs ?? Date.now();
  const timeoutMs = params.heartbeatTimeoutMs ?? HEARTBEAT_TIMEOUT_MS;

  if (!rtdbConfigured) {
    return {
      uid,
      state: 'unknown',
      activeConnectionCount: 0,
      onlineConnectionCount: 0,
      inactiveConnectionCount: 0,
      lastSeenAt: null,
      devices: [],
    };
  }

  let onlineCount = 0;
  let inactiveCount = 0;
  let latestMs = 0;
  const deviceSet = new Set<string>();

  for (const conn of connections) {
    if (Number.isFinite(conn.lastSeenMs) && conn.lastSeenMs > latestMs) {
      latestMs = conn.lastSeenMs;
    }
    const isFresh =
      conn.state !== 'offline' &&
      Number.isFinite(conn.lastSeenMs) &&
      nowMs - conn.lastSeenMs <= timeoutMs;

    if (!isFresh) continue;

    if (conn.state === 'online') onlineCount += 1;
    else if (conn.state === 'inactive') inactiveCount += 1;

    if (conn.deviceCategory) {
      deviceSet.add(
        `${conn.deviceCategory}${conn.browserCategory ? ` (${conn.browserCategory})` : ''}`,
      );
    }
  }

  const activeConnectionCount = onlineCount + inactiveCount;
  let state: PresenceState = 'offline';
  if (onlineCount > 0) state = 'online';
  else if (inactiveCount > 0) state = 'inactive';

  return {
    uid,
    state,
    activeConnectionCount,
    onlineConnectionCount: onlineCount,
    inactiveConnectionCount: inactiveCount,
    lastSeenAt: latestMs > 0 ? new Date(latestMs).toISOString() : null,
    devices: Array.from(deviceSet),
  };
}

export function summarizePresenceSnapshot(params: {
  rtdbConfigured: boolean;
  users: AggregatedUserPresence[];
}): {
  rtdbConfigured: boolean;
  status: 'LIVE' | 'UNKNOWN';
  onlineCount: number | null;
  inactiveCount: number | null;
  offlineCount: number | null;
  unknownCount: number;
} {
  if (!params.rtdbConfigured) {
    return {
      rtdbConfigured: false,
      status: 'UNKNOWN',
      onlineCount: null,
      inactiveCount: null,
      offlineCount: null,
      unknownCount: params.users.length,
    };
  }

  let onlineCount = 0;
  let inactiveCount = 0;
  let offlineCount = 0;
  let unknownCount = 0;

  for (const u of params.users) {
    if (u.state === 'online') onlineCount += 1;
    else if (u.state === 'inactive') inactiveCount += 1;
    else if (u.state === 'offline') offlineCount += 1;
    else unknownCount += 1;
  }

  return {
    rtdbConfigured: true,
    status: 'LIVE',
    onlineCount,
    inactiveCount,
    offlineCount,
    unknownCount,
  };
}

export function getConfiguredRtdbUrl(config: Record<string, unknown>): string {
  const url = typeof config.databaseURL === 'string' ? config.databaseURL.trim() : '';
  return url.startsWith('https://') ? url : '';
}

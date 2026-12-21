import { getApps, getApp } from 'firebase/app';
import {
  getDatabase,
  onDisconnect,
  onValue,
  ref,
  serverTimestamp,
  set,
} from 'firebase/database';
import firebaseConfig from '../../firebase-applet-config.json';

const rawDbUrl =
  typeof (firebaseConfig as Record<string, unknown>).databaseURL === 'string'
    ? String((firebaseConfig as Record<string, unknown>).databaseURL).trim()
    : '';

export const isRealtimeDatabaseConfigured = rawDbUrl.startsWith('https://');

const HEARTBEAT_INTERVAL_MS = 60_000;
const IDLE_THRESHOLD_MS = 5 * 60_000;

/**
 * Starts multi-device Firebase Realtime Database presence tracking for a verified user.
 * Uses `.info/connected`, `onDisconnect`, server timestamp, visibility/idle state,
 * and a 60s heartbeat scoped to `status/{uid}/connections/{sessionId}`.
 *
 * When `databaseURL` is not present in `firebase-applet-config.json`, cleanly no-ops
 * so the app never fakes online presence counts.
 */
export function startRtdbPresenceTracking(params: {
  uid: string;
  sessionId: string;
  deviceCategory: string;
  browserCategory: string;
}): () => void {
  if (!isRealtimeDatabaseConfigured || !params.uid || !getApps().length) {
    return () => {};
  }

  const db = getDatabase(getApp(), rawDbUrl);
  const connPath = `status/${params.uid}/connections/${params.sessionId}`;
  const connectedRef = ref(db, '.info/connected');
  const connRef = ref(db, connPath);

  let currentState: 'online' | 'inactive' = document.hidden ? 'inactive' : 'online';
  let lastActiveAt = Date.now();
  let stopped = false;

  const writeState = (state: 'online' | 'inactive' | 'offline') => {
    if (stopped) return;
    void set(connRef, {
      sessionId: params.sessionId,
      state,
      deviceCategory: params.deviceCategory,
      browserCategory: params.browserCategory,
      lastSeen: serverTimestamp(),
    }).catch(() => {});
  };

  const unsubConnected = onValue(connectedRef, (snap) => {
    if (stopped || snap.val() !== true) return;
    void onDisconnect(connRef)
      .set({
        sessionId: params.sessionId,
        state: 'offline',
        deviceCategory: params.deviceCategory,
        browserCategory: params.browserCategory,
        lastSeen: serverTimestamp(),
      })
      .then(() => {
        writeState(currentState);
      })
      .catch(() => {});
  });

  const markActive = () => {
    lastActiveAt = Date.now();
    if (currentState !== 'online' && !document.hidden) {
      currentState = 'online';
      writeState('online');
    }
  };

  const handleVisibility = () => {
    if (document.hidden) {
      currentState = 'inactive';
      writeState('inactive');
    } else {
      markActive();
    }
  };

  const heartbeat = window.setInterval(() => {
    if (document.hidden || Date.now() - lastActiveAt > IDLE_THRESHOLD_MS) {
      currentState = 'inactive';
      writeState('inactive');
    } else {
      currentState = 'online';
      writeState('online');
    }
  }, HEARTBEAT_INTERVAL_MS);

  window.addEventListener('pointerdown', markActive, { passive: true });
  window.addEventListener('keydown', markActive, { passive: true });
  document.addEventListener('visibilitychange', handleVisibility);

  return () => {
    stopped = true;
    unsubConnected();
    window.clearInterval(heartbeat);
    window.removeEventListener('pointerdown', markActive);
    window.removeEventListener('keydown', markActive);
    document.removeEventListener('visibilitychange', handleVisibility);
    void set(connRef, {
      sessionId: params.sessionId,
      state: 'offline',
      deviceCategory: params.deviceCategory,
      browserCategory: params.browserCategory,
      lastSeen: serverTimestamp(),
    }).catch(() => {});
  };
}

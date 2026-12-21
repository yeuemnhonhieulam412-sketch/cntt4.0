import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateUserPresence,
  HEARTBEAT_TIMEOUT_MS,
  summarizePresenceSnapshot,
} from './presence.ts';

test('returns unknown honestly when RTDB is not configured', () => {
  const res = aggregateUserPresence({
    uid: 'u1',
    rtdbConfigured: false,
    connections: [{ sessionId: 's1', state: 'online', lastSeenMs: Date.now() }],
  });
  assert.equal(res.state, 'unknown');
  assert.equal(res.activeConnectionCount, 0);

  const summary = summarizePresenceSnapshot({ rtdbConfigured: false, users: [res] });
  assert.equal(summary.status, 'UNKNOWN');
  assert.equal(summary.onlineCount, null);
  assert.equal(summary.unknownCount, 1);
});

test('never marks user offline while another device connection is still online', () => {
  const now = 1_700_000_000_000;
  const res = aggregateUserPresence({
    uid: 'u1',
    rtdbConfigured: true,
    nowMs: now,
    connections: [
      { sessionId: 'mobile-1', state: 'offline', lastSeenMs: now - 5_000, deviceCategory: 'Mobile' },
      { sessionId: 'desktop-1', state: 'online', lastSeenMs: now - 10_000, deviceCategory: 'Desktop', browserCategory: 'Chrome' },
    ],
  });
  assert.equal(res.state, 'online');
  assert.equal(res.onlineConnectionCount, 1);
  assert.equal(res.activeConnectionCount, 1);
  assert.deepEqual(res.devices, ['Desktop (Chrome)']);
});

test('transitions to inactive when only valid inactive connections remain', () => {
  const now = 1_700_000_000_000;
  const res = aggregateUserPresence({
    uid: 'u1',
    rtdbConfigured: true,
    nowMs: now,
    connections: [
      { sessionId: 's1', state: 'offline', lastSeenMs: now - 2_000 },
      { sessionId: 's2', state: 'inactive', lastSeenMs: now - 60_000, deviceCategory: 'Tablet' },
    ],
  });
  assert.equal(res.state, 'inactive');
  assert.equal(res.inactiveConnectionCount, 1);
});

test('marks user offline when all heartbeats have expired', () => {
  const now = 1_700_000_000_000;
  const res = aggregateUserPresence({
    uid: 'u1',
    rtdbConfigured: true,
    nowMs: now,
    connections: [
      { sessionId: 's1', state: 'online', lastSeenMs: now - HEARTBEAT_TIMEOUT_MS - 1_000 },
    ],
  });
  assert.equal(res.state, 'offline');
  assert.equal(res.activeConnectionCount, 0);
  assert.equal(res.lastSeenAt, new Date(now - HEARTBEAT_TIMEOUT_MS - 1_000).toISOString());
});

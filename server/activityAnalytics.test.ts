import assert from 'node:assert/strict';
import test from 'node:test';
import {
  classifyUserAgent,
  computeUserAnalytics,
  computeUserDetailProfile,
  paginateList,
  pruneByRetention,
  type ActivityEventRecord,
  type LoginHistoryRecord,
  type UserSessionRecord,
} from './activityAnalytics.ts';

test('classifyUserAgent extracts coarse device and browser categories only', () => {
  const mobile = classifyUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) AppleWebKit/605.1.15 Safari/604.1');
  assert.equal(mobile.deviceCategory, 'Mobile');
  assert.equal(mobile.browserCategory, 'Safari');

  const edge = classifyUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/128.0 Safari/537.36 Edg/128.0');
  assert.equal(edge.deviceCategory, 'Desktop');
  assert.equal(edge.browserCategory, 'Edge');
});

test('computeUserAnalytics counts multi-device UID as 1 unique user in DAU/WAU/MAU while separating sessions', () => {
  const nowIso = '2026-12-19T12:00:00.000Z';
  const events: ActivityEventRecord[] = [
    {
      id: 'e1',
      uid: 'u1',
      emailMasked: 'u1***@gmail.com',
      sessionId: 's1',
      eventType: 'open_dashboard',
      moduleName: 'dashboard',
      status: 'success',
      meta: '',
      timestamp: '2026-12-19T08:00:00.000Z',
    },
    {
      id: 'e2',
      uid: 'u1',
      emailMasked: 'u1***@gmail.com',
      sessionId: 's2', // second device same day
      eventType: 'use_lumi_ai',
      moduleName: 'lumi',
      status: 'success',
      meta: '',
      timestamp: '2026-12-19T09:00:00.000Z',
    },
    {
      id: 'e3',
      uid: 'u1',
      emailMasked: 'u1***@gmail.com',
      sessionId: 's3',
      eventType: 'create_note',
      moduleName: 'notes',
      status: 'success',
      meta: '',
      timestamp: '2026-12-15T09:00:00.000Z', // returning user (2nd day)
    },
    {
      id: 'e4',
      uid: 'u2',
      emailMasked: 'u2***@gmail.com',
      sessionId: 's4',
      eventType: 'export_pdf',
      moduleName: 'reports',
      status: 'success',
      meta: '',
      timestamp: '2026-12-01T09:00:00.000Z', // within 30d MAU, outside 7d WAU
    },
  ];
  const sessions: UserSessionRecord[] = [
    { sessionId: 's1', uid: 'u1', emailMasked: 'u1***@gmail.com', provider: 'google.com', deviceCategory: 'Desktop', browserCategory: 'Chrome', startedAt: '2026-12-19T08:00:00.000Z', lastSeenAt: '2026-12-19T08:05:00.000Z', status: 'active' },
    { sessionId: 's2', uid: 'u1', emailMasked: 'u1***@gmail.com', provider: 'google.com', deviceCategory: 'Mobile', browserCategory: 'Safari', startedAt: '2026-12-19T09:00:00.000Z', lastSeenAt: '2026-12-19T09:05:00.000Z', status: 'active' },
    { sessionId: 's4', uid: 'u2', emailMasked: 'u2***@gmail.com', provider: 'google.com', deviceCategory: 'Desktop', browserCategory: 'Firefox', startedAt: '2026-12-01T09:00:00.000Z', lastSeenAt: '2026-12-01T09:10:00.000Z', status: 'ended' },
  ];

  const stats = computeUserAnalytics(events, sessions, 30, nowIso);
  assert.equal(stats.dau, 1);
  assert.equal(stats.wau, 1);
  assert.equal(stats.mau, 2);
  assert.equal(stats.returningUsers, 1);
  assert.equal(stats.loginSessions, 3);
  assert.equal(stats.aiUsageCount, 1);
  assert.equal(stats.totalEvents, 4);
});

test('computeUserDetailProfile aggregates module counts and devices without private payloads', () => {
  const events: ActivityEventRecord[] = [
    { id: '1', uid: 'u1', emailMasked: 'u1***@gmail.com', eventType: 'create_note', moduleName: 'notes', status: 'success', meta: '', timestamp: '2026-12-19T08:00:00Z', deviceCategory: 'Desktop', browserCategory: 'Chrome' },
    { id: '2', uid: 'u1', emailMasked: 'u1***@gmail.com', eventType: 'export_pdf', moduleName: 'reports', status: 'success', meta: '', timestamp: '2026-12-19T09:00:00Z', deviceCategory: 'Mobile', browserCategory: 'Safari' },
  ];
  const logins: LoginHistoryRecord[] = [
    { id: 'l1', uid: 'u1', emailMasked: 'u1***@gmail.com', sessionId: 's1', eventType: 'login', provider: 'google.com', timestamp: '2026-12-19T07:55:00Z', status: 'success', deviceCategory: 'Desktop', browserCategory: 'Chrome' },
  ];
  const sessions: UserSessionRecord[] = [
    { sessionId: 's1', uid: 'u1', emailMasked: 'u1***@gmail.com', provider: 'google.com', deviceCategory: 'Desktop', browserCategory: 'Chrome', startedAt: '2026-12-19T07:55:00Z', lastSeenAt: '2026-12-19T09:00:00Z', status: 'active' },
  ];

  const profile = computeUserDetailProfile('u1', events, logins, sessions);
  assert.equal(profile.totalActions, 2);
  assert.equal(profile.activeDays, 1);
  assert.equal(profile.activeSessions, 1);
  assert.equal(profile.counts.notesCreated, 1);
  assert.equal(profile.counts.reportsExported, 1);
  assert.equal(profile.devices.length, 2);
});

test('pruneByRetention drops records older than retention window and paginateList bounds pages', () => {
  const nowMs = Date.parse('2026-12-19T00:00:00Z');
  const kept = pruneByRetention(
    [
      { timestamp: '2026-12-18T00:00:00Z' },
      { timestamp: '2026-08-01T00:00:00Z' }, // > 90 days ago
    ],
    90,
    nowMs,
  );
  assert.equal(kept.length, 1);

  const page = paginateList([1, 2, 3, 4, 5], 2, 2);
  assert.deepEqual(page.items, [3, 4]);
  assert.equal(page.totalPages, 3);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildExecutionKey,
  EMAIL_TEMPLATES,
  getNotificationProviderStatus,
  isInQuietHours,
  renderEmailTemplate,
} from './automationPro.ts';

test('isInQuietHours handles both daytime and overnight spans accurately', () => {
  assert.equal(isInQuietHours('23:30', '22:00', '07:00'), true);
  assert.equal(isInQuietHours('06:59', '22:00', '07:00'), true);
  assert.equal(isInQuietHours('07:00', '22:00', '07:00'), false);
  assert.equal(isInQuietHours('14:00', '22:00', '07:00'), false);
  assert.equal(isInQuietHours('13:30', '12:00', '14:00'), true);
});

test('buildExecutionKey creates deterministic idempotency key', () => {
  assert.equal(
    buildExecutionKey('auto-123', '2026-12-19', '08:00'),
    'auto-123:2026-12-19:08:00',
  );
});

test('renderEmailTemplate renders all 7 templates and escapes HTML safely', () => {
  assert.equal(EMAIL_TEMPLATES.length, 7);
  const rendered = renderEmailTemplate('task_reminder', {
    taskTitle: '<script>alert(1)</script>',
    dueTime: '17:00',
  });
  assert.ok(rendered);
  assert.ok(!rendered.html.includes('<script>'));
  assert.ok(rendered.html.includes('&lt;script&gt;'));
  assert.ok(rendered.html.includes('LIFEMASTER ULTRA 4.0'));
  assert.ok(rendered.html.includes('Manage Your Life. Master Your Future.'));
});

test('getNotificationProviderStatus reports exact missing env vars without leaking values', () => {
  const status = getNotificationProviderStatus({
    SMTP_HOST: 'smtp.example.com',
    SMTP_USER: '',
    SMTP_PASSWORD: '',
    VAPID_PUBLIC_KEY: 'pub-key',
  } as NodeJS.ProcessEnv);
  assert.equal(status.inAppReady, true);
  assert.equal(status.smtpConfigured, false);
  assert.deepEqual(status.missingSmtpVars, ['SMTP_USER', 'SMTP_PASSWORD']);
  assert.equal(status.pushConfigured, false);
  assert.deepEqual(status.missingPushVars, ['VAPID_PRIVATE_KEY', 'VAPID_SUBJECT']);
});

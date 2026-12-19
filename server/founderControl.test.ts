import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_SYSTEM_CONFIG,
  canActorManageTargetAccount,
  evaluatePasswordStrength,
  getPasswordStatusLabel,
  sanitizeSystemConfigPatch,
  validateActionReason,
  validateResetEmailInput,
} from './founderControl.ts';
import { evaluateCallerAccess } from './rbac.ts';

const FOUNDER_EMAIL = 'founder.example@gmail.com';
const USER_EMAIL = 'user.example@gmail.com';

test('founder=true custom claim grants Founder Super Admin access', () => {
  const access = evaluateCallerAccess(
    {
      uid: 'f1',
      email: FOUNDER_EMAIL,
      email_verified: true,
      role: 'super_admin',
      founder: true,
    },
    '',
  );
  assert.equal(access.isFounder, true);
  assert.equal(access.isSuperAdmin, true);
  assert.equal(access.claimFounder, true);
  assert.equal(access.claimSource, 'custom_claim');
});

test('canActorManageTargetAccount blocks non-admin and protects Founder account from locking', () => {
  const founder = evaluateCallerAccess(
    { uid: 'f1', email: FOUNDER_EMAIL, email_verified: true, role: 'super_admin', founder: true },
    FOUNDER_EMAIL,
  );
  const regularUser = evaluateCallerAccess(
    { uid: 'u1', email: USER_EMAIL, email_verified: true },
    FOUNDER_EMAIL,
  );

  assert.equal(
    canActorManageTargetAccount({ actor: regularUser, targetUid: 'u2', targetIsFounder: false }).ok,
    false,
  );
  assert.equal(
    canActorManageTargetAccount({ actor: founder, targetUid: 'f1', targetIsFounder: true }).ok,
    false,
  );
  assert.equal(
    canActorManageTargetAccount({ actor: founder, targetUid: 'u2', targetIsFounder: true }).ok,
    false,
  );
  assert.equal(
    canActorManageTargetAccount({ actor: founder, targetUid: 'u2', targetIsFounder: false }).ok,
    true,
  );
});

test('getPasswordStatusLabel reports Google Sign-In honestly and never returns secrets', () => {
  assert.equal(getPasswordStatusLabel(['google.com']), 'Không áp dụng (Google Sign-In)');
  assert.equal(getPasswordStatusLabel(['password']), 'Đã thiết lập');
  assert.equal(getPasswordStatusLabel([]), 'Chưa xác định');
});

test('evaluatePasswordStrength scores weak and strong passwords accurately', () => {
  assert.equal(evaluatePasswordStrength('1234').score, 0);
  assert.equal(evaluatePasswordStrength('Abcd1234!@#$').score, 4);
  assert.equal(evaluatePasswordStrength('Abcd1234!@#$').label, 'Rất mạnh');
});

test('validateActionReason and validateResetEmailInput enforce safe inputs', () => {
  assert.equal(validateActionReason('no').ok, false);
  assert.equal(validateActionReason('Vi phạm chính sách bảo mật').ok, true);
  assert.equal(validateResetEmailInput('bad-email').ok, false);
  assert.equal(validateResetEmailInput('User@Example.com').email, 'user@example.com');
});

test('sanitizeSystemConfigPatch bounds AI limit and always enforces email verification', () => {
  const bad = sanitizeSystemConfigPatch({ defaultDailyAiLimit: 99999 }, DEFAULT_SYSTEM_CONFIG, 'f1');
  assert.equal(bad.ok, false);

  const ok = sanitizeSystemConfigPatch(
    {
      defaultDailyAiLimit: 120,
      requireEmailVerification: false, // must be forced true
      maintenanceMode: true,
      maintenanceMessage: 'Bảo trì định kỳ',
    },
    DEFAULT_SYSTEM_CONFIG,
    'f1',
  );
  assert.equal(ok.ok, true);
  assert.equal(ok.config?.defaultDailyAiLimit, 120);
  assert.equal(ok.config?.requireEmailVerification, true);
  assert.equal(ok.config?.maintenanceMode, true);
});

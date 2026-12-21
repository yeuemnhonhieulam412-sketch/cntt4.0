import assert from 'node:assert/strict';
import test from 'node:test';
import {
  FOUNDER_FULL_NAME,
  FOUNDER_TRANSFER_PHRASE,
  evaluateCallerAccess,
  validateFounderTransferRequest,
  validateRoleChangeRequest,
} from './rbac.ts';

const FOUNDER_EMAIL = 'founder.example@gmail.com';
const USER_EMAIL = 'member.example@gmail.com';

test('Founder verified email matching FOUNDER_ADMIN_EMAIL gets super_admin bootstrap access', () => {
  const access = evaluateCallerAccess(
    {
      uid: 'uid-founder-1',
      email: 'Founder.Example@gmail.com',
      email_verified: true,
      name: 'Anything',
    },
    FOUNDER_EMAIL,
  );
  assert.equal(access.role, 'super_admin');
  assert.equal(access.isSuperAdmin, true);
  assert.equal(access.isAdmin, true);
  assert.equal(access.isFounder, true);
  assert.equal(access.claimSource, 'founder_env_match');
  assert.equal(access.founderDisplayName, FOUNDER_FULL_NAME);
});

test('Unverified email matching FOUNDER_ADMIN_EMAIL is denied super_admin', () => {
  const access = evaluateCallerAccess(
    {
      uid: 'uid-founder-unverified',
      email: FOUNDER_EMAIL,
      email_verified: false,
    },
    FOUNDER_EMAIL,
  );
  assert.equal(access.role, 'user');
  assert.equal(access.isSuperAdmin, false);
  assert.equal(access.isAdmin, false);
  assert.equal(access.founderDisplayName, undefined);
});

test('Spoofed displayName matching founder name does NOT grant super_admin', () => {
  const access = evaluateCallerAccess(
    {
      uid: 'uid-spoof',
      email: USER_EMAIL,
      email_verified: true,
      name: FOUNDER_FULL_NAME,
    },
    FOUNDER_EMAIL,
  );
  assert.equal(access.role, 'user');
  assert.equal(access.isSuperAdmin, false);
  assert.equal(access.isAdmin, false);
  assert.equal(access.founderDisplayName, undefined);
});

test('Regular verified user without custom claim is strictly role=user', () => {
  const access = evaluateCallerAccess(
    {
      uid: 'uid-user-1',
      email: USER_EMAIL,
      email_verified: true,
    },
    FOUNDER_EMAIL,
  );
  assert.equal(access.role, 'user');
  assert.equal(access.isSuperAdmin, false);
  assert.equal(access.isAdmin, false);
  assert.equal(access.claimSource, 'none');
});

test('Missing FOUNDER_ADMIN_EMAIL fails closed and grants no founder privileges', () => {
  const access = evaluateCallerAccess(
    {
      uid: 'uid-founder-1',
      email: FOUNDER_EMAIL,
      email_verified: true,
    },
    '',
  );
  assert.equal(access.role, 'user');
  assert.equal(access.isSuperAdmin, false);
  assert.equal(access.isFounder, false);
});

test('Custom Claim role=super_admin grants super_admin access', () => {
  const access = evaluateCallerAccess(
    {
      uid: 'uid-claim-super',
      email: FOUNDER_EMAIL,
      email_verified: true,
      role: 'super_admin',
    },
    FOUNDER_EMAIL,
  );
  assert.equal(access.isSuperAdmin, true);
  assert.equal(access.claimRole, 'super_admin');
  assert.equal(access.claimSource, 'custom_claim');
});

test('Custom Claim role=admin grants admin only, not super_admin', () => {
  const access = evaluateCallerAccess(
    {
      uid: 'uid-claim-admin',
      email: USER_EMAIL,
      email_verified: true,
      role: 'admin',
    },
    FOUNDER_EMAIL,
  );
  assert.equal(access.role, 'admin');
  assert.equal(access.isAdmin, true);
  assert.equal(access.isModerator, true);
  assert.equal(access.isSuperAdmin, false);
  assert.equal(access.claimSource, 'custom_claim');
});

test('Custom Claim role=moderator grants moderator only, not admin or super_admin', () => {
  const access = evaluateCallerAccess(
    {
      uid: 'uid-claim-mod',
      email: USER_EMAIL,
      email_verified: true,
      role: 'moderator',
    },
    FOUNDER_EMAIL,
  );
  assert.equal(access.role, 'moderator');
  assert.equal(access.isModerator, true);
  assert.equal(access.isAdmin, false);
  assert.equal(access.isSuperAdmin, false);
  assert.equal(access.claimSource, 'custom_claim');
});

test('validateRoleChangeRequest blocks non-super_admin, self-change, and super_admin promotion', () => {
  const normalUser = evaluateCallerAccess(
    { uid: 'u1', email: USER_EMAIL, email_verified: true },
    FOUNDER_EMAIL,
  );
  const superAdmin = evaluateCallerAccess(
    { uid: 'f1', email: FOUNDER_EMAIL, email_verified: true, role: 'super_admin' },
    FOUNDER_EMAIL,
  );
  const moderator = evaluateCallerAccess(
    { uid: 'm1', email: USER_EMAIL, email_verified: true, role: 'moderator' },
    FOUNDER_EMAIL,
  );

  assert.equal(
    validateRoleChangeRequest({ caller: normalUser, targetUid: 'u2', targetRole: 'admin' }).ok,
    false,
  );
  assert.equal(
    validateRoleChangeRequest({ caller: moderator, targetUid: 'u2', targetRole: 'admin' }).ok,
    false,
  );
  assert.equal(
    validateRoleChangeRequest({ caller: superAdmin, targetUid: 'f1', targetRole: 'user' }).ok,
    false,
  );
  assert.equal(
    validateRoleChangeRequest({ caller: superAdmin, targetUid: 'u2', targetRole: 'super_admin' }).ok,
    false,
  );
  assert.equal(
    validateRoleChangeRequest({ caller: superAdmin, targetUid: 'u2', targetRole: 'admin' }).ok,
    true,
  );
  assert.equal(
    validateRoleChangeRequest({ caller: superAdmin, targetUid: 'u2', targetRole: 'moderator' }).ok,
    true,
  );
});

test('validateFounderTransferRequest enforces exact current email and confirmation phrase', () => {
  const superAdmin = evaluateCallerAccess(
    { uid: 'f1', email: FOUNDER_EMAIL, email_verified: true, role: 'super_admin' },
    FOUNDER_EMAIL,
  );

  assert.equal(
    validateFounderTransferRequest({
      caller: superAdmin,
      configuredFounderEmail: FOUNDER_EMAIL,
      currentEmailConfirmation: USER_EMAIL,
      newEmail: 'new.owner@gmail.com',
      confirmPhrase: FOUNDER_TRANSFER_PHRASE,
    }).ok,
    false,
  );

  assert.equal(
    validateFounderTransferRequest({
      caller: superAdmin,
      configuredFounderEmail: FOUNDER_EMAIL,
      currentEmailConfirmation: FOUNDER_EMAIL,
      newEmail: 'new.owner@gmail.com',
      confirmPhrase: 'wrong',
    }).ok,
    false,
  );

  assert.equal(
    validateFounderTransferRequest({
      caller: superAdmin,
      configuredFounderEmail: FOUNDER_EMAIL,
      currentEmailConfirmation: FOUNDER_EMAIL,
      newEmail: 'new.owner@gmail.com',
      confirmPhrase: FOUNDER_TRANSFER_PHRASE,
    }).ok,
    true,
  );
});

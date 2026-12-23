import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateLoginPortalRole,
  setLoginRoleCheckInFlight,
  isLoginRoleCheckInFlight,
  setPendingAuthMismatchError,
  consumePendingAuthMismatchError,
} from '../src/utils/authHelpers.ts';

test('Faculty can only sign in under Faculty login section', () => {
  assert.equal(
    validateLoginPortalRole({
      selectedRole: 'Faculty',
      accountRole: 'Faculty',
      approvalStatus: 'approved',
      isDesignatedAdmin: false,
    }).allowed,
    true
  );

  for (const wrong of ['Student', 'Director']) {
    const res = validateLoginPortalRole({
      selectedRole: wrong,
      accountRole: 'Faculty',
      approvalStatus: 'approved',
      isDesignatedAdmin: false,
    });
    assert.equal(res.allowed, false);
    assert.equal(res.expectedRole, 'Faculty');
    assert.match(res.message || '', /Faculty/i);
  }
});

test('Director can only sign in under Director login section', () => {
  assert.equal(
    validateLoginPortalRole({
      selectedRole: 'Director',
      accountRole: 'Director',
      approvalStatus: 'approved',
      isDesignatedAdmin: false,
    }).allowed,
    true
  );

  for (const wrong of ['Student', 'Faculty']) {
    const res = validateLoginPortalRole({
      selectedRole: wrong,
      accountRole: 'Director',
      approvalStatus: 'approved',
      isDesignatedAdmin: false,
    });
    assert.equal(res.allowed, false);
    assert.equal(res.expectedRole, 'Director');
    assert.match(res.message || '', /Director/i);
  }
});

test('Pending Director request rejects mismatching Faculty or Student login tabs', () => {
  const res = validateLoginPortalRole({
    selectedRole: 'Faculty',
    accountRole: 'Student',
    requestedRole: 'Director',
    approvalStatus: 'pending',
    isDesignatedAdmin: false,
  });
  assert.equal(res.allowed, false);
  assert.equal(res.expectedRole, 'Director');
  assert.match(res.message || '', /Invalid user/i);
  assert.match(res.message || '', /pending Director/i);
});

test('Student can only sign in under Student category and gets Invalid user error otherwise', () => {
  assert.equal(
    validateLoginPortalRole({
      selectedRole: 'Student',
      accountRole: 'Student',
      accountCategory: 'Student',
      approvalStatus: 'approved',
      isDesignatedAdmin: false,
    }).allowed,
    true
  );

  for (const wrong of ['Faculty', 'Director']) {
    const res = validateLoginPortalRole({
      selectedRole: wrong,
      accountRole: 'Student',
      accountCategory: 'Student',
      approvalStatus: 'approved',
      isDesignatedAdmin: false,
    });
    assert.equal(res.allowed, false);
    assert.equal(res.expectedRole, 'Student');
    assert.match(res.message || '', /Invalid user/i);
    assert.match(res.message || '', /Student/i);
  }
});

test('Designated Admin/Director account can only sign in under Director category', () => {
  assert.equal(
    validateLoginPortalRole({
      selectedRole: 'Director',
      accountRole: 'Admin',
      isDesignatedAdmin: true,
    }).allowed,
    true
  );

  for (const wrong of ['Student', 'Faculty']) {
    const res = validateLoginPortalRole({
      selectedRole: wrong,
      accountRole: 'Admin',
      isDesignatedAdmin: true,
    });
    assert.equal(res.allowed, false);
    assert.equal(res.expectedRole, 'Director');
    assert.match(res.message || '', /Invalid user/i);
    assert.match(res.message || '', /Director/i);
  }
});

test('Saved accountCategory is strictly matched at login', () => {
  const mismatch = validateLoginPortalRole({
    selectedRole: 'Student',
    accountRole: 'Student',
    accountCategory: 'Director',
    approvalStatus: 'approved',
    isDesignatedAdmin: false,
  });
  assert.equal(mismatch.allowed, false);
  assert.equal(mismatch.expectedRole, 'Director');
  assert.match(mismatch.message || '', /Invalid user/i);
});

test('Login role verification gate and mismatch error behave atomically', () => {
  assert.equal(isLoginRoleCheckInFlight(), false);
  setLoginRoleCheckInFlight(true);
  assert.equal(isLoginRoleCheckInFlight(), true);
  setLoginRoleCheckInFlight(false);
  assert.equal(isLoginRoleCheckInFlight(), false);

  setPendingAuthMismatchError('Role mismatch error');
  assert.equal(consumePendingAuthMismatchError(), 'Role mismatch error');
  assert.equal(consumePendingAuthMismatchError(), null);
});

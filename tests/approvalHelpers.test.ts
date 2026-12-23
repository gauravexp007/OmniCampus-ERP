import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isVerifiedAdminDecision,
  resolveEffectiveApprovalState,
  mergeRoleApprovalRequest,
} from '../src/utils/approvalHelpers.ts';
import { ADMIN_EMAIL, SECONDARY_ADMIN_EMAIL } from '../src/lib/adminConfig.ts';
import type { RoleApprovalRequest } from '../src/types.ts';

test('isVerifiedAdminDecision only trusts designated admin reviewer emails', () => {
  assert.equal(
    isVerifiedAdminDecision({
      requestStatus: 'approved',
      reviewedBy: ADMIN_EMAIL,
      reviewedAt: '2026-12-05T11:30:00.000Z',
    }),
    true
  );
  assert.equal(
    isVerifiedAdminDecision({
      requestStatus: 'rejected',
      reviewedBy: SECONDARY_ADMIN_EMAIL.toUpperCase(),
      reviewedAt: '2026-12-05T11:30:00.000Z',
    }),
    true
  );
  assert.equal(
    isVerifiedAdminDecision({
      requestStatus: 'approved',
      reviewedBy: 'attacker@gmail.com',
      reviewedAt: '2026-12-05T11:30:00.000Z',
    }),
    false
  );
  assert.equal(
    isVerifiedAdminDecision({
      requestStatus: 'pending',
      reviewedBy: ADMIN_EMAIL,
    }),
    false
  );
});

test('resolveEffectiveApprovalState unlocks pending requester when Admin approval exists in decision notification', () => {
  const result = resolveEffectiveApprovalState({
    isDesignatedAdmin: false,
    userDocRole: 'Student',
    userDocStatus: 'pending',
    userDocSignupRequestAt: '2026-12-05T11:00:00.000Z',
    decisionMeta: {
      requestUid: 'uid-abhishek',
      requestedRole: 'Student',
      requestStatus: 'approved',
      reviewedBy: ADMIN_EMAIL,
      reviewedAt: '2026-12-05T11:30:00.000Z',
      employeeId: 'STU-2026-1868',
    },
  });

  assert.equal(result.approvalStatus, 'approved');
  assert.equal(result.role, 'Student');
  assert.equal(result.approvedBy, ADMIN_EMAIL);
  assert.equal(result.employeeId, 'STU-2026-1868');
  assert.equal(result.needsUserDocSelfSync, true);
});

test('resolveEffectiveApprovalState ignores forged non-admin approval decisions', () => {
  const result = resolveEffectiveApprovalState({
    isDesignatedAdmin: false,
    userDocRole: 'Faculty',
    userDocStatus: 'pending',
    userDocSignupRequestAt: '2026-12-05T11:00:00.000Z',
    decisionMeta: {
      requestUid: 'uid-attacker',
      requestedRole: 'Faculty',
      requestStatus: 'approved',
      reviewedBy: 'random-user@gmail.com',
      reviewedAt: '2026-12-05T11:30:00.000Z',
    },
  });

  assert.equal(result.approvalStatus, 'pending');
  assert.equal(result.needsUserDocSelfSync, false);
});

test('resolveEffectiveApprovalState honors newer resubmission after rejection', () => {
  const result = resolveEffectiveApprovalState({
    isDesignatedAdmin: false,
    userDocRole: 'Faculty',
    userDocStatus: 'pending',
    userDocSignupRequestAt: '2026-12-05T12:00:00.000Z',
    decisionMeta: {
      requestUid: 'uid-resubmit',
      requestedRole: 'Faculty',
      requestStatus: 'rejected',
      reviewedBy: ADMIN_EMAIL,
      reviewedAt: '2026-12-05T11:30:00.000Z',
      rejectedReason: 'Missing ID',
    },
  });

  assert.equal(result.approvalStatus, 'pending');
  assert.equal(result.needsUserDocSelfSync, false);
});

test('mergeRoleApprovalRequest prevents stale pending /users doc from downgrading Admin-approved decision', () => {
  const approvedDecision: RoleApprovalRequest = {
    id: 'uid-abhishek',
    uid: 'uid-abhishek',
    name: 'Abhishek Rawat',
    email: 'arawat4649@gmail.com',
    requestedRole: 'Student',
    department: 'Computer Science & Engineering',
    designation: 'Student',
    employeeId: 'STU-2026-1868',
    status: 'approved',
    reviewedBy: ADMIN_EMAIL,
    reviewedAt: '2026-12-05T11:35:00.000Z',
    createdAt: '2026-12-05T11:00:00.000Z',
  };

  const staleUserDocPending: RoleApprovalRequest = {
    id: 'uid-abhishek',
    uid: 'uid-abhishek',
    name: 'Abhishek Rawat',
    email: 'arawat4649@gmail.com',
    requestedRole: 'Student',
    department: 'Computer Science & Engineering',
    designation: 'Student',
    employeeId: 'STU-2026-1868',
    status: 'pending',
    createdAt: '2026-12-05T11:00:00.000Z',
  };

  const merged = mergeRoleApprovalRequest(approvedDecision, staleUserDocPending);
  assert.equal(merged.status, 'approved');
  assert.equal(merged.reviewedBy, ADMIN_EMAIL);
});

import { isDesignatedAdminEmail } from '../lib/adminConfig';
import type { ApprovalStatus, RequestableUserRole, RoleApprovalRequest, UserRole } from '../types';

export interface RoleDecisionMetadata {
  requestUid?: string;
  requestedRole?: RequestableUserRole;
  applicantName?: string;
  applicantEmail?: string;
  department?: string;
  designation?: string;
  employeeId?: string;
  requestStatus?: ApprovalStatus;
  reviewedBy?: string;
  reviewedAt?: string;
  rejectedReason?: string;
  authProvider?: 'password' | 'google';
  createdAt?: string;
}

function parseIsoMs(iso?: string): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? 0 : ms;
}

export function isVerifiedAdminDecision(meta?: RoleDecisionMetadata | null): boolean {
  if (!meta) return false;
  if (meta.requestStatus !== 'approved' && meta.requestStatus !== 'rejected') {
    return false;
  }
  return isDesignatedAdminEmail(meta.reviewedBy);
}

export interface EffectiveApprovalResolution {
  approvalStatus: ApprovalStatus;
  role: UserRole;
  approvedBy: string;
  approvedAt: string;
  rejectedReason: string;
  employeeId?: string;
  needsUserDocSelfSync: boolean;
}

/**
 * Resolves the authoritative approval status for a user by combining their `/users/{uid}` document
 * with any verified Admin decision stored in `/notifications/role-req-{uid}` (or directory record).
 *
 * This guarantees that even when Firestore rules restrict `/users/{otherUid}` writes to the owner,
 * an Admin's approval saved in the database immediately unlocks the requester's account and allows
 * the requester to self-sync their own `/users/{uid}` document on load or login.
 */
export function resolveEffectiveApprovalState(params: {
  isDesignatedAdmin: boolean;
  userDocRole?: UserRole;
  userDocStatus?: string;
  userDocSignupRequestAt?: string;
  userDocApprovedBy?: string;
  userDocApprovedAt?: string;
  userDocRejectedReason?: string;
  userDocIdNumber?: string;
  decisionMeta?: RoleDecisionMetadata | null;
  approvedDirectoryRecord?: {
    role?: UserRole;
    approvedBy?: string;
    approvedAt?: string;
    idNumber?: string;
  } | null;
}): EffectiveApprovalResolution {
  const fallbackRole: UserRole = params.isDesignatedAdmin
    ? 'Admin'
    : params.userDocRole === 'Director'
    ? 'Director'
    : params.userDocRole === 'Faculty'
    ? 'Faculty'
    : 'Student';

  if (params.isDesignatedAdmin) {
    return {
      approvalStatus: 'approved',
      role: 'Admin',
      approvedBy: params.userDocApprovedBy || '',
      approvedAt: params.userDocApprovedAt || '',
      rejectedReason: '',
      employeeId: params.userDocIdNumber,
      needsUserDocSelfSync: false,
    };
  }

  const baseStatus: ApprovalStatus =
    params.userDocStatus === 'pending' ||
    params.userDocStatus === 'rejected' ||
    params.userDocStatus === 'approved'
      ? params.userDocStatus
      : 'approved';

  const signupMs = parseIsoMs(params.userDocSignupRequestAt);

  // 1. Verified Admin decision in notifications/role-req-{uid}
  if (isVerifiedAdminDecision(params.decisionMeta)) {
    const meta = params.decisionMeta!;
    const reviewedMs = parseIsoMs(meta.reviewedAt);
    const isNewerResubmission =
      baseStatus === 'pending' && signupMs > 0 && reviewedMs > 0 && signupMs > reviewedMs + 1000;

    if (!isNewerResubmission) {
      const resolvedRole: UserRole =
        meta.requestedRole === 'Director' ||
        meta.requestedRole === 'Faculty' ||
        meta.requestedRole === 'Student'
          ? meta.requestedRole
          : fallbackRole;

      const decisionStatus = meta.requestStatus as ApprovalStatus;
      return {
        approvalStatus: decisionStatus,
        role: resolvedRole,
        approvedBy: meta.reviewedBy || params.userDocApprovedBy || '',
        approvedAt: meta.reviewedAt || params.userDocApprovedAt || '',
        rejectedReason:
          decisionStatus === 'rejected'
            ? meta.rejectedReason || params.userDocRejectedReason || ''
            : '',
        employeeId: meta.employeeId || params.userDocIdNumber,
        needsUserDocSelfSync: baseStatus !== decisionStatus || fallbackRole !== resolvedRole,
      };
    }
  }

  // 2. Fallback: Verified Admin-approved directory record in /students/{uid} or /faculty/{uid}
  if (
    baseStatus === 'pending' &&
    params.approvedDirectoryRecord &&
    isDesignatedAdminEmail(params.approvedDirectoryRecord.approvedBy)
  ) {
    const dirApprovedMs = parseIsoMs(params.approvedDirectoryRecord.approvedAt);
    const isNewerResubmission =
      signupMs > 0 && dirApprovedMs > 0 && signupMs > dirApprovedMs + 1000;

    if (!isNewerResubmission) {
      const dirRole = params.approvedDirectoryRecord.role || fallbackRole;
      return {
        approvalStatus: 'approved',
        role: dirRole,
        approvedBy: params.approvedDirectoryRecord.approvedBy || '',
        approvedAt: params.approvedDirectoryRecord.approvedAt || '',
        rejectedReason: '',
        employeeId: params.approvedDirectoryRecord.idNumber || params.userDocIdNumber,
        needsUserDocSelfSync: true,
      };
    }
  }

  return {
    approvalStatus: baseStatus,
    role: fallbackRole,
    approvedBy: params.userDocApprovedBy || '',
    approvedAt: params.userDocApprovedAt || '',
    rejectedReason: params.userDocRejectedReason || '',
    employeeId: params.userDocIdNumber,
    needsUserDocSelfSync: false,
  };
}

/**
 * Merges role approval requests from multiple Firestore sources (`/notifications/role-req-*`,
 * `/role_requests`, `/users`) without letting a stale `users/{uid}` document (`pending`)
 * overwrite an Admin-reviewed `approved` or `rejected` decision.
 */
export function mergeRoleApprovalRequest(
  existing: RoleApprovalRequest | undefined,
  incoming: RoleApprovalRequest
): RoleApprovalRequest {
  if (!existing) return incoming;

  const existingAdminReviewed =
    (existing.status === 'approved' || existing.status === 'rejected') &&
    isDesignatedAdminEmail(existing.reviewedBy);
  const incomingAdminReviewed =
    (incoming.status === 'approved' || incoming.status === 'rejected') &&
    isDesignatedAdminEmail(incoming.reviewedBy);

  const existingReviewedMs = parseIsoMs(existing.reviewedAt || existing.updatedAt);
  const incomingReviewedMs = parseIsoMs(incoming.reviewedAt || incoming.updatedAt);
  const incomingCreatedMs = parseIsoMs(incoming.createdAt);

  // If existing is an Admin-reviewed decision and incoming is still `pending`,
  // preserve the Admin's decision unless incoming represents a strictly newer resubmission.
  if (existingAdminReviewed && incoming.status === 'pending') {
    const isNewerResubmission =
      incomingCreatedMs > 0 &&
      existingReviewedMs > 0 &&
      incomingCreatedMs > existingReviewedMs + 1000;

    if (!isNewerResubmission) {
      return {
        ...incoming,
        ...existing,
        id: existing.uid || incoming.uid || existing.id,
        uid: existing.uid || incoming.uid,
        name: incoming.name || existing.name,
        email: incoming.email || existing.email,
        department: incoming.department || existing.department,
        employeeId: existing.employeeId || incoming.employeeId,
        status: existing.status,
        reviewedBy: existing.reviewedBy,
        reviewedAt: existing.reviewedAt,
        rejectedReason: existing.rejectedReason,
      };
    }
  }

  // If both are admin-reviewed, keep whichever decision is newer
  if (existingAdminReviewed && incomingAdminReviewed && existingReviewedMs > incomingReviewedMs) {
    return {
      ...incoming,
      ...existing,
      id: existing.uid || incoming.uid || existing.id,
      uid: existing.uid || incoming.uid,
    };
  }

  return {
    ...existing,
    ...incoming,
    id: incoming.uid || existing.uid || incoming.id,
    uid: incoming.uid || existing.uid,
    employeeId: incoming.employeeId || existing.employeeId,
    reviewedBy: incoming.reviewedBy || existing.reviewedBy,
    reviewedAt: incoming.reviewedAt || existing.reviewedAt,
  };
}

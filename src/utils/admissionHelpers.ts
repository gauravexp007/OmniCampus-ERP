import { AdmissionCandidate } from '../types';
import { parseTimestampMs } from './timeHelpers';

const VALID_STAGES: ReadonlySet<AdmissionCandidate['stage']> = new Set([
  'Applied',
  'Reviewing',
  'Interview Scheduled',
  'Offered',
  'Enrolled',
]);

/** Only fetch and display Google Form registrations submitted within the last 7 days (1 week). */
export const ADMISSION_FETCH_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

export function isWithinAdmissionFetchWindow(
  submittedAt: unknown,
  nowMs: number = Date.now(),
  maxAgeMs: number = ADMISSION_FETCH_WINDOW_MS
): boolean {
  const ms = parseTimestampMs(submittedAt as string | number | Date | null | undefined);
  // If no valid timestamp exists on the record, keep it so we never silently drop a valid registration
  if (ms <= 0) return true;
  return ms >= nowMs - maxAgeMs;
}

export interface DeletedAdmissionTombstone {
  id: string;
  admissionId?: string;
  googleFormResponseId?: string;
  email?: string;
  candidateName?: string;
  deletedBy?: string;
  deletedAt: string;
}

export interface DeletedAdmissionMatcher {
  admissionIds: Set<string>;
  responseIds: Set<string>;
  emails: Set<string>;
  emailDeletedAtMs: Map<string, number>;
  responseDeletedAtMs: Map<string, number>;
  admissionDeletedAtMs: Map<string, number>;
}

export function isApprovingCandidateEmailValid(email?: unknown): boolean {
  const clean = String(email || '').trim().toLowerCase();
  return (
    Boolean(clean) &&
    clean !== 'not-provided@email.com' &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)
  );
}

export function normalizeAdmissionEmail(email?: unknown): string {
  const clean = String(email || '').trim().toLowerCase();
  return isApprovingCandidateEmailValid(clean) ? clean : '';
}

export function extractResponseIdFromAdmissionId(admissionId?: unknown): string {
  const id = String(admissionId || '').trim();
  if (!id.startsWith('gform-') || id.startsWith('gform-stu-')) return '';
  return id.slice('gform-'.length).trim();
}

export function buildGoogleFormAdmissionDocId(responseId: string): string {
  const cleaned = String(responseId || '')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 80);
  return `gform-${cleaned}`;
}

export function buildDeletedAdmissionTombstoneId(input: {
  admissionId?: string;
  googleFormResponseId?: string;
  email?: string;
}): string {
  const respId =
    String(input.googleFormResponseId || '').trim() ||
    extractResponseIdFromAdmissionId(input.admissionId);
  const admId = String(input.admissionId || '').trim();
  const email = normalizeAdmissionEmail(input.email);
  const baseKey = respId
    ? `resp-${respId}`
    : admId
    ? `adm-${admId}`
    : email
    ? `email-${email}`
    : `del-${Date.now()}`;
  const sanitized = baseKey.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 110);
  return `del-${sanitized || Date.now()}`;
}

function recordMaxTimestamp(map: Map<string, number>, key: string, ms: number): void {
  if (!key || ms <= 0) return;
  const prev = map.get(key) ?? 0;
  if (ms > prev) map.set(key, ms);
}

export function buildDeletedAdmissionMatcher(
  tombstones: DeletedAdmissionTombstone[] | undefined | null
): DeletedAdmissionMatcher {
  const admissionIds = new Set<string>();
  const responseIds = new Set<string>();
  const emails = new Set<string>();
  const emailDeletedAtMs = new Map<string, number>();
  const responseDeletedAtMs = new Map<string, number>();
  const admissionDeletedAtMs = new Map<string, number>();

  if (!Array.isArray(tombstones)) {
    return {
      admissionIds,
      responseIds,
      emails,
      emailDeletedAtMs,
      responseDeletedAtMs,
      admissionDeletedAtMs,
    };
  }

  for (const item of tombstones) {
    if (!item || typeof item !== 'object') continue;
    const deletedMs = parseTimestampMs(item.deletedAt);

    const admId = String(item.admissionId || '').trim();
    if (admId) {
      admissionIds.add(admId);
      recordMaxTimestamp(admissionDeletedAtMs, admId, deletedMs);
      const inferredResp = extractResponseIdFromAdmissionId(admId);
      if (inferredResp) {
        responseIds.add(inferredResp);
        recordMaxTimestamp(responseDeletedAtMs, inferredResp, deletedMs);
      }
    }

    const respId = String(item.googleFormResponseId || '').trim();
    if (respId) {
      responseIds.add(respId);
      recordMaxTimestamp(responseDeletedAtMs, respId, deletedMs);
      const sanitizedResp = respId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
      if (sanitizedResp) {
        responseIds.add(sanitizedResp);
        admissionIds.add(`gform-${sanitizedResp}`);
        recordMaxTimestamp(responseDeletedAtMs, sanitizedResp, deletedMs);
        recordMaxTimestamp(admissionDeletedAtMs, `gform-${sanitizedResp}`, deletedMs);
      }
    }

    const email = normalizeAdmissionEmail(item.email);
    if (email) {
      emails.add(email);
      recordMaxTimestamp(emailDeletedAtMs, email, deletedMs);
    }
  }

  return {
    admissionIds,
    responseIds,
    emails,
    emailDeletedAtMs,
    responseDeletedAtMs,
    admissionDeletedAtMs,
  };
}

function isIdBlockedByDeletion(
  idSet: Set<string>,
  deletedAtMap: Map<string, number>,
  key: string,
  submittedMs: number
): boolean {
  if (!key || !idSet.has(key)) return false;
  const deletedMs = deletedAtMap.get(key) ?? 0;
  // If a student re-submitted / edited their response strictly AFTER deletion, allow it
  if (deletedMs > 0 && submittedMs > 0 && submittedMs > deletedMs) {
    return false;
  }
  return true;
}

function isEmailBlockedByTombstone(
  cleanEmail: string,
  submittedAt: unknown,
  matcher: DeletedAdmissionMatcher,
  options?: { isDateOnlyFallback?: boolean }
): boolean {
  if (!cleanEmail || !matcher.emails.has(cleanEmail)) return false;
  const latestDeletedMs = matcher.emailDeletedAtMs.get(cleanEmail) ?? 0;
  // Never permanently block an email when a legacy tombstone has no valid deletedAt timestamp
  // (exact responseId / admissionId tombstones still block unconditionally)
  if (latestDeletedMs <= 0) return false;

  const submittedMs = parseTimestampMs(
    submittedAt as string | number | Date | { seconds?: number; nanoseconds?: number; toMillis?: () => number } | null | undefined
  );
  // Allow fresh re-registration from the same email when submitted strictly AFTER the student was deleted
  if (submittedMs > 0 && submittedMs > latestDeletedMs) {
    return false;
  }
  // If we only had a YYYY-MM-DD appliedDate (no time component) on the same calendar day as deletion,
  // avoid falsely hiding a same-day re-registration whose exact time was lost
  if (options?.isDateOnlyFallback && submittedMs > 0) {
    const subDate = new Date(submittedMs);
    const delDate = new Date(latestDeletedMs);
    const sameOrAfterDay =
      subDate.getFullYear() > delDate.getFullYear() ||
      (subDate.getFullYear() === delDate.getFullYear() &&
        (subDate.getMonth() > delDate.getMonth() ||
          (subDate.getMonth() === delDate.getMonth() && subDate.getDate() >= delDate.getDate())));
    if (sameOrAfterDay) return false;
  }
  return true;
}

export function isSubmissionDeleted(
  submission: { responseId?: string; email?: string; submittedAt?: unknown },
  matcher: DeletedAdmissionMatcher
): boolean {
  const submittedMs = parseTimestampMs(
    submission.submittedAt as
      | string
      | number
      | Date
      | { seconds?: number; nanoseconds?: number; toMillis?: () => number }
      | null
      | undefined
  );
  const rawRespId = String(submission.responseId || '').trim();
  if (rawRespId) {
    if (isIdBlockedByDeletion(matcher.responseIds, matcher.responseDeletedAtMs, rawRespId, submittedMs)) {
      return true;
    }
    const sanitizedResp = rawRespId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
    if (
      sanitizedResp &&
      isIdBlockedByDeletion(matcher.responseIds, matcher.responseDeletedAtMs, sanitizedResp, submittedMs)
    ) {
      return true;
    }
    if (
      sanitizedResp &&
      isIdBlockedByDeletion(
        matcher.admissionIds,
        matcher.admissionDeletedAtMs,
        `gform-${sanitizedResp}`,
        submittedMs
      )
    ) {
      return true;
    }
  }

  const cleanEmail = normalizeAdmissionEmail(submission.email);
  return isEmailBlockedByTombstone(cleanEmail, submission.submittedAt, matcher);
}

export function isCandidateDeleted(
  candidate:
    | Partial<AdmissionCandidate>
    | { id?: string; googleFormResponseId?: string; email?: string; submittedAt?: unknown; appliedDate?: string },
  matcher: DeletedAdmissionMatcher
): boolean {
  const hasSubmittedAt = Boolean(candidate.submittedAt);
  const fallbackDate = !hasSubmittedAt && typeof candidate.appliedDate === 'string' ? candidate.appliedDate : undefined;
  const submittedMs = parseTimestampMs(
    (hasSubmittedAt ? candidate.submittedAt : fallbackDate) as
      | string
      | number
      | Date
      | { seconds?: number; nanoseconds?: number; toMillis?: () => number }
      | null
      | undefined
  );

  const id = String(candidate.id || '').trim();
  if (id) {
    if (isIdBlockedByDeletion(matcher.admissionIds, matcher.admissionDeletedAtMs, id, submittedMs)) {
      return true;
    }
    const inferredResp = extractResponseIdFromAdmissionId(id);
    if (
      inferredResp &&
      isIdBlockedByDeletion(matcher.responseIds, matcher.responseDeletedAtMs, inferredResp, submittedMs)
    ) {
      return true;
    }
  }

  const rawRespId = String(candidate.googleFormResponseId || '').trim();
  if (rawRespId) {
    if (isIdBlockedByDeletion(matcher.responseIds, matcher.responseDeletedAtMs, rawRespId, submittedMs)) {
      return true;
    }
    const sanitizedResp = rawRespId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
    if (
      sanitizedResp &&
      isIdBlockedByDeletion(matcher.responseIds, matcher.responseDeletedAtMs, sanitizedResp, submittedMs)
    ) {
      return true;
    }
  }

  const cleanEmail = normalizeAdmissionEmail(candidate.email);
  return isEmailBlockedByTombstone(
    cleanEmail,
    hasSubmittedAt ? candidate.submittedAt : fallbackDate,
    matcher,
    { isDateOnlyFallback: !hasSubmittedAt && Boolean(fallbackDate) }
  );
}

/**
 * Determines whether a new Google Form response (with a brand-new responseId) from an email
 * that already exists in admissions should still be imported so the Admin can approve it.
 */
export function shouldImportResubmissionForEmail(
  subSubmittedAt: unknown,
  existingMatches: Array<Partial<AdmissionCandidate>>
): boolean {
  if (!existingMatches || existingMatches.length === 0) return true;
  const subMs = parseTimestampMs(
    subSubmittedAt as string | number | Date | { seconds?: number; nanoseconds?: number; toMillis?: () => number } | null | undefined
  );
  // If none of the existing records came from Google Form, always import the QR form submission
  const existingGFormDocs = existingMatches.filter(
    (c) =>
      c.source === 'Google Form' ||
      Boolean(c.googleFormResponseId) ||
      String(c.id || '').startsWith('gform-')
  );
  if (existingGFormDocs.length === 0) return true;

  // Compare against the newest existing Google Form submission / approval timestamp for this email
  let latestExistingMs = 0;
  for (const doc of existingGFormDocs) {
    const sentMs = parseTimestampMs(doc.registrationEmailSentAt);
    const subDocMs = parseTimestampMs(doc.submittedAt || doc.appliedDate);
    const candidateMs = Math.max(sentMs, subDocMs);
    if (candidateMs > latestExistingMs) {
      latestExistingMs = candidateMs;
    }
  }
  // Allow import whenever the new QR submission is strictly newer than the previous Google Form entry
  return subMs > 0 && latestExistingMs > 0 && subMs > latestExistingMs;
}

/**
 * Safely normalizes an admissions document loaded from Firestore or localStorage.
 * Returns null for empty/corrupt stub documents so missing fields never crash `.toLowerCase()`.
 */
export function normalizeAdmissionCandidate(
  rawInput: unknown,
  fallbackId?: string
): AdmissionCandidate | null {
  if (!rawInput || typeof rawInput !== 'object') return null;
  const raw = rawInput as Record<string, unknown>;
  const id = String(raw.id || fallbackId || '').trim();
  if (!id) return null;

  const rawName = String(raw.candidateName || raw.name || '').trim();
  const rawEmail = String(raw.email || '').trim();
  const rawAppNo = String(raw.applicationNo || raw.enrollmentNo || '').trim();
  const rawResponseId = String(raw.googleFormResponseId || '').trim();

  // Drop empty/orphan stub docs (e.g. a partial merge onto a deleted document ID)
  if (!rawName && !rawEmail && !rawAppNo && !rawResponseId) {
    return null;
  }

  const rawStage = String(raw.stage || '').trim() as AdmissionCandidate['stage'];
  const stage: AdmissionCandidate['stage'] = VALID_STAGES.has(rawStage) ? rawStage : 'Applied';

  const appliedDate =
    String(raw.appliedDate || '').trim() ||
    (typeof raw.submittedAt === 'string' && raw.submittedAt.includes('T')
      ? raw.submittedAt.split('T')[0]
      : new Date().toISOString().split('T')[0]);

  const source: AdmissionCandidate['source'] =
    raw.source === 'Google Form' || Boolean(rawResponseId) || id.startsWith('gform-')
      ? 'Google Form'
      : 'Manual';

  const submittedAtMs = parseTimestampMs(raw.submittedAt as string | number | Date | { seconds?: number; nanoseconds?: number; toMillis?: () => number } | null | undefined);
  const normalizedSubmittedAt =
    typeof raw.submittedAt === 'string' && raw.submittedAt.trim()
      ? raw.submittedAt.trim()
      : submittedAtMs > 0
      ? new Date(submittedAtMs).toISOString()
      : undefined;

  return {
    ...(raw as Partial<AdmissionCandidate>),
    id,
    applicationNo: rawAppNo || `ADM-${id.replace(/[^a-zA-Z0-9]/g, '').slice(-5).toUpperCase() || '00000'}`,
    candidateName: rawName || 'Unnamed Applicant',
    email: rawEmail,
    phone: String(raw.phone || '').trim(),
    address: raw.address != null ? String(raw.address).trim() : undefined,
    city: raw.city != null ? String(raw.city).trim() : undefined,
    programApplied: String(raw.programApplied || raw.coursePreferred || raw.program || 'General Admission').trim(),
    department: raw.department != null ? String(raw.department).trim() : undefined,
    appliedDate,
    submittedAt: normalizedSubmittedAt,
    stage,
    entranceScore: typeof raw.entranceScore === 'number' && !Number.isNaN(raw.entranceScore) ? raw.entranceScore : 0,
    documentsVerified: Boolean(raw.documentsVerified),
    assignedCounselor: String(raw.assignedCounselor || 'Admissions Office').trim(),
    source,
  };
}

export function normalizeAdmissionList(items: unknown[]): AdmissionCandidate[] {
  const result: AdmissionCandidate[] = [];
  for (const item of items) {
    const normalized = normalizeAdmissionCandidate(item);
    if (normalized) result.push(normalized);
  }
  return result;
}

/**
 * Returns ALL unapproved Google Form student entries submitted within the last 7 days
 * (1 week) so every unapproved student shows on every Fetch while excluding entries
 * older than 1 week, already-approved/emailed entries, and Admin-deleted entries.
 */
export function selectNewUnapprovedAdmissions(
  googleFormStudents: AdmissionCandidate[],
  newlyImportedIds?: ReadonlySet<string>,
  deletedTombstones?: DeletedAdmissionTombstone[],
  options?: { nowMs?: number; maxAgeMs?: number }
): AdmissionCandidate[] {
  const deletedMatcher = buildDeletedAdmissionMatcher(deletedTombstones);
  const nowMs = options?.nowMs ?? Date.now();
  const maxAgeMs = options?.maxAgeMs ?? ADMISSION_FETCH_WINDOW_MS;

  const unapproved = googleFormStudents.filter((cand) => {
    if (isCandidateDeleted(cand, deletedMatcher)) return false;
    if (!isWithinAdmissionFetchWindow(cand.submittedAt || cand.appliedDate, nowMs, maxAgeMs)) {
      return false;
    }
    const alreadySent = cand.registrationEmailStatus === 'Sent';
    const alreadyEnrolledAndProvisioned =
      cand.stage === 'Enrolled' && Boolean(cand.studentAccountProvisioned);
    return !alreadySent && !alreadyEnrolledAndProvisioned;
  });

  return unapproved.sort((a, b) => {
    const aJustImported = newlyImportedIds?.has(a.id) ? 1 : 0;
    const bJustImported = newlyImportedIds?.has(b.id) ? 1 : 0;
    if (aJustImported !== bJustImported) return bJustImported - aJustImported;
    const ta = parseTimestampMs(a.submittedAt || a.appliedDate);
    const tb = parseTimestampMs(b.submittedAt || b.appliedDate);
    return tb - ta;
  });
}

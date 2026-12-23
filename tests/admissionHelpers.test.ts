import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDeletedAdmissionMatcher,
  buildDeletedAdmissionTombstoneId,
  isApprovingCandidateEmailValid,
  isCandidateDeleted,
  isSubmissionDeleted,
  normalizeAdmissionCandidate,
  normalizeAdmissionList,
  selectNewUnapprovedAdmissions,
  shouldImportResubmissionForEmail,
  type DeletedAdmissionTombstone,
} from '../src/utils/admissionHelpers.ts';
import { AdmissionCandidate } from '../src/types.ts';

describe('Admission Desk Normalization & New-Student Fetch Helpers', () => {
  it('safely normalizes partial admission documents so missing string fields never crash toLowerCase()', () => {
    const partial = normalizeAdmissionCandidate(
      {
        email: 'new.student@example.edu',
        source: 'Google Form',
      },
      'gform-abc123'
    );

    assert.ok(partial);
    assert.equal(partial.id, 'gform-abc123');
    assert.equal(partial.candidateName.toLowerCase(), 'unnamed applicant');
    assert.equal(partial.applicationNo.toLowerCase(), 'adm-bc123');
    assert.equal(partial.programApplied.toLowerCase(), 'general admission');
    assert.equal(partial.email.toLowerCase(), 'new.student@example.edu');
    assert.equal(partial.stage, 'Applied');
  });

  it('drops empty/corrupt stub documents during list normalization', () => {
    const cleaned = normalizeAdmissionList([
      { id: 'orphan-1', registrationEmailStatus: 'Failed' },
      { id: 'valid-1', candidateName: 'Aarav Sharma', email: 'aarav@uni.edu' },
      null,
    ]);

    assert.equal(cleaned.length, 1);
    assert.equal(cleaned[0].id, 'valid-1');
    assert.equal(cleaned[0].candidateName, 'Aarav Sharma');
  });

  it('returns ONLY newly added / unapproved students on Fetch, excluding already-approved entries', () => {
    const students: AdmissionCandidate[] = [
      {
        id: 'gform-old-approved',
        applicationNo: 'GF-2026-0001',
        candidateName: 'Already Approved Student',
        email: 'approved@uni.edu',
        phone: '9999999999',
        programApplied: 'B.Tech AI',
        appliedDate: '2026-12-01',
        submittedAt: '2026-12-01T10:00:00.000Z',
        stage: 'Enrolled',
        entranceScore: 0,
        documentsVerified: true,
        assignedCounselor: 'Google Form Intake',
        source: 'Google Form',
        studentAccountProvisioned: true,
        registrationEmailStatus: 'Sent',
      },
      {
        id: 'gform-pending-1',
        applicationNo: 'GF-2026-0002',
        candidateName: 'Pending Student',
        email: 'pending@uni.edu',
        phone: '8888888888',
        programApplied: 'B.Tech CSE',
        appliedDate: '2026-12-06',
        submittedAt: '2026-12-06T12:00:00.000Z',
        stage: 'Applied',
        entranceScore: 0,
        documentsVerified: false,
        assignedCounselor: 'Google Form Intake',
        source: 'Google Form',
        studentAccountProvisioned: false,
        registrationEmailStatus: 'Pending',
      },
      {
        id: 'gform-just-submitted',
        applicationNo: 'GF-2026-0003',
        candidateName: 'Brand New Student',
        email: 'brandnew@uni.edu',
        phone: '7777777777',
        programApplied: 'MBA',
        appliedDate: '2026-12-07',
        submittedAt: '2026-12-07T09:00:00.000Z',
        stage: 'Applied',
        entranceScore: 0,
        documentsVerified: false,
        assignedCounselor: 'Google Form Intake',
        source: 'Google Form',
        studentAccountProvisioned: false,
        registrationEmailStatus: 'Pending',
      },
    ];

    const result = selectNewUnapprovedAdmissions(
      students,
      new Set(['gform-just-submitted']),
      undefined,
      { nowMs: Date.parse('2026-12-08T12:00:00.000Z') }
    );
    assert.deepEqual(
      result.map((s) => s.id),
      ['gform-just-submitted', 'gform-pending-1']
    );
  });

  it('validates candidate emails safely without crashing on undefined values', () => {
    assert.equal(isApprovingCandidateEmailValid(undefined), false);
    assert.equal(isApprovingCandidateEmailValid('not-provided@email.com'), false);
    assert.equal(isApprovingCandidateEmailValid('student@campus.edu'), true);
  });

  it('blocks previously deleted Google Form submissions by responseId, admissionId, and email on Fetch', () => {
    const tombstones: DeletedAdmissionTombstone[] = [
      {
        id: buildDeletedAdmissionTombstoneId({
          admissionId: 'gform-resp_001',
          googleFormResponseId: 'resp_001',
          email: 'deleted.by.resp@uni.edu',
        }),
        admissionId: 'gform-resp_001',
        googleFormResponseId: 'resp_001',
        email: 'deleted.by.resp@uni.edu',
        candidateName: 'Deleted Student One',
        deletedAt: '2026-12-08T10:00:00.000Z',
      },
      {
        id: buildDeletedAdmissionTombstoneId({
          admissionId: 'gform-resp_002',
        }),
        admissionId: 'gform-resp_002',
        deletedAt: '2026-12-08T10:05:00.000Z',
      },
      {
        id: buildDeletedAdmissionTombstoneId({
          email: 'deleted.email.only@uni.edu',
        }),
        email: 'deleted.email.only@uni.edu',
        deletedAt: '2026-12-08T10:10:00.000Z',
      },
    ];

    const matcher = buildDeletedAdmissionMatcher(tombstones);

    // Matched by explicit responseId
    assert.equal(isSubmissionDeleted({ responseId: 'resp_001', email: 'other@uni.edu' }, matcher), true);
    // Matched by responseId inferred from gform-* admissionId
    assert.equal(isSubmissionDeleted({ responseId: 'resp_002', email: 'fresh@uni.edu' }, matcher), true);
    // Matched by case-insensitive email even if resubmitted with a new responseId
    assert.equal(
      isSubmissionDeleted({ responseId: 'resp_999', email: 'DELETED.EMAIL.ONLY@UNI.EDU' }, matcher),
      true
    );
    // Brand new student is NOT blocked
    assert.equal(
      isSubmissionDeleted({ responseId: 'resp_new_003', email: 'new.applicant@uni.edu' }, matcher),
      false
    );
    // Candidate matcher also catches direct admission records
    assert.equal(
      isCandidateDeleted({ id: 'gform-resp_002', email: 'anything@uni.edu' }, matcher),
      true
    );
  });

  it('excludes previously deleted students in selectNewUnapprovedAdmissions so only genuinely new students show', () => {
    const tombstones: DeletedAdmissionTombstone[] = [
      {
        id: 'del-resp-deleted_1',
        admissionId: 'gform-deleted_1',
        googleFormResponseId: 'deleted_1',
        email: 'removed@uni.edu',
        deletedAt: '2026-12-08T10:00:00.000Z',
      },
    ];

    const candidates: AdmissionCandidate[] = [
      {
        id: 'gform-deleted_1',
        googleFormResponseId: 'deleted_1',
        applicationNo: 'GF-2026-0010',
        candidateName: 'Previously Deleted Student',
        email: 'removed@uni.edu',
        phone: '9999999999',
        programApplied: 'B.Tech CSE',
        appliedDate: '2026-12-08',
        submittedAt: '2026-12-08T09:00:00.000Z',
        stage: 'Applied',
        entranceScore: 0,
        documentsVerified: false,
        assignedCounselor: 'Google Form Intake',
        source: 'Google Form',
        studentAccountProvisioned: false,
        registrationEmailStatus: 'Pending',
      },
      {
        id: 'gform-resubmitted_same_email',
        googleFormResponseId: 'resp_re_1',
        applicationNo: 'GF-2026-0011',
        candidateName: 'Deleted Email Re-entry',
        email: 'removed@uni.edu',
        phone: '9999999999',
        programApplied: 'B.Tech CSE',
        appliedDate: '2026-12-08',
        submittedAt: '2026-12-08T09:30:00.000Z',
        stage: 'Applied',
        entranceScore: 0,
        documentsVerified: false,
        assignedCounselor: 'Google Form Intake',
        source: 'Google Form',
        studentAccountProvisioned: false,
        registrationEmailStatus: 'Pending',
      },
      {
        id: 'gform-brand_new_1',
        googleFormResponseId: 'brand_new_1',
        applicationNo: 'GF-2026-0012',
        candidateName: 'Genuinely New Student',
        email: 'new.student@uni.edu',
        phone: '8888888888',
        programApplied: 'B.Tech AI',
        appliedDate: '2026-12-08',
        submittedAt: '2026-12-08T10:15:00.000Z',
        stage: 'Applied',
        entranceScore: 0,
        documentsVerified: false,
        assignedCounselor: 'Google Form Intake',
        source: 'Google Form',
        studentAccountProvisioned: false,
        registrationEmailStatus: 'Pending',
      },
    ];

    const visible = selectNewUnapprovedAdmissions(
      candidates,
      new Set(['gform-brand_new_1']),
      tombstones,
      { nowMs: Date.parse('2026-12-08T12:00:00.000Z') }
    );

    assert.deepEqual(
      visible.map((c) => c.id),
      ['gform-brand_new_1']
    );
  });

  it('allows a deleted student to re-register with the SAME email when submitted strictly after deletion time', () => {
    const tombstones: DeletedAdmissionTombstone[] = [
      {
        id: 'del-resp-old_resp_1',
        admissionId: 'gform-old_resp_1',
        googleFormResponseId: 'old_resp_1',
        email: 'returning@uni.edu',
        candidateName: 'Returning Student',
        deletedAt: '2026-12-08T10:00:00.000Z',
      },
    ];

    const matcher = buildDeletedAdmissionMatcher(tombstones);

    // Exact old deleted response stays blocked forever
    assert.equal(
      isSubmissionDeleted(
        {
          responseId: 'old_resp_1',
          email: 'returning@uni.edu',
          submittedAt: '2026-12-08T09:00:00.000Z',
        },
        matcher
      ),
      true
    );

    // Old entry from BEFORE deletion stays blocked even with another responseId
    assert.equal(
      isSubmissionDeleted(
        {
          responseId: 'other_old_resp',
          email: 'returning@uni.edu',
          submittedAt: '2026-12-08T09:45:00.000Z',
        },
        matcher
      ),
      true
    );

    // Brand-new submission from the SAME email AFTER deletion IS ALLOWED
    assert.equal(
      isSubmissionDeleted(
        {
          responseId: 'fresh_rereg_resp_2',
          email: 'RETURNING@UNI.EDU',
          submittedAt: '2026-12-08T10:05:00.000Z',
        },
        matcher
      ),
      false
    );

    const visible = selectNewUnapprovedAdmissions(
      [
        {
          id: 'gform-old_resp_1',
          googleFormResponseId: 'old_resp_1',
          applicationNo: 'GF-2026-0001',
          candidateName: 'Old Deleted Entry',
          email: 'returning@uni.edu',
          phone: '9999999999',
          programApplied: 'B.Tech CSE',
          appliedDate: '2026-12-08',
          submittedAt: '2026-12-08T09:00:00.000Z',
          stage: 'Applied',
          entranceScore: 0,
          documentsVerified: false,
          assignedCounselor: 'Google Form Intake',
          source: 'Google Form',
          studentAccountProvisioned: false,
          registrationEmailStatus: 'Pending',
        },
        {
          id: 'gform-fresh_rereg_resp_2',
          googleFormResponseId: 'fresh_rereg_resp_2',
          applicationNo: 'GF-2026-0099',
          candidateName: 'Returning Student',
          email: 'returning@uni.edu',
          phone: '9999999999',
          programApplied: 'B.Tech CSE',
          appliedDate: '2026-12-08',
          submittedAt: '2026-12-08T10:05:00.000Z',
          stage: 'Applied',
          entranceScore: 0,
          documentsVerified: false,
          assignedCounselor: 'Google Form Intake',
          source: 'Google Form',
          studentAccountProvisioned: false,
          registrationEmailStatus: 'Pending',
        },
      ],
      new Set(['gform-fresh_rereg_resp_2']),
      tombstones,
      { nowMs: Date.parse('2026-12-08T12:00:00.000Z') }
    );

    assert.deepEqual(
      visible.map((c) => c.id),
      ['gform-fresh_rereg_resp_2']
    );
  });

  it('excludes registrations older than 7 days (1 week) and keeps unapproved students within 7 days visible on every Fetch', () => {
    const nowMs = Date.parse('2026-12-22T12:00:00.000Z');
    const makeCandidate = (id: string, submittedAt: string, status: AdmissionCandidate['registrationEmailStatus'] = 'Pending'): AdmissionCandidate => ({
      id,
      googleFormResponseId: id,
      applicationNo: `GF-${id}`,
      candidateName: id,
      email: `${id}@uni.edu`,
      phone: '9999999999',
      programApplied: 'B.Tech CSE',
      appliedDate: submittedAt.split('T')[0],
      submittedAt,
      stage: 'Applied',
      entranceScore: 0,
      documentsVerified: false,
      assignedCounselor: 'Google Form Intake',
      source: 'Google Form',
      studentAccountProvisioned: false,
      registrationEmailStatus: status,
    });

    const candidates: AdmissionCandidate[] = [
      makeCandidate('older-than-week', '2026-12-14T11:59:59.000Z'), // 8 days ago -> excluded
      makeCandidate('within-week-unapproved', '2026-12-16T12:00:00.000Z'), // 6 days ago -> kept on every fetch
      makeCandidate('just-registered', '2026-12-22T11:55:00.000Z'), // 5 mins ago -> kept
      makeCandidate('recent-approved', '2026-12-22T10:00:00.000Z', 'Sent'), // approved -> excluded
    ];

    // Fetch #1 (with newly imported id)
    const firstFetch = selectNewUnapprovedAdmissions(
      candidates,
      new Set(['just-registered']),
      undefined,
      { nowMs }
    );
    assert.deepEqual(
      firstFetch.map((c) => c.id),
      ['just-registered', 'within-week-unapproved']
    );

    // Fetch #2 (no newly imported ids — unapproved students within 7 days STILL appear)
    const secondFetch = selectNewUnapprovedAdmissions(
      candidates,
      new Set(),
      undefined,
      { nowMs }
    );
    assert.deepEqual(
      secondFetch.map((c) => c.id),
      ['just-registered', 'within-week-unapproved']
    );
  });

  it('does not block emails on dateless legacy tombstones, Firestore Timestamp objects, or same-day date-only fallbacks', () => {
    const legacyDateless: DeletedAdmissionTombstone[] = [
      {
        id: 'del-resp-old_resp',
        admissionId: 'gform-old_resp',
        googleFormResponseId: 'old_resp',
        email: 'legacy@uni.edu',
        deletedAt: '',
      },
    ];
    const legacyMatcher = buildDeletedAdmissionMatcher(legacyDateless);
    // Exact deleted responseId still stays blocked
    assert.equal(isSubmissionDeleted({ responseId: 'old_resp', email: 'legacy@uni.edu' }, legacyMatcher), true);
    // New responseId from same email is NOT permanently blocked by dateless tombstone
    assert.equal(
      isSubmissionDeleted(
        { responseId: 'new_resp', email: 'legacy@uni.edu', submittedAt: '2026-12-22T10:00:00.000Z' },
        legacyMatcher
      ),
      false
    );

    const datedTombstones: DeletedAdmissionTombstone[] = [
      {
        id: 'del-resp-old_1',
        admissionId: 'gform-old_1',
        googleFormResponseId: 'old_1',
        email: 'ts.user@uni.edu',
        deletedAt: '2026-12-22T10:00:00.000Z',
      },
    ];
    const datedMatcher = buildDeletedAdmissionMatcher(datedTombstones);
    const laterSeconds = Math.floor(Date.parse('2026-12-22T10:05:00.000Z') / 1000);
    assert.equal(
      isSubmissionDeleted(
        { responseId: 'new_ts_resp', email: 'ts.user@uni.edu', submittedAt: { seconds: laterSeconds, nanoseconds: 0 } },
        datedMatcher
      ),
      false
    );
    // Same-day date-only appliedDate fallback when submittedAt is missing is not falsely blocked
    assert.equal(
      isCandidateDeleted(
        { id: 'gform-new_same_day', email: 'ts.user@uni.edu', appliedDate: '2026-12-22' },
        datedMatcher
      ),
      false
    );
  });

  it('allows newer QR re-submissions from an existing email while skipping older/same duplicates', () => {
    const olderApproved: Partial<AdmissionCandidate> = {
      id: 'gform-old',
      source: 'Google Form',
      email: 'student@uni.edu',
      submittedAt: '2026-12-10T10:00:00.000Z',
      registrationEmailSentAt: '2026-12-10T11:00:00.000Z',
      registrationEmailStatus: 'Sent',
      stage: 'Enrolled',
    };
    const manualInquiry: Partial<AdmissionCandidate> = {
      id: 'manual-1',
      source: 'Manual',
      email: 'student@uni.edu',
      submittedAt: '2026-12-22T09:00:00.000Z',
    };

    // Always allow QR submission when only manual entry exists
    assert.equal(
      shouldImportResubmissionForEmail('2026-12-22T08:00:00.000Z', [manualInquiry]),
      true
    );
    // Allow newer QR re-submission after an older approved Google Form entry
    assert.equal(
      shouldImportResubmissionForEmail('2026-12-22T12:00:00.000Z', [olderApproved]),
      true
    );
    // Skip duplicate / older submission from same email
    assert.equal(
      shouldImportResubmissionForEmail('2026-12-10T10:30:00.000Z', [olderApproved]),
      false
    );
  });

  it('allows a deleted student who edits their existing Google Form response (same responseId) to reappear when lastSubmittedTime is after deletion', () => {
    const tombstones: DeletedAdmissionTombstone[] = [
      {
        id: 'del-resp-edit_resp_1',
        admissionId: 'gform-edit_resp_1',
        googleFormResponseId: 'edit_resp_1',
        email: 'rohit@uni.edu',
        candidateName: 'Rohit Chauhan',
        deletedAt: '2026-12-22T10:00:00.000Z',
      },
    ];
    const matcher = buildDeletedAdmissionMatcher(tombstones);

    // Same responseId from BEFORE deletion stays blocked
    assert.equal(
      isSubmissionDeleted(
        {
          responseId: 'edit_resp_1',
          email: 'rohit@uni.edu',
          submittedAt: '2026-12-22T09:50:00.000Z',
        },
        matcher
      ),
      true
    );

    // Same responseId re-submitted / edited AFTER deletion IS ALLOWED
    assert.equal(
      isSubmissionDeleted(
        {
          responseId: 'edit_resp_1',
          email: 'rohit@uni.edu',
          submittedAt: '2026-12-22T10:15:00.000Z',
        },
        matcher
      ),
      false
    );
    assert.equal(
      isCandidateDeleted(
        {
          id: 'gform-edit_resp_1',
          googleFormResponseId: 'edit_resp_1',
          email: 'rohit@uni.edu',
          submittedAt: '2026-12-22T10:15:00.000Z',
        },
        matcher
      ),
      false
    );
  });
});


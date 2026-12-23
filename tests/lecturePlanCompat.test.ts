import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  LECTURE_PLAN_COMPAT_TIERS,
  buildLecturePlanFirestorePayload,
  extractReadableLecturePlanError,
  isFirestorePermissionDeniedError,
} from '../src/utils/lecturePlanCompat';
import { LecturePlanItem } from '../src/types';

const SAMPLE_PLAN: LecturePlanItem = {
  id: 'lp-1796837867629-0-ht6h',
  serialNo: 1,
  date: '2026-12-16',
  timeSlot: '2:00 PM - 3:00 PM',
  topicName: 'classes and objects',
  unit: 'Unit II – Intro to OOP',
  program: 'B.Tech CSE',
  courseCode: 'CS-702',
  courseTitle: 'Deep Learning',
  semester: 7,
  department: 'Computer Science & Engineering',
  status: 'pending',
  facultyUid: 'UwF5e7O2yvZCJ7zFEfXTSiCOaUg2',
  facultyName: 'Dr. Gaurav',
  facultyEmail: 'pro.gaurav00@gmail.com',
  substituteStatus: 'none',
  createdAt: '2026-12-09T09:00:00.000Z',
  updatedAt: '2026-12-09T09:00:00.000Z',
};

describe('lecturePlanCompat', () => {
  it('includes all expected fields on full tier and capitalizes topicName', () => {
    const payload = buildLecturePlanFirestorePayload(SAMPLE_PLAN, 'full');
    assert.equal(payload.id, SAMPLE_PLAN.id);
    assert.equal(payload.topicName, 'Classes and objects');
    assert.equal(payload.unit, 'Unit II – Intro to OOP');
    assert.equal(payload.program, 'B.Tech CSE');
    assert.equal(payload.semester, 7);
    assert.equal(payload.substituteStatus, 'none');
    assert.ok(!Object.values(payload).includes(undefined));
  });

  it('strips unit on no-unit tier while retaining program, semester, and core fields', () => {
    const payload = buildLecturePlanFirestorePayload(SAMPLE_PLAN, 'no-unit');
    assert.equal('unit' in payload, false);
    assert.equal(payload.program, 'B.Tech CSE');
    assert.equal(payload.semester, 7);
    assert.equal(payload.timeSlot, '2:00 PM - 3:00 PM');
    assert.equal(payload.courseCode, 'CS-702');
    assert.equal(payload.topicName, 'Classes and objects');
  });

  it('strips unit, program, and semester on no-unit-program-semester tier', () => {
    const payload = buildLecturePlanFirestorePayload(SAMPLE_PLAN, 'no-unit-program-semester');
    assert.equal('unit' in payload, false);
    assert.equal('program' in payload, false);
    assert.equal('semester' in payload, false);
    assert.equal(payload.timeSlot, '2:00 PM - 3:00 PM');
    assert.equal(payload.courseTitle, 'Deep Learning');
  });

  it('produces strictly minimal required + owner payload on minimal tier', () => {
    const payload = buildLecturePlanFirestorePayload(SAMPLE_PLAN, 'minimal');
    const keys = Object.keys(payload).sort();
    assert.deepEqual(keys, [
      'createdAt',
      'date',
      'facultyEmail',
      'facultyName',
      'facultyUid',
      'id',
      'status',
      'topicName',
    ]);
  });

  it('every compatibility tier satisfies required Firestore fields without undefined values', () => {
    const required = ['id', 'date', 'topicName', 'status', 'facultyName', 'createdAt'];
    for (const tier of LECTURE_PLAN_COMPAT_TIERS) {
      const payload = buildLecturePlanFirestorePayload(SAMPLE_PLAN, tier);
      for (const field of required) {
        assert.ok(typeof payload[field] === 'string' && String(payload[field]).length > 0, `tier ${tier} missing ${field}`);
      }
      assert.ok(!Object.values(payload).includes(undefined), `tier ${tier} contains undefined`);
    }
  });

  it('detects Firestore permission-denied errors and produces readable messages', () => {
    const wrappedJsonErr = new Error(
      JSON.stringify({
        error: 'Missing or insufficient permissions.',
        operationType: 'write',
        path: 'lecture_plans/lp-1',
      })
    );
    assert.equal(isFirestorePermissionDeniedError(wrappedJsonErr), true);
    const msg = extractReadableLecturePlanError(wrappedJsonErr);
    assert.match(msg, /permission denied/i);

    const networkErr = new Error('Client is offline');
    assert.equal(isFirestorePermissionDeniedError(networkErr), false);
    assert.match(extractReadableLecturePlanError(networkErr), /network/i);
  });
});

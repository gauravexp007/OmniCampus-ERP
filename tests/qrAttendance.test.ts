import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  QR_POST_START_UNLOCK_MINUTES,
  QR_SUBMISSION_WINDOW_MINUTES,
  QR_MAX_SESSION_MINUTES,
  QR_ROTATION_SECONDS,
  OMNICAMPUS_ATTENDANCE_PATH,
  resolvePublicQROrigin,
  extractQRScanParamsFromLocation,
  parseWallClockToMinutes,
  formatMinutesTo12h,
  parseSlotTimeRange,
  evaluateLectureQREligibility,
  matchEligibleStudentsForSlot,
  buildStudentQRScanUrl,
  formatCountdown,
  escapeCsvCell,
} from '../src/utils/qrAttendanceHelpers';
import type { Student, TimetableSlot } from '../src/types';

function makeSlot(overrides: Partial<TimetableSlot> = {}): TimetableSlot {
  return {
    id: 'slot-1',
    day: 'Monday',
    time: '11:45 AM - 12:45 PM',
    startTime: '11:45',
    endTime: '12:45',
    courseCode: 'CS301',
    courseTitle: 'Operating Systems',
    instructor: 'Dr. Priya Nair',
    room: 'LH-204',
    batch: 'CS-Sem5',
    department: 'Computer Science',
    program: 'B.Tech CS',
    semester: 5,
    type: 'Lecture',
    ...overrides,
  };
}

function makeStudent(overrides: Partial<Student> = {}): Student {
  return {
    id: 'stu-1',
    enrollmentNo: 'CS2024001',
    name: 'Aarav Sharma',
    email: 'Aarav@Campus.edu',
    avatar: '',
    program: 'B.Tech CS',
    department: 'Computer Science',
    semester: 5,
    section: 'A',
    cgpa: 8.7,
    attendancePct: 91,
    feeStatus: 'Paid',
    status: 'Active',
    mentor: 'Dr. Priya Nair',
    phone: '9999999999',
    admissionYear: 2024,
    creditsEarned: 92,
    ...overrides,
  };
}

describe('QR Attendance Timing & Policy Constants', () => {
  it('opens immediately at lecture start for 10 minutes only with 5-second token rotation', () => {
    assert.equal(QR_POST_START_UNLOCK_MINUTES, 0);
    assert.equal(QR_SUBMISSION_WINDOW_MINUTES, 10);
    assert.equal(QR_MAX_SESSION_MINUTES, 10);
    assert.equal(QR_ROTATION_SECONDS, 5);
  });
});

describe('parseWallClockToMinutes & formatMinutesTo12h', () => {
  it('parses 24-hour and 12-hour AM/PM formats accurately', () => {
    assert.equal(parseWallClockToMinutes('11:45'), 11 * 60 + 45);
    assert.equal(parseWallClockToMinutes('00:00'), 0);
    assert.equal(parseWallClockToMinutes('23:59'), 23 * 60 + 59);
    assert.equal(parseWallClockToMinutes('12:00 AM'), 0);
    assert.equal(parseWallClockToMinutes('12:00 PM'), 12 * 60);
    assert.equal(parseWallClockToMinutes('1:45 pm'), 13 * 60 + 45);
    assert.equal(formatMinutesTo12h(11 * 60 + 45), '11:45 AM');
    assert.equal(formatMinutesTo12h(11 * 60 + 55), '11:55 AM');
    assert.equal(formatMinutesTo12h(0), '12:00 AM');
    assert.equal(formatMinutesTo12h(12 * 60), '12:00 PM');
  });

  it('rejects malformed or out-of-range times', () => {
    assert.equal(parseWallClockToMinutes(''), null);
    assert.equal(parseWallClockToMinutes(undefined), null);
    assert.equal(parseWallClockToMinutes('25:00'), null);
    assert.equal(parseWallClockToMinutes('10:60'), null);
    assert.equal(parseWallClockToMinutes('13:00 PM'), null);
    assert.equal(parseWallClockToMinutes('0:30 AM'), null);
    assert.equal(parseWallClockToMinutes('noon'), null);
  });
});

describe('parseSlotTimeRange', () => {
  it('computes explicit startTime, endTime, and 10-minute QR window range from lecture start', () => {
    const parsed = parseSlotTimeRange(makeSlot({ startTime: '11:45', endTime: '12:45', time: '11:45 AM - 12:45 PM' }));
    assert.equal(parsed.startTime, '11:45');
    assert.equal(parsed.endTime, '12:45');
    assert.equal(parsed.qrWindowRange, '11:45 AM – 11:55 AM');
    assert.equal(parsed.displayRange, '11:45 AM - 12:45 PM');
  });

  it('falls back to parsing the time string and defaults to 60-minute duration when end is missing', () => {
    const fromRange = parseSlotTimeRange(makeSlot({ startTime: undefined, endTime: undefined, time: '9:00 AM – 10:30 AM' }));
    assert.equal(fromRange.startTime, '09:00');
    assert.equal(fromRange.endTime, '10:30');
    assert.equal(fromRange.qrWindowRange, '9:00 AM – 9:10 AM');

    const singleStart = parseSlotTimeRange(makeSlot({ startTime: '11:00', endTime: undefined, time: '' }));
    assert.equal(singleStart.startTime, '11:00');
    assert.equal(singleStart.endTime, '12:00');
    assert.equal(singleStart.qrWindowRange, '11:00 AM – 11:10 AM');
  });
});

describe('evaluateLectureQREligibility (Start Time -> +10 Minutes Only)', () => {
  // 2026-10-05 is a Monday
  const mondayAt = (h: number, m: number, s = 0) => new Date(2026, 9, 5, h, m, s, 0).getTime();

  it('returns other_day when lecture weekday does not match today', () => {
    const slot = makeSlot({ day: 'Tuesday', startTime: '11:45', endTime: '12:45' });
    const res = evaluateLectureQREligibility(slot, mondayAt(11, 46));
    assert.equal(res.state, 'other_day');
    assert.equal(res.secondsRemainingInWindow, 0);
  });

  it('stays locked (before_start) right until 11:44:59 and opens strictly at 11:45:00', () => {
    const slot = makeSlot({ day: 'Monday', startTime: '11:45', endTime: '12:45' });

    const beforeStart = evaluateLectureQREligibility(slot, mondayAt(11, 44, 59));
    assert.equal(beforeStart.state, 'before_start');
    assert.equal(beforeStart.secondsUntilStart, 1);

    const exactStart = evaluateLectureQREligibility(slot, mondayAt(11, 45, 0));
    assert.equal(exactStart.state, 'unlocked');
    assert.equal(exactStart.secondsRemainingInWindow, 600);
    assert.equal(exactStart.qrWindowRange, '11:45 AM – 11:55 AM');
  });

  it('remains open at 11:54:59 and closes strictly at 11:55:00 (after 10 minutes)', () => {
    const slot = makeSlot({ day: 'Monday', startTime: '11:45', endTime: '12:45' });

    const lastSecondOpen = evaluateLectureQREligibility(slot, mondayAt(11, 54, 59));
    assert.equal(lastSecondOpen.state, 'unlocked');
    assert.equal(lastSecondOpen.secondsRemainingInWindow, 1);

    const closedAt1155 = evaluateLectureQREligibility(slot, mondayAt(11, 55, 0));
    assert.equal(closedAt1155.state, 'ended');
    assert.equal(closedAt1155.secondsRemainingInWindow, 0);

    const laterDuringLecture = evaluateLectureQREligibility(slot, mondayAt(12, 10, 0));
    assert.equal(laterDuringLecture.state, 'ended');
  });
});

describe('matchEligibleStudentsForSlot', () => {
  it('excludes Suspended and Graduated students and matches department + semester first', () => {
    const slot = makeSlot({ department: 'Computer Science', program: 'B.Tech CS', semester: 5 });
    const roster = [
      makeStudent({ id: 's1', name: 'Active Sem5', department: 'Computer Science', semester: 5, status: 'Active' }),
      makeStudent({ id: 's2', name: 'Suspended Sem5', department: 'Computer Science', semester: 5, status: 'Suspended' }),
      makeStudent({ id: 's3', name: 'Graduated Sem5', department: 'Computer Science', semester: 5, status: 'Graduated' }),
      makeStudent({ id: 's4', name: 'Active Sem3', department: 'Computer Science', semester: 3, status: 'Active' }),
      makeStudent({ id: 's5', name: 'Active Mech', department: 'Mechanical', program: 'B.Tech ME', semester: 5, status: 'Active' }),
    ];

    const eligible = matchEligibleStudentsForSlot(slot, roster);
    assert.deepEqual(eligible.map((e) => e.studentId), ['s1']);
    assert.equal(eligible[0].email, 'aarav@campus.edu');
  });

  it('falls back to department match if semester has no active students, and then to all active students', () => {
    const slotSem7 = makeSlot({ department: 'Computer Science', program: 'B.Tech CS', semester: 7 });
    const roster = [
      makeStudent({ id: 's1', department: 'Computer Science', program: 'B.Tech CS', semester: 3, status: 'Active' }),
      makeStudent({ id: 's2', department: 'Electrical', program: 'B.Tech EE', semester: 7, status: 'Active' }),
    ];
    assert.deepEqual(matchEligibleStudentsForSlot(slotSem7, roster).map((e) => e.studentId), ['s1']);

    const unknownDeptSlot = makeSlot({ department: 'Quantum Arts', program: 'M.Sc QA', semester: 1 });
    assert.deepEqual(matchEligibleStudentsForSlot(unknownDeptSlot, roster).map((e) => e.studentId), ['s1', 's2']);
  });
});

describe('formatCountdown, buildStudentQRScanUrl, and escapeCsvCell', () => {
  it('formats countdowns cleanly and clamps negative values to 00:00', () => {
    assert.equal(formatCountdown(-15), '00:00');
    assert.equal(formatCountdown(0), '00:00');
    assert.equal(formatCountdown(65), '01:05');
    assert.equal(formatCountdown(3661), '01:01:01');
  });

  it('builds OmniCampus attendance scan links and rewrites private ais-dev origins to public ais-pre origins', () => {
    const headlessUrl = buildStudentQRScanUrl('sess 1/a', 'tok+123=xyz');
    assert.equal(
      headlessUrl,
      `${OMNICAMPUS_ATTENDANCE_PATH}?mode=qrAttendance&sid=sess+1%2Fa&tok=tok%2B123%3Dxyz`
    );

    const rewritten = resolvePublicQROrigin(
      'https://ais-dev-abc123.asia-southeast1.run.app'
    );
    assert.equal(rewritten, 'https://ais-pre-abc123.asia-southeast1.run.app');

    const customDomain = resolvePublicQROrigin(
      'https://ais-dev-abc123.asia-southeast1.run.app',
      'https://portal.omnicampus.edu/'
    );
    assert.equal(customDomain, 'https://portal.omnicampus.edu');

    const fullUrl = buildStudentQRScanUrl(
      'QRS-1234',
      'v1.100.abcdef123456.0123456789abcdef01234567',
      'https://ais-dev-abc123.asia-southeast1.run.app'
    );
    assert.equal(
      fullUrl,
      'https://ais-pre-abc123.asia-southeast1.run.app/omnicampus/attendance?mode=qrAttendance&sid=QRS-1234&tok=v1.100.abcdef123456.0123456789abcdef01234567'
    );

    const parsed = extractQRScanParamsFromLocation(
      '?sid=QRS-1234&tok=v1.100.abcdef123456.0123456789abcdef01234567',
      '/omnicampus/attendance'
    );
    assert.deepEqual(parsed, {
      sessionId: 'QRS-1234',
      token: 'v1.100.abcdef123456.0123456789abcdef01234567',
    });
  });

  it('prevents CSV formula injection and escapes commas and quotes per RFC 4180', () => {
    assert.equal(escapeCsvCell('=CMD|"/C calc"!A0'), '"\'=CMD|""/C calc""!A0"');
    assert.equal(escapeCsvCell('+SUM(A1:A2)'), "'+SUM(A1:A2)");
    assert.equal(escapeCsvCell('-100'), "'-100");
    assert.equal(escapeCsvCell('@admin'), "'@admin");
    assert.equal(escapeCsvCell('Doe, Jane'), '"Doe, Jane"');
    assert.equal(escapeCsvCell('Normal Text'), 'Normal Text');
    assert.equal(escapeCsvCell(null), '');
  });
});

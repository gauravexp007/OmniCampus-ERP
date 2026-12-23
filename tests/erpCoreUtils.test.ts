import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ADMIN_EMAIL,
  SECONDARY_ADMIN_EMAIL,
  isDesignatedAdminEmail,
  getAdminDisplayName,
} from '../src/lib/adminConfig';
import { normalizeToTenScale, formatOutOfTen } from '../src/utils/cgpaScale';
import {
  calculateMonthAttendanceBreakdown,
  getStudentSavedRecords,
  computeStudentMonthlyGraphPoints,
  computeStudentDailyGraphPoints,
  computeStudentYearlyGraphPoints,
} from '../src/utils/attendanceCalculator';
import {
  formatIsoDateLocal,
  getGovernmentHolidayName,
  isWeekendIso,
  validateManualLectureDate,
  scheduleSyllabusTopics,
} from '../src/utils/syllabusScheduler';
import type { Student, StudentAttendanceRecord, TimetableSlot } from '../src/types';

describe('Admin Authorization Configuration', () => {
  it('recognizes both primary and secondary admin emails case-insensitively with whitespace trimmed', () => {
    assert.equal(isDesignatedAdminEmail(ADMIN_EMAIL), true);
    assert.equal(isDesignatedAdminEmail(SECONDARY_ADMIN_EMAIL), true);
    assert.equal(isDesignatedAdminEmail(`  ${SECONDARY_ADMIN_EMAIL.toUpperCase()}  `), true);
    assert.equal(isDesignatedAdminEmail('student@campus.edu'), false);
    assert.equal(isDesignatedAdminEmail(''), false);
    assert.equal(isDesignatedAdminEmail(null), false);
  });

  it('returns the right admin display name for each administrator', () => {
    assert.equal(getAdminDisplayName(ADMIN_EMAIL), 'Gaurav (Administrator)');
    assert.equal(getAdminDisplayName(SECONDARY_ADMIN_EMAIL), 'Umesh (Administrator)');
    assert.equal(getAdminDisplayName('other@campus.edu'), 'Administrator');
  });
});

describe('CGPA 10-Point Scale Utilities', () => {
  it('converts legacy 4.0-scale values to 10.0 scale and preserves native 10-point values', () => {
    assert.equal(normalizeToTenScale(3.6), 9);
    assert.equal(normalizeToTenScale(4.0), 10);
    assert.equal(normalizeToTenScale(8.45), 8.45);
    assert.equal(normalizeToTenScale(12.5), 10);
    assert.equal(normalizeToTenScale(3.5, { explicitTenScale: true }), 3.5);
  });

  it('handles zero, negative, and non-numeric inputs safely', () => {
    assert.equal(normalizeToTenScale(0), 0);
    assert.equal(normalizeToTenScale(-2), 0);
    assert.equal(normalizeToTenScale('N/A'), 0);
    assert.equal(normalizeToTenScale(undefined), 0);
    assert.equal(formatOutOfTen(0), '—');
    assert.equal(formatOutOfTen(8.75), '8.75 / 10');
    assert.equal(formatOutOfTen(3.2, 1), '8.0 / 10');
  });
});

describe('Attendance Calculator Engine', () => {
  const student: Student = {
    id: 'stu-101',
    enrollmentNo: 'EN2026101',
    name: 'Riya Verma',
    email: 'riya@campus.edu',
    avatar: '',
    program: 'B.Tech CS',
    department: 'Computer Science',
    semester: 4,
    section: 'A',
    cgpa: 8.9,
    attendancePct: 88,
    feeStatus: 'Paid',
    status: 'Active',
    mentor: 'Dr. Nair',
    phone: '9999999999',
    admissionYear: 2024,
    creditsEarned: 72,
  };

  const makeRec = (date: string, status: 'Present' | 'Absent' | 'Late', id: string): StudentAttendanceRecord => ({
    id,
    studentId: student.id,
    enrollmentNo: student.enrollmentNo,
    studentName: student.name,
    courseCode: 'CS204',
    courseTitle: 'Algorithms',
    date,
    status,
    markedBy: 'Faculty',
    department: 'Computer Science',
    semester: 4,
  });

  it('subtracts Saturdays, Sundays, and weekday academic holidays from calendar days', () => {
    // October 2026 has 31 days: 5 Saturdays (3,10,17,24,31), 4 Sundays (4,11,18,25), and 1 weekday holiday (10-12 Fall Recess)
    const breakdown = calculateMonthAttendanceBreakdown(2026, 9, []);
    assert.equal(breakdown.totalCalendarDays, 31);
    assert.equal(breakdown.saturdaysCount, 5);
    assert.equal(breakdown.sundaysCount, 4);
    assert.equal(breakdown.holidaysCount, 1);
    assert.equal(breakdown.netWorkingDays, 21);
    assert.equal(breakdown.calculatedPercentage, 100);
    assert.equal(breakdown.isEligible, true);
  });

  it('weights Late sessions as 0.5 present and enforces the 75% eligibility threshold', () => {
    const records = [
      makeRec('2026-10-01', 'Present', 'r1'),
      makeRec('2026-10-02', 'Present', 'r2'),
      makeRec('2026-10-05', 'Late', 'r3'),
      makeRec('2026-10-06', 'Absent', 'r4'),
    ];
    // (2 + 0.5) / 4 = 62.5% -> ineligible (< 75%)
    const breakdown = calculateMonthAttendanceBreakdown(2026, 9, records);
    assert.equal(breakdown.presentsCount, 2);
    assert.equal(breakdown.lateCount, 1);
    assert.equal(breakdown.absentsCount, 1);
    assert.equal(breakdown.sessionAttendancePct, 62.5);
    assert.equal(breakdown.calculatedPercentage, 62.5);
    assert.equal(breakdown.isEligible, false);
  });

  it('filters records by student identity and computes monthly, daily, and yearly graph series', () => {
    const records: StudentAttendanceRecord[] = [
      makeRec('2026-09-10', 'Present', 'r1'),
      makeRec('2026-09-11', 'Present', 'r2'),
      makeRec('2026-10-05', 'Absent', 'r3'),
      makeRec('2026-10-06', 'Present', 'r4'),
      {
        ...makeRec('2026-10-06', 'Present', 'other'),
        studentId: 'stu-999',
        enrollmentNo: 'EN999',
        studentName: 'Different Student',
      },
    ];

    const filtered = getStudentSavedRecords(student, records);
    assert.equal(filtered.length, 4);

    const monthly = computeStudentMonthlyGraphPoints(student, records);
    assert.deepEqual(monthly.map((p) => p.dateKey), ['2026-09', '2026-10']);
    assert.equal(monthly[0].attendancePct, 100);
    assert.equal(monthly[1].attendancePct, 50);

    const dailyOct = computeStudentDailyGraphPoints(student, records, '2026-10');
    assert.equal(dailyOct.length, 2);
    assert.equal(dailyOct[0].attendancePct, 0);
    assert.equal(dailyOct[1].attendancePct, 50);

    const yearly = computeStudentYearlyGraphPoints(student, records);
    assert.equal(yearly.length, 1);
    assert.equal(yearly[0].dateKey, '2026');
    assert.equal(yearly[0].attendancePct, 75);
    assert.equal(yearly[0].isCompliant, true);
  });
});

describe('Syllabus Scheduler & Holiday Validation', () => {
  const facultySlots: TimetableSlot[] = [
    {
      id: 'ts-mon',
      day: 'Monday',
      time: '09:00 AM - 10:00 AM',
      courseCode: 'CS301',
      courseTitle: 'Operating Systems',
      instructor: 'Dr. Nair',
      room: 'LH-1',
      batch: 'CS-5',
      department: 'Computer Science',
      program: 'B.Tech CS',
      semester: 5,
      type: 'Lecture',
    },
    {
      id: 'ts-wed',
      day: 'Wednesday',
      time: '11:00 AM - 12:00 PM',
      courseCode: 'CS301',
      courseTitle: 'Operating Systems',
      instructor: 'Dr. Nair',
      room: 'LH-1',
      batch: 'CS-5',
      department: 'Computer Science',
      program: 'B.Tech CS',
      semester: 5,
      type: 'Lecture',
    },
  ];

  it('formats local ISO dates and detects gazetted, fixed annual, and custom holidays', () => {
    assert.equal(formatIsoDateLocal(new Date(2026, 0, 5)), '2026-01-05');
    assert.equal(getGovernmentHolidayName('2026-01-26'), 'Republic Day');
    assert.equal(getGovernmentHolidayName('2030-08-15'), 'Independence Day');
    assert.equal(getGovernmentHolidayName('2026-09-14', { '2026-09-14': 'Founder Day' }), 'Founder Day');
    assert.equal(getGovernmentHolidayName('invalid-date'), null);
  });

  it('rejects weekends, holidays, and non-teaching weekdays during manual date validation', () => {
    assert.equal(isWeekendIso('2026-10-03').isWeekend, true); // Saturday
    assert.equal(validateManualLectureDate('2026-10-03', facultySlots).valid, false);
    assert.equal(validateManualLectureDate('2026-10-02', facultySlots).valid, false); // Gandhi Jayanti
    assert.equal(validateManualLectureDate('2026-10-06', facultySlots).valid, false); // Tuesday (no slot)
    assert.equal(validateManualLectureDate('2026-10-05', facultySlots).valid, true); // Monday (assigned)
  });

  it('schedules syllabus topics strictly onto assigned teaching days while skipping holidays and weekends', () => {
    // 2026-01-26 is Monday (Republic Day - Holiday). First valid slots: Wed 2026-01-28, Mon 2026-02-02.
    const result = scheduleSyllabusTopics({
      topics: [
        { unit: 'Unit 1', topicName: 'Process Scheduling' },
        { unit: 'Unit 1', topicName: 'Deadlocks' },
      ],
      timetableSlots: facultySlots,
      startDateIso: '2026-01-26',
    });

    assert.equal(result.scheduled.length, 2);
    assert.equal(result.scheduled[0].date, '2026-01-28');
    assert.equal(result.scheduled[1].date, '2026-02-02');
    assert.equal(result.skippedHolidays.length, 1);
    assert.equal(result.skippedHolidays[0].date, '2026-01-26');
    assert.equal(result.skippedHolidays[0].reason, 'Republic Day');
  });
});

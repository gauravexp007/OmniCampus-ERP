import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeStudentAttendancePct,
  computeStudentAttendanceStats,
  computeStudentCgpa,
  formatStudentCgpa,
} from '../src/utils/studentStats.ts';
import type { QRAttendanceRecord, ResultRecord, StudentAttendanceRecord } from '../src/types.ts';

describe('Dynamic Student Attendance & CGPA Stats', () => {
  const student = {
    id: 'stu-1',
    enrollmentNo: 'OMNI-2026-001',
    email: 'ananya@uni.edu',
    name: 'Ananya Verma',
  };

  it('returns 0 attendance and 0 CGPA initially when no records exist', () => {
    const att = computeStudentAttendanceStats(student, [], []);
    assert.deepEqual(att, { present: 0, late: 0, absent: 0, total: 0, pct: 0 });
    assert.equal(computeStudentAttendancePct(student, [], []), 0);
    assert.equal(computeStudentCgpa(student, []), 0);
    assert.equal(formatStudentCgpa(0), '0');
  });

  it('updates attendance dynamically and deduplicates mirrored QR records', () => {
    const qrRec: QRAttendanceRecord = {
      id: 'sess1__stu-1',
      sessionId: 'sess1',
      timetableSlotId: 'slot1',
      studentId: 'stu-1',
      enrollmentNo: 'OMNI-2026-001',
      studentName: 'Ananya Verma',
      studentEmail: 'ananya@uni.edu',
      facultyId: 'fac-1',
      facultyUid: 'fac-uid-1',
      facultyName: 'Dr. Rao',
      department: 'CSE',
      courseCode: 'CS101',
      courseTitle: 'Algorithms',
      lectureLabel: 'L1',
      batch: 'A',
      room: '101',
      date: '2026-12-22',
      timeSlot: '09:00-10:00',
      status: 'Present',
      markedMethod: 'QR_SCAN',
      serverTimestampMs: 1700000000000,
      markedAtIso: '2026-12-22T09:01:00.000Z',
      tokenWindowIndex: 1,
      verificationSignature: 'sig123',
      immutable: true,
    };

    const manualRecords: StudentAttendanceRecord[] = [
      {
        id: 'qrrec__sess1__stu-1',
        studentId: 'stu-1',
        studentName: 'Ananya Verma',
        enrollmentNo: 'OMNI-2026-001',
        department: 'CSE',
        courseCode: 'CS101',
        courseTitle: 'Algorithms',
        date: '2026-12-22',
        status: 'Present',
        markedBy: 'Student',
        source: 'QR',
        qrSessionId: 'sess1',
      },
      {
        id: 'man-2',
        studentId: 'stu-1',
        studentName: 'Ananya Verma',
        enrollmentNo: 'OMNI-2026-001',
        department: 'CSE',
        courseCode: 'CS102',
        courseTitle: 'DBMS',
        date: '2026-12-21',
        status: 'Absent',
        markedBy: 'Faculty',
        source: 'Manual',
      },
    ];

    const stats = computeStudentAttendanceStats(student, manualRecords, [qrRec]);
    assert.deepEqual(stats, { present: 1, late: 0, absent: 1, total: 2, pct: 50 });
  });

  it('calculates credit-weighted CGPA dynamically from marks/results', () => {
    const results: ResultRecord[] = [
      {
        id: 'r1',
        studentId: 'stu-1',
        studentName: 'Ananya Verma',
        enrollmentNo: 'OMNI-2026-001',
        department: 'CSE',
        semester: 1,
        sgpa: 8.0,
        cgpa: 8.0,
        grade: 'A',
        backlogs: 0,
        creditsCompleted: 20,
        status: 'Published',
        rank: 5,
      },
      {
        id: 'r2',
        studentId: 'stu-1',
        studentName: 'Ananya Verma',
        enrollmentNo: 'OMNI-2026-001',
        department: 'CSE',
        semester: 2,
        sgpa: 9.0,
        cgpa: 8.5,
        grade: 'A+',
        backlogs: 0,
        creditsCompleted: 20,
        status: 'Published',
        rank: 2,
      },
    ];

    assert.equal(computeStudentCgpa(student, results), 8.5);
    assert.equal(formatStudentCgpa(8.5), '8.50');
  });
});

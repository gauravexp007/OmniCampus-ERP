import type {
  QRAttendanceRecord,
  ResultRecord,
  Student,
  StudentAttendanceRecord,
} from '../types';

export interface StudentIdentityInput {
  id?: string;
  enrollmentNo?: string;
  idNumber?: string;
  email?: string;
  name?: string;
}

export interface StudentAttendanceStats {
  present: number;
  late: number;
  absent: number;
  total: number;
  pct: number;
}

function norm(val?: string | null): string {
  return String(val || '').trim().toLowerCase();
}

export function normalizeGradeToTenScale(rawVal?: number | null): number {
  const num = Number(rawVal);
  if (!Number.isFinite(num) || num <= 0) return 0;
  // Convert legacy 4.0 scale values when strictly <= 4.0
  const scaled = num <= 4.0 ? num * 2.5 : num;
  return Math.round(Math.min(10, Math.max(0, scaled)) * 100) / 100;
}

export function isAttendanceRecordForStudent(
  record: Pick<StudentAttendanceRecord, 'studentId' | 'enrollmentNo' | 'studentName'>,
  student: StudentIdentityInput
): boolean {
  const stuId = norm(student.id);
  const stuEnr = norm(student.enrollmentNo || student.idNumber);
  const stuName = norm(student.name);

  const recId = norm(record.studentId);
  const recEnr = norm(record.enrollmentNo);
  const recName = norm(record.studentName);

  if (stuId && recId && stuId === recId) return true;
  if (stuEnr && recEnr && stuEnr === recEnr) return true;
  // Only fall back to name match when IDs/enrollments don't conflict
  const hasConflictingId = Boolean(stuId && recId && stuId !== recId);
  const hasConflictingEnr = Boolean(stuEnr && recEnr && stuEnr !== recEnr);
  if (!hasConflictingId && !hasConflictingEnr && stuName && recName && stuName === recName) {
    return true;
  }
  return false;
}

export function isQRAttendanceRecordForStudent(
  record: Pick<
    QRAttendanceRecord,
    'studentId' | 'studentUid' | 'enrollmentNo' | 'studentEmail' | 'studentName'
  >,
  student: StudentIdentityInput
): boolean {
  const stuId = norm(student.id);
  const stuEnr = norm(student.enrollmentNo || student.idNumber);
  const stuEmail = norm(student.email);
  const stuName = norm(student.name);

  const recId = norm(record.studentId);
  const recUid = norm(record.studentUid);
  const recEnr = norm(record.enrollmentNo);
  const recEmail = norm(record.studentEmail);
  const recName = norm(record.studentName);

  if (stuId && (stuId === recId || stuId === recUid)) return true;
  if (stuEnr && recEnr && stuEnr === recEnr) return true;
  if (stuEmail && recEmail && stuEmail === recEmail) return true;

  const hasConflictingId = Boolean(stuId && recId && stuId !== recId && recUid !== stuId);
  const hasConflictingEnr = Boolean(stuEnr && recEnr && stuEnr !== recEnr);
  if (!hasConflictingId && !hasConflictingEnr && stuName && recName && stuName === recName) {
    return true;
  }
  return false;
}

export function isResultForStudent(
  result: Pick<ResultRecord, 'studentId' | 'enrollmentNo' | 'studentName'>,
  student: StudentIdentityInput
): boolean {
  const stuId = norm(student.id);
  const stuEnr = norm(student.enrollmentNo || student.idNumber);
  const stuName = norm(student.name);

  const resId = norm(result.studentId);
  const resEnr = norm(result.enrollmentNo);
  const resName = norm(result.studentName);

  if (stuEnr && resEnr && stuEnr === resEnr) return true;
  if (stuId && resId && stuId === resId) return true;

  const hasConflictingEnr = Boolean(stuEnr && resEnr && stuEnr !== resEnr);
  const hasConflictingId = Boolean(stuId && resId && stuId !== resId);
  if (!hasConflictingEnr && !hasConflictingId && stuName && resName && stuName === resName) {
    return true;
  }
  return false;
}

/**
 * Returns deduplicated attendance records (manual + QR) for a student.
 * QR records mirrored into student_attendance with id `qrrec__${qr.id}` are never double-counted.
 */
export function getMergedAttendanceForStudent(
  student: StudentIdentityInput,
  studentAttendanceRecords: StudentAttendanceRecord[],
  qrAttendanceRecords: QRAttendanceRecord[] = []
): StudentAttendanceRecord[] {
  const matchedManual = studentAttendanceRecords.filter((r) =>
    isAttendanceRecordForStudent(r, student)
  );
  const seenIds = new Set(matchedManual.map((r) => r.id));
  const seenQrSessionDates = new Set(
    matchedManual
      .filter((r) => r.source === 'QR' && r.qrSessionId)
      .map((r) => `${r.qrSessionId}__${r.date}`)
  );

  const extras: StudentAttendanceRecord[] = [];
  for (const qr of qrAttendanceRecords) {
    if (!isQRAttendanceRecordForStudent(qr, student)) continue;
    const mirrorId = `qrrec__${qr.id}`;
    if (seenIds.has(qr.id) || seenIds.has(mirrorId)) continue;
    if (seenQrSessionDates.has(`${qr.sessionId}__${qr.date}`)) continue;

    seenIds.add(mirrorId);
    seenQrSessionDates.add(`${qr.sessionId}__${qr.date}`);
    extras.push({
      id: mirrorId,
      studentId: qr.studentId,
      studentName: qr.studentName,
      enrollmentNo: qr.enrollmentNo,
      department: qr.department,
      semester: qr.semester,
      courseCode: qr.courseCode,
      courseTitle: qr.courseTitle,
      date: qr.date,
      timeSlot: qr.timeSlot,
      status: qr.status,
      markedBy: qr.markedMethod === 'QR_SCAN' ? 'Student' : 'Faculty',
      facultyName: qr.facultyName,
      facultyId: qr.facultyId,
      timestamp: qr.serverTimestampMs,
      source: 'QR',
      qrSessionId: qr.sessionId,
      immutable: true,
    });
  }

  return [...matchedManual, ...extras];
}

/**
 * Computes live attendance stats for a student.
 * Initially returns 0% (not 100% or 92%) when no attendance logs exist yet.
 */
export function computeStudentAttendanceStats(
  student: StudentIdentityInput,
  studentAttendanceRecords: StudentAttendanceRecord[],
  qrAttendanceRecords: QRAttendanceRecord[] = []
): StudentAttendanceStats {
  const merged = getMergedAttendanceForStudent(
    student,
    studentAttendanceRecords,
    qrAttendanceRecords
  );

  let present = 0;
  let late = 0;
  let absent = 0;
  for (const rec of merged) {
    if (rec.status === 'Present') present += 1;
    else if (rec.status === 'Late') late += 1;
    else if (rec.status === 'Absent') absent += 1;
  }

  const total = present + late + absent;
  if (total === 0) {
    return { present: 0, late: 0, absent: 0, total: 0, pct: 0 };
  }

  const pct = Math.round(((present + late * 0.5) / total) * 1000) / 10;
  return { present, late, absent, total, pct };
}

export function computeStudentAttendancePct(
  student: StudentIdentityInput,
  studentAttendanceRecords: StudentAttendanceRecord[],
  qrAttendanceRecords: QRAttendanceRecord[] = []
): number {
  return computeStudentAttendanceStats(
    student,
    studentAttendanceRecords,
    qrAttendanceRecords
  ).pct;
}

/**
 * Computes dynamic CGPA for a student from their recorded results.
 * Returns 0 initially when no exam/marks results exist yet.
 */
export function computeStudentCgpa(
  student: StudentIdentityInput & Partial<Pick<Student, 'cgpa'>>,
  results: ResultRecord[]
): number {
  const matched = results.filter((r) => isResultForStudent(r, student));
  if (matched.length === 0) return 0;

  let weightedSum = 0;
  let totalWeight = 0;

  for (const res of matched) {
    const rawScore = Number(res.sgpa) > 0 ? Number(res.sgpa) : Number(res.cgpa);
    const normalized = normalizeGradeToTenScale(rawScore);
    if (normalized <= 0) continue;
    const weight = Number(res.creditsCompleted) > 0 ? Number(res.creditsCompleted) : 1;
    weightedSum += normalized * weight;
    totalWeight += weight;
  }

  if (totalWeight === 0) return 0;
  return Math.round((weightedSum / totalWeight) * 100) / 100;
}

export function formatStudentCgpa(cgpa: number | null | undefined): string {
  const val = Number(cgpa);
  if (!Number.isFinite(val) || val <= 0) return '0';
  return Number.isInteger(val) ? String(val) : val.toFixed(2);
}

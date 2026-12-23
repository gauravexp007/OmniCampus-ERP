import { auth, waitForAuthReady } from '../lib/firebase';
import {
  QRAttendanceRecord,
  QRAttendanceSession,
  QREligibleStudentSnapshot,
  TimetableSlot,
} from '../types';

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
  type LectureQRGateState,
  type LectureQREligibility,
} from '../utils/qrAttendanceHelpers';

export {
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
  type LectureQRGateState,
  type LectureQREligibility,
};

async function getAuthHeaders(forceRefresh = false): Promise<Record<string, string>> {
  await waitForAuthReady(3000);
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in to your OmniCampus ERP account first.');
  }
  const idToken = await user.getIdToken(forceRefresh);
  return {
    'Content-Type': 'application/json',
    'X-Firebase-Id-Token': idToken,
  };
}

async function fetchWithFreshFirebaseToken(
  url: string,
  initFactory: (headers: Record<string, string>) => RequestInit
): Promise<Response> {
  const headers = await getAuthHeaders(false);
  let resp = await fetch(url, initFactory(headers));
  if (resp.status === 401 && auth.currentUser) {
    const freshHeaders = await getAuthHeaders(true);
    resp = await fetch(url, initFactory(freshHeaders));
  }
  return resp;
}

export async function syncServerTimeOffset(): Promise<{ serverOffsetMs: number; serverTimeMs: number }> {
  const t0 = Date.now();
  const resp = await fetch('/api/qr-attendance/time', { cache: 'no-store' });
  const t1 = Date.now();
  if (!resp.ok) {
    return { serverOffsetMs: 0, serverTimeMs: t1 };
  }
  const data = (await resp.json()) as { serverTimeMs: number };
  const midpoint = Math.round((t0 + t1) / 2);
  return {
    serverOffsetMs: data.serverTimeMs - midpoint,
    serverTimeMs: data.serverTimeMs,
  };
}

export interface CreateQRSessionResponse {
  reused: boolean;
  session: QRAttendanceSession;
  verifiedRecords?: QRAttendanceRecord[];
  token: string;
  windowIndex: number;
  tokenExpiresAtMs: number;
  status: 'accepting' | 'submission_closed' | 'closed';
  submissionRemainingSec: number;
  sessionRemainingSec: number;
  presentCount: number;
  absentCount: number;
  eligibleCount: number;
  autoAbsentsFinalized: boolean;
  serverNowMs: number;
}

export interface QRApiError extends Error {
  code?: string;
  status?: number;
  unlockInSeconds?: number;
  serverNowMs?: number;
}

async function parseJsonOrThrow<T>(resp: Response): Promise<T> {
  const data = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
  if (!resp.ok) {
    const err = new Error(String(data.error || `Request failed (${resp.status})`)) as QRApiError;
    err.code = typeof data.code === 'string' ? data.code : undefined;
    err.status = resp.status;
    err.unlockInSeconds = typeof data.unlockInSeconds === 'number' ? data.unlockInSeconds : undefined;
    err.serverNowMs = typeof data.serverNowMs === 'number' ? data.serverNowMs : undefined;
    throw err;
  }
  return data as T;
}

export async function createQRSessionAPI(params: {
  slot: TimetableSlot;
  facultyId: string;
  facultyName: string;
  facultyEmail: string;
  department: string;
  eligibleStudents: QREligibleStudentSnapshot[];
  demoMode?: boolean;
}): Promise<CreateQRSessionResponse> {
  const parsed = parseSlotTimeRange(params.slot);
  const bodyStr = JSON.stringify({
    timetableSlotId: params.slot.id,
    facultyId: params.facultyId,
    facultyName: params.facultyName,
    facultyEmail: params.facultyEmail,
    department: params.slot.department || params.department || 'General',
    courseCode: params.slot.courseCode,
    courseTitle: params.slot.courseTitle,
    program: params.slot.program,
    semester: params.slot.semester,
    batch: params.slot.batch || 'General',
    room: params.slot.room || 'TBA',
    day: params.slot.day,
    scheduledTimeRange: parsed.displayRange,
    scheduledStartTime: parsed.startTime,
    scheduledEndTime: parsed.endTime,
    tzOffsetMinutes: new Date().getTimezoneOffset(),
    eligibleStudents: params.eligibleStudents,
    demoMode: Boolean(params.demoMode),
  });

  const resp = await fetchWithFreshFirebaseToken('/api/qr-attendance/session/create', (headers) => ({
    method: 'POST',
    headers,
    body: bodyStr,
  }));

  return parseJsonOrThrow<CreateQRSessionResponse>(resp);
}

export interface RotateQRTokenResponse {
  sessionId: string;
  token: string;
  windowIndex: number;
  tokenExpiresAtMs: number;
  status: 'accepting' | 'submission_closed' | 'closed';
  submissionRemainingSec: number;
  sessionRemainingSec: number;
  presentCount: number;
  absentCount: number;
  eligibleCount: number;
  autoAbsentsFinalized: boolean;
  verifiedRecords?: QRAttendanceRecord[];
  serverNowMs: number;
}

export async function fetchRotatingQRTokenAPI(sessionId: string): Promise<RotateQRTokenResponse> {
  const bodyStr = JSON.stringify({ sessionId });
  const resp = await fetchWithFreshFirebaseToken('/api/qr-attendance/session/token', (headers) => ({
    method: 'POST',
    headers,
    body: bodyStr,
  }));
  return parseJsonOrThrow<RotateQRTokenResponse>(resp);
}

export interface QRSessionStatusResponse {
  session: {
    id: string;
    timetableSlotId: string;
    facultyUid: string;
    facultyId: string;
    facultyName: string;
    department: string;
    courseCode: string;
    courseTitle: string;
    program?: string;
    semester?: number;
    batch: string;
    room: string;
    day: string;
    date: string;
    scheduledTimeRange: string;
    openedAtMs: number;
    submissionDeadlineMs: number;
    expiresAtMs: number;
  };
  status: 'accepting' | 'submission_closed' | 'closed';
  submissionRemainingSec: number;
  sessionRemainingSec: number;
  presentCount: number;
  absentCount: number;
  eligibleCount: number;
  autoAbsentsFinalized: boolean;
  serverNowMs: number;
}

export async function fetchQRSessionStatusAPI(sessionId: string): Promise<QRSessionStatusResponse> {
  const resp = await fetch(`/api/qr-attendance/session/${encodeURIComponent(sessionId)}/status`, {
    method: 'GET',
    cache: 'no-store',
  });
  return parseJsonOrThrow<QRSessionStatusResponse>(resp);
}

export interface VerifyStudentQRResponse {
  ok: true;
  recordId: string;
  sessionId: string;
  timetableSlotId: string;
  student: QREligibleStudentSnapshot;
  studentUid: string;
  facultyId: string;
  facultyUid: string;
  facultyName: string;
  department: string;
  courseCode: string;
  courseTitle: string;
  lectureLabel: string;
  program?: string;
  semester?: number;
  batch: string;
  room: string;
  date: string;
  timeSlot: string;
  status: 'Present';
  markedMethod: 'QR_SCAN';
  serverTimestampMs: number;
  markedAtIso: string;
  tokenWindowIndex: number;
  verificationSignature: string;
  immutable: true;
  submissionRemainingSec: number;
  sessionRemainingSec: number;
  presentCount: number;
  eligibleCount: number;
}

export async function verifyStudentQRAttendanceAPI(params: {
  sessionId: string;
  token: string;
  studentId?: string;
  enrollmentNo: string;
  studentName: string;
  studentEmail?: string;
  department?: string;
  deviceId?: string;
}): Promise<VerifyStudentQRResponse> {
  const bodyStr = JSON.stringify(params);
  const resp = await fetchWithFreshFirebaseToken('/api/qr-attendance/session/verify', (headers) => ({
    method: 'POST',
    headers,
    body: bodyStr,
  }));
  return parseJsonOrThrow<VerifyStudentQRResponse>(resp);
}

export async function verifyStudentQRFirestoreSessionAPI(params: {
  sessionId: string;
  token: string;
  session: QRAttendanceSession;
  studentId?: string;
  enrollmentNo: string;
  studentName: string;
  studentEmail?: string;
  department?: string;
  deviceId?: string;
}): Promise<VerifyStudentQRResponse> {
  const bodyStr = JSON.stringify(params);
  const resp = await fetchWithFreshFirebaseToken('/api/qr-attendance/session/verify-firestore', (headers) => ({
    method: 'POST',
    headers,
    body: bodyStr,
  }));
  return parseJsonOrThrow<VerifyStudentQRResponse>(resp);
}

export interface AbsentReceipt {
  recordId: string;
  student: QREligibleStudentSnapshot;
  status: 'Absent';
  markedMethod: 'AUTO_ABSENT_TIMEOUT';
  serverTimestampMs: number;
  markedAtIso: string;
  verificationSignature: string;
}

export interface CloseQRSessionResponse {
  ok: true;
  sessionId: string;
  status: 'accepting' | 'submission_closed' | 'closed';
  serverTimestampMs: number;
  closedAtMs?: number;
  verifiedRecords?: QRAttendanceRecord[];
  absentReceipts: AbsentReceipt[];
}

export async function closeOrFinalizeQRSessionAPI(params: {
  sessionId: string;
  mode: 'finalize_absents' | 'close_session';
  alreadyRecordedStudentIds: string[];
  fallbackEligibleStudents?: QREligibleStudentSnapshot[];
}): Promise<CloseQRSessionResponse> {
  const bodyStr = JSON.stringify(params);
  const resp = await fetchWithFreshFirebaseToken('/api/qr-attendance/session/close', (headers) => ({
    method: 'POST',
    headers,
    body: bodyStr,
  }));
  return parseJsonOrThrow<CloseQRSessionResponse>(resp);
}



export function exportQRAttendanceCSV(records: QRAttendanceRecord[], filenamePrefix = 'qr-attendance-report') {
  const headers = [
    'Date',
    'Time Slot',
    'Course Code',
    'Subject',
    'Department',
    'Batch',
    'Room',
    'Student Name',
    'Enrollment No',
    'Student Email',
    'Faculty Name',
    'Faculty ID',
    'Status',
    'Verification Method',
    'Recorded At (Server)',
    'Session ID',
    'Verification Signature',
    'Immutable',
  ];

  const rows = records.map((r) => [
    r.date,
    r.timeSlot,
    r.courseCode,
    r.courseTitle,
    r.department,
    r.batch,
    r.room,
    r.studentName,
    r.enrollmentNo,
    r.studentEmail,
    r.facultyName,
    r.facultyId,
    r.status,
    r.markedMethod === 'QR_SCAN' ? 'Dynamic QR Scan' : 'Auto-Marked Absent (Timeout)',
    new Date(r.serverTimestampMs).toLocaleString(),
    r.sessionId,
    r.verificationSignature,
    r.immutable ? 'LOCKED' : 'NO',
  ]);

  const csvContent = [headers, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const stamp = new Date().toISOString().split('T')[0];
  link.href = url;
  link.download = `${filenamePrefix}-${stamp}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

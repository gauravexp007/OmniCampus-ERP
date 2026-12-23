import {
  QREligibleStudentSnapshot,
  Student,
  TimetableSlot,
} from '../types';

export const QR_POST_START_UNLOCK_MINUTES = 0; // Opens immediately at lecture start time
export const QR_SUBMISSION_WINDOW_MINUTES = 10; // Open for 10 minutes from lecture start only
export const QR_MAX_SESSION_MINUTES = 10; // Automatically closes strictly 10 minutes after lecture start
export const QR_ROTATION_SECONDS = 5;

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function parseWallClockToMinutes(raw?: string): number | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;
  const match = trimmed.match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
  if (!match) return null;
  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  const meridiem = match[3]?.toUpperCase();
  if (Number.isNaN(hours) || Number.isNaN(minutes) || minutes < 0 || minutes > 59) return null;
  if (meridiem) {
    if (hours < 1 || hours > 12) return null;
    if (meridiem === 'AM') {
      if (hours === 12) hours = 0;
    } else if (hours !== 12) {
      hours += 12;
    }
  } else if (hours < 0 || hours > 23) {
    return null;
  }
  return hours * 60 + minutes;
}

function minutesTo24h(totalMin: number): string {
  const clamped = ((totalMin % 1440) + 1440) % 1440;
  const hh = Math.floor(clamped / 60);
  const mm = clamped % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function formatMinutesTo12h(totalMin: number): string {
  const clamped = ((totalMin % 1440) + 1440) % 1440;
  const hh24 = Math.floor(clamped / 60);
  const mm = clamped % 60;
  const meridiem = hh24 >= 12 ? 'PM' : 'AM';
  const hh12 = hh24 % 12 === 0 ? 12 : hh24 % 12;
  return `${hh12}:${String(mm).padStart(2, '0')} ${meridiem}`;
}

export function parseSlotTimeRange(slot: TimetableSlot): {
  startTime: string;
  endTime: string;
  startMinutes: number;
  endMinutes: number;
  displayRange: string;
  qrWindowRange: string;
} {
  let startMinutes = parseWallClockToMinutes(slot.startTime);
  let endMinutes = parseWallClockToMinutes(slot.endTime);

  if ((startMinutes === null || endMinutes === null) && slot.time) {
    const parts = slot.time.split(/\s*(?:-|–|—|to)\s*/i).map((p) => p.trim());
    if (startMinutes === null && parts[0]) {
      startMinutes = parseWallClockToMinutes(parts[0]);
    }
    if (endMinutes === null && parts[1]) {
      endMinutes = parseWallClockToMinutes(parts[1]);
    }
  }

  const safeStart = startMinutes ?? 9 * 60;
  const safeEnd = endMinutes !== null && endMinutes > safeStart ? endMinutes : safeStart + 60;
  const startTime = minutesTo24h(safeStart);
  const endTime = minutesTo24h(safeEnd);
  const qrWindowRange = `${formatMinutesTo12h(safeStart)} – ${formatMinutesTo12h(
    safeStart + QR_MAX_SESSION_MINUTES
  )}`;

  return {
    startTime,
    endTime,
    startMinutes: safeStart,
    endMinutes: safeEnd,
    displayRange: slot.time?.trim() || `${formatMinutesTo12h(safeStart)} – ${formatMinutesTo12h(safeEnd)}`,
    qrWindowRange,
  };
}

export type LectureQRGateState = 'other_day' | 'before_start' | 'unlocked' | 'ended';

export interface LectureQREligibility {
  state: LectureQRGateState;
  startTime: string;
  endTime: string;
  displayRange: string;
  qrWindowRange: string;
  scheduledStartMs: number;
  scheduledEndMs: number;
  unlockAtMs: number;
  qrCloseAtMs: number;
  secondsUntilStart: number;
  secondsUntilUnlock: number;
  secondsRemainingInWindow: number;
  secondsRemainingInLecture: number;
}

export function evaluateLectureQREligibility(
  slot: TimetableSlot,
  serverNowMs: number
): LectureQREligibility {
  const parsed = parseSlotTimeRange(slot);
  const nowDate = new Date(serverNowMs);
  const todayWeekday = WEEKDAYS[nowDate.getDay()];

  const startDate = new Date(nowDate);
  startDate.setHours(Math.floor(parsed.startMinutes / 60), parsed.startMinutes % 60, 0, 0);
  const endDate = new Date(nowDate);
  endDate.setHours(Math.floor(parsed.endMinutes / 60), parsed.endMinutes % 60, 0, 0);

  const scheduledStartMs = startDate.getTime();
  const scheduledEndMs = endDate.getTime();
  // QR opens strictly at lecture start time and closes strictly 10 minutes after start time
  const unlockAtMs = scheduledStartMs + QR_POST_START_UNLOCK_MINUTES * 60 * 1000;
  const qrCloseAtMs = scheduledStartMs + QR_MAX_SESSION_MINUTES * 60 * 1000;

  if (slot.day.trim().toLowerCase() !== todayWeekday.toLowerCase()) {
    return {
      state: 'other_day',
      startTime: parsed.startTime,
      endTime: parsed.endTime,
      displayRange: parsed.displayRange,
      qrWindowRange: parsed.qrWindowRange,
      scheduledStartMs,
      scheduledEndMs,
      unlockAtMs,
      qrCloseAtMs,
      secondsUntilStart: 0,
      secondsUntilUnlock: 0,
      secondsRemainingInWindow: 0,
      secondsRemainingInLecture: 0,
    };
  }

  const secondsUntilStart = Math.max(0, Math.ceil((scheduledStartMs - serverNowMs) / 1000));
  const secondsUntilUnlock = Math.max(0, Math.ceil((unlockAtMs - serverNowMs) / 1000));
  const secondsRemainingInWindow = Math.max(0, Math.ceil((qrCloseAtMs - serverNowMs) / 1000));
  const secondsRemainingInLecture = Math.max(0, Math.ceil((scheduledEndMs - serverNowMs) / 1000));

  let state: LectureQRGateState = 'unlocked';
  if (serverNowMs < unlockAtMs) {
    state = 'before_start';
  } else if (serverNowMs >= qrCloseAtMs) {
    state = 'ended';
  }

  return {
    state,
    startTime: parsed.startTime,
    endTime: parsed.endTime,
    displayRange: parsed.displayRange,
    qrWindowRange: parsed.qrWindowRange,
    scheduledStartMs,
    scheduledEndMs,
    unlockAtMs,
    qrCloseAtMs,
    secondsUntilStart,
    secondsUntilUnlock,
    secondsRemainingInWindow,
    secondsRemainingInLecture,
  };
}

export function matchEligibleStudentsForSlot(
  slot: TimetableSlot,
  allStudents: Student[]
): QREligibleStudentSnapshot[] {
  const activeStudents = allStudents.filter((s) => s.status !== 'Suspended' && s.status !== 'Graduated');
  const pool = activeStudents.length > 0 ? activeStudents : allStudents;

  const slotProgram = (slot.program || '').trim().toLowerCase();
  const slotDept = (slot.department || '').trim().toLowerCase();
  const slotSem = slot.semester ? Number(slot.semester) : undefined;
  const slotBatch = (slot.batch || '').trim().toLowerCase();

  // Tier 1: Program/Department + Semester match
  let matched = pool.filter((s) => {
    const sProg = (s.program || '').trim().toLowerCase();
    const sDept = (s.department || '').trim().toLowerCase();
    const progOrDeptMatch =
      (slotProgram && (sProg.includes(slotProgram) || slotProgram.includes(sProg))) ||
      (slotDept && (sDept.includes(slotDept) || slotDept.includes(sDept))) ||
      (slotBatch && sProg && slotBatch.includes(sProg));
    const semMatch = !slotSem || !s.semester || Number(s.semester) === slotSem;
    return progOrDeptMatch && semMatch;
  });

  // Tier 2: Department or Program match regardless of semester
  if (matched.length === 0 && (slotDept || slotProgram)) {
    matched = pool.filter((s) => {
      const sProg = (s.program || '').trim().toLowerCase();
      const sDept = (s.department || '').trim().toLowerCase();
      return (
        (slotDept && (sDept.includes(slotDept) || slotDept.includes(sDept))) ||
        (slotProgram && (sProg.includes(slotProgram) || slotProgram.includes(sProg)))
      );
    });
  }

  // Tier 3: Fallback to all active students if timetable metadata uses custom labels
  if (matched.length === 0) {
    matched = pool;
  }

  return matched.map((s) => ({
    studentId: s.id,
    enrollmentNo: s.enrollmentNo || s.id,
    studentName: s.name,
    email: (s.email || '').trim().toLowerCase(),
    department: s.department || slot.department || 'General',
    program: s.program || slot.program,
    semester: s.semester ?? slot.semester,
    section: s.section,
  }));
}

export const OMNICAMPUS_ATTENDANCE_PATH = '/omnicampus/attendance';

/**
 * Resolves a publicly reachable origin for student QR code scans so phones and other
 * browsers never hit the private developer-only `ais-dev-*` proxy ("Request denied").
 * Supports a custom OmniCampus domain via VITE_PUBLIC_APP_URL when configured.
 */
export function resolvePublicQROrigin(
  currentOrigin?: string,
  configuredPublicUrl?: string
): string {
  const custom = (configuredPublicUrl || '').trim().replace(/\/+$/, '');
  if (custom && /^https?:\/\/[^/\s]+/i.test(custom)) {
    try {
      return new URL(custom).origin;
    } catch {
      // Fall through to currentOrigin resolution
    }
  }

  const rawOrigin = (currentOrigin || '').trim().replace(/\/+$/, '');
  if (!rawOrigin) return '';

  try {
    const parsed = new URL(rawOrigin);
    if (/^ais-dev-/i.test(parsed.hostname)) {
      parsed.hostname = parsed.hostname.replace(/^ais-dev-/i, 'ais-pre-');
    }
    return parsed.origin;
  } catch {
    return rawOrigin;
  }
}

export function buildStudentQRScanUrl(
  sessionId: string,
  token: string,
  overrideOrigin?: string
): string {
  const params = new URLSearchParams({
    mode: 'qrAttendance',
    sid: sessionId,
    tok: token,
  });

  const configuredPublicUrl =
    typeof import.meta !== 'undefined' &&
    (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_PUBLIC_APP_URL;

  const runtimeOrigin =
    overrideOrigin !== undefined
      ? overrideOrigin
      : typeof window !== 'undefined'
      ? window.location.origin
      : '';

  const publicOrigin = resolvePublicQROrigin(runtimeOrigin, configuredPublicUrl);
  if (!publicOrigin) {
    return `${OMNICAMPUS_ATTENDANCE_PATH}?${params.toString()}`;
  }

  return `${publicOrigin}${OMNICAMPUS_ATTENDANCE_PATH}?${params.toString()}`;
}

export function extractQRScanParamsFromLocation(
  search: string,
  pathname = ''
): { sessionId: string; token: string } | null {
  const params = new URLSearchParams(search || '');
  const sid = (params.get('sid') || '').trim();
  const tok = (params.get('tok') || '').trim();
  const isAttendanceMode =
    params.get('mode') === 'qrAttendance' ||
    pathname.toLowerCase().includes('/omnicampus/attendance');

  if (isAttendanceMode && sid && tok) {
    return { sessionId: sid, token: tok };
  }
  return null;
}

export function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function escapeCsvCell(value: unknown): string {
  const raw = String(value ?? '');
  const guarded = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(guarded)) {
    return `"${guarded.replace(/"/g, '""')}"`;
  }
  return guarded;
}

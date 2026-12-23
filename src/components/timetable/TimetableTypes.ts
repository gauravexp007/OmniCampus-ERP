import { TimetableSlot } from '../../types';

export type TimetableDay = 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday';

export const TIMETABLE_DAYS: TimetableDay[] = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
];

export interface PastelPalette {
  id: string;
  name: string;
  bgLight: string;
  borderLight: string;
  textLight: string;
  badgeBgLight: string;
  bgDark: string;
  borderDark: string;
  textDark: string;
  badgeBgDark: string;
  previewColor: string;
  darkMatchingColor: string;
  darkMatchingColorSecondary: string;
}

export const PASTEL_PALETTES: Record<string, PastelPalette> = {
  'pastel-blue': {
    id: 'pastel-blue',
    name: 'Soft Baby Blue',
    bgLight: 'bg-[#CBE4F9]',
    borderLight: 'border-[#91c5ef]',
    textLight: 'text-[#172554]',
    badgeBgLight: 'bg-[#172554]/10',
    bgDark: 'dark:bg-[#CBE4F9]',
    borderDark: 'dark:border-[#91c5ef]',
    textDark: 'dark:text-[#172554]',
    badgeBgDark: 'dark:bg-[#172554]/12',
    previewColor: '#CBE4F9',
    darkMatchingColor: '#172554', // Dark blue / navy
    darkMatchingColorSecondary: '#1e3a8a',
  },
  'pastel-yellow': {
    id: 'pastel-yellow',
    name: 'Soft Buttercup',
    bgLight: 'bg-[#FFF0B8]',
    borderLight: 'border-[#f5dc8a]',
    textLight: 'text-[#713f12]',
    badgeBgLight: 'bg-[#713f12]/10',
    bgDark: 'dark:bg-[#FFF0B8]',
    borderDark: 'dark:border-[#f5dc8a]',
    textDark: 'dark:text-[#713f12]',
    badgeBgDark: 'dark:bg-[#713f12]/12',
    previewColor: '#FFF0B8',
    darkMatchingColor: '#713f12', // Dark yellow / golden brown
    darkMatchingColorSecondary: '#854d0e',
  },
  'pastel-peach': {
    id: 'pastel-peach',
    name: 'Warm Peach',
    bgLight: 'bg-[#FAD7B5]',
    borderLight: 'border-[#f5be98]',
    textLight: 'text-[#7c2d12]',
    badgeBgLight: 'bg-[#7c2d12]/10',
    bgDark: 'dark:bg-[#FAD7B5]',
    borderDark: 'dark:border-[#f5be98]',
    textDark: 'dark:text-[#7c2d12]',
    badgeBgDark: 'dark:bg-[#7c2d12]/12',
    previewColor: '#FAD7B5',
    darkMatchingColor: '#7c2d12', // Dark peach / warm rust
    darkMatchingColorSecondary: '#9a3412',
  },
  'pastel-teal': {
    id: 'pastel-teal',
    name: 'Soft Seafoam',
    bgLight: 'bg-[#BFEBE6]',
    borderLight: 'border-[#8ad6cc]',
    textLight: 'text-[#064e3b]',
    badgeBgLight: 'bg-[#064e3b]/10',
    bgDark: 'dark:bg-[#BFEBE6]',
    borderDark: 'dark:border-[#8ad6cc]',
    textDark: 'dark:text-[#064e3b]',
    badgeBgDark: 'dark:bg-[#064e3b]/12',
    previewColor: '#BFEBE6',
    darkMatchingColor: '#064e3b', // Dark green / deep teal
    darkMatchingColorSecondary: '#065f46',
  },
  'pastel-pink': {
    id: 'pastel-pink',
    name: 'Blush Rose',
    bgLight: 'bg-[#F9C6D9]',
    borderLight: 'border-[#f0a1c0]',
    textLight: 'text-[#831843]',
    badgeBgLight: 'bg-[#831843]/10',
    bgDark: 'dark:bg-[#F9C6D9]',
    borderDark: 'dark:border-[#f0a1c0]',
    textDark: 'dark:text-[#831843]',
    badgeBgDark: 'dark:bg-[#831843]/12',
    previewColor: '#F9C6D9',
    darkMatchingColor: '#831843', // Dark rose / crimson
    darkMatchingColorSecondary: '#881337',
  },
  'pastel-purple': {
    id: 'pastel-purple',
    name: 'Lavender Lilac',
    bgLight: 'bg-[#E3D4F8]',
    borderLight: 'border-[#c5acf0]',
    textLight: 'text-[#3b0764]',
    badgeBgLight: 'bg-[#3b0764]/10',
    bgDark: 'dark:bg-[#E3D4F8]',
    borderDark: 'dark:border-[#c5acf0]',
    textDark: 'dark:text-[#3b0764]',
    badgeBgDark: 'dark:bg-[#3b0764]/12',
    previewColor: '#E3D4F8',
    darkMatchingColor: '#3b0764', // Dark violet / royal purple
    darkMatchingColorSecondary: '#4c1d95',
  },
  'pastel-amber': {
    id: 'pastel-amber',
    name: 'Apricot Honey',
    bgLight: 'bg-[#FEE5C6]',
    borderLight: 'border-[#f7ca97]',
    textLight: 'text-[#78350f]',
    badgeBgLight: 'bg-[#78350f]/10',
    bgDark: 'dark:bg-[#FEE5C6]',
    borderDark: 'dark:border-[#f7ca97]',
    textDark: 'dark:text-[#78350f]',
    badgeBgDark: 'dark:bg-[#78350f]/12',
    previewColor: '#FEE5C6',
    darkMatchingColor: '#78350f', // Dark amber / honey
    darkMatchingColorSecondary: '#92400e',
  },
  'pastel-slate': {
    id: 'pastel-slate',
    name: 'Cool Pearl Gray',
    bgLight: 'bg-[#E2E8F0]',
    borderLight: 'border-[#c5d0de]',
    textLight: 'text-[#0f172a]',
    badgeBgLight: 'bg-[#0f172a]/10',
    bgDark: 'dark:bg-[#E2E8F0]',
    borderDark: 'dark:border-[#c5d0de]',
    textDark: 'dark:text-[#0f172a]',
    badgeBgDark: 'dark:bg-[#0f172a]/12',
    previewColor: '#E2E8F0',
    darkMatchingColor: '#0f172a', // Dark slate / charcoal
    darkMatchingColorSecondary: '#1e293b',
  },
};

export interface TimetableCategory {
  type: TimetableSlot['type'];
  label: string;
  paletteKey: string;
}

export const TIMETABLE_CATEGORIES: TimetableCategory[] = [
  { type: 'Lecture', label: 'Core Lecture', paletteKey: 'pastel-blue' },
  { type: 'Lab', label: 'Laboratory Practical', paletteKey: 'pastel-teal' },
  { type: 'Seminar', label: 'Colloquium & Seminar', paletteKey: 'pastel-pink' },
  { type: 'Tutorial', label: 'Problem Tutorial', paletteKey: 'pastel-amber' },
  { type: 'Break', label: 'Lunch & Campus Recess', paletteKey: 'pastel-peach' },
];

// Utility: Generate half-hour time slots from 08:00 to 17:30
export interface TimeSlotConfig {
  startHour: number; // e.g. 8 for 08:00 AM
  endHour: number;   // e.g. 17 for 05:00 PM
  intervalMinutes: number; // 30 or 60
}

export interface SlotTime {
  timeStr24: string; // "08:30"
  timeDisplay: string; // "08:30 AM" or "8:30"
  hour: number;
  minute: number;
  totalMinutes: number; // e.g. 8 * 60 + 30 = 510
}

export function generateTimeSlots(
  startHour: number = 8,
  endHour: number = 17,
  intervalMinutes: number = 30
): SlotTime[] {
  const slots: SlotTime[] = [];
  const startTotal = startHour * 60;
  const endTotal = endHour * 60;

  for (let min = startTotal; min <= endTotal; min += intervalMinutes) {
    const h = Math.floor(min / 60);
    const m = min % 60;
    const h24Str = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    const period = h >= 12 ? 'PM' : 'AM';
    const h12 = h % 12 === 0 ? 12 : h % 12;
    const mStr = String(m).padStart(2, '0');
    const timeDisplay = `${h12}:${mStr} ${period}`;

    slots.push({
      timeStr24: h24Str,
      timeDisplay,
      hour: h,
      minute: m,
      totalMinutes: min,
    });
  }
  return slots;
}

// Convert "09:00 AM - 10:30 AM" or "09:00" to total minutes from midnight
export function parseTimeToMinutes(timeStr: string): { start: number; end: number } {
  if (!timeStr) return { start: 9 * 60, end: 10 * 60 + 30 };

  const parts = timeStr.split('-');
  if (parts.length >= 2) {
    const startMin = parseSingleTimeString(parts[0].trim());
    const endMin = parseSingleTimeString(parts[1].trim());
    return {
      start: startMin,
      end: endMin > startMin ? endMin : startMin + 90,
    };
  }

  const single = parseSingleTimeString(timeStr);
  return { start: single, end: single + 90 };
}

export function parseSingleTimeString(str: string): number {
  const cleaned = str.trim().toUpperCase();
  const isPM = cleaned.includes('PM');
  const isAM = cleaned.includes('AM');
  const numbersOnly = cleaned.replace(/[^0-9:]/g, '');
  const [hStr, mStr] = numbersOnly.split(':');
  let h = parseInt(hStr || '9', 10);
  const m = parseInt(mStr || '0', 10);

  if (isPM && h < 12) h += 12;
  if (isAM && h === 12) h = 0;

  return h * 60 + m;
}

export function formatMinutesToTime(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

export function formatMinutesTo24H(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

// Official Campus Class Hours: 09:15 AM (555 mins) to 04:45 PM (1005 mins)
export const CLASS_DAY_START_MIN = 9 * 60 + 15; // 555 (09:15 AM)
export const CLASS_DAY_END_MIN = 16 * 60 + 45;  // 1005 (04:45 PM)
export const CLASS_HOURS_LABEL = '09:15 AM - 04:45 PM';

// Mandatory daily Lunch Break window: 01:00 PM (780 mins) to 02:00 PM (840 mins) across all days
export const LUNCH_BREAK_START_MIN = 13 * 60; // 780 (1:00 PM)
export const LUNCH_BREAK_END_MIN = 14 * 60;   // 840 (2:00 PM)
export const LUNCH_BREAK_LABEL = '01:00 PM - 02:00 PM';

export function isWithinClassHours(startMin: number, endMin: number): boolean {
  return startMin >= CLASS_DAY_START_MIN && endMin <= CLASS_DAY_END_MIN && endMin > startMin;
}

export function slotWithinClassHours(timeStr: string, durationMinutes?: number): boolean {
  if (!timeStr) return false;
  const parsed = parseTimeToMinutes(timeStr);
  const end = durationMinutes ? parsed.start + durationMinutes : parsed.end;
  return isWithinClassHours(parsed.start, end);
}

export function overlapsLunchBreak(startMin: number, endMin: number): boolean {
  return Math.max(startMin, LUNCH_BREAK_START_MIN) < Math.min(endMin, LUNCH_BREAK_END_MIN);
}

export function slotOverlapsLunchBreak(timeStr: string, durationMinutes?: number): boolean {
  if (!timeStr) return false;
  const parsed = parseTimeToMinutes(timeStr);
  const end = durationMinutes ? parsed.start + durationMinutes : parsed.end;
  return overlapsLunchBreak(parsed.start, end);
}

export interface ClassGridBand {
  id: string;
  startMin: number;
  endMin: number;
  durationMin: number;
  label: string;
  endLabel: string;
  isLunch: boolean;
}

// Exact grid bands partitioning 09:15 AM to 04:45 PM with a clean single 01:00 PM - 02:00 PM lunch band
export const CLASS_GRID_BANDS: ClassGridBand[] = [
  { id: '09:15', startMin: 555, endMin: 600, durationMin: 45, label: '9:15 AM', endLabel: '10:00 AM', isLunch: false },
  { id: '10:00', startMin: 600, endMin: 630, durationMin: 30, label: '10:00 AM', endLabel: '10:30 AM', isLunch: false },
  { id: '10:30', startMin: 630, endMin: 660, durationMin: 30, label: '10:30 AM', endLabel: '11:00 AM', isLunch: false },
  { id: '11:00', startMin: 660, endMin: 690, durationMin: 30, label: '11:00 AM', endLabel: '11:30 AM', isLunch: false },
  { id: '11:30', startMin: 690, endMin: 720, durationMin: 30, label: '11:30 AM', endLabel: '12:00 PM', isLunch: false },
  { id: '12:00', startMin: 720, endMin: 750, durationMin: 30, label: '12:00 PM', endLabel: '12:30 PM', isLunch: false },
  { id: '12:30', startMin: 750, endMin: 780, durationMin: 30, label: '12:30 PM', endLabel: '1:00 PM', isLunch: false },
  { id: '13:00', startMin: 780, endMin: 840, durationMin: 60, label: '1:00 PM', endLabel: '2:00 PM', isLunch: true },
  { id: '14:00', startMin: 840, endMin: 870, durationMin: 30, label: '2:00 PM', endLabel: '2:30 PM', isLunch: false },
  { id: '14:30', startMin: 870, endMin: 900, durationMin: 30, label: '2:30 PM', endLabel: '3:00 PM', isLunch: false },
  { id: '15:00', startMin: 900, endMin: 930, durationMin: 30, label: '3:00 PM', endLabel: '3:30 PM', isLunch: false },
  { id: '15:30', startMin: 930, endMin: 960, durationMin: 30, label: '3:30 PM', endLabel: '4:00 PM', isLunch: false },
  { id: '16:00', startMin: 960, endMin: 1005, durationMin: 45, label: '4:00 PM', endLabel: '4:45 PM', isLunch: false },
];

// Strict allowed durations for timetable lectures: 1 hour (60 mins) or 2 hours (120 mins)
export const ALLOWED_TIMETABLE_DURATIONS = [60, 120] as const;
export type AllowedTimetableDuration = (typeof ALLOWED_TIMETABLE_DURATIONS)[number];

export function isValidTimetableDuration(durationMinutes?: number | null): boolean {
  return durationMinutes === 60 || durationMinutes === 120;
}

export function normalizeTimetableDuration(durationMinutes?: number | null): 60 | 120 {
  if (durationMinutes === 120) return 120;
  if (durationMinutes === 60) return 60;
  return typeof durationMinutes === 'number' && durationMinutes >= 105 ? 120 : 60;
}

// Standard non-lunch lecture time slot presets (strictly 1-hour or 2-hour within 09:15 AM - 04:45 PM, excluding 01:00 PM - 02:00 PM)
export const LECTURE_TIME_SLOT_PRESETS: { label: string; startMin: number; duration: 60 | 120 }[] = [
  { label: '09:15 AM - 10:15 AM', startMin: 9 * 60 + 15, duration: 60 },
  { label: '09:15 AM - 11:15 AM', startMin: 9 * 60 + 15, duration: 120 },
  { label: '10:15 AM - 11:15 AM', startMin: 10 * 60 + 15, duration: 60 },
  { label: '11:00 AM - 01:00 PM', startMin: 11 * 60, duration: 120 },
  { label: '12:00 PM - 01:00 PM', startMin: 12 * 60, duration: 60 },
  { label: '02:00 PM - 03:00 PM', startMin: 14 * 60, duration: 60 },
  { label: '02:00 PM - 04:00 PM', startMin: 14 * 60, duration: 120 },
  { label: '03:45 PM - 04:45 PM', startMin: 15 * 60 + 45, duration: 60 },
];

export interface TimetableConflict {
  id: string;
  type: 'room_clash' | 'instructor_clash' | 'batch_clash';
  description: string;
  slotA: TimetableSlot;
  slotB: TimetableSlot;
}

// Clash detection engine: detects overlapping slots on same day sharing room, instructor, or batch
export function detectTimetableConflicts(slots: TimetableSlot[]): TimetableConflict[] {
  const conflicts: TimetableConflict[] = [];

  for (let i = 0; i < slots.length; i++) {
    for (let j = i + 1; j < slots.length; j++) {
      const a = slots[i];
      const b = slots[j];

      if (a.day !== b.day) continue;

      const timeA = parseTimeToMinutes(a.time);
      const timeB = parseTimeToMinutes(b.time);

      // Check overlap
      const hasOverlap = Math.max(timeA.start, timeB.start) < Math.min(timeA.end, timeB.end);
      if (!hasOverlap) continue;

      // Room conflict
      if (a.room && b.room && a.room.trim().toLowerCase() === b.room.trim().toLowerCase()) {
        conflicts.push({
          id: `room-${a.id}-${b.id}`,
          type: 'room_clash',
          description: `Venue Conflict in ${a.room}: "${a.courseCode}" and "${b.courseCode}" overlap on ${a.day}`,
          slotA: a,
          slotB: b,
        });
      }

      // Instructor conflict
      if (
        a.instructor &&
        b.instructor &&
        a.instructor.trim().toLowerCase() === b.instructor.trim().toLowerCase()
      ) {
        conflicts.push({
          id: `faculty-${a.id}-${b.id}`,
          type: 'instructor_clash',
          description: `Faculty Overload for ${a.instructor}: "${a.courseCode}" and "${b.courseCode}" overlap on ${a.day}`,
          slotA: a,
          slotB: b,
        });
      }

      // Batch conflict
      if (
        a.batch &&
        b.batch &&
        a.batch.trim().toLowerCase() === b.batch.trim().toLowerCase() &&
        a.batch !== 'All Batches'
      ) {
        conflicts.push({
          id: `batch-${a.id}-${b.id}`,
          type: 'batch_clash',
          description: `Student Schedule Clash for ${a.batch}: "${a.courseCode}" and "${b.courseCode}" at same time on ${a.day}`,
          slotA: a,
          slotB: b,
        });
      }
    }
  }

  return conflicts;
}

export const TIMETABLE_PROGRAMS: string[] = [
  'B.Tech CSE',
  'B.Tech AI & ML',
  'B.Tech ECE',
  'B.Tech Robotics',
  'B.Tech Mechanical',
  'B.Tech Aerospace',
  'B.Tech Civil',
  'B.Tech Biomedical',
  'BCA',
  'MCA',
  'BBA',
  'MBA',
  'B.Sc Computer Science',
  'M.Tech CSE',
];

export const TIMETABLE_SEMESTERS: number[] = [1, 2, 3, 4, 5, 6, 7, 8];

const CODE_PREFIX_PROGRAM_MAP: Record<string, string> = {
  CSE: 'B.Tech CSE',
  CS: 'B.Tech CSE',
  AI: 'B.Tech AI & ML',
  ML: 'B.Tech AI & ML',
  DS: 'B.Tech AI & ML',
  ECE: 'B.Tech ECE',
  EC: 'B.Tech ECE',
  EE: 'B.Tech ECE',
  ROB: 'B.Tech Robotics',
  MECH: 'B.Tech Mechanical',
  ME: 'B.Tech Mechanical',
  AERO: 'B.Tech Aerospace',
  AE: 'B.Tech Aerospace',
  BME: 'B.Tech Biomedical',
  BIO: 'B.Tech Biomedical',
  CIV: 'B.Tech Civil',
  CE: 'B.Tech Civil',
  BCA: 'BCA',
  MCA: 'MCA',
  BBA: 'BBA',
  MBA: 'MBA',
};

export function inferSlotProgramAndSemester(slot?: Partial<TimetableSlot> | null): {
  program: string;
  semester: number;
} {
  const rawProgram = (slot?.program || '').trim();
  const rawBatch = (slot?.batch || '').trim();
  const rawCode = (slot?.courseCode || '').trim().toUpperCase();

  // 1. Resolve semester
  let semester = typeof slot?.semester === 'number' && slot.semester >= 1 && slot.semester <= 8
    ? Math.floor(slot.semester)
    : 0;

  if (!semester) {
    const semMatch = `${rawProgram} ${rawBatch}`.match(/sem(?:ester)?\s*[-:.]?\s*(\d+)/i);
    if (semMatch) {
      const parsed = parseInt(semMatch[1], 10);
      if (parsed >= 1 && parsed <= 8) semester = parsed;
    }
  }

  if (!semester && rawCode) {
    // Extract first digit of 3-digit course code like CS-601 -> Sem 6, EC-401 -> Sem 4
    const numMatch = rawCode.match(/(\d{3})/);
    if (numMatch) {
      const firstDigit = parseInt(numMatch[1][0], 10);
      if (firstDigit >= 1 && firstDigit <= 8) semester = firstDigit;
    }
  }

  if (!semester) semester = 6;

  // 2. Resolve course/program name
  let program = rawProgram
    .replace(/\s*[·|-]?\s*\(?sem(?:ester)?\s*\d+\)?/i, '')
    .trim();

  if (!program && rawBatch && !/^(all batches|class\s+[a-z]{1,5}[- ]?[a-z0-9]|batch\s+[a-z]{1,5}[- ]?[a-z0-9]|[a-z]{1,4}-[a-z0-9])$/i.test(rawBatch)) {
    const cleanedBatch = rawBatch
      .replace(/^class\s*:\s*/i, '')
      .replace(/\s*[·|-]?\s*\(?sem(?:ester)?\s*\d+\)?/i, '')
      .trim();
    if (cleanedBatch && !/^class\s+/i.test(cleanedBatch) && !/^batch\s+/i.test(cleanedBatch)) {
      program = cleanedBatch;
    }
  }

  if (!program) {
    // Check course code prefix first (e.g. CS-601 -> B.Tech CSE)
    const codePrefixMatch = rawCode.match(/^([A-Z]{2,5})/);
    if (codePrefixMatch && CODE_PREFIX_PROGRAM_MAP[codePrefixMatch[1]]) {
      program = CODE_PREFIX_PROGRAM_MAP[codePrefixMatch[1]];
    }
  }

  if (!program && rawBatch) {
    // Check batch shorthand (e.g. "Class CS-A" or "Batch EC-A")
    const batchCodeMatch = rawBatch.toUpperCase().match(/\b(CSE|CS|AI|ECE|EC|ROB|MECH|ME|AERO|BME|CIV|CE|BCA|MCA|BBA|MBA)\b/);
    if (batchCodeMatch && CODE_PREFIX_PROGRAM_MAP[batchCodeMatch[1]]) {
      program = CODE_PREFIX_PROGRAM_MAP[batchCodeMatch[1]];
    }
  }

  if (!program) {
    program = 'B.Tech CSE';
  }

  return { program, semester };
}

export function formatSlotCourseSemester(slot?: Partial<TimetableSlot> | null): string {
  const { program, semester } = inferSlotProgramAndSemester(slot);
  return `${program} · Sem ${semester}`;
}

// Strict 1-Hour (60 min) & 2-Hour (120 min) Lecture Plan Time Slot Presets
// Strictly within 09:15 AM - 04:45 PM and excluding mandatory 01:00 PM - 02:00 PM Lunch Break
export interface LecturePlanTimeSlotPreset {
  label: string;
  startMin: number;
  duration: 60 | 120;
  durationHours: 1 | 2;
}

export const LECTURE_PLAN_TIME_SLOTS: LecturePlanTimeSlotPreset[] = [
  // 1-Hour Lecture Slots
  { label: '09:15 AM - 10:15 AM', startMin: 9 * 60 + 15, duration: 60, durationHours: 1 },
  { label: '10:15 AM - 11:15 AM', startMin: 10 * 60 + 15, duration: 60, durationHours: 1 },
  { label: '11:15 AM - 12:15 PM', startMin: 11 * 60 + 15, duration: 60, durationHours: 1 },
  { label: '12:00 PM - 01:00 PM', startMin: 12 * 60, duration: 60, durationHours: 1 },
  { label: '02:00 PM - 03:00 PM', startMin: 14 * 60, duration: 60, durationHours: 1 },
  { label: '03:00 PM - 04:00 PM', startMin: 15 * 60, duration: 60, durationHours: 1 },
  { label: '03:45 PM - 04:45 PM', startMin: 15 * 60 + 45, duration: 60, durationHours: 1 },
  // 2-Hour Lecture Slots
  { label: '09:15 AM - 11:15 AM', startMin: 9 * 60 + 15, duration: 120, durationHours: 2 },
  { label: '10:15 AM - 12:15 PM', startMin: 10 * 60 + 15, duration: 120, durationHours: 2 },
  { label: '11:00 AM - 01:00 PM', startMin: 11 * 60, duration: 120, durationHours: 2 },
  { label: '02:00 PM - 04:00 PM', startMin: 14 * 60, duration: 120, durationHours: 2 },
  { label: '02:45 PM - 04:45 PM', startMin: 14 * 60 + 45, duration: 120, durationHours: 2 },
];

export function getLectureSlotDurationHours(timeSlot?: string): 1 | 2 | null {
  if (!timeSlot) return null;
  const { start, end } = parseTimeToMinutes(timeSlot);
  const diff = end - start;
  if (diff === 60) return 1;
  if (diff === 120) return 2;
  return null;
}

export function isValidLecturePlanDuration(timeSlot?: string): boolean {
  return getLectureSlotDurationHours(timeSlot) !== null;
}

export interface SemesterSubjectOption {
  code: string;
  name: string;
  defaultType?: TimetableSlot['type'];
}

export const CS_SEMESTER_SUBJECTS_CATALOG: Record<number, SemesterSubjectOption[]> = {
  1: [
    { code: 'CS-101', name: 'Engineering Mathematics I', defaultType: 'Lecture' },
    { code: 'CS-102', name: 'Programming for Problem Solving', defaultType: 'Lecture' },
    { code: 'CS-103', name: 'Digital Logic & Fundamentals', defaultType: 'Lecture' },
    { code: 'CS-104', name: 'Engineering Physics', defaultType: 'Lecture' },
    { code: 'CS-105L', name: 'C Programming Lab', defaultType: 'Lab' },
    { code: 'CS-106L', name: 'Computer Hardware & Workshop Lab', defaultType: 'Lab' },
  ],
  2: [
    { code: 'CS-201', name: 'Engineering Mathematics II', defaultType: 'Lecture' },
    { code: 'CS-202', name: 'Data Structures & Algorithms', defaultType: 'Lecture' },
    { code: 'CS-203', name: 'Object-Oriented Programming', defaultType: 'Lecture' },
    { code: 'CS-204', name: 'Discrete Mathematics', defaultType: 'Lecture' },
    { code: 'CS-205L', name: 'Data Structures Lab', defaultType: 'Lab' },
    { code: 'CS-206L', name: 'Object-Oriented Programming Lab', defaultType: 'Lab' },
  ],
  3: [
    { code: 'CS-301', name: 'Computer Organization & Architecture', defaultType: 'Lecture' },
    { code: 'CS-302', name: 'Operating Systems', defaultType: 'Lecture' },
    { code: 'CS-303', name: 'Database Management Systems', defaultType: 'Lecture' },
    { code: 'CS-304', name: 'Theory of Computation', defaultType: 'Lecture' },
    { code: 'CS-305L', name: 'Operating Systems Lab', defaultType: 'Lab' },
    { code: 'CS-306L', name: 'DBMS Lab', defaultType: 'Lab' },
  ],
  4: [
    { code: 'CS-401', name: 'Design & Analysis of Algorithms', defaultType: 'Lecture' },
    { code: 'CS-402', name: 'Computer Networks', defaultType: 'Lecture' },
    { code: 'CS-403', name: 'Software Engineering', defaultType: 'Lecture' },
    { code: 'CS-404', name: 'Microprocessors & Interfacing', defaultType: 'Lecture' },
    { code: 'CS-405L', name: 'Algorithms Lab', defaultType: 'Lab' },
    { code: 'CS-406L', name: 'Computer Networks Lab', defaultType: 'Lab' },
  ],
  5: [
    { code: 'CS-501', name: 'Compiler Design', defaultType: 'Lecture' },
    { code: 'CS-502', name: 'Artificial Intelligence', defaultType: 'Lecture' },
    { code: 'CS-503', name: 'Web Technologies', defaultType: 'Lecture' },
    { code: 'CS-504', name: 'Computer Graphics', defaultType: 'Lecture' },
    { code: 'CS-505L', name: 'Web Technologies Lab', defaultType: 'Lab' },
    { code: 'CS-506L', name: 'Artificial Intelligence Lab', defaultType: 'Lab' },
  ],
  6: [
    { code: 'CS-601', name: 'Machine Learning', defaultType: 'Lecture' },
    { code: 'CS-602', name: 'Cloud Computing', defaultType: 'Lecture' },
    { code: 'CS-603', name: 'Information & Network Security', defaultType: 'Lecture' },
    { code: 'CS-604', name: 'Mobile Application Development', defaultType: 'Lecture' },
    { code: 'CS-605', name: 'Deep Learning', defaultType: 'Lecture' },
    { code: 'CS-606L', name: 'Machine Learning Lab', defaultType: 'Lab' },
    { code: 'CS-607L', name: 'Cloud & Security Lab', defaultType: 'Lab' },
  ],
  7: [
    { code: 'CS-701', name: 'Data Warehouse', defaultType: 'Lecture' },
    { code: 'CS-702', name: 'Deep Learning', defaultType: 'Lecture' },
    { code: 'CS-703', name: 'Distributed System', defaultType: 'Lecture' },
    { code: 'CS-704', name: 'Big Data', defaultType: 'Lecture' },
    { code: 'CS-705L', name: 'Deep Learning Lab', defaultType: 'Lab' },
    { code: 'CS-706L', name: 'Minor Project Lab', defaultType: 'Lab' },
  ],
  8: [
    { code: 'CS-801', name: 'Natural Language Processing', defaultType: 'Lecture' },
    { code: 'CS-802', name: 'Blockchain & Decentralized Systems', defaultType: 'Lecture' },
    { code: 'CS-803', name: 'Internet of Things', defaultType: 'Lecture' },
    { code: 'CS-804', name: 'Software Testing & Quality Assurance', defaultType: 'Lecture' },
    { code: 'CS-805L', name: 'Major Project & Dissertation', defaultType: 'Lab' },
    { code: 'CS-806', name: 'Industrial Training Seminar', defaultType: 'Seminar' },
  ],
};

const ECE_SEMESTER_SUBJECTS: Record<number, SemesterSubjectOption[]> = {
  1: [
    { code: 'EC-101', name: 'Basic Electronics Engineering', defaultType: 'Lecture' },
    { code: 'EC-102', name: 'Engineering Mathematics I', defaultType: 'Lecture' },
    { code: 'EC-103', name: 'Circuit Theory', defaultType: 'Lecture' },
    { code: 'EC-104L', name: 'Basic Electronics Lab', defaultType: 'Lab' },
  ],
  2: [
    { code: 'EC-201', name: 'Electronic Devices & Circuits', defaultType: 'Lecture' },
    { code: 'EC-202', name: 'Digital System Design', defaultType: 'Lecture' },
    { code: 'EC-203', name: 'Network Analysis & Synthesis', defaultType: 'Lecture' },
    { code: 'EC-204L', name: 'Digital Electronics Lab', defaultType: 'Lab' },
  ],
  3: [
    { code: 'EC-301', name: 'Analog Circuits', defaultType: 'Lecture' },
    { code: 'EC-302', name: 'Signals & Systems', defaultType: 'Lecture' },
    { code: 'EC-303', name: 'Electromagnetic Field Theory', defaultType: 'Lecture' },
    { code: 'EC-304L', name: 'Analog Circuits Lab', defaultType: 'Lab' },
  ],
  4: [
    { code: 'EC-401', name: 'Embedded Systems', defaultType: 'Lecture' },
    { code: 'EC-402', name: 'Communication Systems', defaultType: 'Lecture' },
    { code: 'EC-406', name: 'Digital Signal Processing', defaultType: 'Lecture' },
    { code: 'EC-401L', name: 'Hardware & PCB Lab', defaultType: 'Lab' },
  ],
  5: [
    { code: 'EC-501', name: 'Microcontrollers & Applications', defaultType: 'Lecture' },
    { code: 'EC-502', name: 'VLSI Design', defaultType: 'Lecture' },
    { code: 'EC-503', name: 'Control Systems Engineering', defaultType: 'Lecture' },
    { code: 'EC-504L', name: 'VLSI & Embedded Lab', defaultType: 'Lab' },
  ],
  6: [
    { code: 'EC-601', name: 'Microwave & Antenna Engineering', defaultType: 'Lecture' },
    { code: 'EC-602', name: 'Wireless & Mobile Communication', defaultType: 'Lecture' },
    { code: 'EC-603', name: 'Optical Fiber Communication', defaultType: 'Lecture' },
    { code: 'EC-604L', name: 'Communication Systems Lab', defaultType: 'Lab' },
  ],
  7: [
    { code: 'EC-701', name: 'IoT & Sensor Networks', defaultType: 'Lecture' },
    { code: 'EC-702', name: 'Radar & Satellite Systems', defaultType: 'Lecture' },
    { code: 'EC-703', name: 'Robotics & Automation', defaultType: 'Lecture' },
    { code: 'EC-704L', name: 'IoT & Robotics Lab', defaultType: 'Lab' },
  ],
  8: [
    { code: 'EC-801', name: '5G & Next-Gen Networks', defaultType: 'Lecture' },
    { code: 'EC-802', name: 'Low Power VLSI Systems', defaultType: 'Lecture' },
    { code: 'EC-803L', name: 'Capstone Hardware Project', defaultType: 'Lab' },
  ],
};

const MECH_AERO_SEMESTER_SUBJECTS: Record<number, SemesterSubjectOption[]> = {
  1: [
    { code: 'ME-101', name: 'Engineering Mechanics', defaultType: 'Lecture' },
    { code: 'ME-102', name: 'Engineering Graphics & CAD', defaultType: 'Lecture' },
    { code: 'ME-103', name: 'Engineering Mathematics I', defaultType: 'Lecture' },
    { code: 'ME-104L', name: 'Manufacturing Workshop Lab', defaultType: 'Lab' },
  ],
  2: [
    { code: 'ME-201', name: 'Engineering Thermodynamics', defaultType: 'Lecture' },
    { code: 'ME-202', name: 'Material Science & Metallurgy', defaultType: 'Lecture' },
    { code: 'ME-203', name: 'Strength of Materials', defaultType: 'Lecture' },
    { code: 'ME-204L', name: 'Materials Testing Lab', defaultType: 'Lab' },
  ],
  3: [
    { code: 'ME-301', name: 'Kinematics of Machinery', defaultType: 'Lecture' },
    { code: 'ME-302', name: 'Fluid Mechanics', defaultType: 'Lecture' },
    { code: 'ME-303', name: 'Manufacturing Technology', defaultType: 'Lecture' },
    { code: 'ME-304L', name: 'Fluid Mechanics Lab', defaultType: 'Lab' },
  ],
  4: [
    { code: 'ME-401', name: 'Fluid Dynamics', defaultType: 'Lecture' },
    { code: 'ME-408', name: 'Structural Mechanics', defaultType: 'Lecture' },
    { code: 'ME-403', name: 'Heat & Mass Transfer', defaultType: 'Lecture' },
    { code: 'ME-405L', name: 'Aerodynamics Lab', defaultType: 'Lab' },
  ],
  5: [
    { code: 'ME-501', name: 'Dynamics of Machinery', defaultType: 'Lecture' },
    { code: 'ME-502', name: 'Machine Design I', defaultType: 'Lecture' },
    { code: 'ME-503', name: 'Propulsion & Gas Dynamics', defaultType: 'Lecture' },
    { code: 'ME-504L', name: 'CAD/CAM Simulation Lab', defaultType: 'Lab' },
  ],
  6: [
    { code: 'ME-601', name: 'Finite Element Analysis', defaultType: 'Lecture' },
    { code: 'ME-602', name: 'Flight Mechanics & Control', defaultType: 'Lecture' },
    { code: 'ME-603', name: 'Mechatronics & Robotics', defaultType: 'Lecture' },
    { code: 'ME-604L', name: 'Thermal & Propulsion Lab', defaultType: 'Lab' },
  ],
  7: [
    { code: 'ME-701', name: 'Computational Fluid Dynamics', defaultType: 'Lecture' },
    { code: 'ME-702', name: 'Composite Materials', defaultType: 'Lecture' },
    { code: 'ME-703', name: 'Industrial Automation', defaultType: 'Lecture' },
    { code: 'ME-704L', name: 'CFD & CAE Lab', defaultType: 'Lab' },
  ],
  8: [
    { code: 'ME-801', name: 'Additive Manufacturing', defaultType: 'Lecture' },
    { code: 'ME-802', name: 'Operations Research & Management', defaultType: 'Lecture' },
    { code: 'ME-803L', name: 'Major Engineering Project', defaultType: 'Lab' },
  ],
};

const MANAGEMENT_SEMESTER_SUBJECTS: Record<number, SemesterSubjectOption[]> = {
  1: [
    { code: 'MG-101', name: 'Principles of Management', defaultType: 'Lecture' },
    { code: 'MG-102', name: 'Managerial Economics', defaultType: 'Lecture' },
    { code: 'MG-103', name: 'Financial Accounting', defaultType: 'Lecture' },
    { code: 'MG-104', name: 'Business Communication', defaultType: 'Lecture' },
  ],
  2: [
    { code: 'MG-201', name: 'Organizational Behavior', defaultType: 'Lecture' },
    { code: 'MG-202', name: 'Marketing Management', defaultType: 'Lecture' },
    { code: 'MG-203', name: 'Business Statistics & Analytics', defaultType: 'Lecture' },
    { code: 'MG-204', name: 'Human Resource Management', defaultType: 'Lecture' },
  ],
  3: [
    { code: 'MG-301', name: 'Corporate Finance', defaultType: 'Lecture' },
    { code: 'MG-302', name: 'Operations & Supply Chain Management', defaultType: 'Lecture' },
    { code: 'MG-303', name: 'Business Law & Ethics', defaultType: 'Lecture' },
    { code: 'MG-304', name: 'Consumer Behavior', defaultType: 'Lecture' },
  ],
  4: [
    { code: 'MG-401', name: 'Strategic Management', defaultType: 'Lecture' },
    { code: 'MG-402', name: 'Digital Marketing & E-Commerce', defaultType: 'Lecture' },
    { code: 'MG-403', name: 'International Business', defaultType: 'Lecture' },
    { code: 'MG-404', name: 'Entrepreneurship & Venture Creation', defaultType: 'Seminar' },
  ],
  5: [
    { code: 'MG-501', name: 'Investment & Portfolio Management', defaultType: 'Lecture' },
    { code: 'MG-502', name: 'Business Intelligence & Decision Modeling', defaultType: 'Lecture' },
    { code: 'MG-503', name: 'Brand & Product Management', defaultType: 'Lecture' },
  ],
  6: [
    { code: 'MG-601', name: 'Corporate Governance & Leadership', defaultType: 'Lecture' },
    { code: 'MG-602', name: 'Project Management', defaultType: 'Lecture' },
    { code: 'MG-603', name: 'Capstone Business Dissertation', defaultType: 'Seminar' },
  ],
  7: [
    { code: 'MG-701', name: 'Global Financial Markets', defaultType: 'Lecture' },
    { code: 'MG-702', name: 'Enterprise Strategy Seminar', defaultType: 'Seminar' },
  ],
  8: [
    { code: 'MG-801', name: 'Executive Management Practicum', defaultType: 'Seminar' },
    { code: 'MG-802', name: 'Industry Consulting Project', defaultType: 'Lab' },
  ],
};

export function getSubjectsForProgramSemester(
  semester: number,
  program?: string
): SemesterSubjectOption[] {
  const sem = Math.min(8, Math.max(1, Math.floor(Number(semester) || 1)));
  const prog = (program || '').toLowerCase();

  if (prog.includes('ece') || prog.includes('electronics') || prog.includes('robotics')) {
    return ECE_SEMESTER_SUBJECTS[sem] || CS_SEMESTER_SUBJECTS_CATALOG[sem] || [];
  }
  if (prog.includes('mech') || prog.includes('aero')) {
    return MECH_AERO_SEMESTER_SUBJECTS[sem] || CS_SEMESTER_SUBJECTS_CATALOG[sem] || [];
  }
  if (prog.includes('mba') || prog.includes('bba')) {
    return MANAGEMENT_SEMESTER_SUBJECTS[sem] || CS_SEMESTER_SUBJECTS_CATALOG[sem] || [];
  }
  return CS_SEMESTER_SUBJECTS_CATALOG[sem] || [];
}



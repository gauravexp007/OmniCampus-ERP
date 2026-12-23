import { TimetableSlot, LecturePlanItem } from '../types';
import {
  parseTimeToMinutes,
  slotOverlapsLunchBreak,
  getLectureSlotDurationHours,
  inferSlotProgramAndSemester,
} from '../components/timetable/TimetableTypes';

export interface GovernmentHoliday {
  date: string; // YYYY-MM-DD
  name: string;
}

// Comprehensive Gazetted Government Holidays Calendar (2025 - 2028)
export const GOVERNMENT_HOLIDAYS_BY_DATE: Record<string, string> = {
  // 2025
  '2025-01-26': 'Republic Day',
  '2025-02-26': 'Maha Shivaratri',
  '2025-03-14': 'Holi',
  '2025-03-31': 'Id-ul-Fitr (Eid)',
  '2025-04-10': 'Mahavir Jayanti',
  '2025-04-14': 'Dr. B. R. Ambedkar Jayanti',
  '2025-04-18': 'Good Friday',
  '2025-05-12': 'Buddha Purnima',
  '2025-06-07': 'Id-ul-Zuha (Bakrid)',
  '2025-07-06': 'Muharram',
  '2025-08-15': 'Independence Day',
  '2025-08-16': 'Janmashtami',
  '2025-09-05': 'Milad-un-Nabi',
  '2025-10-02': 'Mahatma Gandhi Jayanti / Dussehra',
  '2025-10-20': 'Diwali (Deepavali)',
  '2025-11-05': 'Guru Nanak Jayanti',
  '2025-12-25': 'Christmas Day',

  // 2026
  '2026-01-01': 'New Year Holiday',
  '2026-01-26': 'Republic Day',
  '2026-02-15': 'Maha Shivaratri',
  '2026-03-04': 'Holi',
  '2026-03-21': 'Id-ul-Fitr (Eid)',
  '2026-03-26': 'Ram Navami',
  '2026-03-31': 'Mahavir Jayanti',
  '2026-04-03': 'Good Friday',
  '2026-04-14': 'Dr. B. R. Ambedkar Jayanti',
  '2026-05-01': 'Buddha Purnima / May Day',
  '2026-05-27': 'Id-ul-Zuha (Bakrid)',
  '2026-06-26': 'Muharram',
  '2026-08-15': 'Independence Day',
  '2026-08-26': 'Milad-un-Nabi',
  '2026-09-04': 'Janmashtami',
  '2026-10-02': 'Mahatma Gandhi Jayanti',
  '2026-10-20': 'Dussehra (Vijaya Dashami)',
  '2026-11-08': 'Diwali (Deepavali)',
  '2026-11-24': 'Guru Nanak Jayanti',
  '2026-12-25': 'Christmas Day',

  // 2027
  '2027-01-01': 'New Year Holiday',
  '2027-01-26': 'Republic Day',
  '2027-03-06': 'Maha Shivaratri',
  '2027-03-10': 'Id-ul-Fitr (Eid)',
  '2027-03-22': 'Holi',
  '2027-03-26': 'Good Friday',
  '2027-04-14': 'Dr. B. R. Ambedkar Jayanti',
  '2027-04-15': 'Ram Navami',
  '2027-04-19': 'Mahavir Jayanti',
  '2027-05-17': 'Id-ul-Zuha (Bakrid)',
  '2027-05-20': 'Buddha Purnima',
  '2027-06-16': 'Muharram',
  '2027-08-15': 'Independence Day',
  '2027-08-25': 'Janmashtami',
  '2027-10-02': 'Mahatma Gandhi Jayanti',
  '2027-10-10': 'Dussehra (Vijaya Dashami)',
  '2027-10-29': 'Diwali (Deepavali)',
  '2027-11-14': 'Guru Nanak Jayanti',
  '2027-12-25': 'Christmas Day',

  // 2028
  '2028-01-01': 'New Year Holiday',
  '2028-01-26': 'Republic Day',
  '2028-03-11': 'Holi',
  '2028-04-14': 'Dr. B. R. Ambedkar Jayanti / Good Friday',
  '2028-08-15': 'Independence Day',
  '2028-10-02': 'Mahatma Gandhi Jayanti',
  '2028-12-25': 'Christmas Day',
};

// Fixed annual national government holidays for any year outside 2025-2028
const FIXED_ANNUAL_GOV_HOLIDAYS: Record<string, string> = {
  '01-26': 'Republic Day',
  '04-14': 'Dr. B. R. Ambedkar Jayanti',
  '08-15': 'Independence Day',
  '10-02': 'Mahatma Gandhi Jayanti',
  '12-25': 'Christmas Day',
};

const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

export function formatIsoDateLocal(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getGovernmentHolidayName(
  isoDate: string,
  customHolidays: Record<string, string> = {}
): string | null {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  if (customHolidays[isoDate]) return customHolidays[isoDate];
  if (GOVERNMENT_HOLIDAYS_BY_DATE[isoDate]) return GOVERNMENT_HOLIDAYS_BY_DATE[isoDate];
  const mmdd = isoDate.slice(5);
  return FIXED_ANNUAL_GOV_HOLIDAYS[mmdd] || null;
}

export function isWeekendIso(isoDate: string): { isWeekend: boolean; dayName: string } {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    return { isWeekend: false, dayName: '' };
  }
  const d = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(d.getTime())) return { isWeekend: false, dayName: '' };
  const dow = d.getDay();
  return {
    isWeekend: dow === 0 || dow === 6,
    dayName: WEEKDAY_NAMES[dow],
  };
}

export function getUpcomingGovernmentHolidays(
  fromIso: string,
  count = 10,
  customHolidays: Record<string, string> = {}
): GovernmentHoliday[] {
  const merged: Record<string, string> = {
    ...GOVERNMENT_HOLIDAYS_BY_DATE,
    ...customHolidays,
  };
  return Object.entries(merged)
    .filter(([date]) => date >= fromIso)
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(0, count)
    .map(([date, name]) => ({ date, name }));
}

/**
 * Filter a faculty's timetable slots for a given Course/Program, Semester, and optional Subject.
 * Strictly returns only non-Break, non-Lunch, valid 1-hour or 2-hour timetable slots.
 */
export function getMatchingTimetableSlotsForSyllabus(
  facultySlots: TimetableSlot[],
  options: {
    program?: string;
    semester?: number;
    subjectName?: string;
    courseCode?: string;
  }
): {
  slots: TimetableSlot[];
  matchLevel: 'subject' | 'course-semester' | 'faculty-all' | 'none';
} {
  const validWeekdays = new Set(['monday', 'tuesday', 'wednesday', 'thursday', 'friday']);
  const validSlots = facultySlots.filter((s) => {
    if (s.type === 'Break') return false;
    const dayKey = (s.day || '').trim().toLowerCase();
    if (!validWeekdays.has(dayKey)) return false;
    if (slotOverlapsLunchBreak(s.time, s.durationMinutes)) return false;
    const hrs = getLectureSlotDurationHours(s.time);
    const dur = s.durationMinutes;
    if (hrs === 1 || hrs === 2 || dur === 60 || dur === 120) return true;
    // Also honor any valid assigned non-lunch teaching slot (e.g., 45m / 90m legacy or custom slots)
    const parsed = parseTimeToMinutes(s.time);
    return parsed.end > parsed.start;
  });

  if (validSlots.length === 0) {
    return { slots: [], matchLevel: 'none' };
  }

  const cleanProg = (options.program || '').trim().toLowerCase();
  const targetSem = options.semester ? Number(options.semester) : 0;
  const cleanSub = (options.subjectName || '').trim().toLowerCase();
  const cleanCode = (options.courseCode || '').trim().toLowerCase();

  // 1. Exact subject + semester (+ program if provided) match
  if (cleanSub || cleanCode) {
    const subjectMatches = validSlots.filter((s) => {
      const meta = inferSlotProgramAndSemester(s);
      const progOk = !cleanProg || meta.program.toLowerCase() === cleanProg;
      const semOk = !targetSem || meta.semester === targetSem;
      const slotTitle = (s.courseTitle || '').trim().toLowerCase();
      const titleOk =
        Boolean(cleanSub) &&
        Boolean(slotTitle) &&
        (slotTitle === cleanSub || slotTitle.includes(cleanSub) || cleanSub.includes(slotTitle));
      const codeOk =
        Boolean(cleanCode) && (s.courseCode || '').trim().toLowerCase() === cleanCode;
      return progOk && semOk && (titleOk || codeOk);
    });
    if (subjectMatches.length > 0) {
      return { slots: subjectMatches, matchLevel: 'subject' };
    }
  }

  // 2. Course + Semester match
  if (cleanProg || targetSem) {
    const courseSemMatches = validSlots.filter((s) => {
      const meta = inferSlotProgramAndSemester(s);
      const progOk = !cleanProg || meta.program.toLowerCase() === cleanProg;
      const semOk = !targetSem || meta.semester === targetSem;
      return progOk && semOk;
    });
    if (courseSemMatches.length > 0) {
      return { slots: courseSemMatches, matchLevel: 'course-semester' };
    }
  }

  return { slots: validSlots, matchLevel: 'faculty-all' };
}

export interface DetectedSyllabusTopic {
  unit: string;
  topicName: string;
}

export interface StructuredSyllabusParseResult {
  detectedSubject: string;
  topics: DetectedSyllabusTopic[];
}

const UNIT_PREFIX_RE = /^(?:unit|module|chapter|section|part)\s*(?:[ivxlcdm]+|\d+)(?:\s*[:\-–—.(].*)?$/i;
const UNIT_HEADER_ONLY_RE = /^(unit|module|chapter|section|part)\s*([ivxlcdm]+|\d+)$/i;
const UNIT_NUMBER_ONLY_RE = /^(\d+)$/;
const CSV_HEADER_TOKENS = new Set([
  'unit',
  'units',
  'module',
  'modules',
  'chapter',
  'chapters',
  'topic',
  'topics',
  'lecture',
  'lectures',
  'lecture topic',
  'lecture topics',
  'topic name',
  'name of lecture',
  'syllabus',
  'sr',
  'sr no',
  'sr. no.',
  's.no',
  'no',
  '#',
]);
const METADATA_LINE_RE = /^(?:textbooks?|reference\s+books?|references?|course\s+outcomes?|credits?|hours?|total\s+hours?|prerequisites?|evaluation|assessment)\s*[:\-–—]?/i;
const SUBJECT_META_RE = /^(?:subject|course(?:\s+title|\s+name)?)\s*[:\-–—]\s*(.+)$/i;

/**
 * Finds the first ":" outside of double quotes, parentheses, and brackets.
 */
function findFirstColonOutsideQuotes(input: string): number {
  let inQuotes = false;
  let parenDepth = 0;
  let bracketDepth = 0;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === '"') {
      if (inQuotes && input[i + 1] === '"') {
        i++;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (!inQuotes) {
      if (ch === '(') parenDepth++;
      else if (ch === ')' && parenDepth > 0) parenDepth--;
      else if (ch === '[') bracketDepth++;
      else if (ch === ']' && bracketDepth > 0) bracketDepth--;
      else if (ch === ':' && parenDepth === 0 && bracketDepth === 0) {
        return i;
      }
    }
  }
  return -1;
}

/**
 * Splits a CSV/delimiter line on commas, semicolons, or tabs while keeping
 * quoted strings and parenthesized/bracketed lists like
 * "CNN Architectures (LeNet, AlexNet, VGG)" intact.
 */
function splitRespectingQuotesAndParens(input: string, allowSemicolon = true): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  let parenDepth = 0;
  let bracketDepth = 0;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];

    if (ch === '"') {
      if (inQuotes && input[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }

    if (!inQuotes) {
      if (ch === '(') parenDepth++;
      else if (ch === ')' && parenDepth > 0) parenDepth--;
      else if (ch === '[') bracketDepth++;
      else if (ch === ']' && bracketDepth > 0) bracketDepth--;

      const isDelimiter =
        ch === ',' || ch === '\t' || (allowSemicolon && ch === ';');
      if (isDelimiter && parenDepth === 0 && bracketDepth === 0) {
        result.push(current.trim());
        current = '';
        continue;
      }
    }

    current += ch;
  }

  result.push(current.trim());
  return result.filter((part) => part.length > 0);
}

/**
 * Capitalizes the first alphabetic letter of a topic label (after any leading
 * non-alphanumeric punctuation) while preserving acronyms and remaining casing.
 */
export function capitalizeTopicFirstLetter(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  return trimmed.replace(/^([^a-zA-Z0-9]*)([a-z])/, (_, prefix: string, ch: string) => {
    return `${prefix}${ch.toUpperCase()}`;
  });
}

function cleanTopicLabel(raw: string): string {
  const cleaned = raw
    .replace(/^[-•*▪◦‣➤►]+\s*/, '')
    .replace(/^\(?\d+[.)]\s+/, '')
    .replace(/^[a-z][.)]\s+/i, '')
    .replace(/^["']+|["']+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return capitalizeTopicFirstLetter(cleaned);
}

function cleanUnitLabel(raw: string): string {
  const trimmed = raw
    .replace(/^#+\s*/, '')
    .replace(/^[-•*]+\s*/, '')
    .replace(/^["']+|["']+$/g, '')
    .replace(/[:\-–—]\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim();

  // Bare number like "1" -> "Unit 1"
  const numOnly = trimmed.match(UNIT_NUMBER_ONLY_RE);
  if (numOnly) {
    return `Unit ${numOnly[1]}`;
  }

  // Normalize "unit 1" / "UNIT 2" / "module 3" when no unit name is provided
  const headerOnly = trimmed.match(UNIT_HEADER_ONLY_RE);
  if (headerOnly) {
    const keyword = headerOnly[1].charAt(0).toUpperCase() + headerOnly[1].slice(1).toLowerCase();
    return `${keyword} ${headerOnly[2].toUpperCase()}`;
  }

  return trimmed;
}

function isCsvHeaderRow(cells: string[]): boolean {
  if (cells.length === 0) return true;
  return cells.every((cell) => {
    const normalized = cell.trim().toLowerCase().replace(/["']/g, '');
    return CSV_HEADER_TOKENS.has(normalized);
  });
}

/**
 * Deterministically parses structured CSV, TSV, Markdown, or plain-text syllabi
 * containing Units/Modules and comma-, semicolon-, bullet-, or newline-separated topics.
 *
 * Rules:
 * - When a unit line contains ":" (outside quotes), topics start immediately after ":".
 * - If no unit name precedes ":" (e.g. "Unit 1: Topic A, Topic B" or "1: Topic A, Topic B"),
 *   the unit label uses only the unit number ("Unit 1").
 * - If a unit name is explicitly given before ":" (e.g. "Unit 1 - Basics: Topic A, Topic B")
 *   or in a quoted CSV Unit column, that unit name is preserved.
 */
export function parseStructuredSyllabusText(rawText: string): StructuredSyllabusParseResult {
  const normalized = (rawText || '').replace(/\r\n?/g, '\n').trim();
  if (!normalized) {
    return { detectedSubject: '', topics: [] };
  }

  let detectedSubject = '';
  let currentUnit = 'Unit 1';
  const topics: DetectedSyllabusTopic[] = [];
  const seenKeys = new Set<string>();

  const pushTopic = (unit: string, rawTopic: string) => {
    const topicName = cleanTopicLabel(rawTopic);
    if (!topicName) return;
    if (CSV_HEADER_TOKENS.has(topicName.toLowerCase())) return;
    const cleanUnit = cleanUnitLabel(unit) || 'Unit 1';
    const dedupeKey = `${cleanUnit.toLowerCase()}|${topicName.toLowerCase()}`;
    if (seenKeys.has(dedupeKey)) return;
    seenKeys.add(dedupeKey);
    topics.push({ unit: cleanUnit, topicName });
  };

  const lines = normalized
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  let skipMetadataSection = false;

  for (const rawLine of lines) {
    // Strip markdown heading hashes for inspection
    const line = rawLine.replace(/^#+\s*/, '').trim();
    if (!line) continue;

    // Detect optional Subject / Course header line
    const subjectMatch = line.match(SUBJECT_META_RE);
    if (subjectMatch && subjectMatch[1]) {
      if (!detectedSubject) {
        detectedSubject = subjectMatch[1].trim();
      }
      continue;
    }

    // Check if we hit a non-topic metadata section (e.g. Textbooks / References)
    if (METADATA_LINE_RE.test(line)) {
      if (!UNIT_PREFIX_RE.test(line)) {
        skipMetadataSection = true;
        continue;
      }
    }

    // Priority 1: Handle Unit/Module/Number prefix with ":" (outside quotes)
    // Topics start immediately after the ":" colon; if no unit name is given before ":",
    // use only the unit number (e.g. "Unit 1").
    const colonIdx = findFirstColonOutsideQuotes(line);
    if (colonIdx > 0) {
      const beforeColonRaw = line.slice(0, colonIdx).trim();
      const afterColonRaw = line.slice(colonIdx + 1).trim();
      const beforeColonClean = beforeColonRaw.replace(/^[-•*]+\s*/, '').trim();

      if (
        UNIT_PREFIX_RE.test(beforeColonClean) ||
        UNIT_NUMBER_ONLY_RE.test(beforeColonClean)
      ) {
        skipMetadataSection = false;
        currentUnit = cleanUnitLabel(beforeColonClean);
        if (afterColonRaw) {
          const afterTopics = splitRespectingQuotesAndParens(afterColonRaw);
          afterTopics.forEach((t) => pushTopic(currentUnit, t));
        }
        continue;
      }
    }

    const cells = splitRespectingQuotesAndParens(line);
    if (cells.length === 0 || isCsvHeaderRow(cells)) {
      continue;
    }

    // Priority 2: CSV / multi-column or standalone Unit lines without an unquoted colon
    // (e.g. `"Unit 1: Process Management", "Processes, Threads"` or `Unit 1, Topic A, Topic B`)
    const firstCell = cells[0];
    if (UNIT_PREFIX_RE.test(firstCell)) {
      skipMetadataSection = false;
      currentUnit = cleanUnitLabel(firstCell);

      for (let c = 1; c < cells.length; c++) {
        const subTopics = splitRespectingQuotesAndParens(cells[c]);
        subTopics.forEach((t) => pushTopic(currentUnit, t));
      }
      continue;
    }

    if (skipMetadataSection) {
      continue;
    }

    // Handle 3-column CSV like `1, Unit 1, Topic A` or `1, Unit 1 - Basics, Topic A`
    if (cells.length >= 3 && /^\d+$/.test(cells[0]) && UNIT_PREFIX_RE.test(cells[1])) {
      currentUnit = cleanUnitLabel(cells[1]);
      for (let c = 2; c < cells.length; c++) {
        const subTopics = splitRespectingQuotesAndParens(cells[c]);
        subTopics.forEach((t) => pushTopic(currentUnit, t));
      }
      continue;
    }

    // Otherwise, treat each comma/semicolon-separated segment on this line as a topic under currentUnit
    cells.forEach((cell) => pushTopic(currentUnit, cell));
  }

  return { detectedSubject, topics };
}

export interface ScheduledSyllabusLecture {
  unit: string;
  topicName: string;
  date: string; // YYYY-MM-DD
  weekday: string;
  timeSlot: string;
  room?: string;
  courseCode?: string;
  courseTitle?: string;
  program?: string;
  semester?: number;
}

export interface SkippedDateNotice {
  date: string;
  weekday: string;
  reason: string;
  type: 'holiday' | 'weekend' | 'occupied';
}

export interface ScheduleSyllabusResult {
  scheduled: ScheduledSyllabusLecture[];
  skippedHolidays: SkippedDateNotice[];
  skippedOccupiedCount: number;
  weeklyLecturesCount: number;
  activeWeekdays: string[];
}

/**
 * Automatically assigns dates & time slots to AI-detected syllabus topics based strictly on:
 * - The faculty's actual weekly timetable slots (exact number of lectures per day)
 * - No Saturdays or Sundays
 * - No Government Holidays (or custom campus holidays)
 * - No date that lacks a scheduled lecture in the timetable
 */
export function scheduleSyllabusTopics(params: {
  topics: DetectedSyllabusTopic[];
  timetableSlots: TimetableSlot[];
  startDateIso: string;
  existingPlans?: LecturePlanItem[];
  skipOccupiedSlots?: boolean;
  customHolidays?: Record<string, string>;
  program?: string;
  semester?: number;
  subjectName?: string;
  courseCode?: string;
}): ScheduleSyllabusResult {
  const {
    topics,
    timetableSlots,
    startDateIso,
    existingPlans = [],
    skipOccupiedSlots = true,
    customHolidays = {},
    program,
    semester,
    subjectName,
    courseCode,
  } = params;

  // Group slots by weekday (Monday - Friday only) and sort chronologically within each day
  const slotsByDay: Record<string, TimetableSlot[]> = {};
  const validWeekdays = new Set(['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']);

  timetableSlots.forEach((slot) => {
    const dayKey = slot.day?.trim();
    if (!dayKey || !validWeekdays.has(dayKey)) return;
    if (!slotsByDay[dayKey]) slotsByDay[dayKey] = [];
    slotsByDay[dayKey].push(slot);
  });

  Object.keys(slotsByDay).forEach((dayKey) => {
    slotsByDay[dayKey].sort(
      (a, b) => parseTimeToMinutes(a.time).start - parseTimeToMinutes(b.time).start
    );
  });

  const activeWeekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'].filter(
    (d) => (slotsByDay[d]?.length || 0) > 0
  );

  const weeklyLecturesCount = activeWeekdays.reduce(
    (sum, d) => sum + (slotsByDay[d]?.length || 0),
    0
  );

  if (weeklyLecturesCount === 0 || topics.length === 0) {
    return {
      scheduled: [],
      skippedHolidays: [],
      skippedOccupiedCount: 0,
      weeklyLecturesCount,
      activeWeekdays,
    };
  }

  // Track already-booked (date|timeSlot) slots for this faculty so we don't double-book
  const occupiedKeys = new Set<string>();
  if (skipOccupiedSlots) {
    existingPlans.forEach((p) => {
      if (p.date && p.timeSlot) {
        occupiedKeys.add(`${p.date}|${p.timeSlot.trim().toLowerCase()}`);
      }
    });
  }

  const scheduled: ScheduledSyllabusLecture[] = [];
  const skippedHolidays: SkippedDateNotice[] = [];
  let skippedOccupiedCount = 0;

  const cursor = new Date(`${startDateIso}T00:00:00`);
  if (Number.isNaN(cursor.getTime())) {
    return {
      scheduled: [],
      skippedHolidays: [],
      skippedOccupiedCount: 0,
      weeklyLecturesCount,
      activeWeekdays,
    };
  }

  let topicIdx = 0;
  let safetyDays = 0;
  const MAX_DAYS_SCAN = 730; // Up to 2 academic years safety bound

  while (topicIdx < topics.length && safetyDays < MAX_DAYS_SCAN) {
    const iso = formatIsoDateLocal(cursor);
    const dow = cursor.getDay();
    const weekday = WEEKDAY_NAMES[dow];

    // 1. Strictly skip Saturday (6) and Sunday (0)
    if (dow !== 0 && dow !== 6) {
      const daySlots = slotsByDay[weekday] || [];
      // 2. Only consider dates that actually have timetable lectures assigned
      if (daySlots.length > 0) {
        // 3. Strictly skip Government Holidays & custom campus holidays
        const holidayName = getGovernmentHolidayName(iso, customHolidays);
        if (holidayName) {
          skippedHolidays.push({
            date: iso,
            weekday,
            reason: holidayName,
            type: 'holiday',
          });
        } else {
          // 4. Assign up to `daySlots.length` topics for this date (matching exact number of lectures in timetable)
          for (const slot of daySlots) {
            if (topicIdx >= topics.length) break;
            const slotKey = `${iso}|${slot.time.trim().toLowerCase()}`;
            if (skipOccupiedSlots && occupiedKeys.has(slotKey)) {
              skippedOccupiedCount++;
              continue;
            }
            const topic = topics[topicIdx];
            const meta = inferSlotProgramAndSemester(slot);
            scheduled.push({
              unit: topic.unit,
              topicName: topic.topicName,
              date: iso,
              weekday,
              timeSlot: slot.time,
              room: slot.room,
              courseCode: courseCode || slot.courseCode,
              courseTitle: subjectName || slot.courseTitle,
              program: program || meta.program,
              semester: semester || meta.semester,
            });
            occupiedKeys.add(slotKey);
            topicIdx++;
          }
        }
      }
    }

    cursor.setDate(cursor.getDate() + 1);
    safetyDays++;
  }

  return {
    scheduled,
    skippedHolidays,
    skippedOccupiedCount,
    weeklyLecturesCount,
    activeWeekdays,
  };
}

/**
 * Validates whether a manually selected date in Lecture Plan is permitted:
 * - Never Saturday or Sunday
 * - Never a Government Holiday
 * - If the faculty has assigned timetable slots, must be a weekday with an assigned lecture
 */
export function validateManualLectureDate(
  isoDate: string,
  facultySlots: TimetableSlot[],
  customHolidays: Record<string, string> = {}
): { valid: boolean; reason?: string } {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    return { valid: false, reason: 'Please select a valid date.' };
  }

  const { isWeekend, dayName } = isWeekendIso(isoDate);
  if (isWeekend) {
    return {
      valid: false,
      reason: `Lectures cannot be assigned on ${dayName}s (weekends are off).`,
    };
  }

  const holiday = getGovernmentHolidayName(isoDate, customHolidays);
  if (holiday) {
    return {
      valid: false,
      reason: `Lectures cannot be assigned on a Government Holiday (${holiday}).`,
    };
  }

  // If the faculty has timetable slots assigned, enforce that this weekday has at least one lecture assigned
  const teachingSlots = facultySlots.filter((s) => s.type !== 'Break');
  if (teachingSlots.length > 0) {
    const hasSlotOnDay = teachingSlots.some(
      (s) => s.day?.trim().toLowerCase() === dayName.toLowerCase()
    );
    if (!hasSlotOnDay) {
      const assignedDays = Array.from(
        new Set(teachingSlots.map((s) => s.day))
      ).join(', ');
      return {
        valid: false,
        reason: `No lecture is assigned in your timetable on ${dayName}s. Your assigned teaching days are: ${assignedDays}.`,
      };
    }
  }

  return { valid: true };
}

export function getNextValidTeachingDateIso(
  fromIso: string,
  facultySlots: TimetableSlot[],
  customHolidays: Record<string, string> = {}
): string {
  const cursor = new Date(`${fromIso}T00:00:00`);
  if (Number.isNaN(cursor.getTime())) return fromIso;

  for (let i = 0; i < 60; i++) {
    const iso = formatIsoDateLocal(cursor);
    if (validateManualLectureDate(iso, facultySlots, customHolidays).valid) {
      return iso;
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return fromIso;
}

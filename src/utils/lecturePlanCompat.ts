import { LecturePlanItem } from '../types';
import { capitalizeTopicFirstLetter } from './syllabusScheduler';

/**
 * Progressive Firestore payload compatibility tiers for `/lecture_plans`.
 * Allows newer fields (`unit`, `program`, `semester`) to persist natively when
 * the live Firestore rules support them, while gracefully stepping down when
 * connected to an external Firebase project whose live rules predate those fields.
 */
export type LecturePlanCompatTier =
  | 'full'
  | 'no-unit'
  | 'no-unit-program-semester'
  | 'legacy-core'
  | 'minimal';

export const LECTURE_PLAN_COMPAT_TIERS: readonly LecturePlanCompatTier[] = [
  'full',
  'no-unit',
  'no-unit-program-semester',
  'legacy-core',
  'minimal',
] as const;

const META_OVERLAY_STORAGE_KEY = 'erp_lecture_plan_meta_v1';

export interface LecturePlanMetaOverlay {
  unit?: string;
  program?: string;
  semester?: number;
  timeSlot?: string;
  courseCode?: string;
  courseTitle?: string;
  department?: string;
  serialNo?: number;
}

function clampString(val: unknown, maxLen: number): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  return trimmed ? trimmed.slice(0, maxLen) : undefined;
}

function stripUndefinedShallow(obj: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      out[k] = v;
    }
  }
  return out;
}

/**
 * Builds a Firestore-safe lecture plan payload for the requested compatibility tier.
 * Always guarantees required keys (`id`, `date`, `topicName`, `status`, `facultyName`, `createdAt`)
 * and capitalizes the first letter of `topicName`.
 */
export function buildLecturePlanFirestorePayload(
  item: LecturePlanItem,
  tier: LecturePlanCompatTier = 'full'
): Record<string, unknown> {
  const isStrictLegacy = tier === 'legacy-core' || tier === 'minimal';
  const topicMaxLen = isStrictLegacy ? 200 : 500;
  const courseTitleMaxLen = isStrictLegacy ? 150 : 300;
  const deptMaxLen = isStrictLegacy ? 120 : 150;
  const nameMaxLen = isStrictLegacy ? 120 : 150;

  const parsedSemester = item.semester != null ? Number(item.semester) : NaN;
  const validSemester =
    Number.isInteger(parsedSemester) && parsedSemester >= 1 && parsedSemester <= 12
      ? parsedSemester
      : undefined;

  const validStatus: LecturePlanItem['status'] =
    item.status === 'completed' || item.status === 'missed' ? item.status : 'pending';

  const validSubStatus: LecturePlanItem['substituteStatus'] =
    item.substituteStatus === 'requested' || item.substituteStatus === 'accepted'
      ? item.substituteStatus
      : 'none';

  const baseRequired: Record<string, unknown> = {
    id: (clampString(item.id, 128) || `lp-${Date.now()}`).slice(0, 128),
    date: clampString(item.date, 32) || new Date().toISOString().split('T')[0],
    topicName: capitalizeTopicFirstLetter(
      clampString(item.topicName, topicMaxLen) || 'Scheduled Lecture'
    ),
    status: validStatus,
    facultyUid: clampString(item.facultyUid, 128),
    facultyName: clampString(item.facultyName, nameMaxLen) || 'Faculty Member',
    facultyEmail: clampString(item.facultyEmail, 160),
    createdAt: clampString(item.createdAt, 64) || new Date().toISOString(),
  };

  if (tier === 'minimal') {
    return stripUndefinedShallow(baseRequired);
  }

  const coreAcademic: Record<string, unknown> = {
    ...baseRequired,
    timeSlot: clampString(item.timeSlot, 100),
    courseCode: clampString(item.courseCode, 64),
    courseTitle: clampString(item.courseTitle, courseTitleMaxLen),
    department: clampString(item.department, deptMaxLen),
    missedReason: validStatus === 'missed' ? clampString(item.missedReason, 1000) : undefined,
    missedReportedAt: validStatus === 'missed' ? clampString(item.missedReportedAt, 64) : undefined,
    completedAt: validStatus === 'completed' ? clampString(item.completedAt, 64) : undefined,
  };

  const substituteFields: Record<string, unknown> =
    validSubStatus !== 'none'
      ? {
          substituteStatus: validSubStatus,
          substituteRequestedAt: clampString(item.substituteRequestedAt, 64),
          substituteReason: clampString(item.substituteReason, 1000),
          substituteFacultyUid: clampString(item.substituteFacultyUid, 128),
          substituteFacultyId: clampString(item.substituteFacultyId, 64),
          substituteFacultyName: clampString(item.substituteFacultyName, nameMaxLen),
          substituteFacultyEmail: clampString(item.substituteFacultyEmail, 160),
          substituteAcceptedAt: clampString(item.substituteAcceptedAt, 64),
          substituteAcknowledged:
            typeof item.substituteAcknowledged === 'boolean'
              ? item.substituteAcknowledged
              : undefined,
          substituteAcknowledgedAt: clampString(item.substituteAcknowledgedAt, 64),
        }
      : tier === 'legacy-core'
      ? {}
      : { substituteStatus: 'none' };

  const takenByFields: Record<string, unknown> = {
    takenByFacultyUid: clampString(item.takenByFacultyUid, 128),
    takenByFacultyName: clampString(item.takenByFacultyName, nameMaxLen),
    takenByFacultyEmail: clampString(item.takenByFacultyEmail, 160),
  };

  if (tier === 'legacy-core') {
    return stripUndefinedShallow({
      ...coreAcademic,
      ...substituteFields,
      ...takenByFields,
    });
  }

  const standardWithSerial: Record<string, unknown> = {
    ...coreAcademic,
    serialNo:
      typeof item.serialNo === 'number' && Number.isFinite(item.serialNo)
        ? item.serialNo
        : undefined,
    ...substituteFields,
    ...takenByFields,
    updatedAt: clampString(item.updatedAt, 64) || new Date().toISOString(),
  };

  if (tier === 'no-unit-program-semester') {
    return stripUndefinedShallow(standardWithSerial);
  }

  const withProgramSemester: Record<string, unknown> = {
    ...standardWithSerial,
    program: clampString(item.program, 150),
    semester: validSemester,
  };

  if (tier === 'no-unit') {
    return stripUndefinedShallow(withProgramSemester);
  }

  return stripUndefinedShallow({
    ...withProgramSemester,
    unit: clampString(item.unit, 200),
  });
}

function readMetaOverlayMap(): Record<string, LecturePlanMetaOverlay> {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    return {};
  }
  try {
    const raw = window.localStorage.getItem(META_OVERLAY_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, LecturePlanMetaOverlay>) : {};
  } catch {
    return {};
  }
}

function writeMetaOverlayMap(map: Record<string, LecturePlanMetaOverlay>): void {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(META_OVERLAY_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota or private-mode failures
  }
}

/**
 * Caches optional metadata fields (such as `unit`, `program`, `semester`) locally when
 * a downgraded Firestore compatibility tier omits them from the remote document.
 */
export function saveLecturePlanMetaOverlay(item: LecturePlanItem): void {
  if (!item?.id) return;
  const overlay: LecturePlanMetaOverlay = {};
  if (item.unit) overlay.unit = item.unit;
  if (item.program) overlay.program = item.program;
  if (typeof item.semester === 'number' && Number.isFinite(item.semester)) {
    overlay.semester = item.semester;
  }
  if (item.timeSlot) overlay.timeSlot = item.timeSlot;
  if (item.courseCode) overlay.courseCode = item.courseCode;
  if (item.courseTitle) overlay.courseTitle = item.courseTitle;
  if (item.department) overlay.department = item.department;
  if (typeof item.serialNo === 'number' && Number.isFinite(item.serialNo)) {
    overlay.serialNo = item.serialNo;
  }

  if (Object.keys(overlay).length === 0) return;

  const map = readMetaOverlayMap();
  map[item.id] = { ...(map[item.id] || {}), ...overlay };
  writeMetaOverlayMap(map);
}

export function removeLecturePlanMetaOverlay(id: string): void {
  if (!id) return;
  const map = readMetaOverlayMap();
  if (id in map) {
    delete map[id];
    writeMetaOverlayMap(map);
  }
}

/**
 * Merges cached local metadata (e.g., `unit`) back onto lecture plan documents
 * loaded from Firestore without overwriting any fields present on the server document.
 */
export function mergeLecturePlanMetaOverlay(items: LecturePlanItem[]): LecturePlanItem[] {
  const map = readMetaOverlayMap();
  if (Object.keys(map).length === 0) return items;

  return items.map((item) => {
    const extra = map[item.id];
    if (!extra) return item;
    return {
      ...item,
      unit: item.unit || extra.unit,
      program: item.program || extra.program,
      semester: item.semester ?? extra.semester,
      timeSlot: item.timeSlot || extra.timeSlot,
      courseCode: item.courseCode || extra.courseCode,
      courseTitle: item.courseTitle || extra.courseTitle,
      department: item.department || extra.department,
      serialNo: item.serialNo ?? extra.serialNo,
    };
  });
}

/**
 * Detects whether an error returned by Firestore is a permission-denied failure.
 */
export function isFirestorePermissionDeniedError(err: unknown): boolean {
  const code = String((err as { code?: string })?.code || '').toLowerCase();
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err || '').toLowerCase();
  return (
    code.includes('permission-denied') ||
    msg.includes('permission-denied') ||
    msg.includes('missing or insufficient permissions')
  );
}

/**
 * Extracts a concise, user-friendly explanation from a thrown Firestore / ERP error.
 */
export function extractReadableLecturePlanError(err: unknown): string {
  const rawMessage = err instanceof Error ? err.message : String(err || '');
  if (!rawMessage) {
    return 'Could not save generated lecture plan entries. Please try again.';
  }

  // Handle structured JSON thrown by handleFirestoreError
  try {
    const parsed = JSON.parse(rawMessage) as { error?: string; path?: string };
    if (parsed && typeof parsed.error === 'string') {
      const lower = parsed.error.toLowerCase();
      if (lower.includes('missing or insufficient permissions') || lower.includes('permission')) {
        return 'Permission denied while saving to Firestore. Please confirm your Faculty account is approved and try again.';
      }
      return parsed.error;
    }
  } catch {
    // Plain string error
  }

  const lower = rawMessage.toLowerCase();
  if (lower.includes('missing or insufficient permissions') || lower.includes('permission-denied')) {
    return 'Permission denied while saving to Firestore. Please confirm your Faculty account is approved and try again.';
  }
  if (lower.includes('quota exceeded')) {
    return 'Database write quota reached for today. Please try again after quota resets.';
  }
  if (lower.includes('offline') || lower.includes('unavailable') || lower.includes('network')) {
    return 'Network connection interrupted while saving lecture plans. Please retry.';
  }

  return rawMessage.length <= 220
    ? rawMessage
    : 'Could not save generated lecture plan entries. Please try again.';
}

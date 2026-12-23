/**
 * Timestamp parsing and formatting utilities for Notifications and Requests.
 * Always displays real arrival date/time persisted in Firestore rather than
 * static placeholder strings like "Just now".
 */

export type TimestampInput =
  | number
  | string
  | Date
  | { seconds?: number; nanoseconds?: number; toMillis?: () => number }
  | null
  | undefined;

const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

function isDateOnlyString(value: TimestampInput): value is string {
  return typeof value === 'string' && DATE_ONLY_REGEX.test(value.trim());
}

function parseDateOnlyLocal(dateStr: string): Date {
  const match = DATE_ONLY_REGEX.exec(dateStr.trim());
  if (!match) return new Date(NaN);
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  return new Date(year, month, day, 0, 0, 0, 0);
}

/**
 * Extracts a numeric epoch timestamp in milliseconds from numbers, ISO strings,
 * Date instances, or Firestore Timestamp-like objects. Returns 0 if invalid.
 */
export function parseTimestampMs(value: TimestampInput): number {
  if (value === null || value === undefined) return 0;

  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value <= 0) return 0;
    // Handle Unix seconds (< 1e12) gracefully by normalizing to milliseconds
    return value < 1_000_000_000_000 ? Math.round(value * 1000) : value;
  }

  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isNaN(ms) ? 0 : ms;
  }

  if (typeof value === 'object') {
    if (typeof value.toMillis === 'function') {
      const ms = value.toMillis();
      return Number.isFinite(ms) ? ms : 0;
    }
    if (typeof value.seconds === 'number' && Number.isFinite(value.seconds)) {
      const nanos = typeof value.nanoseconds === 'number' ? value.nanoseconds : 0;
      return Math.round(value.seconds * 1000 + nanos / 1_000_000);
    }
    return 0;
  }

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed || trimmed.toLowerCase() === 'just now') return 0;
    if (/^\d{10,13}$/.test(trimmed)) {
      return parseTimestampMs(Number(trimmed));
    }
    if (DATE_ONLY_REGEX.test(trimmed)) {
      const d = parseDateOnlyLocal(trimmed);
      return Number.isNaN(d.getTime()) ? 0 : d.getTime();
    }
    const parsed = Date.parse(trimmed);
    return Number.isNaN(parsed) ? 0 : parsed;
  }

  return 0;
}

function isSameLocalDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/**
 * Formats a notification or request arrival timestamp into an accurate, persistent
 * human-readable date/time string (e.g., "Today, 10:15 AM", "Yesterday, 4:32 PM",
 * "6 Dec, 4:32 PM", or "26 Nov 2025, 4:32 PM").
 * Never emits a stale "Just now" placeholder.
 */
export function formatRealTimestamp(
  value: TimestampInput,
  fallbackText?: string,
  nowInput: Date = new Date()
): string {
  const dateOnly = isDateOnlyString(value);
  const ms = parseTimestampMs(value);

  if (ms > 0) {
    const date = dateOnly ? parseDateOnlyLocal(value) : new Date(ms);
    if (!Number.isNaN(date.getTime())) {
      const yesterday = new Date(
        nowInput.getFullYear(),
        nowInput.getMonth(),
        nowInput.getDate() - 1
      );

      const timePart = date.toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      });

      if (isSameLocalDay(date, nowInput)) {
        return dateOnly ? 'Today' : `Today, ${timePart}`;
      }
      if (isSameLocalDay(date, yesterday)) {
        return dateOnly ? 'Yesterday' : `Yesterday, ${timePart}`;
      }

      const sameYear = date.getFullYear() === nowInput.getFullYear();
      const datePart = date.toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        ...(sameYear ? {} : { year: 'numeric' }),
      });

      return dateOnly ? datePart : `${datePart}, ${timePart}`;
    }
  }

  const cleanFallback = (fallbackText || '').trim();
  if (cleanFallback && cleanFallback.toLowerCase() !== 'just now') {
    return cleanFallback;
  }
  return '—';
}

/**
 * Full date & time tooltip label for hover inspection (e.g. "7 Dec 2026, 10:15:42 AM").
 */
export function formatFullTooltipTimestamp(value: TimestampInput): string {
  const ms = parseTimestampMs(value);
  if (ms <= 0) return '';
  const date = isDateOnlyString(value) ? parseDateOnlyLocal(value) : new Date(ms);
  if (Number.isNaN(date.getTime())) return '';
  if (isDateOnlyString(value)) {
    return date.toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  }
  return date.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
}

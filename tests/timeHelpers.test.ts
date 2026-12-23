import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseTimestampMs,
  formatRealTimestamp,
  formatFullTooltipTimestamp,
} from '../src/utils/timeHelpers.ts';

describe('Real Notification & Request Timestamp Formatting', () => {
  const fixedNow = new Date(2026, 11, 7, 15, 30, 0); // Dec 7, 2026 3:30 PM local

  it('formats same-day timestamps with Today and actual arrival clock time (never "Just now")', () => {
    const sameDay = new Date(2026, 11, 7, 10, 15, 0).getTime();
    const label = formatRealTimestamp(sameDay, 'Just now', fixedNow);
    assert.match(label, /^Today,\s*10:15\s*AM$/i);
    assert.notEqual(label.toLowerCase(), 'just now');
  });

  it('formats yesterday and earlier same-year dates accurately across refreshes', () => {
    const yesterday = new Date(2026, 11, 6, 16, 45, 0).toISOString();
    assert.match(formatRealTimestamp(yesterday, undefined, fixedNow), /^Yesterday,\s*4:45\s*PM$/i);

    const earlier = new Date(2026, 10, 26, 9, 5, 0).getTime();
    assert.match(formatRealTimestamp(earlier, undefined, fixedNow), /^26 Nov,\s*9:05\s*AM$/i);
  });

  it('handles date-only YYYY-MM-DD strings without inventing a fake clock time', () => {
    assert.equal(formatRealTimestamp('2026-12-07', undefined, fixedNow), 'Today');
    assert.equal(formatRealTimestamp('2026-12-06', undefined, fixedNow), 'Yesterday');
    assert.equal(formatRealTimestamp('2026-11-26', undefined, fixedNow), '26 Nov');
  });

  it('parses Firestore timestamp objects and rejects stale "Just now" fallbacks', () => {
    const epochSec = Math.floor(new Date(2026, 11, 7, 11, 20, 0).getTime() / 1000);
    assert.equal(parseTimestampMs({ seconds: epochSec }), epochSec * 1000);
    assert.equal(parseTimestampMs('Just now'), 0);
    assert.equal(formatRealTimestamp('Just now', 'Just now', fixedNow), '—');
    assert.ok(formatFullTooltipTimestamp(epochSec * 1000).includes('2026'));
  });
});

import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Check, X } from 'lucide-react';
import type { StudentAttendanceRecord } from '../../../types';
import { cn } from '../../../lib/utils';

interface CompactMonthlyBlockChartProps {
  records: StudentAttendanceRecord[];
  initialDate?: string; // YYYY-MM-DD
  compact?: boolean;
  className?: string;
}

const WEEKDAY_LABELS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const MONTH_NAMES = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

function parseYearMonth(dateStr?: string): { year: number; month: number } {
  if (dateStr && /^\d{4}-\d{2}/.test(dateStr)) {
    const [y, m] = dateStr.split('-').map(Number);
    if (Number.isFinite(y) && Number.isFinite(m) && m >= 1 && m <= 12) {
      return { year: y, month: m - 1 };
    }
  }
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() };
}

function toIsoDate(year: number, month: number, day: number): string {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function getTodayIso(): string {
  const now = new Date();
  return toIsoDate(now.getFullYear(), now.getMonth(), now.getDate());
}

export const CompactMonthlyBlockChart: React.FC<CompactMonthlyBlockChartProps> = ({
  records,
  initialDate,
  compact = false,
  className,
}) => {
  const initial = useMemo(() => parseYearMonth(initialDate), [initialDate]);
  const [viewYear, setViewYear] = useState(initial.year);
  const [viewMonth, setViewMonth] = useState(initial.month);
  const [selectedDayIso, setSelectedDayIso] = useState<string | null>(initialDate || null);

  const todayIso = useMemo(() => getTodayIso(), []);
  const monthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}`;

  const { dayMap, presentCount, absentCount, lateCount, totalCount, monthPct } = useMemo(() => {
    const map = new Map<string, StudentAttendanceRecord[]>();
    let present = 0;
    let absent = 0;
    let late = 0;

    for (const rec of records) {
      const d = (rec.date || '').slice(0, 10);
      if (!d.startsWith(monthPrefix)) continue;
      const list = map.get(d) || [];
      list.push(rec);
      map.set(d, list);
      if (rec.status === 'Present') present += 1;
      else if (rec.status === 'Absent') absent += 1;
      else if (rec.status === 'Late') late += 1;
    }

    const total = present + absent + late;
    const pct = total > 0 ? Math.round(((present + late * 0.5) / total) * 100) : 0;
    return {
      dayMap: map,
      presentCount: present,
      absentCount: absent,
      lateCount: late,
      totalCount: total,
      monthPct: pct,
    };
  }, [records, monthPrefix]);

  const calendarCells = useMemo(() => {
    const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<{ key: string; day: number | null; iso: string; isWeekend: boolean }> = [];

    for (let i = 0; i < firstWeekday; i += 1) {
      cells.push({ key: `empty-${i}`, day: null, iso: '', isWeekend: false });
    }
    for (let day = 1; day <= daysInMonth; day += 1) {
      const weekday = new Date(viewYear, viewMonth, day).getDay();
      cells.push({
        key: `day-${day}`,
        day,
        iso: toIsoDate(viewYear, viewMonth, day),
        isWeekend: weekday === 0 || weekday === 6,
      });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
    setSelectedDayIso(null);
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
    setSelectedDayIso(null);
  };

  const selectedRecords = selectedDayIso ? dayMap.get(selectedDayIso) || [] : [];

  return (
    <div
      className={cn(
        'w-full rounded-2xl border border-slate-200/85 dark:border-slate-700/80 bg-white dark:bg-[#1c222b] shadow-xs',
        compact ? 'p-3' : 'p-3.5 sm:p-4',
        className
      )}
    >
      {/* Compact Header */}
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={goPrevMonth}
            aria-label="Previous month"
            className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <span className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white tracking-tight min-w-[74px] text-center">
            {MONTH_NAMES[viewMonth]} {viewYear}
          </span>
          <button
            type="button"
            onClick={goNextMonth}
            aria-label="Next month"
            className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors cursor-pointer"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-1.5 text-[11px] font-bold tabular-nums">
          <span className="text-emerald-700 dark:text-emerald-300">{presentCount}P</span>
          <span className="text-slate-300 dark:text-slate-600">·</span>
          <span className="text-rose-600 dark:text-rose-400">{absentCount}A</span>
          <span
            className={cn(
              'ml-1 px-1.5 py-0.5 rounded-md text-[10px] sm:text-[11px] font-extrabold',
              totalCount === 0
                ? 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                : monthPct >= 75
                ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-200'
                : 'bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-200'
            )}
          >
            {monthPct}%
          </span>
        </div>
      </div>

      {/* Weekday Header */}
      <div className="grid grid-cols-7 gap-1 mb-1">
        {WEEKDAY_LABELS.map((label, idx) => (
          <div
            key={`${label}-${idx}`}
            className={cn(
              'text-center font-bold text-slate-400 dark:text-slate-500 uppercase',
              compact ? 'text-[9px]' : 'text-[10px]'
            )}
          >
            {label}
          </div>
        ))}
      </div>

      {/* Responsive Small Day-Block Grid */}
      <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
        {calendarCells.map((cell) => {
          if (cell.day === null) {
            return <div key={cell.key} className={compact ? 'h-6 sm:h-7' : 'h-7 sm:h-8'} />;
          }

          const dayRecs = dayMap.get(cell.iso) || [];
          const hasPresent = dayRecs.some((r) => r.status === 'Present');
          const hasAbsent = dayRecs.some((r) => r.status === 'Absent');
          const hasLate = dayRecs.some((r) => r.status === 'Late');
          const isToday = cell.iso === todayIso;
          const isSelected = cell.iso === selectedDayIso;

          let tone =
            'bg-slate-50 dark:bg-slate-800/40 text-slate-500 dark:text-slate-400 border-slate-200/70 dark:border-slate-700/60 hover:bg-slate-100 dark:hover:bg-slate-800';
          if (hasPresent && !hasAbsent) {
            tone =
              'bg-emerald-500 text-white border-emerald-600/80 shadow-2xs hover:bg-emerald-600';
          } else if (hasAbsent && !hasPresent) {
            tone =
              'bg-rose-500 text-white border-rose-600/80 shadow-2xs hover:bg-rose-600';
          } else if (hasPresent && hasAbsent) {
            tone =
              'bg-amber-500 text-white border-amber-600/80 shadow-2xs hover:bg-amber-600';
          } else if (hasLate) {
            tone =
              'bg-amber-400 text-amber-950 border-amber-500/80 shadow-2xs hover:bg-amber-500';
          } else if (cell.isWeekend) {
            tone =
              'bg-slate-100/80 dark:bg-slate-800/70 text-slate-400 dark:text-slate-500 border-transparent';
          }

          const titleText =
            dayRecs.length > 0
              ? `${cell.iso}: ${dayRecs.map((r) => `${r.courseCode} ${r.status}`).join(', ')}`
              : cell.isWeekend
              ? `${cell.iso}: Weekend`
              : `${cell.iso}: No record`;

          return (
            <button
              key={cell.key}
              type="button"
              onClick={() => setSelectedDayIso(cell.iso === selectedDayIso ? null : cell.iso)}
              title={titleText}
              className={cn(
                'relative w-full rounded-md border flex items-center justify-center font-bold tabular-nums transition-transform active:scale-95 cursor-pointer',
                compact ? 'h-6 sm:h-7 text-[10px]' : 'h-7 sm:h-8 text-[10px] sm:text-xs',
                tone,
                isToday && 'ring-2 ring-teal-500 ring-offset-1 ring-offset-white dark:ring-offset-[#1c222b]',
                isSelected && !isToday && 'ring-2 ring-slate-400 dark:ring-slate-300'
              )}
            >
              <span>{cell.day}</span>
              {hasPresent && !hasAbsent && (
                <Check
                  className={cn(
                    'absolute -top-0.5 -right-0.5 bg-white text-emerald-600 rounded-full p-px shadow-2xs',
                    compact ? 'w-2.5 h-2.5' : 'w-3 h-3'
                  )}
                  strokeWidth={3.5}
                />
              )}
              {hasAbsent && !hasPresent && (
                <X
                  className={cn(
                    'absolute -top-0.5 -right-0.5 bg-white text-rose-600 rounded-full p-px shadow-2xs',
                    compact ? 'w-2.5 h-2.5' : 'w-3 h-3'
                  )}
                  strokeWidth={3.5}
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Selected Day 1-line Strip (only when tapped or when initialDate has records) */}
      {selectedDayIso && selectedRecords.length > 0 && (
        <div className="mt-2.5 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/70 text-[11px] flex flex-wrap items-center justify-between gap-1">
          <span className="font-bold text-slate-700 dark:text-slate-200 tabular-nums">
            {selectedDayIso}
          </span>
          <span className="text-slate-600 dark:text-slate-300 truncate max-w-full">
            {selectedRecords
              .slice(0, 2)
              .map((r) => `${r.courseCode} · ${r.status}`)
              .join(' | ')}
            {selectedRecords.length > 2 ? ` +${selectedRecords.length - 2}` : ''}
          </span>
        </div>
      )}

      {/* Compact Legend */}
      <div className="mt-2.5 pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-[10px] font-semibold text-slate-500 dark:text-slate-400">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500 inline-block" />
            Present
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-xs bg-rose-500 inline-block" />
            Absent
          </span>
          {lateCount > 0 && (
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-xs bg-amber-400 inline-block" />
              Late
            </span>
          )}
        </div>
        <span className="tabular-nums">{totalCount} logged</span>
      </div>
    </div>
  );
};

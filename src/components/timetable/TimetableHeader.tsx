import React, { useState, useRef, useEffect } from 'react';
import {
  Sparkles,
  Plus,
  Printer,
  CalendarDays,
  AlertTriangle,
  CheckCircle2,
  Filter,
  ClipboardList,
  Trash2,
  ChevronDown,
  Crown,
  Users,
  User,
} from 'lucide-react';
import { TimetableCategory, TIMETABLE_CATEGORIES, PASTEL_PALETTES } from './TimetableTypes';
import { FacultyMember } from '../../types';
import { FacultySearchSelector } from '../common/FacultySearchSelector';

interface TimetableHeaderProps {
  onOpenGenerator: () => void;
  onOpenAddModal: () => void;
  onPrint: () => void;
  selectedCategoryFilter: string | null;
  onSelectCategoryFilter: (categoryType: string | null) => void;
  selectedBatch: string;
  onSelectBatch: (batch: string) => void;
  availableBatches: string[];
  selectedFacultyFilter: string;
  onSelectFacultyFilter: (facId: string) => void;
  facultyList: FacultyMember[];
  conflictCount: number;
  onOpenConflicts?: () => void;
  viewMode: 'grid' | 'day' | 'agenda';
  onChangeViewMode: (mode: 'grid' | 'day' | 'agenda') => void;
  isAdmin: boolean;
  isFaculty: boolean;
  isDirector?: boolean;
  directorViewScope?: 'mine' | 'faculty';
  onChangeDirectorViewScope?: (scope: 'mine' | 'faculty') => void;
  facultyId?: string;
  facultyName?: string;
  totalSlots: number;
  onOpenLecturePlan?: () => void;
  lecturePlanCount?: number;
  missedLectureCount?: number;
  facultySlotCounts?: Record<string, number>;
  onClearFacultyTimetable?: (faculty: FacultyMember) => void;
}

export const TimetableHeader: React.FC<TimetableHeaderProps> = ({
  onOpenGenerator,
  onOpenAddModal,
  onPrint,
  selectedCategoryFilter,
  onSelectCategoryFilter,
  selectedBatch,
  onSelectBatch,
  availableBatches,
  selectedFacultyFilter,
  onSelectFacultyFilter,
  facultyList,
  conflictCount,
  onOpenConflicts,
  viewMode,
  onChangeViewMode,
  isAdmin,
  isFaculty,
  isDirector = false,
  directorViewScope = 'mine',
  onChangeDirectorViewScope,
  facultyId,
  facultyName,
  totalSlots,
  onOpenLecturePlan,
  lecturePlanCount = 0,
  missedLectureCount = 0,
  facultySlotCounts = {},
  onClearFacultyTimetable,
}) => {
  const [isClearMenuOpen, setIsClearMenuOpen] = useState(false);
  const clearMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (clearMenuRef.current && !clearMenuRef.current.contains(e.target as Node)) {
        setIsClearMenuOpen(false);
      }
    };
    if (isClearMenuOpen) {
      document.addEventListener('mousedown', handleOutside);
    }
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isClearMenuOpen]);

  const selectedFacultyObj =
    selectedFacultyFilter !== 'ALL'
      ? facultyList.find(
          (f) =>
            f.employeeId === selectedFacultyFilter ||
            f.id === selectedFacultyFilter ||
            f.name === selectedFacultyFilter
        ) || null
      : null;

  const selectedFacultyCount = selectedFacultyObj
    ? facultySlotCounts[selectedFacultyObj.employeeId] ??
      facultySlotCounts[selectedFacultyObj.id] ??
      0
    : 0;

  return (
    <div className="space-y-4">
      {/* Top Banner & Title Row */}
      <div className="bg-white dark:bg-[#2b2b2b] rounded-3xl p-4 sm:p-5 border border-slate-200/90 dark:border-[#525252] shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        {/* Title & Metadata */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-linear-to-br from-[#1E3A8A] via-[#2563EB] to-[#60A5FA] text-white flex items-center justify-center shadow-md shrink-0">
            <CalendarDays className="w-6 h-6 text-white" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white tracking-tight uppercase">
                {isDirector
                  ? directorViewScope === 'mine'
                    ? 'My Teaching Timetable'
                    : selectedFacultyObj
                    ? `${selectedFacultyObj.name}'s Timetable`
                    : 'Faculty Timetables Oversight'
                  : isFaculty
                  ? 'My Teaching Timetable'
                  : 'Weekly Timetable Schedule'}
              </h1>
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-[#3d3d3d] text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-[#525252]">
                {totalSlots} {totalSlots === 1 ? 'Period' : 'Periods'}
              </span>
              {isDirector && (
                <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700">
                  <Crown className="w-3 h-3" />
                  <span>Director</span>
                </span>
              )}
            </div>
            {(isFaculty || (isDirector && directorViewScope === 'mine')) && facultyId && (
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {isDirector ? 'Director ID' : 'Faculty ID'}: {facultyId}
              </p>
            )}
          </div>
        </div>

        {/* Action Buttons Toolbar */}
        <div className="flex items-center gap-2 flex-wrap max-w-full">
          {/* Director View Scope Toggle: My Timetable vs Inspect Any Faculty Timetable */}
          {isDirector && onChangeDirectorViewScope && (
            <div className="flex items-center bg-slate-100 dark:bg-[#383838] p-1 rounded-xl border border-slate-200 dark:border-[#525252]">
              <button
                type="button"
                onClick={() => onChangeDirectorViewScope('mine')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-extrabold rounded-lg transition-colors cursor-pointer ${
                  directorViewScope === 'mine'
                    ? 'bg-brand text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <User className="w-3.5 h-3.5" />
                <span>My Timetable</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeDirectorViewScope('faculty')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-extrabold rounded-lg transition-colors cursor-pointer ${
                  directorViewScope === 'faculty'
                    ? 'bg-amber-600 text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                <span>Faculty Timetables</span>
              </button>
            </div>
          )}

          {/* Conflict Badge (Admin Only) */}
          {isAdmin && (
            conflictCount > 0 ? (
              <button
                type="button"
                onClick={onOpenConflicts}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700 text-xs font-bold hover:bg-amber-100 dark:hover:bg-amber-900/40 transition-colors cursor-pointer"
              >
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                <span>{conflictCount} Clash Alert{conflictCount > 1 ? 's' : ''}</span>
              </button>
            ) : (
              <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/40 text-[11px] font-bold">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                <span>Zero Clashes</span>
              </div>
            )
          )}

          {/* Admin OR Director (Faculty Oversight mode) Faculty Filter Selector */}
          {(isAdmin || (isDirector && directorViewScope === 'faculty')) && (
            <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto max-w-full">
              <div className="w-full sm:w-auto sm:min-w-[220px] max-w-full">
                <FacultySearchSelector
                  facultyList={facultyList}
                  selectedFacultyId={selectedFacultyFilter}
                  onSelectFaculty={(fac) => {
                    onSelectFacultyFilter(fac ? fac.employeeId : 'ALL');
                    setIsClearMenuOpen(false);
                  }}
                  showAllOption={true}
                  allOptionLabel="All Faculty Timetables"
                  onSelectAll={() => {
                    onSelectFacultyFilter('ALL');
                    setIsClearMenuOpen(false);
                  }}
                  placeholder="Inspect Faculty Timetable..."
                  size="sm"
                />
              </div>

              {isAdmin && onClearFacultyTimetable && facultyList.length > 0 && (
                selectedFacultyObj ? (
                  <button
                    type="button"
                    disabled={selectedFacultyCount === 0}
                    onClick={() => onClearFacultyTimetable(selectedFacultyObj)}
                    title={
                      selectedFacultyCount > 0
                        ? `Clear all ${selectedFacultyCount} scheduled period${selectedFacultyCount === 1 ? '' : 's'} for ${selectedFacultyObj.name}`
                        : `${selectedFacultyObj.name} has no scheduled periods`
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/45 text-rose-700 dark:text-rose-300 border border-rose-300 dark:border-rose-700 hover:bg-rose-600 hover:text-white hover:border-rose-600 disabled:opacity-45 disabled:cursor-not-allowed disabled:hover:bg-rose-50 disabled:hover:text-rose-700 text-xs font-extrabold transition-colors cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Clear Timetable ({selectedFacultyCount})</span>
                  </button>
                ) : (
                  <div ref={clearMenuRef} className="relative">
                    <button
                      type="button"
                      onClick={() => setIsClearMenuOpen((prev) => !prev)}
                      title="Clear the entire timetable of any particular faculty in one click"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/45 text-rose-700 dark:text-rose-300 border border-rose-300 dark:border-rose-700 hover:bg-rose-600 hover:text-white hover:border-rose-600 text-xs font-extrabold transition-colors cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Clear Faculty Timetable</span>
                      <ChevronDown
                        className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                          isClearMenuOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    {isClearMenuOpen && (
                      <div className="fixed inset-x-4 top-24 sm:absolute sm:inset-x-auto sm:left-0 sm:top-auto sm:mt-1.5 w-auto sm:w-72 max-h-[60dvh] sm:max-h-72 overflow-y-auto overscroll-contain rounded-2xl bg-white dark:bg-[#232832] border border-slate-200 dark:border-[#4b5262] shadow-xl z-50 p-1.5 space-y-1">
                        <div className="px-2.5 py-1.5 border-b border-slate-100 dark:border-[#373e4b]">
                          <p className="text-[11px] font-black uppercase tracking-wider text-rose-600 dark:text-rose-400">
                            One-Click Clear Faculty Schedule
                          </p>
                          <p className="text-[10px] text-slate-500 dark:text-slate-400">
                            Click a faculty member to clear all their assigned periods
                          </p>
                        </div>

                        {facultyList.map((fac) => {
                          const count =
                            facultySlotCounts[fac.employeeId] ??
                            facultySlotCounts[fac.id] ??
                            0;
                          return (
                            <button
                              key={fac.id || fac.employeeId}
                              type="button"
                              disabled={count === 0}
                              onClick={() => {
                                onClearFacultyTimetable(fac);
                                setIsClearMenuOpen(false);
                              }}
                              className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-left transition-colors hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer group"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-extrabold text-slate-900 dark:text-white group-hover:text-rose-700 dark:group-hover:text-rose-300 truncate">
                                  {fac.name}
                                </p>
                                <p className="text-[10px] font-mono font-semibold text-slate-500 dark:text-slate-400 truncate">
                                  {fac.employeeId} · {fac.department}
                                </p>
                              </div>
                              <span
                                className={`shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-extrabold ${
                                  count > 0
                                    ? 'bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300'
                                    : 'bg-slate-100 dark:bg-[#323846] text-slate-400'
                                }`}
                              >
                                {count > 0 && <Trash2 className="w-2.5 h-2.5" />}
                                <span>{count} {count === 1 ? 'slot' : 'slots'}</span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )
              )}
            </div>
          )}

          {/* Course / Class Selector */}
          <div className="theme-dropdown-trigger flex items-center gap-1 px-2.5 py-1.5 rounded-xl border transition-colors max-w-full min-w-0">
            <Filter className="w-3 h-3 text-brand shrink-0" />
            <select
              value={selectedBatch}
              onChange={(e) => onSelectBatch(e.target.value)}
              className="text-xs font-bold bg-transparent border-none focus:outline-hidden cursor-pointer max-w-full min-w-0 truncate"
            >
              <option value="ALL">All Courses</option>
              {availableBatches.map((b) => (
                <option key={b} value={b}>
                  {b.includes('Sem') || b.startsWith('Class') ? b : `Class: ${b}`}
                </option>
              ))}
            </select>
          </div>

          {/* View Mode Toggle */}
          <div className="flex items-center bg-slate-100 dark:bg-[#383838] p-1 rounded-xl border border-slate-200 dark:border-[#525252]">
            <button
              type="button"
              onClick={() => onChangeViewMode('grid')}
              className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                viewMode === 'grid'
                  ? 'bg-white dark:bg-[#4a4a4a] text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              5-Day Grid
            </button>
            <button
              type="button"
              onClick={() => onChangeViewMode('day')}
              className={`px-2.5 py-1 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                viewMode === 'day'
                  ? 'bg-white dark:bg-[#4a4a4a] text-slate-900 dark:text-white shadow-2xs'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Day Focus
            </button>
          </div>

          {/* Print Schedule */}
          <button
            type="button"
            onClick={onPrint}
            title="Print Schedule"
            className="p-2 rounded-xl bg-slate-100 dark:bg-[#383838] hover:bg-slate-200 dark:hover:bg-[#454545] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-[#525252] transition-colors cursor-pointer"
          >
            <Printer className="w-4 h-4" />
          </button>

          {/* Auto-Generator Button (Admin Login Only) */}
          {isAdmin && (
            <button
              type="button"
              onClick={onOpenGenerator}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 via-indigo-700 to-blue-700 hover:opacity-95 text-white text-xs font-extrabold shadow-sm transition-all cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-200" />
              <span>Auto-Generate</span>
            </button>
          )}

          {/* Add Block Button (Admin Login Only) */}
          {isAdmin && (
            <button
              type="button"
              onClick={onOpenAddModal}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand hover:bg-brand-hover text-white text-xs font-extrabold shadow-sm transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Block</span>
            </button>
          )}

          {/* Square Button: Open Lecture Plan Section Separately */}
          {onOpenLecturePlan && (
            <button
              type="button"
              id="timetable-lecture-plan-btn"
              onClick={onOpenLecturePlan}
              title="Open Lecture Plan"
              className="relative w-16 h-16 sm:w-[68px] sm:h-[68px] aspect-square rounded-2xl bg-brand hover:bg-brand-hover text-white shadow-sm hover:shadow-md active:scale-95 transition-all flex flex-col items-center justify-center gap-1 px-1.5 shrink-0 cursor-pointer"
            >
              <ClipboardList className="w-5 h-5 shrink-0" />
              <span className="text-[10px] font-extrabold leading-tight text-center">
                Lecture Plan
              </span>
              {isAdmin && missedLectureCount > 0 ? (
                <span
                  title={`${missedLectureCount} missed lecture reason${missedLectureCount > 1 ? 's' : ''}`}
                  className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1 rounded-full bg-rose-600 text-white text-[10px] font-extrabold flex items-center justify-center shadow-xs ring-2 ring-white dark:ring-[#2b2b2b]"
                >
                  {missedLectureCount}
                </span>
              ) : lecturePlanCount > 0 ? (
                <span
                  title={`${lecturePlanCount} planned lecture${lecturePlanCount > 1 ? 's' : ''}`}
                  className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1 rounded-full bg-slate-900 dark:bg-[#1f2933] text-white text-[10px] font-extrabold flex items-center justify-center shadow-xs ring-2 ring-white dark:ring-[#2b2b2b]"
                >
                  {lecturePlanCount}
                </span>
              ) : null}
            </button>
          )}
        </div>
      </div>

      {/* Signature Top Category Tag Bar */}
      <div className="bg-white/95 dark:bg-[#2b2b2b] rounded-2xl p-2.5 sm:p-3 border border-slate-200/80 dark:border-[#525252] shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 max-w-full">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 dark:text-slate-500 mr-1">
              Category:
            </span>

            {/* "All" reset filter badge */}
            <button
              type="button"
              onClick={() => onSelectCategoryFilter(null)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                selectedCategoryFilter === null
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 border-transparent shadow-xs'
                  : 'bg-slate-100 dark:bg-[#383838] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-[#525252] hover:bg-slate-200'
              }`}
            >
              All Categories
            </button>

            {/* Pastel Category Badges */}
            {TIMETABLE_CATEGORIES.map((cat) => {
              const pal = PASTEL_PALETTES[cat.paletteKey];
              const isSelected = selectedCategoryFilter === cat.type;

              return (
                <button
                  key={cat.type}
                  type="button"
                  onClick={() => onSelectCategoryFilter(isSelected ? null : cat.type)}
                  style={{ backgroundColor: pal?.previewColor }}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer border flex items-center gap-1.5 ${
                    isSelected
                      ? 'ring-2 ring-slate-900 dark:ring-white border-transparent scale-103 shadow-xs'
                      : 'border-black/5 hover:opacity-90'
                  }`}
                >
                  <span className={pal?.textLight || 'text-slate-900'}>{cat.label}</span>
                </button>
              );
            })}
          </div>

          <div className="hidden lg:flex items-center gap-1.5 text-[11px] text-slate-400 dark:text-slate-500 shrink-0">
            {isAdmin ? (
              <span>Only Admin can edit and assign timetable blocks</span>
            ) : (
              <span>Assigned teaching periods · Read only</span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

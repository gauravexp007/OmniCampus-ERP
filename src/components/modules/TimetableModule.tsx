import React, { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Clock,
  MapPin,
  User,
  GraduationCap,
  X,
  BookOpen,
  ShieldCheck,
  CalendarDays,
  AlertTriangle,
  RotateCcw,
  CheckCircle2,
} from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { TimetableSlot, FacultyMember } from '../../types';
import {
  TimetableDay,
  detectTimetableConflicts,
  formatMinutesToTime,
  parseTimeToMinutes,
  parseSingleTimeString,
  overlapsLunchBreak,
  slotOverlapsLunchBreak,
  isWithinClassHours,
  slotWithinClassHours,
  CLASS_DAY_START_MIN,
  CLASS_DAY_END_MIN,
  CLASS_HOURS_LABEL,
  LUNCH_BREAK_START_MIN,
  LUNCH_BREAK_END_MIN,
  LUNCH_BREAK_LABEL,
  formatSlotCourseSemester,
  isValidTimetableDuration,
} from '../timetable/TimetableTypes';
import { TimetableHeader } from '../timetable/TimetableHeader';
import { TimetableGrid } from '../timetable/TimetableGrid';
import { TimetableDayView } from '../timetable/TimetableDayView';
import { RightSideModal } from '../common/RightSideModal';
import { TimetableBlockModal } from '../timetable/TimetableBlockModal';
import { TimetableGeneratorModal } from '../timetable/TimetableGeneratorModal';
import { TimetableConflictsModal } from '../timetable/TimetableConflictsModal';

interface TimetableModuleProps {
  onOpenLecturePlan?: () => void;
}

export const TimetableModule: React.FC<TimetableModuleProps> = ({ onOpenLecturePlan }) => {
  const {
    timetableSlots,
    lecturePlans,
    addTimetableSlot,
    updateTimetableSlot,
    deleteTimetableSlot,
    clearFacultyTimetable,
    batchSetTimetableSlots,
    role,
    faculty,
    currentUser,
  } = useERP();

  const isAdmin = role === 'Admin';
  const isDirector = role === 'Director';
  const isFaculty = role === 'Faculty';
  const canEdit = isAdmin; // Strictly Admin only!

  // Director scope: 'mine' (own teaching timetable like Faculty) or 'faculty' (inspect any faculty's timetable)
  const [directorViewScope, setDirectorViewScope] = useState<'mine' | 'faculty'>(() => {
    if (role === 'Director' && typeof window !== 'undefined') {
      const pending = sessionStorage.getItem('omnicampus_director_inspect_timetable');
      if (pending) return 'faculty';
    }
    return 'mine';
  });

  // Faculty / Director identity
  const currentFacultyId =
    currentUser?.idNumber || (currentUser as any)?.employeeId || (currentUser as any)?.facultyId || '';
  const currentFacultyEmail = currentUser?.email?.toLowerCase().trim() || '';
  const currentFacultyName = currentUser?.name?.toLowerCase().trim() || '';

  // Filters & Views
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string | null>(null);
  const [selectedBatch, setSelectedBatch] = useState<string>('ALL');
  const [selectedFacultyFilter, setSelectedFacultyFilter] = useState<string>(() => {
    if (role === 'Director' && typeof window !== 'undefined') {
      const pending = sessionStorage.getItem('omnicampus_director_inspect_timetable');
      if (pending) {
        sessionStorage.removeItem('omnicampus_director_inspect_timetable');
        return pending;
      }
    }
    return 'ALL';
  });
  const [viewMode, setViewMode] = useState<'grid' | 'day' | 'agenda'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'day' : 'grid'
  );
  const [selectedDay, setSelectedDay] = useState<TimetableDay>(() => {
    const weekdayMap: Record<number, TimetableDay> = {
      1: 'Monday',
      2: 'Tuesday',
      3: 'Wednesday',
      4: 'Thursday',
      5: 'Friday',
    };
    return weekdayMap[new Date().getDay()] || 'Monday';
  });

  // Modals
  const [isGeneratorOpen, setIsGeneratorOpen] = useState(false);
  const [isBlockModalOpen, setIsBlockModalOpen] = useState(false);
  const [isConflictsOpen, setIsConflictsOpen] = useState(false);
  const [editingSlot, setEditingSlot] = useState<Partial<TimetableSlot> | null>(null);
  const [viewingSlotDetail, setViewingSlotDetail] = useState<TimetableSlot | null>(null);
  const [lunchWarning, setLunchWarning] = useState<string | null>(null);
  const [clearedBanner, setClearedBanner] = useState<{
    facultyName: string;
    removedSlots: TimetableSlot[];
  } | null>(null);

  const showLunchBreakBlockedNotice = (reason?: string) => {
    const msg =
      reason ||
      `Daily Lunch Break (${LUNCH_BREAK_LABEL}) is reserved across all weekdays. Lectures cannot be assigned, moved, or extended into this time slot.`;
    setLunchWarning(msg);
    window.setTimeout(() => {
      setLunchWarning((prev) => (prev === msg ? null : prev));
    }, 5000);
  };

  // Available courses & semesters
  const availableBatches = useMemo(() => {
    const set = new Set<string>();
    timetableSlots.forEach((s) => {
      set.add(formatSlotCourseSemester(s));
    });
    return Array.from(set);
  }, [timetableSlots]);

  // Active slots filtered according to Role & Selection
  // Faculty (and Director in 'mine' scope) sees periods assigned to them by Admin.
  // Admin (and Director in 'faculty' oversight scope) can filter by any faculty or view all.
  const visibleSlots = useMemo(() => {
    if (isFaculty || (isDirector && directorViewScope === 'mine')) {
      return timetableSlots.filter((slot) => {
        if (slot.facultyId && currentFacultyId && slot.facultyId.toLowerCase() === currentFacultyId.toLowerCase()) {
          return true;
        }
        if (slot.facultyEmail && currentFacultyEmail && slot.facultyEmail.toLowerCase() === currentFacultyEmail) {
          return true;
        }
        if (slot.instructor && currentFacultyName) {
          const slotInst = slot.instructor.toLowerCase();
          if (slotInst.includes(currentFacultyName) || currentFacultyName.includes(slotInst)) {
            return true;
          }
        }
        return false;
      });
    }

    if ((isAdmin || (isDirector && directorViewScope === 'faculty')) && selectedFacultyFilter !== 'ALL') {
      const targetFac = faculty.find(
        (f) =>
          f.employeeId === selectedFacultyFilter ||
          f.id === selectedFacultyFilter ||
          f.name === selectedFacultyFilter
      );
      const targetEmp = (targetFac?.employeeId || selectedFacultyFilter).trim().toLowerCase();
      const targetId = (targetFac?.id || '').trim().toLowerCase();
      const targetEmail = (targetFac?.email || '').trim().toLowerCase();
      const targetName = (targetFac?.name || selectedFacultyFilter).trim().toLowerCase();

      return timetableSlots.filter((slot) => {
        const sFacId = (slot.facultyId || '').trim().toLowerCase();
        const sEmail = (slot.facultyEmail || '').trim().toLowerCase();
        const sInst = (slot.instructor || '').trim().toLowerCase();
        return (
          (Boolean(targetEmp) && sFacId === targetEmp) ||
          (Boolean(targetId) && sFacId === targetId) ||
          (Boolean(targetEmail) && sEmail === targetEmail) ||
          (Boolean(targetName) && sInst === targetName)
        );
      });
    }

    return timetableSlots;
  }, [
    timetableSlots,
    isFaculty,
    isDirector,
    directorViewScope,
    isAdmin,
    currentFacultyId,
    currentFacultyEmail,
    currentFacultyName,
    selectedFacultyFilter,
    faculty,
  ]);

  // Per-faculty slot counts for the 1-click Clear Faculty Timetable control
  const facultySlotCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    faculty.forEach((fac) => {
      const cleanEmp = (fac.employeeId || '').trim().toLowerCase();
      const cleanId = (fac.id || '').trim().toLowerCase();
      const cleanEmail = (fac.email || '').trim().toLowerCase();
      const cleanName = (fac.name || '').trim().toLowerCase();

      const count = timetableSlots.filter((slot) => {
        const sFacId = (slot.facultyId || '').trim().toLowerCase();
        const sEmail = (slot.facultyEmail || '').trim().toLowerCase();
        const sInst = (slot.instructor || '').trim().toLowerCase();
        return (
          (Boolean(cleanEmp) && sFacId === cleanEmp) ||
          (Boolean(cleanId) && sFacId === cleanId) ||
          (Boolean(cleanEmail) && sEmail === cleanEmail) ||
          (Boolean(cleanName) && sInst === cleanName)
        );
      }).length;

      if (fac.employeeId) counts[fac.employeeId] = count;
      if (fac.id) counts[fac.id] = count;
    });
    return counts;
  }, [faculty, timetableSlots]);

  // Handler: Clear all timetable slots for a specific faculty member in one click (Admin only)
  const handleClearFacultyTimetable = async (targetFaculty: FacultyMember) => {
    if (!isAdmin) return;
    const removed = await clearFacultyTimetable({
      facultyId: targetFaculty.id,
      employeeId: targetFaculty.employeeId,
      email: targetFaculty.email,
      name: targetFaculty.name,
    });
    if (removed.length > 0) {
      setClearedBanner({
        facultyName: targetFaculty.name,
        removedSlots: removed,
      });
    }
  };

  // Handler: Restore just-cleared faculty timetable slots (Undo)
  const handleUndoClearFacultyTimetable = () => {
    if (!clearedBanner) return;
    clearedBanner.removedSlots.forEach((slot) => {
      addTimetableSlot(slot);
    });
    setClearedBanner(null);
  };

  // Detected conflicts
  const conflicts = useMemo(() => {
    return detectTimetableConflicts(timetableSlots);
  }, [timetableSlots]);

  // Handler: Click empty slot to add (Admin only)
  const handleAddAtSlot = (day: TimetableDay, timeStr: string) => {
    if (!isAdmin) return;
    const rawStartMin = parseSingleTimeString(timeStr);
    const startMin = Math.max(CLASS_DAY_START_MIN, rawStartMin);
    if (startMin >= LUNCH_BREAK_START_MIN && startMin < LUNCH_BREAK_END_MIN) {
      showLunchBreakBlockedNotice();
      return;
    }
    if (startMin >= CLASS_DAY_END_MIN) {
      showLunchBreakBlockedNotice(`Classes are strictly allowed only between ${CLASS_HOURS_LABEL}.`);
      return;
    }

    // Lectures in the timetable are strictly 1 hour (60 mins) or 2 hours (120 mins).
    // Default to 1 hour and nudge start time slightly earlier if clicking near 1:00 PM Lunch or 4:45 PM close.
    const defaultDuration = 60;
    let adjustedStartMin = startMin;
    if (adjustedStartMin < LUNCH_BREAK_START_MIN && adjustedStartMin + defaultDuration > LUNCH_BREAK_START_MIN) {
      adjustedStartMin = LUNCH_BREAK_START_MIN - defaultDuration;
    }
    if (adjustedStartMin + defaultDuration > CLASS_DAY_END_MIN) {
      adjustedStartMin = CLASS_DAY_END_MIN - defaultDuration;
    }

    setSelectedDay(day);
    setEditingSlot({
      day,
      time: `${formatMinutesToTime(adjustedStartMin)} - ${formatMinutesToTime(adjustedStartMin + defaultDuration)}`,
      startTime: formatMinutesToTime(adjustedStartMin),
      endTime: formatMinutesToTime(adjustedStartMin + defaultDuration),
      courseCode: '',
      courseTitle: '',
      instructor: faculty[0]?.name || 'Faculty Member',
      facultyId: faculty[0]?.employeeId || '',
      facultyEmail: faculty[0]?.email || '',
      room: 'Hall 101',
      program: 'B.Tech CSE',
      semester: 6,
      batch: selectedBatch !== 'ALL' ? selectedBatch : 'B.Tech CSE · Sem 6',
      type: 'Lecture',
      colorTheme: 'pastel-blue',
      durationMinutes: defaultDuration,
    });
    setIsBlockModalOpen(true);
  };

  // Handler: Click slot
  const handleSlotClick = (slot: TimetableSlot) => {
    if (isAdmin) {
      setEditingSlot(slot);
      setIsBlockModalOpen(true);
    } else {
      setViewingSlotDetail(slot);
    }
  };

  // Handler: Save slot (Admin only)
  const handleSaveSlot = (slotData: Omit<TimetableSlot, 'id'> & { id?: string }) => {
    if (!isAdmin) return;
    const parsedTime = parseTimeToMinutes(slotData.time);
    const effectiveDuration = slotData.durationMinutes || parsedTime.end - parsedTime.start;
    if (!isValidTimetableDuration(effectiveDuration)) {
      showLunchBreakBlockedNotice(
        'Lectures in the timetable can only be 1 hour (60 mins) or 2 hours (120 mins).'
      );
      return;
    }
    if (slotOverlapsLunchBreak(slotData.time, effectiveDuration)) {
      showLunchBreakBlockedNotice();
      return;
    }
    if (!slotWithinClassHours(slotData.time, effectiveDuration)) {
      showLunchBreakBlockedNotice(`Classes are strictly allowed only between ${CLASS_HOURS_LABEL}.`);
      return;
    }
    const normalizedSlotData = { ...slotData, durationMinutes: effectiveDuration };
    if (normalizedSlotData.id) {
      updateTimetableSlot(normalizedSlotData.id, normalizedSlotData);
    } else {
      addTimetableSlot(normalizedSlotData);
    }
    setIsBlockModalOpen(false);
    setEditingSlot(null);
  };

  // Handler: Delete slot (Admin only)
  const handleDeleteSlot = (id: string) => {
    if (!isAdmin) return;
    deleteTimetableSlot(id);
    if (editingSlot?.id === id) {
      setIsBlockModalOpen(false);
      setEditingSlot(null);
    }
  };

  // Handler: Resize slot duration (Admin only — strictly 1 hour or 2 hours)
  const handleResizeSlot = (id: string, newDuration: number) => {
    if (!isAdmin) return;
    if (!isValidTimetableDuration(newDuration)) {
      showLunchBreakBlockedNotice(
        'Lectures in the timetable can only be 1 hour (60 mins) or 2 hours (120 mins).'
      );
      return;
    }
    const slot = timetableSlots.find((s) => s.id === id);
    if (!slot) return;

    let startMin = CLASS_DAY_START_MIN;
    if (slot.startTime) {
      startMin = parseSingleTimeString(slot.startTime);
    } else if (slot.time) {
      const parsed = parseTimeToMinutes(slot.time);
      startMin = parsed.start;
    }

    const endMin = startMin + newDuration;
    if (overlapsLunchBreak(startMin, endMin)) {
      showLunchBreakBlockedNotice(
        `Cannot extend "${slot.courseCode || slot.courseTitle}" into the mandatory ${LUNCH_BREAK_LABEL} Lunch Break.`
      );
      return;
    }
    if (!isWithinClassHours(startMin, endMin)) {
      showLunchBreakBlockedNotice(
        `Cannot extend "${slot.courseCode || slot.courseTitle}" past official class hours (${CLASS_HOURS_LABEL}).`
      );
      return;
    }

    const newTime = `${formatMinutesToTime(startMin)} - ${formatMinutesToTime(endMin)}`;

    updateTimetableSlot(id, {
      durationMinutes: newDuration,
      time: newTime,
      startTime: formatMinutesToTime(startMin),
      endTime: formatMinutesToTime(endMin),
    });
  };

  // Handler: Move slot (Admin only)
  const handleMoveSlot = (id: string, newDay: TimetableDay, newStartTimeMinutes: number) => {
    if (!isAdmin) return;
    const slot = timetableSlots.find((s) => s.id === id);
    if (!slot) return;

    const duration = slot.durationMinutes || 60;
    const newEndTimeMinutes = newStartTimeMinutes + duration;
    if (overlapsLunchBreak(newStartTimeMinutes, newEndTimeMinutes)) {
      showLunchBreakBlockedNotice(
        `Cannot move "${slot.courseCode || slot.courseTitle}" into the mandatory ${LUNCH_BREAK_LABEL} Lunch Break.`
      );
      return;
    }
    if (!isWithinClassHours(newStartTimeMinutes, newEndTimeMinutes)) {
      showLunchBreakBlockedNotice(
        `Cannot move "${slot.courseCode || slot.courseTitle}" outside official class hours (${CLASS_HOURS_LABEL}).`
      );
      return;
    }

    const newTime = `${formatMinutesToTime(newStartTimeMinutes)} - ${formatMinutesToTime(
      newEndTimeMinutes
    )}`;

    updateTimetableSlot(id, {
      day: newDay,
      time: newTime,
      startTime: formatMinutesToTime(newStartTimeMinutes),
      endTime: formatMinutesToTime(newEndTimeMinutes),
    });
  };

  // Handler: Apply generated schedule (Admin only)
  const handleApplyGeneratedSchedule = (
    newSlots: TimetableSlot[],
    mode: 'replace' | 'merge'
  ) => {
    if (!isAdmin) return;
    const safeSlots = newSlots.filter(
      (s) =>
        isValidTimetableDuration(s.durationMinutes) &&
        !slotOverlapsLunchBreak(s.time, s.durationMinutes) &&
        slotWithinClassHours(s.time, s.durationMinutes)
    );
    if (mode === 'replace') {
      batchSetTimetableSlots(safeSlots);
    } else {
      batchSetTimetableSlots([...safeSlots, ...timetableSlots]);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-4 md:space-y-5 animate-in fade-in duration-200">
      {/* Timetable Header */}
      <TimetableHeader
        onOpenGenerator={() => setIsGeneratorOpen(true)}
        onOpenAddModal={() => {
          if (!isAdmin) return;
          setEditingSlot({
            day: 'Monday',
            time: '09:15 AM - 10:15 AM',
            startTime: '09:15 AM',
            endTime: '10:15 AM',
            courseCode: '',
            courseTitle: '',
            instructor: faculty[0]?.name || 'Faculty Member',
            facultyId: faculty[0]?.employeeId || '',
            facultyEmail: faculty[0]?.email || '',
            room: 'Hall 101',
            program: 'B.Tech CSE',
            semester: 6,
            batch: 'B.Tech CSE · Sem 6',
            type: 'Lecture',
            colorTheme: 'pastel-blue',
            durationMinutes: 60,
          });
          setIsBlockModalOpen(true);
        }}
        onPrint={handlePrint}
        selectedCategoryFilter={selectedCategoryFilter}
        onSelectCategoryFilter={(cat) => setSelectedCategoryFilter(cat)}
        selectedBatch={selectedBatch}
        onSelectBatch={(b) => setSelectedBatch(b)}
        availableBatches={availableBatches}
        selectedFacultyFilter={selectedFacultyFilter}
        onSelectFacultyFilter={(fId) => setSelectedFacultyFilter(fId)}
        facultyList={faculty}
        conflictCount={conflicts.length}
        onOpenConflicts={() => setIsConflictsOpen(true)}
        viewMode={viewMode}
        onChangeViewMode={(mode) => setViewMode(mode)}
        isAdmin={isAdmin}
        isFaculty={isFaculty}
        isDirector={isDirector}
        directorViewScope={directorViewScope}
        onChangeDirectorViewScope={(scope) => setDirectorViewScope(scope)}
        facultyId={currentFacultyId}
        facultyName={currentUser?.name}
        totalSlots={visibleSlots.length}
        onOpenLecturePlan={onOpenLecturePlan}
        lecturePlanCount={lecturePlans.length}
        missedLectureCount={lecturePlans.filter((p) => p.status === 'missed').length}
        facultySlotCounts={facultySlotCounts}
        onClearFacultyTimetable={handleClearFacultyTimetable}
      />

      {/* Cleared Faculty Timetable Feedback Banner with 1-Click Undo */}
      <AnimatePresence>
        {clearedBanner && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/45 border border-emerald-300 dark:border-emerald-700 flex flex-wrap items-center justify-between gap-3 text-xs font-bold text-emerald-900 dark:text-emerald-100"
          >
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>
                Cleared {clearedBanner.removedSlots.length} scheduled{' '}
                {clearedBanner.removedSlots.length === 1 ? 'period' : 'periods'} for{' '}
                {clearedBanner.facultyName}.
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleUndoClearFacultyTimetable}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-[#232832] border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 text-xs font-extrabold transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Undo</span>
              </button>
              <button
                type="button"
                onClick={() => setClearedBanner(null)}
                className="p-1 rounded-lg hover:bg-emerald-200/60 dark:hover:bg-emerald-900/60 cursor-pointer shrink-0"
                aria-label="Dismiss cleared timetable notice"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Faculty / Director Personal Mode Notice: Read-only assigned schedule */}
      {(isFaculty || (isDirector && directorViewScope === 'mine')) && (
        <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-[#2b2b2b] border border-slate-200 dark:border-[#4d4d4d] flex items-center justify-between text-xs text-slate-700 dark:text-slate-200">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span className="font-semibold">
              Assigned to {currentUser?.name} [{currentFacultyId || (isDirector ? 'DIR-OFFICIAL' : 'FAC-OFFICIAL')}].
              {isDirector
                ? ' Switch to "Faculty Timetables" above to inspect any faculty member’s schedule.'
                : ' Timetable is managed exclusively by University Administration.'}
            </span>
          </div>
          <span className="text-[11px] font-bold text-slate-400 hidden sm:inline">
            Read Only
          </span>
        </div>
      )}

      {/* Lunch Break Restriction Warning Banner */}
      <AnimatePresence>
        {lunchWarning && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-700 flex items-center justify-between gap-3 text-xs font-bold text-rose-900 dark:text-rose-100"
          >
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
              <span>{lunchWarning}</span>
            </div>
            <button
              type="button"
              onClick={() => setLunchWarning(null)}
              className="p-1 rounded-lg hover:bg-rose-200/60 dark:hover:bg-rose-900/60 cursor-pointer shrink-0"
              aria-label="Dismiss lunch break warning"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Info Banner when no classes scheduled yet (grid still renders with Daily Lunch Break 1-2 PM) */}
      {visibleSlots.length === 0 && (
        <div className="p-3.5 rounded-2xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-700/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-950 dark:text-amber-100">
          <div className="flex items-center gap-2">
            <CalendarDays className="w-4 h-4 text-amber-700 dark:text-amber-300 shrink-0" />
            <span className="font-semibold">
              {isFaculty || (isDirector && directorViewScope === 'mine')
                ? `No teaching periods assigned to your ID (${currentFacultyId || (isDirector ? 'Director' : 'Faculty')}) yet. Daily Lunch Break (${LUNCH_BREAK_LABEL}) is shown across all weekdays.`
                : isDirector
                ? `No lectures found for this faculty filter. Choose another faculty or "All Faculty Timetables" above.`
                : `No lectures scheduled yet. Click any open slot outside the mandatory ${LUNCH_BREAK_LABEL} Lunch Break or use the Generator.`}
            </span>
          </div>
          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setEditingSlot({
                  day: 'Monday',
                  time: '09:15 AM - 10:15 AM',
                  startTime: '09:15 AM',
                  endTime: '10:15 AM',
                  courseCode: '',
                  courseTitle: '',
                  instructor: faculty[0]?.name || 'Faculty Member',
                  facultyId: faculty[0]?.employeeId || '',
                  facultyEmail: faculty[0]?.email || '',
                  room: 'Hall 101',
                  program: 'B.Tech CSE',
                  semester: 6,
                  batch: 'B.Tech CSE · Sem 6',
                  type: 'Lecture',
                  colorTheme: 'pastel-blue',
                  durationMinutes: 60,
                });
                setIsBlockModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-brand text-white text-xs font-bold hover:bg-brand-hover cursor-pointer shrink-0 self-start sm:self-center"
            >
              <span>Add Schedule Period</span>
            </button>
          )}
        </div>
      )}

      {/* Main View: 5-Day Grid vs Day Focus (Always displays daily 1:00 PM - 2:00 PM Lunch Break) */}
      {viewMode === 'grid' ? (
        <TimetableGrid
          slots={visibleSlots}
          onSlotClick={handleSlotClick}
          onSlotEdit={handleSlotClick}
          onSlotDelete={handleDeleteSlot}
          onSlotResize={handleResizeSlot}
          onSlotMove={handleMoveSlot}
          onAddAtSlot={handleAddAtSlot}
          canEdit={canEdit}
          categoryFilter={selectedCategoryFilter}
          batchFilter={selectedBatch}
        />
      ) : (
        <TimetableDayView
          selectedDay={selectedDay}
          onSelectDay={(day) => setSelectedDay(day)}
          slots={visibleSlots}
          onSlotClick={handleSlotClick}
          onSlotEdit={handleSlotClick}
          onSlotDelete={handleDeleteSlot}
          onAddAtSlot={handleAddAtSlot}
          canEdit={canEdit}
          categoryFilter={selectedCategoryFilter}
          batchFilter={selectedBatch}
        />
      )}

      {/* Admin Only: Auto-Generator Modal */}
      {isAdmin && (
        <TimetableGeneratorModal
          isOpen={isGeneratorOpen}
          onClose={() => setIsGeneratorOpen(false)}
          onApplySchedule={handleApplyGeneratedSchedule}
          existingCount={timetableSlots.length}
          facultyList={faculty}
        />
      )}

      {/* Admin Only: Add / Edit Block Modal with Interactive Clock */}
      {isAdmin && (
        <TimetableBlockModal
          isOpen={isBlockModalOpen}
          onClose={() => {
            setIsBlockModalOpen(false);
            setEditingSlot(null);
          }}
          onSave={handleSaveSlot}
          onDelete={handleDeleteSlot}
          initialSlot={editingSlot}
          allSlots={timetableSlots}
          facultyList={faculty}
        />
      )}

      {/* Admin Only: Conflict Inspector Modal */}
      {isAdmin && (
        <TimetableConflictsModal
          isOpen={isConflictsOpen}
          onClose={() => setIsConflictsOpen(false)}
          conflicts={conflicts}
          onEditSlot={(slot) => {
            setEditingSlot(slot);
            setIsBlockModalOpen(true);
          }}
          onDeleteSlot={handleDeleteSlot}
        />
      )}

      {/* Faculty / Student Read-Only Detail Modal */}
      <RightSideModal
        isOpen={Boolean(viewingSlotDetail)}
        onClose={() => setViewingSlotDetail(null)}
        maxWidthClass="max-w-md"
        panelClassName="bg-white dark:bg-[#2b2b2b] rounded-3xl border border-slate-200 dark:border-[#525252] shadow-2xl p-5 sm:p-6 space-y-4 text-slate-900 dark:text-white"
      >
        {viewingSlotDetail && (
          <>
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-[#404040]">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-black px-2.5 py-1 rounded-xl bg-brand text-white">
                    {viewingSlotDetail.courseCode}
                  </span>
                  <span className="text-xs font-bold text-slate-400">
                    {viewingSlotDetail.type}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setViewingSlotDetail(null)}
                  className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#3d3d3d]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div>
                <h3 className="text-base sm:text-lg font-black tracking-tight text-slate-950 dark:text-white">
                  {viewingSlotDetail.courseTitle}
                </h3>
              </div>

              <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-[#404040] text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 flex items-center gap-1.5">
                    <CalendarDays className="w-3.5 h-3.5" />
                    <span>Day & Time</span>
                  </span>
                  <span className="font-bold text-slate-900 dark:text-white">
                    {viewingSlotDetail.day} · {viewingSlotDetail.time}
                  </span>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-slate-500 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5" />
                    <span>Room / Venue</span>
                  </span>
                  <span className="font-bold text-slate-900 dark:text-white">
                    {viewingSlotDetail.room}
                  </span>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-slate-500 flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5" />
                    <span>Assigned Faculty</span>
                  </span>
                  <span className="font-bold text-slate-900 dark:text-white">
                    {viewingSlotDetail.instructor} {viewingSlotDetail.facultyId ? `(${viewingSlotDetail.facultyId})` : ''}
                  </span>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-slate-500 flex items-center gap-1.5">
                    <GraduationCap className="w-3.5 h-3.5" />
                    <span>Course & Semester</span>
                  </span>
                  <span className="font-bold text-slate-900 dark:text-white">
                    {formatSlotCourseSemester(viewingSlotDetail)}
                  </span>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-[#404040] flex justify-end">
                <button
                  type="button"
                  onClick={() => setViewingSlotDetail(null)}
                  className="px-5 py-2 rounded-2xl bg-brand text-white text-xs font-bold"
                >
                  Close
                </button>
              </div>
          </>
        )}
      </RightSideModal>
    </div>
  );
};

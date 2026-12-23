import React, { useMemo, useState, useEffect } from 'react';
import { motion } from 'motion/react';
import {
  CalendarDays,
  Users,
  BellRing,
  FileText,
  ArrowRight,
  Check,
  X,
  GripVertical,
  Download,
  RotateCcw,
} from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { ERPModuleId, LecturePlanItem, TimetableSlot, DocumentRecord } from '../../types';
import { AnimatedCounter } from '../common/DribbbleAnimations';
import { cn } from '../../lib/utils';
import { formatRealTimestamp } from '../../utils/timeHelpers';
import { parseTimeToMinutes } from '../timetable/TimetableTypes';

export type FacultyBlockId =
  | 'todays_lectures'
  | 'todays_student_attendance'
  | 'faculty_lecture_requests'
  | 'lecture_notes';

interface FacultyDashboardBlocksProps {
  blockOrder: string[];
  draggedBlockId: string | null;
  dragOverBlockId: string | null;
  onDragStart: (id: string) => void;
  onDragOver: (id: string) => void;
  onDragLeave: (id: string) => void;
  onDrop: (sourceId: string, targetId: string) => void;
  onDragEnd: () => void;
  onNavigate: (module: ERPModuleId) => void;
}

const getLocalTodayIso = (): string => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const isPastDate = (isoDate?: string): boolean => {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return false;
  return isoDate < getLocalTodayIso();
};

const getWeekdayFromIsoDate = (isoDate: string): string => {
  if (!isoDate) return '';
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleDateString('en-US', { weekday: 'long' });
};

const formatShortDate = (isoDate: string): string => {
  if (!isoDate) return '';
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
};

const normalizeSubjectKey = (code?: string, name?: string): string => {
  const c = (code || '').trim().toUpperCase();
  const n = (name || '').trim().toLowerCase();
  if (c && n) return `${c}::${n}`;
  if (n) return `NAME::${n}`;
  if (c) return `CODE::${c}`;
  return '';
};

export const FacultyDashboardBlocks: React.FC<FacultyDashboardBlocksProps> = ({
  blockOrder,
  draggedBlockId,
  dragOverBlockId,
  onDragStart,
  onDragOver,
  onDragLeave,
  onDrop,
  onDragEnd,
  onNavigate,
}) => {
  const {
    currentUser,
    students,
    courses,
    lecturePlans,
    timetableSlots,
    studentAttendanceRecords,
    attendanceRecords,
    documents,
    updateLecturePlan,
    addNotification,
  } = useERP();

  const todayIso = getLocalTodayIso();
  const todayWeekday = getWeekdayFromIsoDate(todayIso);
  const todayLabel = useMemo(() => {
    const d = new Date(`${todayIso}T00:00:00`);
    return d.toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short' });
  }, [todayIso]);

  const currentFacultyUid = (currentUser.uid || '').trim().toLowerCase();
  const currentFacultyEmail = (currentUser.email || '').trim().toLowerCase();
  const currentFacultyName = (currentUser.name || '').trim().toLowerCase();
  const currentFacultyId = (currentUser.idNumber || '').trim().toLowerCase();

  const isOwnedByMe = (item: LecturePlanItem): boolean => {
    if (currentFacultyUid && item.facultyUid && item.facultyUid.trim().toLowerCase() === currentFacultyUid) {
      return true;
    }
    if (currentFacultyEmail && item.facultyEmail && item.facultyEmail.trim().toLowerCase() === currentFacultyEmail) {
      return true;
    }
    if (currentFacultyName && item.facultyName && item.facultyName.trim().toLowerCase() === currentFacultyName) {
      return true;
    }
    return false;
  };

  const isReplacedByMe = (item: LecturePlanItem): boolean => {
    if (item.substituteStatus !== 'accepted') return false;
    if (currentFacultyUid && item.substituteFacultyUid && item.substituteFacultyUid.trim().toLowerCase() === currentFacultyUid) {
      return true;
    }
    if (currentFacultyEmail && item.substituteFacultyEmail && item.substituteFacultyEmail.trim().toLowerCase() === currentFacultyEmail) {
      return true;
    }
    if (currentFacultyName && item.substituteFacultyName && item.substituteFacultyName.trim().toLowerCase() === currentFacultyName) {
      return true;
    }
    return false;
  };

  // Faculty's own timetable slots
  const myTimetableSlots = useMemo(() => {
    return timetableSlots.filter((slot) => {
      if (slot.type === 'Break') return false;
      if (currentFacultyId && slot.facultyId && slot.facultyId.trim().toLowerCase() === currentFacultyId) {
        return true;
      }
      if (currentFacultyEmail && slot.facultyEmail && slot.facultyEmail.trim().toLowerCase() === currentFacultyEmail) {
        return true;
      }
      if (currentFacultyName && slot.instructor && slot.instructor.trim().toLowerCase().includes(currentFacultyName)) {
        return true;
      }
      return false;
    });
  }, [timetableSlots, currentFacultyId, currentFacultyEmail, currentFacultyName]);

  // =========================================================================
  // BLOCK 1 DATA: TODAY'S LECTURES (COUNT ONLY)
  // =========================================================================
  const todaysLecturesCount = useMemo(() => {
    const seenKeys = new Set<string>();
    let count = 0;

    lecturePlans
      .filter((item) => item.date === todayIso && (isOwnedByMe(item) || isReplacedByMe(item)))
      .forEach((item) => {
        const key = `${(item.timeSlot || '').toLowerCase()}::${(item.courseCode || item.courseTitle || item.topicName).toLowerCase()}`;
        seenKeys.add(key);
        count += 1;
      });

    myTimetableSlots
      .filter((slot) => slot.day.toLowerCase() === todayWeekday.toLowerCase())
      .forEach((slot) => {
        const keyByCode = `${slot.time.toLowerCase()}::${slot.courseCode.toLowerCase()}`;
        const keyByTitle = `${slot.time.toLowerCase()}::${slot.courseTitle.toLowerCase()}`;
        if (seenKeys.has(keyByCode) || seenKeys.has(keyByTitle)) return;
        count += 1;
      });

    return count;
  }, [lecturePlans, myTimetableSlots, todayIso, todayWeekday, currentFacultyUid, currentFacultyEmail, currentFacultyName]);

  // =========================================================================
  // BLOCK 2 DATA: TODAY'S STUDENT PRESENT & ABSENT (BY SEMESTER)
  // =========================================================================
  const availableSemesters = useMemo(() => {
    const set = new Set<number>([1, 2, 3, 4, 5, 6, 7, 8]);
    students.forEach((s) => {
      if (s.semester) set.add(Number(s.semester));
    });
    return Array.from(set).sort((a, b) => a - b);
  }, [students]);

  const [selectedSemester, setSelectedSemester] = useState<string>(() => {
    const firstWithToday = studentAttendanceRecords.find((r) => r.date === todayIso && r.semester);
    if (firstWithToday?.semester) return String(firstWithToday.semester);
    return 'all';
  });

  const attendanceSummary = useMemo(() => {
    const semNum = selectedSemester === 'all' ? null : Number(selectedSemester);

    const studentSemesterByEnroll = new Map<string, number>();
    const studentSemesterById = new Map<string, number>();
    const studentSemesterByName = new Map<string, number>();

    students.forEach((s) => {
      if (s.enrollmentNo) studentSemesterByEnroll.set(s.enrollmentNo.trim().toLowerCase(), s.semester);
      if (s.id) studentSemesterById.set(s.id.trim().toLowerCase(), s.semester);
      if (s.name) studentSemesterByName.set(s.name.trim().toLowerCase(), s.semester);
    });

    const todaysStudentRecs = studentAttendanceRecords.filter((rec) => {
      if (rec.date !== todayIso) return false;
      if (semNum === null) return true;
      const resolvedSem =
        rec.semester ??
        studentSemesterByEnroll.get((rec.enrollmentNo || '').trim().toLowerCase()) ??
        studentSemesterById.get((rec.studentId || '').trim().toLowerCase()) ??
        studentSemesterByName.get((rec.studentName || '').trim().toLowerCase());
      return Number(resolvedSem) === semNum;
    });

    const latestByStudent = new Map<string, 'Present' | 'Absent' | 'Late'>();
    todaysStudentRecs
      .slice()
      .sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0))
      .forEach((rec) => {
        const key = (rec.enrollmentNo || rec.studentId || rec.studentName).trim().toLowerCase();
        latestByStudent.set(key, rec.status);
      });

    let presentCount = 0;
    let absentCount = 0;
    latestByStudent.forEach((status) => {
      if (status === 'Absent') {
        absentCount += 1;
      } else {
        presentCount += 1;
      }
    });

    if (latestByStudent.size === 0 && semNum === null) {
      const todaysSessions = attendanceRecords.filter((r) => r.date === todayIso);
      if (todaysSessions.length > 0) {
        presentCount = todaysSessions.reduce((acc, r) => acc + (r.presentStudents || 0) + (r.lateStudents || 0), 0);
        absentCount = todaysSessions.reduce((acc, r) => acc + (r.absentStudents || 0), 0);
      }
    }

    return { presentCount, absentCount };
  }, [selectedSemester, students, studentAttendanceRecords, attendanceRecords, todayIso]);

  // =========================================================================
  // BLOCK 3 DATA: LECTURE REQUESTS BY ANOTHER FACULTY (TICK ✓ OR CROSS ✕)
  // =========================================================================
  const declinedStorageKey = `omnicampus_declined_cover_reqs_${currentFacultyEmail || currentFacultyUid || 'faculty'}`;
  const [declinedRequestIds, setDeclinedRequestIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(declinedStorageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });

  useEffect(() => {
    try {
      const saved = localStorage.getItem(declinedStorageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        setDeclinedRequestIds(Array.isArray(parsed) ? parsed : []);
      } else {
        setDeclinedRequestIds([]);
      }
    } catch {
      setDeclinedRequestIds([]);
    }
  }, [declinedStorageKey]);

  const [busyRequestId, setBusyRequestId] = useState<string | null>(null);
  const [requestNotice, setRequestNotice] = useState<{ type: 'success' | 'warning' | 'info'; text: string } | null>(null);

  const showRequestNotice = (type: 'success' | 'warning' | 'info', text: string) => {
    setRequestNotice({ type, text });
    window.setTimeout(() => {
      setRequestNotice((prev) => (prev?.text === text ? null : prev));
    }, 3500);
  };

  const allIncomingRequests = useMemo(() => {
    return lecturePlans
      .filter(
        (item) =>
          item.substituteStatus === 'requested' &&
          !isOwnedByMe(item) &&
          !isPastDate(item.date)
      )
      .sort((a, b) => (b.substituteRequestedAt || b.updatedAt || '').localeCompare(a.substituteRequestedAt || a.updatedAt || ''));
  }, [lecturePlans, currentFacultyUid, currentFacultyEmail, currentFacultyName]);

  const visibleIncomingRequests = useMemo(() => {
    return allIncomingRequests.filter((item) => !declinedRequestIds.includes(item.id));
  }, [allIncomingRequests, declinedRequestIds]);

  const dismissedIncomingCount = allIncomingRequests.length - visibleIncomingRequests.length;

  const checkAvailability = (
    item: LecturePlanItem
  ): { available: boolean; conflictingSlot: TimetableSlot | null } => {
    const weekday = getWeekdayFromIsoDate(item.date);
    if (!weekday || !item.timeSlot) return { available: true, conflictingSlot: null };
    const reqRange = parseTimeToMinutes(item.timeSlot);
    const conflict =
      myTimetableSlots.find((slot) => {
        if (slot.day.toLowerCase() !== weekday.toLowerCase()) return false;
        const slotRange = parseTimeToMinutes(slot.time);
        return Math.max(reqRange.start, slotRange.start) < Math.min(reqRange.end, slotRange.end);
      }) || null;
    return { available: !conflict, conflictingSlot: conflict };
  };

  const handleAcceptRequest = async (item: LecturePlanItem) => {
    const availability = checkAvailability(item);
    if (!availability.available && availability.conflictingSlot) {
      showRequestNotice('warning', `Conflict: ${availability.conflictingSlot.courseCode}`);
      return;
    }

    setBusyRequestId(item.id);
    try {
      const nowIso = new Date().toISOString();
      await updateLecturePlan(item.id, {
        substituteStatus: 'accepted',
        substituteFacultyUid: currentUser.uid || undefined,
        substituteFacultyId: currentUser.idNumber || undefined,
        substituteFacultyName: currentUser.name,
        substituteFacultyEmail: currentUser.email,
        substituteAcceptedAt: nowIso,
        substituteAcknowledged: false,
        substituteAcknowledgedAt: undefined,
        takenByFacultyUid: currentUser.uid || undefined,
        takenByFacultyName: currentUser.name,
        takenByFacultyEmail: currentUser.email,
      });

      const slotLabel = item.timeSlot ? ` (${item.timeSlot})` : '';
      addNotification({
        recipientRole: 'Faculty',
        recipientId: item.facultyEmail || item.facultyUid || undefined,
        title: `Acknowledgement: Lecture Covered • ${item.courseTitle || item.topicName}`,
        desc: `${currentUser.name} has accepted and taken charge of your lecture "${item.topicName}" on ${formatShortDate(item.date)}${slotLabel}.`,
        time: formatRealTimestamp(Date.now()),
        read: false,
        type: 'substitute',
        metadata: {
          courseCode: item.courseCode,
          courseTitle: item.courseTitle || item.topicName,
          date: item.date,
          status: 'Covered',
          markedBy: currentUser.name,
        },
      });

      addNotification({
        recipientRole: 'Admin',
        title: `Lecture Taken Over • ${item.courseTitle || item.topicName}`,
        desc: `${currentUser.name} took charge of ${item.facultyName}'s lecture "${item.topicName}" on ${formatShortDate(item.date)}${slotLabel}.`,
        time: formatRealTimestamp(Date.now()),
        read: false,
        type: 'substitute',
        metadata: {
          courseCode: item.courseCode,
          courseTitle: item.courseTitle || item.topicName,
          date: item.date,
          status: 'Covered',
          markedBy: currentUser.name,
        },
      });

      showRequestNotice('success', `Accepted (${item.facultyName})`);
    } finally {
      setBusyRequestId(null);
    }
  };

  const handleDeclineRequest = (item: LecturePlanItem) => {
    setDeclinedRequestIds((prev) => {
      if (prev.includes(item.id)) return prev;
      const next = [...prev, item.id];
      try {
        localStorage.setItem(declinedStorageKey, JSON.stringify(next));
      } catch {}
      return next;
    });
    showRequestNotice('info', 'Declined');
  };

  const handleRestoreDeclined = () => {
    setDeclinedRequestIds([]);
    try {
      localStorage.removeItem(declinedStorageKey);
    } catch {}
  };

  // =========================================================================
  // BLOCK 4 DATA: LECTURE NOTES (BY SUBJECT)
  // =========================================================================
  const allNotesDocuments = useMemo<DocumentRecord[]>(() => {
    return documents
      .filter(
        (d) =>
          d.type === 'Notes' ||
          d.type === 'Reference Material' ||
          d.type === 'Lab Manual' ||
          d.categoryGroup === 'academic'
      )
      .sort((a, b) => {
        const aIsNote = a.type === 'Notes' ? 0 : 1;
        const bIsNote = b.type === 'Notes' ? 0 : 1;
        if (aIsNote !== bIsNote) return aIsNote - bIsNote;
        return (b.issuedDate || '').localeCompare(a.issuedDate || '');
      });
  }, [documents]);

  const subjectOptions = useMemo(() => {
    const map = new Map<string, { key: string; label: string; code: string; name: string }>();

    const registerSubject = (code?: string, name?: string) => {
      const key = normalizeSubjectKey(code, name);
      if (!key || map.has(key)) return;
      const c = (code || '').trim().toUpperCase();
      const n = (name || '').trim();
      const label = c && n ? `${c} · ${n}` : n || c;
      map.set(key, { key, label, code: c, name: n });
    };

    allNotesDocuments.forEach((d) => registerSubject(d.subjectCode, d.subjectName));
    courses.forEach((c) => registerSubject(c.code, c.title));
    myTimetableSlots.forEach((s) => registerSubject(s.courseCode, s.courseTitle));
    lecturePlans
      .filter((lp) => isOwnedByMe(lp))
      .forEach((lp) => registerSubject(lp.courseCode, lp.courseTitle));

    if (map.size === 0) {
      [
        { code: 'CS701', name: 'Data Warehouse' },
        { code: 'CS702', name: 'Deep Learning' },
        { code: 'CS703', name: 'Distributed System' },
        { code: 'CS704', name: 'Big Data' },
        { code: 'CS302', name: 'Operating Systems' },
        { code: 'CS303', name: 'Database Management Systems' },
      ].forEach((s) => registerSubject(s.code, s.name));
    }

    return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label));
  }, [allNotesDocuments, courses, myTimetableSlots, lecturePlans, currentFacultyUid, currentFacultyEmail, currentFacultyName]);

  const [selectedSubjectKey, setSelectedSubjectKey] = useState<string>('all');

  const filteredNotes = useMemo(() => {
    if (selectedSubjectKey === 'all') return allNotesDocuments;
    const chosen = subjectOptions.find((s) => s.key === selectedSubjectKey);
    if (!chosen) return allNotesDocuments;
    return allNotesDocuments.filter((d) => {
      const docKey = normalizeSubjectKey(d.subjectCode, d.subjectName);
      if (docKey === chosen.key) return true;
      const docCode = (d.subjectCode || '').trim().toUpperCase();
      const docName = (d.subjectName || '').trim().toLowerCase();
      const docTitle = (d.title || '').trim().toLowerCase();
      if (chosen.code && docCode === chosen.code) return true;
      if (chosen.name && (docName === chosen.name.toLowerCase() || docTitle.includes(chosen.name.toLowerCase()))) {
        return true;
      }
      return false;
    });
  }, [allNotesDocuments, selectedSubjectKey, subjectOptions]);

  // =========================================================================
  // ORDERING OF THE 4 FACULTY BLOCKS
  // =========================================================================
  const defaultOrder: FacultyBlockId[] = [
    'todays_lectures',
    'todays_student_attendance',
    'faculty_lecture_requests',
    'lecture_notes',
  ];

  const orderedIds = useMemo<FacultyBlockId[]>(() => {
    const valid = blockOrder.filter((id): id is FacultyBlockId =>
      defaultOrder.includes(id as FacultyBlockId)
    );
    const missing = defaultOrder.filter((id) => !valid.includes(id));
    return [...valid, ...missing];
  }, [blockOrder]);

  const renderCardWrapper = (
    id: FacultyBlockId,
    children: React.ReactNode,
    onCardClick?: () => void
  ) => {
    const isBeingDragged = draggedBlockId === id;
    const isDragOver = dragOverBlockId === id;

    return (
      <motion.div
        layout
        key={id}
        draggable
        onDragStart={(e) => {
          try {
            e.dataTransfer.setData('text/plain', id);
          } catch {}
          onDragStart(id);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          if (dragOverBlockId !== id) onDragOver(id);
        }}
        onDragLeave={() => {
          if (dragOverBlockId === id) onDragLeave(id);
        }}
        onDrop={(e) => {
          e.preventDefault();
          if (draggedBlockId) onDrop(draggedBlockId, id);
          onDragEnd();
        }}
        onDragEnd={onDragEnd}
        onClick={onCardClick}
        whileHover={onCardClick ? { y: -2 } : undefined}
        className={cn(
          'relative min-w-0 overflow-hidden theme-dashboard-block backdrop-blur-xs rounded-xl sm:rounded-2xl p-2.5 sm:p-4',
          'shadow-2xs hover:shadow-md transition-all duration-200 group flex flex-col justify-between min-h-[116px] sm:min-h-[144px]',
          onCardClick && 'cursor-pointer',
          isBeingDragged && 'opacity-40 ring-2 ring-brand scale-95',
          isDragOver && 'ring-2 ring-brand border-brand bg-brand/5 dark:bg-brand/10'
        )}
      >
        {/* Drag Grip Indicator */}
        <div className="absolute top-2 right-2 z-20 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
          <span
            className="p-1 rounded-lg bg-brand-light/90 dark:bg-[#354146] text-brand-dark dark:text-slate-300 hover:text-brand cursor-grab active:cursor-grabbing shadow-xs inline-flex"
            title="Drag to reorder"
            onClick={(e) => e.stopPropagation()}
          >
            <GripVertical className="w-3.5 h-3.5" />
          </span>
        </div>

        {children}
      </motion.div>
    );
  };

  return (
    <div className="grid grid-cols-2 gap-2 sm:gap-3.5 relative z-10 min-w-0">
      {orderedIds.map((blockId) => {
        // -----------------------------------------------------------------
        // 1. TODAY'S LECTURES — NUMBER ONLY
        // -----------------------------------------------------------------
        if (blockId === 'todays_lectures') {
          return renderCardWrapper(
            blockId,
            <>
              <div className="flex items-start justify-between gap-2 min-w-0">
                <span className="text-sm sm:text-base font-bold text-brand-dark/90 dark:text-[#a3f7bf] tracking-tight leading-snug truncate">
                  Today&apos;s Lectures
                </span>
                <div className="w-9 h-9 rounded-xl bg-blue-500/10 text-blue-600 dark:bg-blue-900/40 dark:text-blue-300 border border-blue-500/20 flex items-center justify-center shrink-0">
                  <CalendarDays className="w-4 h-4 sm:w-5 sm:h-5" />
                </div>
              </div>

              <div className="my-1.5">
                <p className="text-3xl sm:text-4xl font-black text-slate-950 dark:text-white tracking-tight tabular-nums leading-none">
                  <AnimatedCounter value={todaysLecturesCount} />
                </p>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-brand/20 dark:border-[#55666d] text-[11px] sm:text-xs font-medium text-brand-dark/75 dark:text-[#a3f7bf]">
                <span className="truncate">{todayLabel}</span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0 transition-transform group-hover:translate-x-0.5" />
              </div>
            </>,
            () => onNavigate('timetable')
          );
        }

        // -----------------------------------------------------------------
        // 2. TODAY'S STUDENT PRESENT & ABSENT (BY SEMESTER)
        // -----------------------------------------------------------------
        if (blockId === 'todays_student_attendance') {
          return renderCardWrapper(
            blockId,
            <>
              <div className="flex items-center justify-between gap-2 min-w-0">
                <span className="text-sm sm:text-base font-bold text-brand-dark/90 dark:text-[#a3f7bf] tracking-tight leading-tight truncate">
                  Today&apos;s Attendance
                </span>
                <div onClick={(e) => e.stopPropagation()} className="shrink-0">
                  <select
                    aria-label="Choose semester"
                    value={selectedSemester}
                    onChange={(e) => setSelectedSemester(e.target.value)}
                    className="max-w-[104px] px-2 py-1 text-[11px] font-bold rounded-lg bg-slate-100 dark:bg-[#354146] border border-slate-300 dark:border-[#55666d] text-slate-900 dark:text-white cursor-pointer"
                  >
                    <option value="all">All Sem</option>
                    {availableSemesters.map((sem) => (
                      <option key={sem} value={String(sem)}>
                        Sem {sem}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 my-2 min-w-0">
                <div className="rounded-xl bg-emerald-50/90 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-700/50 px-2.5 py-1.5 min-w-0">
                  <p className="text-[10px] font-extrabold uppercase tracking-wide text-emerald-700 dark:text-emerald-300 truncate">
                    Present
                  </p>
                  <p className="text-xl sm:text-2xl font-black text-emerald-800 dark:text-emerald-200 tabular-nums leading-tight">
                    {attendanceSummary.presentCount}
                  </p>
                </div>
                <div className="rounded-xl bg-rose-50/90 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-700/50 px-2.5 py-1.5 min-w-0">
                  <p className="text-[10px] font-extrabold uppercase tracking-wide text-rose-700 dark:text-rose-300 truncate">
                    Absent
                  </p>
                  <p className="text-xl sm:text-2xl font-black text-rose-800 dark:text-rose-200 tabular-nums leading-tight">
                    {attendanceSummary.absentCount}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onNavigate('attendance')}
                className="flex items-center justify-between gap-2 pt-2 border-t border-brand/20 dark:border-[#55666d] text-[11px] sm:text-xs font-medium text-brand-dark/75 dark:text-[#a3f7bf] hover:text-brand-dark dark:hover:text-white cursor-pointer w-full"
              >
                <span className="inline-flex items-center gap-1 truncate">
                  <Users className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">
                    {selectedSemester === 'all' ? 'All Semesters' : `Semester ${selectedSemester}`}
                  </span>
                </span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0 transition-transform group-hover:translate-x-0.5" />
              </button>
            </>
          );
        }

        // -----------------------------------------------------------------
        // 3. LECTURE REQUESTS BY ANOTHER FACULTY (TICK ✓ OR CROSS ✕)
        // -----------------------------------------------------------------
        if (blockId === 'faculty_lecture_requests') {
          return renderCardWrapper(
            blockId,
            <>
              <div className="flex items-center justify-between gap-2 min-w-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-sm sm:text-base font-bold text-brand-dark/90 dark:text-[#a3f7bf] tracking-tight leading-tight truncate">
                    Lecture Requests
                  </span>
                  {visibleIncomingRequests.length > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-black tabular-nums shrink-0">
                      {visibleIncomingRequests.length}
                    </span>
                  )}
                </div>
                <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-amber-500/10 text-amber-600 dark:bg-amber-900/40 dark:text-amber-300 border border-amber-500/20 flex items-center justify-center shrink-0">
                  <BellRing className="w-4 h-4" />
                </div>
              </div>

              <div
                className="my-2 min-w-0 space-y-1.5 max-h-[82px] overflow-y-auto"
                onClick={(e) => e.stopPropagation()}
              >
                {requestNotice && (
                  <p
                    className={cn(
                      'text-[11px] font-bold px-2 py-1 rounded-lg truncate',
                      requestNotice.type === 'success' && 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
                      requestNotice.type === 'warning' && 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
                      requestNotice.type === 'info' && 'bg-slate-200/70 dark:bg-[#354146] text-slate-700 dark:text-slate-200'
                    )}
                  >
                    {requestNotice.text}
                  </p>
                )}

                {visibleIncomingRequests.length === 0 ? (
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <span className="text-3xl font-black text-slate-950 dark:text-white tabular-nums leading-none">
                      0
                    </span>
                    {dismissedIncomingCount > 0 && (
                      <button
                        type="button"
                        onClick={handleRestoreDeclined}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-brand dark:text-[#a3f7bf] hover:underline cursor-pointer shrink-0"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Restore ({dismissedIncomingCount})</span>
                      </button>
                    )}
                  </div>
                ) : (
                  visibleIncomingRequests.slice(0, 3).map((req) => {
                    const availability = checkAvailability(req);
                    const isBusy = busyRequestId === req.id;

                    return (
                      <div
                        key={req.id}
                        className="rounded-xl bg-amber-50/80 dark:bg-[#354146] border border-amber-300/75 dark:border-amber-500/35 px-2.5 py-1.5 flex items-center justify-between gap-2 min-w-0"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-extrabold text-slate-950 dark:text-white truncate">
                            {req.topicName}
                          </p>
                          <p className="text-[10px] font-bold text-amber-900 dark:text-amber-200 truncate">
                            {req.facultyName}
                            {req.timeSlot ? ` · ${req.timeSlot}` : ''}
                          </p>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={isBusy || !availability.available}
                            onClick={() => handleAcceptRequest(req)}
                            title={
                              availability.available
                                ? 'Accept replacement'
                                : `Conflict: ${availability.conflictingSlot?.courseCode}`
                            }
                            aria-label={`Accept ${req.topicName}`}
                            className={cn(
                              'no-theme-btn w-7 h-7 rounded-lg inline-flex items-center justify-center border-2 transition-all',
                              availability.available
                                ? 'bg-emerald-600 hover:bg-emerald-700 border-emerald-600 text-white cursor-pointer'
                                : 'bg-slate-200 dark:bg-[#2c363b] border-slate-300 dark:border-[#55666d] text-slate-400 cursor-not-allowed'
                            )}
                          >
                            <Check className="w-3.5 h-3.5 stroke-[3]" />
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDeclineRequest(req)}
                            title="Decline request"
                            aria-label={`Decline ${req.topicName}`}
                            className="no-theme-btn w-7 h-7 rounded-lg inline-flex items-center justify-center border-2 border-rose-300 dark:border-rose-500/50 bg-white dark:bg-[#2c363b] text-rose-600 dark:text-rose-300 hover:bg-rose-600 hover:text-white hover:border-rose-600 transition-all cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5 stroke-[3]" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <button
                type="button"
                onClick={() => onNavigate('lectureplan')}
                className="flex items-center justify-between gap-2 pt-2 border-t border-brand/20 dark:border-[#55666d] text-[11px] sm:text-xs font-medium text-brand-dark/75 dark:text-[#a3f7bf] hover:text-brand-dark dark:hover:text-white cursor-pointer w-full"
              >
                <span className="truncate">Faculty Requests</span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0 transition-transform group-hover:translate-x-0.5" />
              </button>
            </>
          );
        }

        // -----------------------------------------------------------------
        // 4. LECTURE NOTES (BY SUBJECT)
        // -----------------------------------------------------------------
        const latestNote = filteredNotes[0];

        return renderCardWrapper(
          blockId,
          <>
            <div className="flex items-center justify-between gap-2 min-w-0">
              <span className="text-sm sm:text-base font-bold text-brand-dark/90 dark:text-[#a3f7bf] tracking-tight leading-tight truncate">
                Lecture Notes
              </span>
              <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-emerald-500/10 text-emerald-600 dark:bg-emerald-900/40 dark:text-emerald-300 border border-emerald-500/20 flex items-center justify-center shrink-0">
                <FileText className="w-4 h-4" />
              </div>
            </div>

            <div className="my-2 space-y-1.5 min-w-0" onClick={(e) => e.stopPropagation()}>
              <select
                aria-label="Choose subject"
                value={selectedSubjectKey}
                onChange={(e) => setSelectedSubjectKey(e.target.value)}
                className="w-full min-w-0 px-2 py-1 text-[11px] font-bold rounded-lg bg-slate-100 dark:bg-[#354146] border border-slate-300 dark:border-[#55666d] text-slate-900 dark:text-white cursor-pointer truncate"
              >
                <option value="all">All Subjects</option>
                {subjectOptions.map((sub) => (
                  <option key={sub.key} value={sub.key}>
                    {sub.label}
                  </option>
                ))}
              </select>

              <div className="flex items-center justify-between gap-2 min-w-0">
                <span className="text-2xl sm:text-3xl font-black text-slate-950 dark:text-white tabular-nums leading-none shrink-0">
                  <AnimatedCounter value={filteredNotes.length} />
                </span>
                {latestNote ? (
                  <div className="flex items-center gap-1.5 min-w-0 flex-1 justify-end">
                    <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200 truncate">
                      {latestNote.title}
                    </span>
                    {latestNote.fileDataUrl && (
                      <a
                        href={latestNote.fileDataUrl}
                        download={latestNote.fileName || `${latestNote.title}.pdf`}
                        className="p-1 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600 hover:text-white transition-colors shrink-0"
                        title={`Download ${latestNote.title}`}
                      >
                        <Download className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                ) : (
                  <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-300 truncate">
                    No notes
                  </span>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('documents')}
              className="flex items-center justify-between gap-2 pt-2 border-t border-brand/20 dark:border-[#55666d] text-[11px] sm:text-xs font-medium text-brand-dark/75 dark:text-[#a3f7bf] hover:text-brand-dark dark:hover:text-white cursor-pointer w-full"
            >
              <span className="truncate">Open Notes</span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0 transition-transform group-hover:translate-x-0.5" />
            </button>
          </>
        );
      })}
    </div>
  );
};

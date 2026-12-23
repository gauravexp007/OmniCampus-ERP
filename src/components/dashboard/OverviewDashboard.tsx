import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  GraduationCap,
  Users,
  DollarSign,
  CalendarCheck2,
  Award,
  BookOpen,
  CalendarDays,
  FileSpreadsheet,
  ArrowRight,
  Clock,
  HelpCircle,
  HardDrive,
  Sliders,
  Settings,
  RotateCcw,
  Sparkles,
  ChevronRight,
  GripVertical,
  X,
  ArrowUpDown,
  ArrowLeftRight,
  Check,
  MoreVertical,
  LayoutGrid,
  MapPin,
  ClipboardList,
  QrCode,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { ERPModuleId } from '../../types';
import { ModularQuickAccess } from './ModularQuickAccess';
import { FacultyDashboardBlocks } from './FacultyDashboardBlocks';
import { AnimatedCounter } from '../common/DribbbleAnimations';
import { RightSideModal } from '../common/RightSideModal';
import {
  computeStudentAttendanceStats,
  computeStudentCgpa,
} from '../../utils/studentStats';

const DashboardAnalyticsSection = React.lazy(() =>
  import('./DashboardAnalyticsSection').then((m) => ({
    default: m.DashboardAnalyticsSection,
  }))
);
const AdmissionQRFormPanel = React.lazy(() =>
  import('../modules/AdmissionQRFormPanel').then((m) => ({
    default: m.AdmissionQRFormPanel,
  }))
);
import {
  useDashboardLayout,
  DashboardPresetId,
} from '../../context/DashboardLayoutContext';
import { cn } from '../../lib/utils';
import {
  PASTEL_PALETTES,
  parseSingleTimeString,
  parseTimeToMinutes,
  formatMinutesToTime,
  formatSlotCourseSemester,
} from '../timetable/TimetableTypes';
import { normalizeToTenScale } from '../../utils/cgpaScale';

interface OverviewDashboardProps {
  onNavigate: (module: ERPModuleId) => void;
  onOpenAiCopilot: () => void;
  revealDashboard?: boolean;
}

interface PrimaryStatBlock {
  id: string;
  title: string;
  value: number;
  prefix?: string;
  suffix?: string;
  decimals?: number;
  customMetric?: React.ReactNode;
  tag: string;
  icon: React.ComponentType<{ className?: string }>;
  iconColor: string;
  onClick: () => void;
}

export const OverviewDashboard: React.FC<OverviewDashboardProps> = ({
  onNavigate,
  onOpenAiCopilot,
  revealDashboard = true,
}) => {
  const {
    students,
    faculty,
    courses,
    attendanceRecords,
    facultyAttendanceRecords,
    studentAttendanceRecords,
    qrAttendanceRecords,
    timetableSlots,
    exams,
    results,
    transactions,
    admissions,
    lecturePlans,
    role,
    currentUser,
  } = useERP();

  // Compute today's live Present & Absent faculty counts for Admin dashboard card
  const todayFacultyStats = React.useMemo(() => {
    const todayIso = new Date().toISOString().split('T')[0];
    const todayRecords = facultyAttendanceRecords.filter((rec) => rec.date === todayIso);
    const matchedIds = new Set<string>();
    let present = 0;
    let absent = 0;

    faculty.forEach((f) => {
      const cleanName = (f.name || '').trim().toLowerCase();
      const cleanEmp = (f.employeeId || '').trim().toLowerCase();
      const rec = todayRecords.find(
        (r) =>
          r.facultyId === f.id ||
          (cleanEmp && (r.employeeId || '').trim().toLowerCase() === cleanEmp) ||
          (cleanName && (r.facultyName || '').trim().toLowerCase() === cleanName)
      );
      if (rec) matchedIds.add(rec.id);
      const isPresent =
        rec !== undefined &&
        (rec.status === 'Present' || rec.status === 'In Lecture' || rec.status === 'Late');
      if (isPresent) present += 1;
      else absent += 1;
    });

    todayRecords.forEach((rec) => {
      if (matchedIds.has(rec.id)) return;
      const isPresent =
        rec.status === 'Present' || rec.status === 'In Lecture' || rec.status === 'Late';
      if (isPresent) present += 1;
      else absent += 1;
    });

    return { present, absent, total: present + absent };
  }, [faculty, facultyAttendanceRecords]);

  const missedLectureCount = React.useMemo(
    () => lecturePlans.filter((l) => l.status === 'missed').length,
    [lecturePlans]
  );

  // Director oversight summary: how many faculty applied student attendance today vs pending
  const directorOversightStats = React.useMemo(() => {
    const todayIso = new Date().toISOString().split('T')[0];
    const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const todayDayName = dayNames[new Date(`${todayIso}T00:00:00`).getDay()];

    let appliedCount = 0;
    let notAppliedCount = 0;
    let noClassCount = 0;

    faculty.forEach((member) => {
      const cleanName = (member.name || '').trim().toLowerCase();
      const cleanEmail = (member.email || '').trim().toLowerCase();
      const cleanEmp = (member.employeeId || '').trim().toLowerCase();
      const cleanId = (member.id || '').trim().toLowerCase();

      const memberSlots = timetableSlots.filter((slot) => {
        const slotFacId = (slot.facultyId || '').trim().toLowerCase();
        const slotEmail = (slot.facultyEmail || '').trim().toLowerCase();
        const slotInstructor = (slot.instructor || '').trim().toLowerCase();
        return (
          (cleanEmp && slotFacId === cleanEmp) ||
          slotFacId === cleanId ||
          (cleanEmail && slotEmail === cleanEmail) ||
          (cleanName && slotInstructor === cleanName)
        );
      });
      const todaySlots = memberSlots.filter((s) => s.day === todayDayName);
      const assignedCodes = new Set(
        [...(member.coursesAssigned || []), ...memberSlots.map((s) => s.courseCode)]
          .map((c) => (c || '').trim().toLowerCase())
          .filter(Boolean)
      );

      const hasMarkedToday = studentAttendanceRecords.some((rec) => {
        if (rec.date !== todayIso) return false;
        if (rec.markedBy !== 'Faculty' && rec.markedBy !== 'Director') return false;
        const markedByName = (rec.markedByName || '').trim().toLowerCase();
        const markedById = (rec.markedById || '').trim().toLowerCase();
        const courseCode = (rec.courseCode || '').trim().toLowerCase();
        return (
          (cleanName && markedByName === cleanName) ||
          (cleanEmail && markedByName === cleanEmail) ||
          (cleanId && markedById === cleanId) ||
          (cleanEmp && markedById === cleanEmp) ||
          (!markedByName && !markedById && assignedCodes.has(courseCode))
        );
      });

      if (hasMarkedToday) appliedCount += 1;
      else if (todaySlots.length > 0) notAppliedCount += 1;
      else noClassCount += 1;
    });

    return {
      totalFaculty: faculty.length,
      appliedCount,
      notAppliedCount,
      noClassCount,
    };
  }, [faculty, timetableSlots, studentAttendanceRecords]);

  const {
    isEditMode,
    toggleEditMode,
    resetDashboardBlocks,
    applyDashboardPreset,
    applyPreset,
  } = useDashboardLayout();
  const [isAdmissionQrOpen, setIsAdmissionQrOpen] = useState(false);

  const totalFeeRevenue = transactions
    .filter((t) => t.status === 'Paid')
    .reduce((sum, t) => sum + t.amount, 0);

  // Student-specific dynamic metrics (start at 0 and update live with attendance & marks)
  const loggedInStudentIdentity = React.useMemo(() => {
    const cleanEmail = (currentUser?.email || '').trim().toLowerCase();
    const cleanId = (currentUser?.idNumber || '').trim().toLowerCase();
    const matched = students.find(
      (s) =>
        (cleanEmail && (s.email || '').trim().toLowerCase() === cleanEmail) ||
        (cleanId && (s.enrollmentNo || '').trim().toLowerCase() === cleanId) ||
        s.id === currentUser?.id
    );
    return (
      matched || {
        id: currentUser?.id,
        enrollmentNo: currentUser?.idNumber,
        email: currentUser?.email,
        name: currentUser?.name,
        cgpa: 0,
        attendancePct: 0,
      }
    );
  }, [students, currentUser]);

  const studentAttStats = React.useMemo(
    () =>
      computeStudentAttendanceStats(
        loggedInStudentIdentity,
        studentAttendanceRecords,
        qrAttendanceRecords
      ),
    [loggedInStudentIdentity, studentAttendanceRecords, qrAttendanceRecords]
  );

  const studentDynamicCgpa = React.useMemo(
    () => computeStudentCgpa(loggedInStudentIdentity, results),
    [loggedInStudentIdentity, results]
  );

  const avgAttendance = studentAttStats.pct;

  // Compute the First Four Blocks (Two Up, Two Down) for each role
  const rawStatBlocks: PrimaryStatBlock[] = React.useMemo(() => {
    if (role === 'Student') {
      return [
        {
          id: 'courses',
          title: 'Registered Courses',
          value: courses.length || 6,
          tag: 'Enrolled Subjects',
          icon: BookOpen,
          iconColor: 'bg-blue-500/10 text-blue-600 dark:bg-blue-900/40 dark:text-blue-400 border border-blue-500/20',
          onClick: () => onNavigate('academics'),
        },
        {
          id: 'attendance',
          title: 'Overall Attendance',
          value: avgAttendance,
          suffix: '%',
          decimals: avgAttendance % 1 === 0 ? 0 : 1,
          tag:
            studentAttStats.total > 0
              ? `${studentAttStats.present}P · ${studentAttStats.absent}A (${studentAttStats.total} Lectures)`
              : '0 Lectures Logged',
          icon: CalendarCheck2,
          iconColor: 'bg-emerald-500/10 text-emerald-600 dark:bg-emerald-900/40 dark:text-emerald-400 border border-emerald-500/20',
          onClick: () => onNavigate('attendance'),
        },
        {
          id: 'timetable',
          title: 'Weekly Classes',
          value: timetableSlots.length || 18,
          tag: 'Scheduled Periods',
          icon: CalendarDays,
          iconColor: 'bg-amber-500/10 text-amber-600 dark:bg-amber-900/40 dark:text-amber-400 border border-amber-500/20',
          onClick: () => onNavigate('timetable'),
        },
        {
          id: 'results',
          title: 'Cumulative CGPA',
          value: studentDynamicCgpa,
          suffix: ' / 10',
          decimals: studentDynamicCgpa > 0 ? 2 : 0,
          tag:
            studentDynamicCgpa > 0
              ? 'Updated from Marks & Results'
              : '0 Semesters Evaluated',
          icon: Award,
          iconColor: 'bg-purple-500/10 text-purple-600 dark:bg-purple-900/40 dark:text-purple-400 border border-purple-500/20',
          onClick: () => onNavigate('results'),
        },
      ];
    }

    if (role === 'Faculty' || role === 'Director') {
      return [
        {
          id: 'todays_lectures',
          title: "Today's Lectures",
          value: lecturePlans.length,
          tag: 'Scheduled Today',
          icon: CalendarDays,
          iconColor: 'bg-blue-500/10 text-blue-600 dark:bg-blue-900/40 dark:text-blue-400 border border-blue-500/20',
          onClick: () => onNavigate('timetable'),
        },
        {
          id: 'todays_student_attendance',
          title: "Today's Student Present & Absent",
          value: attendanceRecords.length,
          tag: 'By Semester',
          icon: Users,
          iconColor: 'bg-indigo-500/10 text-indigo-600 dark:bg-indigo-900/40 dark:text-indigo-400 border border-indigo-500/20',
          onClick: () => onNavigate('attendance'),
        },
        {
          id: 'faculty_lecture_requests',
          title: 'Lecture Requests',
          value: lecturePlans.filter((l) => l.substituteStatus === 'requested').length,
          tag: 'Accept (✓) / Decline (✕)',
          icon: ClipboardList,
          iconColor: 'bg-amber-500/10 text-amber-600 dark:bg-amber-900/40 dark:text-amber-400 border border-amber-500/20',
          onClick: () => onNavigate('lectureplan'),
        },
        {
          id: 'lecture_notes',
          title: 'Lecture Notes',
          value: courses.length,
          tag: 'By Subject',
          icon: BookOpen,
          iconColor: 'bg-emerald-500/10 text-emerald-600 dark:bg-emerald-900/40 dark:text-emerald-400 border border-emerald-500/20',
          onClick: () => onNavigate('documents'),
        },
      ];
    }

    // Admin Role
    return [
      {
        id: 'total_students',
        title: 'Total Students',
        value: students.length || 1248,
        tag: 'Active Scholars',
        icon: GraduationCap,
        iconColor: 'bg-rose-500/10 text-rose-600 dark:bg-rose-900/40 dark:text-rose-400 border border-rose-500/20',
        onClick: () => onNavigate('students'),
      },
      {
        id: 'faculty_directory',
        title: "Today's Faculty Attendance",
        value: todayFacultyStats.total,
        customMetric: (
          <div className="flex items-center gap-1.5 sm:gap-3 flex-wrap">
            <div className="inline-flex items-baseline gap-1 sm:gap-1.5">
              <span className="text-base sm:text-3xl font-black text-emerald-600 dark:text-emerald-400 tracking-tight tabular-nums">
                {todayFacultyStats.present}
              </span>
              <span className="text-[10px] sm:text-xs font-bold text-emerald-700 dark:text-emerald-300">
                Present
              </span>
            </div>
            <span className="text-slate-300 dark:text-slate-600 font-bold text-xs sm:text-base">/</span>
            <div className="inline-flex items-baseline gap-1 sm:gap-1.5">
              <span className="text-base sm:text-3xl font-black text-rose-600 dark:text-rose-400 tracking-tight tabular-nums">
                {todayFacultyStats.absent}
              </span>
              <span className="text-[10px] sm:text-xs font-bold text-rose-700 dark:text-rose-300">
                Absent
              </span>
            </div>
          </div>
        ),
        tag: `Faculty Attendance Register (${todayFacultyStats.total} Total)`,
        icon: Users,
        iconColor: 'bg-indigo-500/10 text-indigo-600 dark:bg-indigo-900/40 dark:text-indigo-400 border border-indigo-500/20',
        onClick: () => {
          if (typeof window !== 'undefined') {
            sessionStorage.setItem('omnicampus_admin_attendance_tab', 'faculty');
          }
          onNavigate('attendance');
        },
      },
      {
        id: 'admissions_intake',
        title: 'Admissions Intake',
        value: admissions.length || 342,
        tag: 'Intake Applications',
        icon: Users,
        iconColor: 'bg-amber-500/10 text-amber-600 dark:bg-amber-900/40 dark:text-amber-400 border border-amber-500/20',
        onClick: () => onNavigate('admissions'),
      },
      {
        id: 'tuition_revenue',
        title: 'Tuition Revenue',
        value: totalFeeRevenue || 284500,
        prefix: '$',
        tag: 'Verified Ledger',
        icon: DollarSign,
        iconColor: 'bg-emerald-500/10 text-emerald-600 dark:bg-emerald-900/40 dark:text-emerald-400 border border-emerald-500/20',
        onClick: () => onNavigate('finance'),
      },
    ];
  }, [role, courses, lecturePlans, avgAttendance, studentAttStats, studentDynamicCgpa, attendanceRecords, timetableSlots, results, students, todayFacultyStats, admissions, totalFeeRevenue, onNavigate]);

  // Hold & Drag Layout Customization State for the 4 Blocks
  const storageKey = `omnicampus_statblock_order_${role}`;
  const [blockOrder, setBlockOrder] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length === 4) {
          return parsed.map((id: string) => (id === 'assigned_courses' ? 'lecture_plan' : id));
        }
      }
    } catch {}
    return rawStatBlocks.map((b) => b.id);
  });

  useEffect(() => {
    // Sync order if default IDs changed for current role
    const currentIds = rawStatBlocks.map((b) => b.id);
    setBlockOrder((prev) => {
      const migrated = prev.map((id) => (id === 'assigned_courses' ? 'lecture_plan' : id));
      const isIdentical =
        migrated.length === currentIds.length &&
        migrated.every((id, idx) => id === currentIds[idx]);
      if (isIdentical) return migrated;
      const filtered = migrated.filter((id) => currentIds.includes(id));
      const missing = currentIds.filter((id) => !filtered.includes(id));
      const next = [...filtered, ...missing];
      return next.length === 4 ? next : currentIds;
    });
  }, [role]);

  const [draggedBlockId, setDraggedBlockId] = useState<string | null>(null);
  const [dragOverBlockId, setDragOverBlockId] = useState<string | null>(null);
  const [isCustomizeOpen, setIsCustomizeOpen] = useState(false);
  const [isCustomizationMenuOpen, setIsCustomizationMenuOpen] = useState(false);
  const customizationMenuRef = useRef<HTMLDivElement>(null);
  const dropdownMenuRef = useRef<HTMLDivElement>(null);
  const [dropdownPosition, setDropdownPosition] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
  } | null>(null);

  useEffect(() => {
    if (!isCustomizationMenuOpen || !customizationMenuRef.current) return;

    const updatePosition = () => {
      if (!customizationMenuRef.current) return;
      const rect = customizationMenuRef.current.getBoundingClientRect();
      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;
      const margin = 12;
      const desiredWidth = Math.min(320, viewportWidth - margin * 2);

      // Attempt to align right edge of menu with right edge of 3-dot button
      let left = rect.right - desiredWidth;
      // Clamp horizontally so it NEVER overflows left or right screen edges
      if (left < margin) {
        left = margin;
      }
      if (left + desiredWidth > viewportWidth - margin) {
        left = Math.max(margin, viewportWidth - margin - desiredWidth);
      }

      // Check vertical space: place below button if space allows, otherwise above
      let top = rect.bottom + 8;
      let maxHeight = viewportHeight - top - margin;
      if (maxHeight < 240 && rect.top > 240) {
        maxHeight = Math.min(480, rect.top - margin - 8);
        top = Math.max(margin, rect.top - maxHeight - 8);
      } else {
        maxHeight = Math.min(520, maxHeight);
      }

      setDropdownPosition({
        top,
        left,
        width: desiredWidth,
        maxHeight,
      });
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [isCustomizationMenuOpen]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        customizationMenuRef.current &&
        !customizationMenuRef.current.contains(target) &&
        dropdownMenuRef.current &&
        !dropdownMenuRef.current.contains(target)
      ) {
        setIsCustomizationMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Graphs section customization (Order & Layout)
  const [graphOrder, setGraphOrder] = useState<'attendance-first' | 'marks-first'>(() => {
    try {
      return (localStorage.getItem('omnicampus_graphs_order') as any) || 'attendance-first';
    } catch {
      return 'attendance-first';
    }
  });

  const [graphLayout, setGraphLayout] = useState<'grid' | 'stacked'>(() => {
    try {
      return (localStorage.getItem('omnicampus_graphs_layout') as any) || 'grid';
    } catch {
      return 'grid';
    }
  });

  const handleGraphOrderChange = (order: 'attendance-first' | 'marks-first') => {
    setGraphOrder(order);
    try {
      localStorage.setItem('omnicampus_graphs_order', order);
    } catch {}
  };

  const handleGraphLayoutChange = (layout: 'grid' | 'stacked') => {
    setGraphLayout(layout);
    try {
      localStorage.setItem('omnicampus_graphs_layout', layout);
    } catch {}
  };

  // Handle reorder on drag drop
  const handleDrop = (sourceId: string, targetId: string) => {
    if (!sourceId || !targetId || sourceId === targetId) return;
    setBlockOrder((prev) => {
      const next = [...prev];
      const sourceIdx = next.indexOf(sourceId);
      const targetIdx = next.indexOf(targetId);
      if (sourceIdx !== -1 && targetIdx !== -1) {
        const [moved] = next.splice(sourceIdx, 1);
        next.splice(targetIdx, 0, moved);
        try {
          localStorage.setItem(storageKey, JSON.stringify(next));
        } catch {}
      }
      return next;
    });
  };

  // 1-Click Layout Swaps
  const swapTopBottom = () => {
    setBlockOrder((prev) => {
      if (prev.length < 4) return prev;
      // swap [0, 1, 2, 3] -> [2, 3, 0, 1]
      const next = [prev[2], prev[3], prev[0], prev[1]];
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const swapLeftRight = () => {
    setBlockOrder((prev) => {
      if (prev.length < 4) return prev;
      // swap [0, 1, 2, 3] -> [1, 0, 3, 2]
      const next = [prev[1], prev[0], prev[3], prev[2]];
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const resetBlockOrder = () => {
    const defaultIds = rawStatBlocks.map((b) => b.id);
    setBlockOrder(defaultIds);
    try {
      localStorage.removeItem(storageKey);
    } catch {}
  };

  // Ordered list of stat blocks based on user customization
  const orderedStatBlocks = React.useMemo(() => {
    const map = new Map(rawStatBlocks.map((b) => [b.id, b]));
    const result: PrimaryStatBlock[] = [];
    blockOrder.forEach((id) => {
      const block = map.get(id);
      if (block) result.push(block);
    });
    // Add any missing blocks
    rawStatBlocks.forEach((b) => {
      if (!result.includes(b)) result.push(b);
    });
    return result.slice(0, 4);
  }, [blockOrder, rawStatBlocks]);

  const cardRevealEase: [number, number, number, number] = [0.16, 1, 0.3, 1];
  const cardReveal = (delay: number) => ({
    initial: { opacity: 0, y: 14, scale: 0.985 },
    animate: revealDashboard ? { opacity: 1, y: 0, scale: 1 } : { opacity: 0, y: 14, scale: 0.985 },
    transition: { duration: 0.54, delay: revealDashboard ? delay : 0, ease: cardRevealEase },
  });

  return (
    <div className="space-y-3 sm:space-y-6">
      {/* =====================================================================
          CLEAN EXECUTIVE HEADER (Compact mobile layout + crisp desktop layout)
          ===================================================================== */}
      <motion.div
        {...cardReveal(0.12)}
        className={cn(
          'relative theme-header-banner rounded-2xl sm:rounded-3xl p-3 sm:p-6 shadow-xs flex flex-col xl:flex-row xl:items-center xl:justify-between gap-2.5 sm:gap-4 overflow-visible transition-colors',
          isCustomizationMenuOpen ? 'z-50' : 'z-20'
        )}
      >
        <div className="space-y-0.5 sm:space-y-1 min-w-0 relative z-10">
          <h2 className="text-base sm:text-xl md:text-2xl font-bold text-slate-950 dark:text-white tracking-tight break-words leading-snug">
            Welcome back, {currentUser.name}
          </h2>
          <p className="text-[11px] sm:text-xs text-brand-dark/80 dark:text-[#a3f7bf] font-medium">
            Academic Year 2026–2027 &bull; Semester Term 8
          </p>
        </div>

        {/* Action Controls - Compact mobile chips, standard desktop buttons */}
        <div className="flex flex-wrap items-center xl:justify-end gap-1.5 sm:gap-2 min-w-0 max-w-full relative z-20">
          {role !== 'Faculty' && (
            <button
              type="button"
              id="dashboard-lecture-plan-btn"
              onClick={() => onNavigate('lectureplan')}
              className="theme-btn-soft flex items-center gap-1 sm:gap-1.5 px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-xl text-[11px] sm:text-xs font-extrabold whitespace-nowrap transition-all cursor-pointer"
              title="Open Lecture Plan"
            >
              <ClipboardList className="w-3.5 h-3.5 shrink-0 text-brand dark:text-[#a3f7bf]" />
              <span>Lecture Plan</span>
              {(role === 'Admin' || role === 'Director') && missedLectureCount > 0 && (
                <span className="ml-0.5 px-1.5 py-0.2 rounded-md bg-rose-600 text-white text-[10px] font-extrabold">
                  {missedLectureCount}
                </span>
              )}
            </button>
          )}

          {role === 'Admin' && (
            <button
              type="button"
              id="dashboard-admission-qr-btn"
              onClick={() => setIsAdmissionQrOpen(true)}
              className="theme-btn-soft flex items-center gap-1 sm:gap-1.5 px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-xl text-[11px] sm:text-xs font-extrabold whitespace-nowrap transition-all cursor-pointer"
              title="Student Registration Google Form QR Code"
            >
              <QrCode className="w-3.5 h-3.5 shrink-0 text-brand dark:text-[#a3f7bf]" />
              <span>Registration QR</span>
            </button>
          )}

          <button
            onClick={() => onNavigate('documents')}
            className="theme-btn-soft flex items-center gap-1 sm:gap-1.5 px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-xl text-[11px] sm:text-xs font-bold whitespace-nowrap transition-all cursor-pointer"
            title="Document Vault"
          >
            <HardDrive className="w-3.5 h-3.5 shrink-0 text-brand dark:text-[#a3f7bf]" />
            <span>Vault</span>
          </button>

          <button
            onClick={onOpenAiCopilot}
            className="theme-btn-soft flex items-center gap-1 sm:gap-1.5 px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-xl text-[11px] sm:text-xs font-bold whitespace-nowrap transition-all cursor-pointer"
            title="Campus Operations & Help Desk"
          >
            <HelpCircle className="w-3.5 h-3.5 shrink-0 text-brand dark:text-[#a3f7bf]" />
            <span>Campus Desk</span>
          </button>

          {/* 3 VERTICAL DOTS AT RIGHT CORNER FOR ALL CUSTOMIZATION */}
          <div className="relative shrink-0 z-30" ref={customizationMenuRef}>
            <button
              type="button"
              id="dashboard-customization-3dot-btn"
              onClick={() => setIsCustomizationMenuOpen((prev) => !prev)}
              className={cn(
                'p-2 rounded-xl border transition-all cursor-pointer flex items-center justify-center shadow-xs',
                isCustomizationMenuOpen
                  ? 'bg-brand text-white border-transparent ring-2 ring-brand/30'
                  : 'theme-btn-soft'
              )}
              title="Customization Options (Dashboard, KPI Blocks, Graphs & Presets)"
              aria-label="Customization Menu"
            >
              <MoreVertical className="w-4 h-4 stroke-[2.5]" />
            </button>

            {/* Dropdown Menu for All Customization - Renders FIXED at TOP LAYER clamped inside viewport */}
            <AnimatePresence>
              {isCustomizationMenuOpen && dropdownPosition && (
                <motion.div
                  ref={dropdownMenuRef}
                  initial={{ opacity: 0, scale: 0.95, y: -4 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95, y: -4 }}
                  transition={{ duration: 0.15 }}
                  style={{
                    position: 'fixed',
                    top: dropdownPosition.top,
                    left: dropdownPosition.left,
                    width: dropdownPosition.width,
                    maxHeight: dropdownPosition.maxHeight,
                  }}
                  className="theme-dropdown-panel rounded-2xl shadow-2xl border-2 p-2.5 z-[9999] backdrop-blur-xl ring-2 ring-black/15 overflow-y-auto"
                >
                  <div className="px-3 py-2 border-b border-brand/20 flex items-center justify-between sticky top-0 backdrop-blur-sm -mt-1 pt-1 z-10">
                    <div className="flex items-center gap-1.5">
                      <Sliders className="w-3.5 h-3.5 text-brand" />
                      <span className="text-xs font-bold">Customization Center</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsCustomizationMenuOpen(false)}
                      className="text-slate-400 hover:text-slate-600 dark:hover:text-white p-1 rounded-md transition-colors cursor-pointer"
                      title="Close menu"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="py-1.5 space-y-1">
                    {/* 1. PRIMARY CUSTOMIZE BUTTON */}
                    <button
                      type="button"
                      id="menu-customize-dashboard-btn"
                      onClick={() => {
                        setIsCustomizationMenuOpen(false);
                        setIsCustomizeOpen(true);
                      }}
                      className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl bg-brand hover:bg-brand-hover text-white transition-all cursor-pointer shadow-xs group"
                    >
                      <div className="flex items-center gap-2.5">
                        <Sliders className="w-4 h-4 text-white" />
                        <span className="text-xs font-bold text-white">Customize Dashboard</span>
                      </div>
                      <span className="text-[10px] font-mono uppercase bg-white/20 px-2 py-0.5 rounded font-bold">
                        Open
                      </span>
                    </button>

                    {/* 2. Customize Quick Access */}
                    <button
                      type="button"
                      id="menu-customize-quick-access-btn"
                      onClick={() => {
                        setIsCustomizationMenuOpen(false);
                        const el = document.getElementById('modular-quick-access-container');
                        el?.scrollIntoView({ behavior: 'smooth' });
                        const btn = document.getElementById('quick-access-3dot-btn');
                        btn?.click();
                      }}
                      className="theme-dropdown-item w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-left cursor-pointer group"
                    >
                      <LayoutGrid className="w-4 h-4 text-brand" />
                      <span className="text-xs font-bold">Customize Quick Access</span>
                    </button>

                    {/* 3. Reset All Customizations */}
                    <button
                      type="button"
                      id="menu-reset-customizations-btn"
                      onClick={() => {
                        setIsCustomizationMenuOpen(false);
                        resetDashboardBlocks();
                        resetBlockOrder();
                        applyPreset('default-hybrid');
                      }}
                      className="theme-dropdown-item w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-left cursor-pointer group"
                    >
                      <RotateCcw className="w-4 h-4 text-amber-500" />
                      <span className="text-xs font-bold">Reset All Layouts</span>
                    </button>

                    {/* 4. Full Settings */}
                    <button
                      type="button"
                      id="menu-all-settings-btn"
                      onClick={() => {
                        setIsCustomizationMenuOpen(false);
                        onNavigate('settings');
                      }}
                      className="theme-dropdown-item w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-left cursor-pointer group border-t border-brand/20 pt-2"
                    >
                      <Settings className="w-4 h-4 text-brand" />
                      <span className="text-xs font-bold">All System Customizations</span>
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </motion.div>

      {/* =====================================================================
          QUICK SETTINGS MODAL / POPUP
          Allows 1-click hold & drag reordering, swapping, presets, and tile formats
          ===================================================================== */}
      {/* =====================================================================
          UNIFIED DASHBOARD CUSTOMIZATION MODAL
          One single place for KPI blocks, Quick Access presets, and Graphs layout
          ===================================================================== */}
      <RightSideModal
        isOpen={isCustomizeOpen}
        onClose={() => setIsCustomizeOpen(false)}
        maxWidthClass="max-w-xl"
        panelClassName="bg-white dark:bg-[#435055] rounded-3xl border border-slate-200 dark:border-[#55666d] shadow-2xl p-5 sm:p-6 space-y-5 text-slate-900 dark:text-white"
      >
              {/* Header */}
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-[#55666d] pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-[#29a19c] text-white flex items-center justify-center shadow-xs">
                    <Sliders className="w-4 h-4" />
                  </div>
                  <h3 className="text-base font-bold tracking-tight">
                    Customization
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setIsCustomizeOpen(false)}
                  className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-[#354146] text-slate-400 hover:text-slate-700 dark:hover:text-[#a3f7bf] transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* SECTION 1: 4 KPI Blocks */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-[#a3f7bf]">
                    KPI Blocks Order
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {orderedStatBlocks.map((block, idx) => (
                    <div
                      key={block.id}
                      className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#354146] border border-slate-200 dark:border-[#55666d] flex items-center justify-between text-xs"
                    >
                      <div className="flex items-center gap-2 truncate">
                        <span className="w-5 h-5 rounded-full bg-slate-200 dark:bg-[#29a19c] text-slate-700 dark:text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <span className="font-bold truncate">{block.title}</span>
                      </div>
                      <GripVertical className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    </div>
                  ))}
                </div>

                {/* 1-Click Swap Buttons */}
                <div className="flex items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={swapLeftRight}
                    className="flex-1 py-1.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#354146] dark:hover:bg-[#4e5c61] text-xs font-bold flex items-center justify-center gap-1.5 border border-slate-200 dark:border-[#55666d] transition-all cursor-pointer text-slate-800 dark:text-white"
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5 text-[#29a19c] dark:text-white" />
                    <span>Swap Left ⇄ Right</span>
                  </button>

                  <button
                    type="button"
                    onClick={swapTopBottom}
                    className="flex-1 py-1.5 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#354146] dark:hover:bg-[#4e5c61] text-xs font-bold flex items-center justify-center gap-1.5 border border-slate-200 dark:border-[#55666d] transition-all cursor-pointer text-slate-800 dark:text-white"
                  >
                    <ArrowUpDown className="w-3.5 h-3.5 text-[#29a19c] dark:text-white" />
                    <span>Swap Top ⇄ Bottom</span>
                  </button>

                  <button
                    type="button"
                    onClick={resetBlockOrder}
                    className="py-1.5 px-3 rounded-xl hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600 dark:text-rose-400 text-xs font-bold flex items-center justify-center gap-1 border border-rose-200 dark:border-rose-900 transition-all cursor-pointer"
                    title="Reset order"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset</span>
                  </button>
                </div>
              </div>

              {/* SECTION 2: Quick Access Layout Presets */}
              <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-[#55666d]">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-[#a3f7bf]">
                    Quick Access Presets
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => applyPreset('default-hybrid')}
                    className="p-2.5 rounded-xl text-left bg-slate-50 dark:bg-[#354146] hover:bg-slate-100 dark:hover:bg-[#4e5c61] border border-slate-200 dark:border-[#55666d] hover:border-[#29a19c] dark:hover:border-[#29a19c] transition-all cursor-pointer"
                  >
                    <p className="text-xs font-bold text-slate-900 dark:text-white">Hybrid</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset('all-squares')}
                    className="p-2.5 rounded-xl text-left bg-slate-50 dark:bg-[#354146] hover:bg-slate-100 dark:hover:bg-[#4e5c61] border border-slate-200 dark:border-[#55666d] hover:border-[#29a19c] dark:hover:border-[#29a19c] transition-all cursor-pointer"
                  >
                    <p className="text-xs font-bold text-slate-900 dark:text-white">All Squares</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset('all-bars')}
                    className="p-2.5 rounded-xl text-left bg-slate-50 dark:bg-[#354146] hover:bg-slate-100 dark:hover:bg-[#4e5c61] border border-slate-200 dark:border-[#55666d] hover:border-[#29a19c] dark:hover:border-[#29a19c] transition-all cursor-pointer"
                  >
                    <p className="text-xs font-bold text-slate-900 dark:text-white">All Bars</p>
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset('compact-circles')}
                    className="p-2.5 rounded-xl text-left bg-slate-50 dark:bg-[#354146] hover:bg-slate-100 dark:hover:bg-[#4e5c61] border border-slate-200 dark:border-[#55666d] hover:border-[#29a19c] dark:hover:border-[#29a19c] transition-all cursor-pointer"
                  >
                    <p className="text-xs font-bold text-slate-900 dark:text-white">Circles</p>
                  </button>
                </div>
              </div>

              {/* SECTION 3: Analytics Layout */}
              <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-[#55666d]">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-[#a3f7bf]">
                    Analytics Layout
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleGraphOrderChange('attendance-first')}
                    className={cn(
                      'p-2.5 rounded-xl text-left transition-all cursor-pointer border',
                      graphOrder === 'attendance-first'
                        ? 'bg-emerald-50/40 dark:bg-[#29a19c]/25 border-emerald-500/80 dark:border-[#29a19c] ring-2 ring-[#29a19c]/30'
                        : 'bg-slate-50 dark:bg-[#354146] border-slate-200 dark:border-[#55666d] hover:bg-slate-100 dark:hover:bg-[#4e5c61]'
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-900 dark:text-white">
                        Attendance First
                      </span>
                      {graphOrder === 'attendance-first' && (
                        <Check className="w-3.5 h-3.5 text-emerald-500 dark:text-[#a3f7bf]" />
                      )}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleGraphOrderChange('marks-first')}
                    className={cn(
                      'p-2.5 rounded-xl text-left transition-all cursor-pointer border',
                      graphOrder === 'marks-first'
                        ? 'bg-purple-50/40 dark:bg-[#29a19c]/25 border-purple-500/80 dark:border-[#29a19c] ring-2 ring-[#29a19c]/30'
                        : 'bg-slate-50 dark:bg-[#354146] border-slate-200 dark:border-[#55666d] hover:bg-slate-100 dark:hover:bg-[#4e5c61]'
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-900 dark:text-white">
                        Marks First
                      </span>
                      {graphOrder === 'marks-first' && (
                        <Check className="w-3.5 h-3.5 text-purple-500 dark:text-[#a3f7bf]" />
                      )}
                    </div>
                  </button>
                </div>

                {/* Toggle Stacked vs 2-Column Grid */}
                <div className="flex items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => handleGraphLayoutChange('grid')}
                    className={cn(
                      'flex-1 py-1.5 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer flex items-center justify-center gap-1.5',
                      graphLayout === 'grid'
                        ? 'bg-[#29a19c] text-white border-[#29a19c]'
                        : 'bg-slate-100 dark:bg-[#354146] text-slate-800 dark:text-white border-slate-200 dark:border-[#55666d] hover:bg-slate-200 dark:hover:bg-[#4e5c61]'
                    )}
                  >
                    Side-by-Side
                  </button>
                  <button
                    type="button"
                    onClick={() => handleGraphLayoutChange('stacked')}
                    className={cn(
                      'flex-1 py-1.5 px-3 rounded-xl text-xs font-bold border transition-all cursor-pointer flex items-center justify-center gap-1.5',
                      graphLayout === 'stacked'
                        ? 'bg-[#29a19c] text-white border-[#29a19c]'
                        : 'bg-slate-100 dark:bg-[#354146] text-slate-800 dark:text-white border-slate-200 dark:border-[#55666d] hover:bg-slate-200 dark:hover:bg-[#4e5c61]'
                    )}
                  >
                    Stacked
                  </button>
                </div>
              </div>

              {/* Footer */}
              <div className="pt-2 flex items-center justify-between border-t border-slate-200 dark:border-[#55666d]">
                <button
                  type="button"
                  onClick={() => {
                    resetDashboardBlocks();
                    resetBlockOrder();
                    handleGraphOrderChange('attendance-first');
                    handleGraphLayoutChange('grid');
                    applyPreset('default-hybrid');
                  }}
                  className="text-xs font-bold text-rose-500 hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset All</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsCustomizeOpen(false)}
                  className="px-4 py-2 rounded-xl bg-[#29a19c] hover:bg-[#248f8a] text-white text-xs font-bold shadow-xs hover:opacity-95 transition-opacity cursor-pointer"
                >
                  Save & Close
                </button>
              </div>
      </RightSideModal>

      {/* =====================================================================
          INTERACTIVE CUSTOMIZATION BAR (When Edit Mode is active)
          ===================================================================== */}
      <AnimatePresence>
        {isEditMode && (
          <motion.div
            initial={{ opacity: 0, height: 0, y: -8 }}
            animate={{ opacity: 1, height: 'auto', y: 0 }}
            exit={{ opacity: 0, height: 0, y: -8 }}
            transition={{ duration: 0.22 }}
            className="overflow-hidden"
          >
            <div className="p-4 sm:p-5 bg-gradient-to-r from-brand/5 via-white to-slate-50 dark:from-[#27323a] dark:via-[#435055] dark:to-[#354146] rounded-3xl border-2 border-brand/50 shadow-md space-y-3.5">
              <div className="flex items-center justify-between flex-wrap gap-2 pb-2.5 border-b border-slate-200/80 dark:border-[#55666d]">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-xl bg-[#29a19c] text-white flex items-center justify-center shadow-xs">
                    <Sliders className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <h4 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                      Layout Customizer
                    </h4>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigate('settings')}
                    className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-[#354146] dark:hover:bg-[#4e5c61] text-slate-800 dark:text-white text-xs font-bold flex items-center gap-1 border border-slate-300/70 dark:border-[#55666d] cursor-pointer"
                  >
                    <Settings className="w-3 h-3" />
                    <span>Open Settings</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      resetDashboardBlocks();
                      resetBlockOrder();
                    }}
                    className="px-3 py-1.5 rounded-xl text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 border border-rose-200 dark:border-rose-900 flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reset</span>
                  </button>
                  <button
                    type="button"
                    onClick={toggleEditMode}
                    className="px-3.5 py-1.5 rounded-xl bg-[#29a19c] hover:bg-[#248f8a] text-white text-xs font-bold shadow-xs cursor-pointer"
                  >
                    Save & Close
                  </button>
                </div>
              </div>

              {/* Quick Format Presets */}
              <div className="flex items-center justify-between flex-wrap gap-2 text-xs">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-[#a3f7bf]">
                    Block Reorder:
                  </span>
                  <button
                    type="button"
                    onClick={swapLeftRight}
                    className="px-2.5 py-1 rounded-lg text-xs font-bold bg-white dark:bg-[#1a202c] hover:bg-slate-100 dark:hover:bg-[#252c38] text-slate-900 dark:text-white border border-slate-300 dark:border-slate-600 transition-all cursor-pointer shadow-2xs"
                  >
                    Swap Left ⇄ Right
                  </button>
                  <button
                    type="button"
                    onClick={swapTopBottom}
                    className="px-2.5 py-1 rounded-lg text-xs font-bold bg-white dark:bg-[#1a202c] hover:bg-slate-100 dark:hover:bg-[#252c38] text-slate-900 dark:text-white border border-slate-300 dark:border-slate-600 transition-all cursor-pointer shadow-2xs"
                  >
                    Swap Top ⇄ Bottom
                  </button>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-700 dark:text-white">
                    Quick Access Tiles:
                  </span>
                  <button
                    type="button"
                    onClick={() => applyPreset('default-hybrid')}
                    className="px-2.5 py-1 rounded-lg text-xs font-bold bg-white dark:bg-[#1a202c] hover:bg-slate-100 dark:hover:bg-[#252c38] text-slate-900 dark:text-white border border-slate-300 dark:border-slate-600 shadow-2xs cursor-pointer"
                  >
                    Hybrid
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset('all-bars')}
                    className="px-2.5 py-1 rounded-lg text-xs font-bold bg-white dark:bg-[#1a202c] hover:bg-slate-100 dark:hover:bg-[#252c38] text-slate-900 dark:text-white border border-slate-300 dark:border-slate-600 shadow-2xs cursor-pointer"
                  >
                    All Bars
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset('all-squares')}
                    className="px-2.5 py-1 rounded-lg text-xs font-bold bg-white dark:bg-[#1a202c] hover:bg-slate-100 dark:hover:bg-[#252c38] text-slate-900 dark:text-white border border-slate-300 dark:border-slate-600 shadow-2xs cursor-pointer"
                  >
                    All Squares
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset('compact-circles')}
                    className="px-2.5 py-1 rounded-lg text-xs font-bold bg-white dark:bg-[#1a202c] hover:bg-slate-100 dark:hover:bg-[#252c38] text-slate-900 dark:text-white border border-slate-300 dark:border-slate-600 shadow-2xs cursor-pointer"
                  >
                    Circles
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* DIRECTOR FACULTY OVERSIGHT & ATTENDANCE COMPLIANCE STRIP */}
      {role === 'Director' && (
        <motion.div {...cardReveal(0.16)} className="bg-white dark:bg-[#252b35] rounded-3xl p-4 sm:p-5 border border-slate-200 dark:border-[#373e4b] shadow-xs space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-2xl bg-brand-light dark:bg-brand/20 text-brand border border-brand/25 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-slate-950 dark:text-white tracking-tight">
                  Director Oversight &amp; Faculty Activity Monitor
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Live check on whether faculty members have applied today&apos;s student attendance, plus one-click access to their timetables and lecture plans.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (typeof window !== 'undefined') {
                    sessionStorage.setItem('omnicampus_director_attendance_tab', 'monitor');
                  }
                  onNavigate('attendance');
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand hover:bg-brand-hover text-white text-xs font-bold transition-colors cursor-pointer shadow-xs"
              >
                <CalendarCheck2 className="w-3.5 h-3.5" />
                <span>Attendance Monitor</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('faculty')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-[#3f4959] bg-slate-50 dark:bg-[#1b212a] hover:border-brand hover:text-brand text-slate-700 dark:text-slate-200 text-xs font-bold transition-colors cursor-pointer"
              >
                <Users className="w-3.5 h-3.5 text-brand" />
                <span>Faculty Directory</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (typeof window !== 'undefined') {
                    sessionStorage.setItem('omnicampus_director_inspect_timetable', 'ALL');
                  }
                  onNavigate('timetable');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-[#3f4959] bg-slate-50 dark:bg-[#1b212a] hover:border-brand hover:text-brand text-slate-700 dark:text-slate-200 text-xs font-bold transition-colors cursor-pointer"
              >
                <CalendarDays className="w-3.5 h-3.5 text-brand" />
                <span>Faculty Timetables</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (typeof window !== 'undefined') {
                    sessionStorage.setItem('omnicampus_director_inspect_lectureplan', '{}');
                  }
                  onNavigate('lectureplan');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-[#3f4959] bg-slate-50 dark:bg-[#1b212a] hover:border-brand hover:text-brand text-slate-700 dark:text-slate-200 text-xs font-bold transition-colors cursor-pointer"
              >
                <ClipboardList className="w-3.5 h-3.5 text-brand" />
                <span>Faculty Lecture Plans</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80 dark:divide-[#373e4b] border-t border-slate-100 dark:border-[#373e4b] pt-3 gap-y-2">
            <div className="pr-4">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Total Faculty
              </span>
              <p className="text-xl font-black text-slate-950 dark:text-white tabular-nums mt-0.5">
                {directorOversightStats.totalFaculty}
              </p>
            </div>
            <div className="sm:px-4">
              <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="w-3 h-3" />
                Applied Att. Today
              </span>
              <p className="text-xl font-black text-emerald-700 dark:text-emerald-300 tabular-nums mt-0.5">
                {directorOversightStats.appliedCount}
              </p>
            </div>
            <div className="pr-4 sm:px-4">
              <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400">
                <AlertTriangle className="w-3 h-3" />
                Not Applied Today
              </span>
              <p className="text-xl font-black text-rose-700 dark:text-rose-300 tabular-nums mt-0.5">
                {directorOversightStats.notAppliedCount}
              </p>
            </div>
            <div className="sm:pl-4">
              <span className="text-[11px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                Missed Lectures
              </span>
              <p className="text-xl font-black text-amber-700 dark:text-amber-300 tabular-nums mt-0.5">
                {missedLectureCount}
              </p>
            </div>
          </div>
        </motion.div>
      )}

      {/* =========================================================================
          SECTION 1: TOP ROW
          - Left (7 cols):
            1. First four blocks (2 up, 2 down) reduced to sleek rectangles with
               increased text size for titles (Image 1)
            2. Directly below the blocks: Timetable Section (Image 2), ending till Quick Access
          - Right (5 cols): Quick Access full width right to these
          ========================================================================= */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-5 lg:gap-6 items-stretch">
        {/* LEFT COLUMN: 4 RECTANGLE BLOCKS + TIMETABLE SECTION */}
        <div className="lg:col-span-7 xl:col-span-7 flex flex-col gap-3 sm:gap-4 relative">
          {/* FIRST FOUR BLOCKS (COMPACT 2x2 GRID ON MOBILE & DESKTOP) */}
          {role === 'Faculty' || role === 'Director' ? (
            <motion.div {...cardReveal(0.19)}>
              <FacultyDashboardBlocks
                blockOrder={blockOrder}
                draggedBlockId={draggedBlockId}
                dragOverBlockId={dragOverBlockId}
                onDragStart={(id) => setDraggedBlockId(id)}
                onDragOver={(id) => setDragOverBlockId(id)}
                onDragLeave={() => setDragOverBlockId(null)}
                onDrop={(sourceId, targetId) => handleDrop(sourceId, targetId)}
                onDragEnd={() => {
                  setDraggedBlockId(null);
                  setDragOverBlockId(null);
                }}
                onNavigate={onNavigate}
              />
            </motion.div>
          ) : (
            <motion.div {...cardReveal(0.19)} className="grid grid-cols-2 gap-2 sm:gap-3.5 relative z-10">
              {orderedStatBlocks.map((block, idx) => {
                const Icon = block.icon;
                const isBeingDragged = draggedBlockId === block.id;
                const isDragOver = dragOverBlockId === block.id;

                return (
                  <motion.div
                    layout
                    key={block.id}
                    draggable
                    onDragStart={(e) => {
                      try {
                        e.dataTransfer.setData('text/plain', block.id);
                      } catch {}
                      setDraggedBlockId(block.id);
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (dragOverBlockId !== block.id) {
                        setDragOverBlockId(block.id);
                      }
                    }}
                    onDragLeave={() => {
                      if (dragOverBlockId === block.id) {
                        setDragOverBlockId(null);
                      }
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      if (draggedBlockId) {
                        handleDrop(draggedBlockId, block.id);
                      }
                      setDraggedBlockId(null);
                      setDragOverBlockId(null);
                    }}
                    onDragEnd={() => {
                      setDraggedBlockId(null);
                      setDragOverBlockId(null);
                    }}
                    onClick={block.onClick}
                    whileHover={{ y: -2 }}
                    whileTap={{ scale: 0.98 }}
                    className={cn(
                      'relative overflow-hidden theme-dashboard-block backdrop-blur-xs rounded-xl sm:rounded-2xl p-2.5 sm:p-4.5',
                      'shadow-2xs hover:shadow-md transition-all duration-200 cursor-pointer group flex flex-col justify-between min-h-[88px] sm:min-h-[126px]',
                      isBeingDragged && 'opacity-40 ring-2 ring-brand scale-95',
                      isDragOver && 'ring-2 ring-brand border-brand bg-brand/5 dark:bg-brand/10'
                    )}
                  >
                    {/* Drag Grip Indicator */}
                    <div className="absolute top-1.5 right-1.5 sm:top-2 sm:right-2 z-20 hidden sm:flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                      <span
                        className="p-1 rounded-lg bg-brand-light/90 dark:bg-[#354146] text-brand-dark dark:text-slate-300 hover:text-brand cursor-grab active:cursor-grabbing shadow-xs"
                        title="Hold and drag to change position"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <GripVertical className="w-3.5 h-3.5" />
                      </span>
                    </div>

                    {/* Top Row: Theme-tinted title */}
                    <div className="flex items-start justify-between gap-1.5 sm:gap-2.5 relative z-10 min-w-0">
                      <span className="text-[11px] sm:text-base font-semibold sm:font-medium text-brand-dark/85 dark:text-[#a3f7bf] tracking-tight leading-tight line-clamp-2">
                        {block.title}
                      </span>
                      <div
                        className={cn(
                          'w-7 h-7 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105 shadow-2xs',
                          block.iconColor
                        )}
                      >
                        <Icon className="w-3.5 h-3.5 sm:w-5 sm:h-5" />
                      </div>
                    </div>

                    {/* Middle: Bold Metric */}
                    <div className="my-1 relative z-10 min-w-0">
                      {block.customMetric ? (
                        block.customMetric
                      ) : (
                        <p className="text-lg sm:text-3xl font-black text-slate-950 dark:text-white tracking-tight tabular-nums truncate">
                          <AnimatedCounter
                            value={block.value}
                            prefix={block.prefix}
                            suffix={block.suffix}
                            decimals={block.decimals}
                          />
                        </p>
                      )}
                    </div>

                    {/* Bottom: Divider line + Label */}
                    <div className="flex items-center justify-between gap-1 text-[10px] sm:text-xs text-brand-dark/75 dark:text-[#a3f7bf] pt-1 sm:pt-1.5 border-t border-brand/20 dark:border-[#55666d] relative z-10 min-w-0">
                      <span className="font-medium text-brand-dark/75 dark:text-[#a3f7bf] text-[9.5px] sm:text-xs truncate">
                        {block.tag}
                      </span>
                      <ArrowRight className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0 text-brand/70 dark:text-[#a3f7bf] group-hover:text-brand-dark dark:group-hover:text-white group-hover:translate-x-0.5 transition-all" />
                    </div>
                  </motion.div>
                );
              })}
            </motion.div>
          )}

          {/* TIMETABLE SECTION - Placed directly below the 4 blocks, ends till Quick Access */}
          <motion.div {...cardReveal(0.24)} className="theme-section-card rounded-2xl sm:rounded-3xl p-3 sm:p-5 shadow-xs flex flex-col justify-between space-y-2.5 sm:space-y-3.5 flex-1 relative z-10 overflow-hidden">
            <div className="relative z-10">
              <div className="flex items-center justify-between gap-2 border-b border-brand/15 dark:border-[#55666d] pb-2 sm:pb-3 mb-2.5 sm:mb-3.5">
                <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
                  <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-xl sm:rounded-2xl bg-brand-light dark:bg-[#29a19c]/25 text-brand dark:text-[#a3f7bf] border border-brand/25 flex items-center justify-center shadow-2xs font-bold shrink-0">
                    <CalendarDays className="w-3.5 h-3.5 sm:w-5 sm:h-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-xs sm:text-base font-bold text-slate-950 dark:text-white truncate">
                      Class Schedule & Timetable
                    </h3>
                  </div>
                </div>
                <button
                  onClick={() => onNavigate('timetable')}
                  className="px-2.5 py-1 sm:px-3.5 sm:py-1.5 rounded-full bg-brand hover:bg-brand-hover text-white text-[10.5px] sm:text-xs font-black flex items-center gap-0.5 sm:gap-1 cursor-pointer transition-colors border border-brand/30 shadow-2xs shrink-0"
                >
                  <span className="text-white font-black">Timetable</span>
                  <ChevronRight className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-white" />
                </button>
              </div>

              {(() => {
                const previewSlots =
                  role === 'Faculty'
                    ? timetableSlots.filter((slot) => {
                        const facId = currentUser?.idNumber || currentUser?.employeeId || '';
                        const facName = currentUser?.name?.toLowerCase() || '';
                        if (slot.facultyId && facId && slot.facultyId.toLowerCase() === facId.toLowerCase()) {
                          return true;
                        }
                        if (slot.instructor && facName && slot.instructor.toLowerCase().includes(facName)) {
                          return true;
                        }
                        return false;
                      })
                    : timetableSlots;

                const DAY_INDEX: Record<string, number> = {
                  Sunday: 0,
                  Monday: 1,
                  Tuesday: 2,
                  Wednesday: 3,
                  Thursday: 4,
                  Friday: 5,
                  Saturday: 6,
                };

                const now = new Date();
                const currentDayIndex = now.getDay();
                const currentMinutes = now.getHours() * 60 + now.getMinutes();

                // Sort upcoming lectures strictly according to current day and time
                const sortedUpcomingSlots = [...previewSlots].sort((a, b) => {
                  const dayA = DAY_INDEX[a.day] ?? 1;
                  const dayB = DAY_INDEX[b.day] ?? 1;

                  const startA = a.startTime ? parseSingleTimeString(a.startTime) : parseTimeToMinutes(a.time).start;
                  const startB = b.startTime ? parseSingleTimeString(b.startTime) : parseTimeToMinutes(b.time).start;
                  const endA = a.durationMinutes ? startA + a.durationMinutes : parseTimeToMinutes(a.time).end;
                  const endB = b.durationMinutes ? startB + b.durationMinutes : parseTimeToMinutes(b.time).end;

                  let diffA = (dayA - currentDayIndex + 7) % 7;
                  let diffB = (dayB - currentDayIndex + 7) % 7;

                  // If today and lecture has already ended, advance to next week
                  if (diffA === 0 && endA < currentMinutes) diffA = 7;
                  if (diffB === 0 && endB < currentMinutes) diffB = 7;

                  const totalMinA = diffA * 24 * 60 + startA;
                  const totalMinB = diffB * 24 * 60 + startB;

                  return totalMinA - totalMinB;
                });

                return sortedUpcomingSlots.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {sortedUpcomingSlots.slice(0, 4).map((slot, index) => {
                      const pal =
                        PASTEL_PALETTES[slot.colorTheme || 'pastel-blue'] ||
                        PASTEL_PALETTES['pastel-blue'];

                      const isNextUpcoming = index === 0;
                      const slotDayIndex = DAY_INDEX[slot.day] ?? 1;
                      const isToday = slotDayIndex === currentDayIndex;

                      return (
                        <div
                          key={slot.id}
                          data-timetable-card="true"
                          data-attendance-card="true"
                          onClick={() => onNavigate('timetable')}
                          style={{
                            '--card-dark-color': pal.darkMatchingColor,
                            backgroundColor: pal.previewColor,
                            color: pal.darkMatchingColor,
                            borderColor: `${pal.darkMatchingColor}35`,
                          } as React.CSSProperties}
                          className={`timetable-card p-4 sm:p-4.5 rounded-2xl border text-xs transition-all cursor-pointer hover:shadow-lg hover:scale-[1.01] ${pal.borderLight} ${pal.borderDark} relative flex flex-col justify-between`}
                        >
                          <div>
                            {/* Top row: Course code, type, day & upcoming status badge */}
                            <div className="flex items-center justify-between gap-1.5 mb-2 flex-wrap">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span
                                  className="font-mono font-black text-xs px-2.5 py-0.5 rounded-md"
                                  style={{ backgroundColor: `${pal.darkMatchingColor}22`, color: pal.darkMatchingColor }}
                                >
                                  {slot.courseCode}
                                </span>
                                <span
                                  className="font-black text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-md"
                                  style={{ backgroundColor: `${pal.darkMatchingColor}18`, color: pal.darkMatchingColor }}
                                >
                                  {slot.type}
                                </span>
                                {isNextUpcoming && (
                                  <span
                                    data-force-white="true"
                                    className="force-white-badge inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-white font-black text-[10px] shadow-2xs"
                                    style={{ backgroundColor: pal.darkMatchingColor, color: '#ffffff' }}
                                  >
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-300 animate-ping" />
                                    Next Upcoming
                                  </span>
                                )}
                              </div>

                              <span
                                className="text-[11px] font-black px-2.5 py-0.5 rounded-md shadow-2xs"
                                style={{ backgroundColor: `${pal.darkMatchingColor}20`, color: pal.darkMatchingColor }}
                              >
                                {isToday ? `Today (${slot.day})` : slot.day}
                              </span>
                            </div>

                            {/* Lecture Name (Subject) - Bigger font size */}
                            <h4
                              className="font-black text-lg sm:text-xl tracking-tight leading-snug line-clamp-2 mb-2"
                              style={{ color: pal.darkMatchingColor }}
                            >
                              {slot.courseTitle}
                            </h4>

                            {/* Course & Semester - Prominently Displayed */}
                            <div
                              className="text-base sm:text-[17px] font-black tracking-tight flex items-center gap-2 mb-1.5"
                              style={{ color: pal.darkMatchingColor }}
                            >
                              <GraduationCap className="w-5 h-5 shrink-0" style={{ color: pal.darkMatchingColor }} />
                              <span>{formatSlotCourseSemester(slot)}</span>
                            </div>

                            {/* Instructor */}
                            {slot.instructor && (
                              <div
                                className="text-xs sm:text-sm font-bold flex items-center gap-1.5 mb-2.5 opacity-90"
                                style={{ color: pal.darkMatchingColor }}
                              >
                                <Users className="w-4 h-4 shrink-0" style={{ color: pal.darkMatchingColor }} />
                                <span className="truncate max-w-[180px]">{slot.instructor}</span>
                              </div>
                            )}
                          </div>

                          {/* Detailed Time Details & Room */}
                          <div
                            className="flex items-center justify-between text-xs sm:text-sm pt-2.5 border-t font-bold"
                            style={{ borderColor: `${pal.darkMatchingColor}25`, color: pal.darkMatchingColor }}
                          >
                            <span className="flex items-center gap-1.5" style={{ color: pal.darkMatchingColor }}>
                              <Clock className="w-4 h-4 shrink-0" style={{ color: pal.darkMatchingColor }} />
                              <span>{slot.time}</span>
                              <span className="text-[10px] font-mono opacity-80">({slot.durationMinutes || 90}m)</span>
                            </span>
                            <span
                              className="font-black px-2.5 py-0.5 rounded-md text-xs shadow-2xs"
                              style={{ backgroundColor: `${pal.darkMatchingColor}18`, color: pal.darkMatchingColor }}
                            >
                              {slot.room}
                            </span>
                          </div>
                        </div>
                      );
                  })}
                </div>
              ) : (
                <div className="text-center py-6 text-slate-400 dark:text-[#818181] text-xs font-medium">
                  No timetable sessions registered yet.
                </div>
              );
            })()}
          </div>

            <div className="pt-2.5 border-t border-slate-100 dark:border-[#525252] flex items-center justify-between text-[11px] text-slate-700 dark:text-slate-200 font-bold relative z-10">
              <span>Active Semester Timetable</span>
              <span className="px-2.5 py-0.5 rounded-full bg-[#CBD5E1] dark:bg-[#CBD5E1] text-black font-extrabold border border-slate-400">
                {timetableSlots.length} Total Sessions
              </span>
            </div>
          </motion.div>
        </div>

        {/* QUICK ACCESS: FULL WIDTH RIGHT TO THESE FOUR BLOCKS & TIMETABLE */}
        <motion.div {...cardReveal(0.28)} className="lg:col-span-5 xl:col-span-5 flex flex-col h-full">
          <ModularQuickAccess onNavigate={onNavigate} />
        </motion.div>
      </div>

      {/* =========================================================================
          SECTION 2: ATTENDANCE AND MARKS GRAPHS
          Strictly DOWN/BELOW the top row (blocks, timetable & quick access)
          Can be moved up/down and toggled side-by-side or stacked
          ========================================================================= */}
      <motion.div {...cardReveal(0.34)} className="w-full">
        <React.Suspense
          fallback={
            <div className="w-full grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
              <div className="h-[320px] rounded-3xl bg-white/70 dark:bg-[#435055]/60 border border-slate-200/70 dark:border-[#55666d] animate-pulse" />
              <div className="h-[320px] rounded-3xl bg-white/70 dark:bg-[#435055]/60 border border-slate-200/70 dark:border-[#55666d] animate-pulse" />
            </div>
          }
        >
          <DashboardAnalyticsSection
            onNavigate={onNavigate}
            graphOrder={graphOrder}
            onGraphOrderChange={handleGraphOrderChange}
            graphLayout={graphLayout}
            onGraphLayoutChange={handleGraphLayoutChange}
          />
        </React.Suspense>
      </motion.div>

      {/* =========================================================================
          SECTION 3: UPCOMING EXAMINATIONS
          Spacious vertical stack with responsive up-down details & larger fonts
          ========================================================================= */}
      <motion.div {...cardReveal(0.4)} className="w-full">
        <div className="bg-white dark:bg-[#435055] rounded-3xl border border-slate-200/90 dark:border-[#55666d] p-5 sm:p-7 shadow-xs flex flex-col justify-between space-y-5">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-[#55666d] pb-4 mb-2">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-brand-light text-brand flex items-center justify-center shrink-0">
                  <FileSpreadsheet className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-lg sm:text-xl font-extrabold text-slate-950 dark:text-white tracking-tight">
                    Upcoming Examinations
                  </h3>
                  <p className="text-xs sm:text-sm font-medium text-slate-500 dark:text-slate-300 mt-0.5">
                    Scheduled assessments, timings &amp; venues
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('exams')}
                className="px-4 py-2 rounded-xl bg-brand hover:bg-brand-hover text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors shadow-2xs shrink-0 whitespace-nowrap"
              >
                <span>All Exams</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {exams.length > 0 ? (
              <div className="flex flex-col divide-y divide-slate-100 dark:divide-[#55666d]">
                {exams.slice(0, 3).map((exam) => (
                  <button
                    key={exam.id}
                    type="button"
                    onClick={() => onNavigate('exams')}
                    className="w-full text-left py-4 sm:py-5 px-2 sm:px-3 -mx-2 sm:-mx-3 rounded-2xl hover:bg-slate-50/70 dark:hover:bg-[#354146] transition-colors cursor-pointer group flex flex-col md:flex-row md:items-center md:justify-between gap-4"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm sm:text-base">
                        <span className="font-mono font-extrabold text-brand dark:text-[#a3f7bf] tracking-wide">
                          {exam.courseCode}
                        </span>
                        <span className="text-slate-300 dark:text-slate-400 font-bold" aria-hidden="true">
                          &middot;
                        </span>
                        <span className="font-bold text-slate-700 dark:text-slate-200">
                          {exam.examType}
                        </span>
                        {exam.semester && (
                          <>
                            <span className="text-slate-300 dark:text-slate-400 font-bold" aria-hidden="true">
                              &middot;
                            </span>
                            <span className="font-semibold text-slate-600 dark:text-slate-300">
                              Sem {exam.semester}
                            </span>
                          </>
                        )}
                      </div>

                      <h4 className="text-lg sm:text-xl md:text-2xl font-extrabold text-slate-950 dark:text-white tracking-tight leading-snug mt-1.5">
                        {exam.courseTitle}
                      </h4>

                      <div className="mt-3 flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 sm:gap-x-6 sm:gap-y-2">
                        <div className="inline-flex items-center gap-2 text-sm sm:text-base font-bold text-slate-800 dark:text-slate-100 tabular-nums">
                          <CalendarDays className="w-4 h-4 text-brand dark:text-[#a3f7bf] shrink-0" />
                          <span>{exam.date}</span>
                        </div>
                        <div className="inline-flex items-center gap-2 text-sm sm:text-base font-bold text-slate-800 dark:text-slate-100 tabular-nums">
                          <Clock className="w-4 h-4 text-brand dark:text-[#a3f7bf] shrink-0" />
                          <span>{exam.time}</span>
                        </div>
                        <div className="inline-flex items-center gap-2 text-sm sm:text-base font-extrabold text-slate-950 dark:text-white">
                          <MapPin className="w-4 h-4 text-brand dark:text-[#a3f7bf] shrink-0" />
                          <span>{exam.venue}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between md:flex-col md:items-end gap-2 pt-2 md:pt-0 border-t border-slate-100 md:border-t-0 dark:border-[#55666d]/60 shrink-0">
                      <span className="text-xs sm:text-sm font-bold text-slate-600 dark:text-slate-200">
                        Hall Ticket:{' '}
                        <span
                          className={cn(
                            'font-extrabold',
                            exam.hallTicketStatus === 'Released'
                              ? 'text-emerald-600 dark:text-[#a3f7bf]'
                              : 'text-amber-600 dark:text-amber-300'
                          )}
                        >
                          {exam.hallTicketStatus}
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-sm font-bold text-brand dark:text-[#a3f7bf] group-hover:translate-x-0.5 transition-transform">
                        <span>View Details</span>
                        <ArrowRight className="w-4 h-4" />
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <div className="py-10 text-center space-y-2">
                <p className="text-base sm:text-lg font-bold text-slate-700 dark:text-slate-200">
                  No active exam schedules
                </p>
                <p className="text-sm text-slate-500 dark:text-slate-300">
                  Upcoming assessments and hall ticket dates will appear here once scheduled.
                </p>
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-[#55666d] flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm font-semibold text-slate-500 dark:text-[#a3f7bf]">
            <span>Hall Ticket Generation Ready</span>
            <span className="tabular-nums font-bold text-slate-800 dark:text-white">
              {exams.length} Active {exams.length === 1 ? 'Exam' : 'Exams'}
            </span>
          </div>
        </div>
      </motion.div>

      {/* Admin-only Student Registration QR Code Modal */}
      {role === 'Admin' && isAdmissionQrOpen && (
        <RightSideModal
          isOpen={isAdmissionQrOpen}
          onClose={() => setIsAdmissionQrOpen(false)}
          maxWidthClass="max-w-3xl"
        >
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h3 className="text-sm font-bold text-slate-900">
              Student Admission Registration QR
            </h3>
            <button
              type="button"
              onClick={() => setIsAdmissionQrOpen(false)}
              className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <React.Suspense
            fallback={
              <div className="py-12 text-center text-sm font-medium text-slate-500">
                Loading registration panel...
              </div>
            }
          >
            <AdmissionQRFormPanel
              compact
              onOpenAdmissions={() => {
                setIsAdmissionQrOpen(false);
                onNavigate('admissions');
              }}
            />
          </React.Suspense>
        </RightSideModal>
      )}
    </div>
  );
};

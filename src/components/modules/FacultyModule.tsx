import React, { useMemo, useState } from 'react';
import {
  Users,
  Search,
  Plus,
  Mail,
  Phone,
  Building2,
  Trash2,
  X,
  BookOpen,
  Calendar,
  CheckSquare,
  Bell,
  Copy,
  Check,
  MapPin,
  Clock,
  CheckCircle2,
  XCircle,
  ExternalLink,
  Briefcase,
  Award,
  FileText,
  ChevronRight,
  GraduationCap,
} from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { FacultyMember, TimetableSlot } from '../../types';
import { SKETCH_FACULTY } from '../../utils/sketchAvatars';
import { formatSlotCourseSemester } from '../timetable/TimetableTypes';
import { RightSideModal } from '../common/RightSideModal';
import {
  ClipboardList,
  AlertTriangle,
} from 'lucide-react';
import { cn } from '../../lib/utils';

type FacultyDetailTab = 'overview' | 'contacts' | 'timetable' | 'lectureplan' | 'attendance' | 'notices';

const DAY_ORDER: Record<TimetableSlot['day'], number> = {
  Monday: 1,
  Tuesday: 2,
  Wednesday: 3,
  Thursday: 4,
  Friday: 5,
  Saturday: 6,
};

const DESIGNATION_FILTERS = [
  'All',
  'Director',
  'HOD',
  'Coordinator',
  'Professor',
  'Associate Professor',
  'Assistant Professor',
];

const DEPARTMENTS = [
  'All',
  'Computer Science & AI',
  'Computer Science & Engineering',
  'Electronics & Robotics',
  'Mechanical & Aerospace',
  'Biomedical Engineering',
  'School of Management',
];

const DESIGNATION_OPTIONS: FacultyMember['designation'][] = [
  'Director',
  'HOD',
  'Coordinator',
  'Professor',
  'Associate Professor',
  'Assistant Professor',
  'Department Chair',
  'Adjunct Fellow',
];

function matchesDesignationFilter(desig: string, filter: string): boolean {
  if (filter === 'All') return true;
  const d = (desig || '').toLowerCase().trim();
  if (filter === 'Director') return d.includes('director') || d.includes('dean');
  if (filter === 'HOD') {
    return (
      d === 'hod' ||
      d.includes('hod') ||
      d.includes('head of department') ||
      d.includes('chair')
    );
  }
  if (filter === 'Coordinator') return d.includes('coordinator') || d.includes('co-ordinator');
  if (filter === 'Assistant Professor') {
    return (
      d.includes('assistant professor') ||
      d.includes('asst. professor') ||
      d.includes('asst professor')
    );
  }
  if (filter === 'Associate Professor') {
    return (
      d.includes('associate professor') ||
      d.includes('assoc. professor') ||
      d.includes('assoc professor')
    );
  }
  if (filter === 'Professor') {
    return (
      d.includes('professor') &&
      !d.includes('assistant') &&
      !d.includes('asst') &&
      !d.includes('associate') &&
      !d.includes('assoc')
    );
  }
  return d === filter.toLowerCase();
}

export const FacultyModule: React.FC = () => {
  const {
    faculty,
    courses,
    timetableSlots,
    facultyAttendanceRecords,
    studentAttendanceRecords,
    announcements,
    lecturePlans,
    addFaculty,
    deleteFaculty,
    updateFaculty,
    clearFacultyTimetable,
    role,
    setCurrentModule,
  } = useERP();

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDept, setSelectedDept] = useState('All');
  const [selectedDesignation, setSelectedDesignation] = useState('All');
  const [selectedFacultyId, setSelectedFacultyId] = useState<string | null>(null);
  const [activeDetailTab, setActiveDetailTab] = useState<FacultyDetailTab>('overview');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isEditingAssignments, setIsEditingAssignments] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const todayIso = useMemo(() => new Date().toISOString().split('T')[0], []);

  // Always derive selectedFaculty from live faculty list so updates reflect immediately
  const selectedFaculty = useMemo(
    () => faculty.find((f) => f.id === selectedFacultyId) || null,
    [faculty, selectedFacultyId]
  );

  // New faculty form state
  const [newFaculty, setNewFaculty] = useState({
    name: '',
    email: '',
    employeeId: '',
    department: 'Computer Science & AI',
    designation: 'Assistant Professor' as FacultyMember['designation'],
    specialization: '',
    officeRoom: '',
    phone: '',
    coursesAssigned: [] as string[],
  });

  // Dynamic department list combining standard departments with live faculty departments
  const departmentOptions = useMemo(() => {
    const set = new Set<string>(DEPARTMENTS.filter((d) => d !== 'All'));
    faculty.forEach((f) => {
      if (f.department?.trim()) set.add(f.department.trim());
    });
    return ['All', ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [faculty]);

  // Available courses to assign from database or fallback catalog
  const catalogCourses = useMemo(
    () =>
      courses.length > 0
        ? courses
        : [
            { id: 'c1', code: 'CS-301', title: 'Distributed Database Systems', department: 'Computer Science & AI' },
            { id: 'c2', code: 'CS-302', title: 'Neural Networks & Deep Learning', department: 'Computer Science & AI' },
            { id: 'c3', code: 'CS-304', title: 'Operating Systems & Concurrency', department: 'Computer Science & AI' },
            { id: 'c4', code: 'ECE-201', title: 'Digital Signal Processing', department: 'Electronics & Robotics' },
            { id: 'c5', code: 'ROB-301', title: 'Autonomous Robotics & Control', department: 'Electronics & Robotics' },
            { id: 'c6', code: 'BME-210', title: 'Biomedical Signal Analysis', department: 'Biomedical Engineering' },
            { id: 'c7', code: 'BME-305', title: 'Neural Engineering & Implants', department: 'Biomedical Engineering' },
            { id: 'c8', code: 'AERO-401', title: 'Aerodynamics & Flight Dynamics', department: 'Mechanical & Aerospace' },
            { id: 'c9', code: 'MBA-101', title: 'Organizational Strategy', department: 'School of Management' },
          ],
    [courses]
  );

  // Helper: check a faculty member's attendance record for today
  const getTodayAttendanceStatus = (member: FacultyMember) => {
    const cleanName = (member.name || '').trim().toLowerCase();
    const cleanEmp = (member.employeeId || '').trim().toLowerCase();
    const todayRec = facultyAttendanceRecords.find(
      (rec) =>
        rec.date === todayIso &&
        (rec.facultyId === member.id ||
          (cleanEmp && (rec.employeeId || '').trim().toLowerCase() === cleanEmp) ||
          (cleanName && (rec.facultyName || '').trim().toLowerCase() === cleanName))
    );
    const isPresent =
      todayRec !== undefined &&
      (todayRec.status === 'Present' || todayRec.status === 'In Lecture' || todayRec.status === 'Late');

    return {
      isPresent,
      label: isPresent ? 'Present' : 'Absent',
      detail: todayRec
        ? isPresent
          ? todayRec.checkInTime
            ? `Checked in ${todayRec.checkInTime}`
            : todayRec.status
          : todayRec.status === 'On Leave'
          ? 'On Leave'
          : 'Not Checked In'
        : 'Not Marked Today',
      record: todayRec,
    };
  };

  // Helper: check whether a faculty member applied student attendance today
  const getTodayStudentAttendanceApplication = (member: FacultyMember) => {
    const cleanName = (member.name || '').trim().toLowerCase();
    const cleanEmail = (member.email || '').trim().toLowerCase();
    const cleanEmp = (member.employeeId || '').trim().toLowerCase();
    const cleanId = (member.id || '').trim().toLowerCase();

    const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const todayDayName = dayNames[new Date(`${todayIso}T00:00:00`).getDay()];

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
      [
        ...(member.coursesAssigned || []),
        ...memberSlots.map((s) => s.courseCode),
      ]
        .map((c) => (c || '').trim().toLowerCase())
        .filter(Boolean)
    );

    const todayAppliedRecords = studentAttendanceRecords.filter((rec) => {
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

    if (todayAppliedRecords.length > 0) {
      return {
        status: 'applied' as const,
        label: `Att. Applied (${todayAppliedRecords.length})`,
        count: todayAppliedRecords.length,
        todaySlotsCount: todaySlots.length,
      };
    }
    if (todaySlots.length > 0) {
      return {
        status: 'pending' as const,
        label: `Att. Not Applied (${todaySlots.length} class${todaySlots.length > 1 ? 'es' : ''})`,
        count: 0,
        todaySlotsCount: todaySlots.length,
      };
    }
    return {
      status: 'none' as const,
      label: 'No Class Today',
      count: 0,
      todaySlotsCount: 0,
    };
  };

  // Filtered directory list
  const filteredFaculty = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return faculty.filter((f) => {
      const matchesQuery =
        !q ||
        f.name.toLowerCase().includes(q) ||
        (f.specialization || '').toLowerCase().includes(q) ||
        (f.employeeId || '').toLowerCase().includes(q) ||
        (f.designation || '').toLowerCase().includes(q) ||
        (f.department || '').toLowerCase().includes(q) ||
        (f.email || '').toLowerCase().includes(q) ||
        (f.phone || '').toLowerCase().includes(q);
      const matchesDept = selectedDept === 'All' || f.department === selectedDept;
      const matchesDesig = matchesDesignationFilter(f.designation, selectedDesignation);
      return matchesQuery && matchesDept && matchesDesig;
    });
  }, [faculty, searchQuery, selectedDept, selectedDesignation]);

  // Directory-level KPI counts
  const directorySummary = useMemo(() => {
    let presentToday = 0;
    const deptSet = new Set<string>();
    faculty.forEach((f) => {
      if (f.department) deptSet.add(f.department);
      if (getTodayAttendanceStatus(f).isPresent) presentToday += 1;
    });
    return {
      total: faculty.length,
      presentToday,
      absentToday: Math.max(0, faculty.length - presentToday),
      departmentsCount: deptSet.size,
    };
  }, [faculty, facultyAttendanceRecords, todayIso]);

  // Per-faculty live datasets for the opened Faculty Detail Hub
  const selectedFacultyData = useMemo(() => {
    if (!selectedFaculty) {
      return {
        slots: [] as TimetableSlot[],
        attendanceLogs: [] as typeof facultyAttendanceRecords,
        todayStatus: { isPresent: false, label: 'Absent', detail: 'Not Marked Today', record: undefined },
        attendanceStats: { present: 0, absent: 0, total: 0, rate: 0 },
        notices: [] as Array<{ item: (typeof announcements)[number]; scope: 'Direct' | 'Authored' | 'Faculty-Wide' }>,
        plansCount: 0,
        facultyLecturePlans: [] as typeof lecturePlans,
        lecturePlanStats: { total: 0, covered: 0, missed: 0, pending: 0 },
        studentAttToday: { status: 'none' as const, label: 'No Class Today', count: 0, todaySlotsCount: 0 },
        studentAttSessions: [] as Array<{
          key: string;
          date: string;
          courseCode: string;
          courseTitle: string;
          present: number;
          absent: number;
          late: number;
          total: number;
        }>,
      };
    }

    const cleanName = selectedFaculty.name.trim().toLowerCase();
    const cleanEmp = (selectedFaculty.employeeId || '').trim().toLowerCase();
    const cleanEmail = (selectedFaculty.email || '').trim().toLowerCase();

    // 1. Timetable slots belonging to this faculty member
    const slots = timetableSlots
      .filter((slot) => {
        const slotFacId = (slot.facultyId || '').trim().toLowerCase();
        const slotEmail = (slot.facultyEmail || '').trim().toLowerCase();
        const slotInstructor = (slot.instructor || '').trim().toLowerCase();
        return (
          (cleanEmp && slotFacId === cleanEmp) ||
          slotFacId === selectedFaculty.id.toLowerCase() ||
          (cleanEmail && slotEmail === cleanEmail) ||
          (cleanName && slotInstructor === cleanName)
        );
      })
      .sort((a, b) => {
        const dayDiff = (DAY_ORDER[a.day] || 99) - (DAY_ORDER[b.day] || 99);
        if (dayDiff !== 0) return dayDiff;
        return (a.startTime || a.time || '').localeCompare(b.startTime || b.time || '');
      });

    // 2. Attendance logs belonging to this faculty member
    const attendanceLogs = facultyAttendanceRecords
      .filter(
        (rec) =>
          rec.facultyId === selectedFaculty.id ||
          (cleanEmp && (rec.employeeId || '').trim().toLowerCase() === cleanEmp) ||
          (cleanName && (rec.facultyName || '').trim().toLowerCase() === cleanName)
      )
      .sort((a, b) => b.date.localeCompare(a.date));

    const presentCount = attendanceLogs.filter(
      (r) => r.status === 'Present' || r.status === 'In Lecture' || r.status === 'Late'
    ).length;
    const absentCount = attendanceLogs.length - presentCount;
    const rate = attendanceLogs.length > 0 ? Math.round((presentCount / attendanceLogs.length) * 100) : 0;
    const todayStatus = getTodayAttendanceStatus(selectedFaculty);

    // 3. Notices relevant to this faculty member (Direct first, then Authored, then Faculty/Campus-wide)
    const notices: Array<{ item: (typeof announcements)[number]; scope: 'Direct' | 'Authored' | 'Faculty-Wide' }> = [];
    announcements.forEach((ann) => {
      const assignedId = (ann.assignedFacultyId || '').trim().toLowerCase();
      const assignedName = (ann.assignedFacultyName || '').trim().toLowerCase();
      const authorName = (ann.author || '').trim().toLowerCase();

      const isDirect =
        (cleanEmp && assignedId === cleanEmp) ||
        assignedId === selectedFaculty.id.toLowerCase() ||
        (cleanName && assignedName === cleanName);

      const isAuthored = cleanName && authorName === cleanName;
      const isFacultyWide =
        !ann.targetAudience ||
        ann.targetAudience === 'All Faculty' ||
        ann.targetAudience === 'All Campus';

      if (isDirect) {
        notices.push({ item: ann, scope: 'Direct' });
      } else if (isAuthored) {
        notices.push({ item: ann, scope: 'Authored' });
      } else if (isFacultyWide) {
        notices.push({ item: ann, scope: 'Faculty-Wide' });
      }
    });

    const scopeWeight = { Direct: 0, Authored: 1, 'Faculty-Wide': 2 };
    notices.sort((a, b) => {
      const sw = scopeWeight[a.scope] - scopeWeight[b.scope];
      if (sw !== 0) return sw;
      return (b.item.date || '').localeCompare(a.item.date || '');
    });

    // 4. Lecture plans belonging to this faculty member
    const facultyLecturePlans = lecturePlans
      .filter(
        (lp) =>
          (cleanEmail && (lp.facultyEmail || '').trim().toLowerCase() === cleanEmail) ||
          (cleanName && (lp.facultyName || '').trim().toLowerCase() === cleanName) ||
          (lp.facultyUid && lp.facultyUid === selectedFaculty.id)
      )
      .sort((a, b) => (a.date || '').localeCompare(b.date || ''));

    const plansCount = facultyLecturePlans.length;
    const coveredPlans = facultyLecturePlans.filter((lp) => lp.status === 'completed').length;
    const missedPlans = facultyLecturePlans.filter((lp) => lp.status === 'missed').length;
    const pendingPlans = Math.max(0, plansCount - coveredPlans - missedPlans);

    // 5. Student attendance sessions marked by this faculty member
    const studentAttToday = getTodayStudentAttendanceApplication(selectedFaculty);
    const assignedCodes = new Set(
      [
        ...(selectedFaculty.coursesAssigned || []),
        ...slots.map((s) => s.courseCode),
      ]
        .map((c) => (c || '').trim().toLowerCase())
        .filter(Boolean)
    );
    const cleanId = (selectedFaculty.id || '').trim().toLowerCase();
    const facultyMarkedStudentRecs = studentAttendanceRecords.filter((rec) => {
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

    const sessionMap = new Map<
      string,
      {
        key: string;
        date: string;
        courseCode: string;
        courseTitle: string;
        present: number;
        absent: number;
        late: number;
        total: number;
      }
    >();
    facultyMarkedStudentRecs.forEach((rec) => {
      const key = `${rec.date}::${rec.courseCode}`;
      const existing = sessionMap.get(key) || {
        key,
        date: rec.date,
        courseCode: rec.courseCode,
        courseTitle: rec.courseTitle || rec.courseCode,
        present: 0,
        absent: 0,
        late: 0,
        total: 0,
      };
      if (rec.status === 'Present') existing.present += 1;
      else if (rec.status === 'Late') existing.late += 1;
      else existing.absent += 1;
      existing.total += 1;
      sessionMap.set(key, existing);
    });
    const studentAttSessions = Array.from(sessionMap.values()).sort((a, b) =>
      b.date.localeCompare(a.date)
    );

    return {
      slots,
      attendanceLogs,
      todayStatus,
      attendanceStats: {
        present: presentCount,
        absent: absentCount,
        total: attendanceLogs.length,
        rate,
      },
      notices,
      plansCount,
      facultyLecturePlans,
      lecturePlanStats: {
        total: plansCount,
        covered: coveredPlans,
        missed: missedPlans,
        pending: pendingPlans,
      },
      studentAttToday,
      studentAttSessions,
    };
  }, [
    selectedFaculty,
    timetableSlots,
    facultyAttendanceRecords,
    studentAttendanceRecords,
    announcements,
    lecturePlans,
    todayIso,
  ]);

  const openFacultyDetails = (member: FacultyMember, tab: FacultyDetailTab = 'overview') => {
    setSelectedFacultyId(member.id);
    setActiveDetailTab(tab);
    setIsEditingAssignments(false);
  };

  const handleCopy = async (key: string, value: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      // ignore clipboard errors gracefully
    }
  };

  const openModuleFromFaculty = (target: 'timetable' | 'attendance' | 'notices' | 'lectureplan') => {
    if (typeof window !== 'undefined') {
      if (role === 'Director') {
        if (target === 'attendance') {
          sessionStorage.setItem('omnicampus_director_attendance_tab', 'monitor');
        } else if (target === 'timetable' && selectedFaculty) {
          sessionStorage.setItem(
            'omnicampus_director_inspect_timetable',
            selectedFaculty.employeeId || selectedFaculty.id || selectedFaculty.name
          );
        } else if (target === 'lectureplan' && selectedFaculty) {
          sessionStorage.setItem(
            'omnicampus_director_inspect_lectureplan',
            JSON.stringify({
              name: selectedFaculty.name,
              email: selectedFaculty.email,
              uid: selectedFaculty.id,
            })
          );
        }
      } else if (target === 'attendance') {
        sessionStorage.setItem('omnicampus_admin_attendance_tab', 'faculty');
      }
    }
    setSelectedFacultyId(null);
    setCurrentModule(target);
  };

  const handleAddFaculty = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFaculty.name.trim()) return;

    addFaculty({
      employeeId:
        newFaculty.employeeId.trim() ||
        `FAC-${newFaculty.department.substring(0, 2).toUpperCase()}-${Math.floor(
          100 + Math.random() * 900
        )}`,
      name: newFaculty.name.trim(),
      email:
        newFaculty.email.trim() ||
        `${newFaculty.name.toLowerCase().replace(/\s+/g, '.')}@university.edu`,
      avatar: SKETCH_FACULTY,
      department: newFaculty.department,
      designation: newFaculty.designation,
      specialization: newFaculty.specialization.trim() || 'Computer Science',
      coursesAssigned: newFaculty.coursesAssigned,
      weeklyHours: 14,
      publicationsCount: 4,
      rating: 4.8,
      status: 'Active',
      phone: newFaculty.phone.trim() || '+1 (555) 012-3456',
      officeRoom: newFaculty.officeRoom.trim() || 'Room 302, Academic Block',
      joinedYear: 2026,
    });

    setIsAddModalOpen(false);
    setNewFaculty({
      name: '',
      email: '',
      employeeId: '',
      department: 'Computer Science & AI',
      designation: 'Assistant Professor',
      specialization: '',
      officeRoom: '',
      phone: '',
      coursesAssigned: [],
    });
  };

  return (
    <div className="space-y-5 animate-in fade-in duration-150">
      {/* Top Directory Header & Compact Live Stats */}
      <div className="bg-white dark:bg-[#252b35] rounded-2xl p-5 border border-slate-200 dark:border-[#373e4b] shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-extrabold text-slate-950 dark:text-white tracking-tight">
              Faculty Directory
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Click any faculty member&apos;s name or quick action to access contacts, email, timetable, attendance, and notices in one click
            </p>
          </div>

          {(role === 'Admin' || role === 'Faculty') && (
            <button
              type="button"
              onClick={() => setIsAddModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand hover:bg-brand-hover text-white text-xs font-bold transition-colors cursor-pointer self-start sm:self-auto whitespace-nowrap shadow-xs"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Add Faculty</span>
            </button>
          )}
        </div>

        {/* Hairline Unboxed Summary Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80 dark:divide-[#373e4b] border-t border-slate-100 dark:border-[#373e4b] pt-3.5 gap-y-2">
          <div className="pr-4">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Total Faculty
            </span>
            <p className="text-xl font-black text-slate-950 dark:text-white tabular-nums mt-0.5">
              {directorySummary.total}
            </p>
          </div>
          <div className="sm:px-4">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
              Present Today
            </span>
            <p className="text-xl font-black text-emerald-700 dark:text-emerald-300 tabular-nums mt-0.5">
              {directorySummary.presentToday}
            </p>
          </div>
          <div className="pr-4 sm:px-4">
            <span className="text-[11px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400">
              Absent Today
            </span>
            <p className="text-xl font-black text-rose-700 dark:text-rose-300 tabular-nums mt-0.5">
              {directorySummary.absentToday}
            </p>
          </div>
          <div className="sm:pl-4">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Departments
            </span>
            <p className="text-xl font-black text-slate-950 dark:text-white tabular-nums mt-0.5">
              {directorySummary.departmentsCount}
            </p>
          </div>
        </div>
      </div>

      {/* Search + Department + Designation Filter Bar */}
      <div className="bg-white dark:bg-[#252b35] rounded-2xl p-4 border border-slate-200 dark:border-[#373e4b] shadow-xs space-y-3">
        <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Search faculty by name, ID, designation, department, email, or phone..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-3.5 py-2 text-xs bg-slate-50 dark:bg-[#1b2028] border border-slate-200 dark:border-[#373e4b] rounded-xl focus:outline-hidden focus:ring-2 focus:ring-brand/25 focus:border-brand text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-2 bg-slate-50 dark:bg-[#1b2028] border border-slate-200 dark:border-[#373e4b] rounded-xl px-3 py-2 w-full md:w-60">
              <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <select
                value={selectedDept}
                onChange={(e) => setSelectedDept(e.target.value)}
                aria-label="Filter by department"
                className="w-full bg-transparent text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-hidden cursor-pointer"
              >
                {departmentOptions.map((d) => (
                  <option key={d} value={d} className="bg-white dark:bg-[#252b35]">
                    {d === 'All' ? 'All Departments' : d}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Designation Filter Buttons */}
        <div className="flex flex-wrap items-center gap-1.5 pt-2.5 border-t border-slate-100 dark:border-[#373e4b]">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1">
            Designation:
          </span>
          {DESIGNATION_FILTERS.map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => setSelectedDesignation(opt)}
              className={cn(
                'no-theme-btn px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer',
                selectedDesignation === opt
                  ? 'bg-brand text-white shadow-2xs'
                  : 'bg-slate-100 dark:bg-[#1b2028] text-slate-600 dark:text-slate-300 hover:bg-slate-200/80 dark:hover:bg-[#2c3342]'
              )}
            >
              {opt}
            </button>
          ))}
        </div>
      </div>

      {/* NEW INTERACTIVE ROSTER DIRECTORY LAYOUT */}
      {filteredFaculty.length > 0 ? (
        <div className="bg-white dark:bg-[#252b35] rounded-2xl border border-slate-200 dark:border-[#373e4b] shadow-xs overflow-hidden">
          {/* Desktop Column Header */}
          <div className="hidden lg:grid lg:grid-cols-[minmax(220px,1.5fr)_minmax(160px,1fr)_minmax(180px,1.15fr)_minmax(220px,1.35fr)_auto] gap-4 px-5 py-3 bg-slate-50/90 dark:bg-[#1e242e] border-b border-slate-200/90 dark:border-[#373e4b] text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <div>Faculty Member</div>
            <div>Designation &amp; ID</div>
            <div>Department &amp; Office</div>
            <div>Contact &amp; Mail</div>
            <div className="text-right">One-Click Access</div>
          </div>

          <div className="divide-y divide-slate-200/80 dark:divide-[#373e4b]">
            {filteredFaculty.map((member) => {
              const todayAtt = getTodayAttendanceStatus(member);
              return (
                <div
                  key={member.id}
                  className="group px-5 py-4 hover:bg-slate-50/80 dark:hover:bg-[#2a3240]/80 transition-colors flex flex-col lg:grid lg:grid-cols-[minmax(220px,1.5fr)_minmax(160px,1fr)_minmax(180px,1.15fr)_minmax(220px,1.35fr)_auto] lg:items-center gap-4"
                >
                  {/* 1. Avatar + Clickable Faculty Name */}
                  <div className="flex items-start gap-3.5 min-w-0">
                    <button
                      type="button"
                      onClick={() => openFacultyDetails(member, 'overview')}
                      className="no-theme-btn w-12 h-12 rounded-2xl overflow-hidden shrink-0 border border-slate-200 dark:border-[#3f4959] bg-brand-light text-brand font-extrabold text-base flex items-center justify-center cursor-pointer group-hover:border-brand transition-colors"
                      title={`Open all details for ${member.name}`}
                    >
                      {member.avatar ? (
                        <img
                          src={member.avatar}
                          alt={member.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        member.name.charAt(0).toUpperCase()
                      )}
                    </button>

                    <div className="min-w-0 space-y-1">
                      <button
                        type="button"
                        onClick={() => openFacultyDetails(member, 'overview')}
                        className="no-theme-btn text-left inline-flex items-center gap-1.5 font-extrabold text-sm sm:text-[15px] text-slate-950 dark:text-white hover:text-brand dark:hover:text-brand transition-colors cursor-pointer leading-snug break-words"
                        title={`Click to view complete profile for ${member.name}`}
                      >
                        <span className="underline-offset-4 group-hover:underline">
                          {member.name}
                        </span>
                        <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-brand group-hover:translate-x-0.5 transition-all shrink-0" />
                      </button>

                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 font-bold',
                            todayAtt.isPresent
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          )}
                        >
                          {todayAtt.isPresent ? (
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <XCircle className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span>{todayAtt.label} Today</span>
                        </span>
                        {(() => {
                          const stApp = getTodayStudentAttendanceApplication(member);
                          return (
                            <>
                              <span className="text-slate-300 dark:text-slate-600">·</span>
                              <span
                                className={cn(
                                  'inline-flex items-center gap-1 font-bold',
                                  stApp.status === 'applied'
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : stApp.status === 'pending'
                                    ? 'text-rose-600 dark:text-rose-400'
                                    : 'text-slate-400 dark:text-slate-500'
                                )}
                              >
                                {stApp.status === 'pending' && (
                                  <AlertTriangle className="w-3 h-3 shrink-0" />
                                )}
                                <span>{stApp.label}</span>
                              </span>
                            </>
                          );
                        })()}
                        {member.specialization && (
                          <>
                            <span className="text-slate-300 dark:text-slate-600">·</span>
                            <span className="text-xs sm:text-sm font-semibold text-slate-600 dark:text-slate-300 whitespace-normal break-words">
                              {member.specialization}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* 2. Designation & Permanent Faculty ID (Fully Visible) */}
                  <div className="min-w-0 space-y-1">
                    <p className="text-base sm:text-[17px] font-extrabold text-slate-900 dark:text-white whitespace-normal break-words leading-snug">
                      {member.designation}
                    </p>
                    <p className="font-mono text-xs font-bold text-brand tabular-nums whitespace-normal break-all">
                      {member.employeeId}
                    </p>
                  </div>

                  {/* 3. Department / Subject & Office (Fully Visible) */}
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-start gap-2 text-base sm:text-[17px] text-slate-900 dark:text-slate-100 font-bold leading-snug">
                      <Building2 className="w-4 h-4 text-slate-400 shrink-0 mt-1" />
                      <span className="whitespace-normal break-words">{member.department}</span>
                    </div>
                    <div className="flex items-start gap-1.5 text-xs text-slate-500 dark:text-slate-400 leading-snug">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                      <span className="whitespace-normal break-words">
                        {member.officeRoom || 'Office not assigned'}
                      </span>
                    </div>
                  </div>

                  {/* 4. Full Contact Phone & Email (Zero Truncation) */}
                  <div className="min-w-0 space-y-1 text-xs">
                    <a
                      href={member.phone ? `tel:${member.phone}` : undefined}
                      onClick={(e) => {
                        if (!member.phone) e.preventDefault();
                      }}
                      className="flex items-start gap-1.5 font-semibold text-slate-800 dark:text-slate-100 hover:text-brand transition-colors leading-snug"
                    >
                      <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                      <span className="whitespace-normal break-words tabular-nums">
                        {member.phone || 'Not provided'}
                      </span>
                    </a>
                    <a
                      href={member.email ? `mailto:${member.email}` : undefined}
                      onClick={(e) => {
                        if (!member.email) e.preventDefault();
                      }}
                      className="flex items-start gap-1.5 text-[11px] text-slate-600 dark:text-slate-300 hover:text-brand transition-colors leading-snug"
                    >
                      <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                      <span className="whitespace-normal break-all">
                        {member.email || 'Not provided'}
                      </span>
                    </a>
                  </div>

                  {/* 5. One-Click Quick Access Controls */}
                  <div className="flex flex-wrap items-center lg:justify-end gap-1.5 pt-2 lg:pt-0 border-t lg:border-t-0 border-slate-100 dark:border-[#373e4b]">
                    <button
                      type="button"
                      onClick={() => openFacultyDetails(member, 'contacts')}
                      className="no-theme-btn inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#3f4959] bg-white dark:bg-[#1e242e] hover:border-brand hover:text-brand text-slate-700 dark:text-slate-200 text-[11px] font-bold transition-colors cursor-pointer"
                      title={`View contacts & email for ${member.name}`}
                    >
                      <Phone className="w-3 h-3 shrink-0" />
                      <span>Contact</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => openFacultyDetails(member, 'timetable')}
                      className="no-theme-btn inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#3f4959] bg-white dark:bg-[#1e242e] hover:border-brand hover:text-brand text-slate-700 dark:text-slate-200 text-[11px] font-bold transition-colors cursor-pointer"
                      title={`Open timetable for ${member.name}`}
                    >
                      <Calendar className="w-3 h-3 shrink-0" />
                      <span>Timetable</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => openFacultyDetails(member, 'lectureplan')}
                      className="no-theme-btn inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#3f4959] bg-white dark:bg-[#1e242e] hover:border-brand hover:text-brand text-slate-700 dark:text-slate-200 text-[11px] font-bold transition-colors cursor-pointer"
                      title={`Open lecture plan for ${member.name}`}
                    >
                      <ClipboardList className="w-3 h-3 shrink-0" />
                      <span>Lecture Plan</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => openFacultyDetails(member, 'attendance')}
                      className="no-theme-btn inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#3f4959] bg-white dark:bg-[#1e242e] hover:border-brand hover:text-brand text-slate-700 dark:text-slate-200 text-[11px] font-bold transition-colors cursor-pointer"
                      title={`Open attendance log for ${member.name}`}
                    >
                      <CheckSquare className="w-3 h-3 shrink-0" />
                      <span>Attendance</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => openFacultyDetails(member, 'notices')}
                      className="no-theme-btn inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#3f4959] bg-white dark:bg-[#1e242e] hover:border-brand hover:text-brand text-slate-700 dark:text-slate-200 text-[11px] font-bold transition-colors cursor-pointer"
                      title={`Open notices for ${member.name}`}
                    >
                      <Bell className="w-3 h-3 shrink-0" />
                      <span>Notices</span>
                    </button>

                    {(role === 'Admin' || role === 'Faculty') && (
                      <button
                        type="button"
                        onClick={() => {
                          if (selectedFacultyId === member.id) setSelectedFacultyId(null);
                          deleteFaculty(member.id);
                        }}
                        className="no-theme-btn p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                        title={`Delete ${member.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* Clean Minimalist Empty State */
        <div className="bg-white dark:bg-[#252b35] rounded-2xl border border-slate-200 dark:border-[#373e4b] p-12 text-center shadow-xs">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-[#1b2028] text-slate-400 flex items-center justify-center mx-auto mb-3">
            <Users className="w-6 h-6" />
          </div>
          <h3 className="text-sm font-bold text-slate-800 dark:text-white">No Faculty Records Found</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto mt-1 mb-4">
            {searchQuery || selectedDept !== 'All' || selectedDesignation !== 'All'
              ? 'No faculty members match your active search, department, or designation filter.'
              : 'No faculty profiles currently exist. Add a faculty record to populate the directory.'}
          </p>
          {(role === 'Admin' || role === 'Faculty') && (
            <button
              type="button"
              onClick={() => setIsAddModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand hover:bg-brand-hover text-white text-xs font-bold transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add First Faculty Member</span>
            </button>
          )}
        </div>
      )}

      {/* =========================================================================
          ONE-CLICK FACULTY DETAILS HUB (CONTACTS, MAIL, TIMETABLE, ATTENDANCE, NOTICES)
          ========================================================================= */}
      <RightSideModal
        isOpen={Boolean(selectedFaculty)}
        onClose={() => {
          setSelectedFacultyId(null);
          setIsEditingAssignments(false);
        }}
        bare
        maxWidthClass="max-w-3xl"
        panelClassName="bg-white dark:bg-[#222832] rounded-2xl border border-slate-200 dark:border-[#373e4b] shadow-2xl overflow-hidden flex flex-col"
      >
        {selectedFaculty && (
          <div className="flex flex-col max-h-[calc(100vh-2rem)]">
            {/* Faculty Identity Header (Left Photo | Right Name & Key Info) */}
            <div className="p-5 sm:p-6 bg-slate-50/90 dark:bg-[#1b212a] border-b border-slate-200 dark:border-[#373e4b] shrink-0">
              <div className="flex items-start justify-between gap-4">
                <div className="flex flex-col sm:flex-row sm:items-center gap-4 min-w-0">
                  <div className="w-20 h-20 rounded-2xl overflow-hidden ring-4 ring-white dark:ring-[#2a3240] shadow-sm bg-white dark:bg-[#252b35] shrink-0 flex items-center justify-center text-2xl font-black text-brand">
                    {selectedFaculty.avatar ? (
                      <img
                        src={selectedFaculty.avatar}
                        alt={selectedFaculty.name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      selectedFaculty.name.charAt(0).toUpperCase()
                    )}
                  </div>

                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h3 className="text-xl sm:text-2xl font-extrabold text-slate-950 dark:text-white tracking-tight break-words">
                        {selectedFaculty.name}
                      </h3>
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border whitespace-nowrap',
                          selectedFacultyData.todayStatus.isPresent
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700'
                            : 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-700'
                        )}
                      >
                        {selectedFacultyData.todayStatus.isPresent ? (
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>{selectedFacultyData.todayStatus.label} Today</span>
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                      <span className="text-brand font-bold">{selectedFaculty.designation}</span>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                      <span>{selectedFaculty.department}</span>
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                      <button
                        type="button"
                        onClick={() => handleCopy('empId', selectedFaculty.employeeId)}
                        className="no-theme-btn inline-flex items-center gap-1 font-mono font-bold text-slate-800 dark:text-slate-100 hover:text-brand cursor-pointer"
                        title="Copy Faculty ID"
                      >
                        <span>{selectedFaculty.employeeId}</span>
                        {copiedKey === 'empId' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                        ) : (
                          <Copy className="w-3 h-3 text-slate-400" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setSelectedFacultyId(null);
                    setIsEditingAssignments(false);
                  }}
                  className="no-theme-btn p-2 rounded-xl text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-[#2c3442] transition-colors cursor-pointer shrink-0"
                  aria-label="Close faculty details"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* 1-Click Section Tabs */}
              <div className="flex flex-wrap items-center gap-1.5 mt-5 pt-4 border-t border-slate-200/80 dark:border-[#373e4b]">
                {(
                  [
                    { id: 'overview', label: 'All Details', icon: Briefcase },
                    { id: 'contacts', label: 'Contacts & Mail', icon: Mail },
                    {
                      id: 'timetable',
                      label: `Timetable (${selectedFacultyData.slots.length})`,
                      icon: Calendar,
                    },
                    {
                      id: 'lectureplan',
                      label: `Lecture Plan (${selectedFacultyData.plansCount})`,
                      icon: ClipboardList,
                    },
                    {
                      id: 'attendance',
                      label: `Attendance (${selectedFacultyData.attendanceStats.total})`,
                      icon: CheckSquare,
                    },
                    {
                      id: 'notices',
                      label: `Notices (${selectedFacultyData.notices.length})`,
                      icon: Bell,
                    },
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  const active = activeDetailTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveDetailTab(tab.id)}
                      className={cn(
                        'no-theme-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer',
                        active
                          ? 'bg-brand text-white shadow-xs'
                          : 'bg-white dark:bg-[#252b35] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-[#373e4b] hover:border-brand hover:text-brand'
                      )}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="p-5 sm:p-6 overflow-y-auto space-y-5 flex-1">
              {/* TAB 1: ALL DETAILS OVERVIEW */}
              {activeDetailTab === 'overview' && (
                <div className="space-y-5">
                  {/* Direct Contact & Mail Quick Strip */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="p-4 rounded-2xl bg-slate-50/80 dark:bg-[#1b212a] border border-slate-200/90 dark:border-[#373e4b] space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          <Mail className="w-3.5 h-3.5 text-brand" />
                          <span>Official Email</span>
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleCopy('email', selectedFaculty.email)}
                            className="no-theme-btn inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:text-brand hover:bg-slate-200/60 dark:hover:bg-[#2c3442] cursor-pointer"
                          >
                            {copiedKey === 'email' ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-500" />
                                <span className="text-emerald-600 dark:text-emerald-400">Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>Copy</span>
                              </>
                            )}
                          </button>
                          {selectedFaculty.email && (
                            <a
                              href={`mailto:${selectedFaculty.email}`}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-brand/10 text-brand text-[11px] font-bold hover:bg-brand hover:text-white transition-colors"
                            >
                              <span>Mail</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      </div>
                      <p className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white break-all">
                        {selectedFaculty.email || 'Not provided'}
                      </p>
                    </div>

                    <div className="p-4 rounded-2xl bg-slate-50/80 dark:bg-[#1b212a] border border-slate-200/90 dark:border-[#373e4b] space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          <Phone className="w-3.5 h-3.5 text-brand" />
                          <span>Contact Number</span>
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleCopy('phone', selectedFaculty.phone)}
                            className="no-theme-btn inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:text-brand hover:bg-slate-200/60 dark:hover:bg-[#2c3442] cursor-pointer"
                          >
                            {copiedKey === 'phone' ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-500" />
                                <span className="text-emerald-600 dark:text-emerald-400">Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>Copy</span>
                              </>
                            )}
                          </button>
                          {selectedFaculty.phone && (
                            <a
                              href={`tel:${selectedFaculty.phone}`}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-brand/10 text-brand text-[11px] font-bold hover:bg-brand hover:text-white transition-colors"
                            >
                              <span>Call</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      </div>
                      <p className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white tabular-nums break-words">
                        {selectedFaculty.phone || 'Not provided'}
                      </p>
                    </div>
                  </div>

                  {/* Interactive 1-Click Jump Cards (Timetable, Lecture Plan, Attendance, Notices) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setActiveDetailTab('timetable')}
                      className="no-theme-btn text-left p-4 rounded-2xl border border-slate-200 dark:border-[#373e4b] bg-white dark:bg-[#252b35] hover:border-brand hover:-translate-y-0.5 transition-all cursor-pointer space-y-1.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          <Calendar className="w-3.5 h-3.5 text-brand" />
                          <span>Timetable</span>
                        </span>
                        <ChevronRight className="w-4 h-4 text-slate-400" />
                      </div>
                      <p className="text-lg font-black text-slate-950 dark:text-white tabular-nums">
                        {selectedFacultyData.slots.length}{' '}
                        <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                          Classes / wk
                        </span>
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {selectedFaculty.weeklyHours || 0} teaching hrs scheduled
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveDetailTab('lectureplan')}
                      className="no-theme-btn text-left p-4 rounded-2xl border border-slate-200 dark:border-[#373e4b] bg-white dark:bg-[#252b35] hover:border-brand hover:-translate-y-0.5 transition-all cursor-pointer space-y-1.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          <ClipboardList className="w-3.5 h-3.5 text-brand" />
                          <span>Lecture Plan</span>
                        </span>
                        <ChevronRight className="w-4 h-4 text-slate-400" />
                      </div>
                      <p className="text-lg font-black text-slate-950 dark:text-white tabular-nums">
                        {selectedFacultyData.lecturePlanStats.covered} / {selectedFacultyData.lecturePlanStats.total}{' '}
                        <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                          Covered
                        </span>
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {selectedFacultyData.lecturePlanStats.missed > 0
                          ? `${selectedFacultyData.lecturePlanStats.missed} missed · ${selectedFacultyData.lecturePlanStats.pending} pending`
                          : `${selectedFacultyData.lecturePlanStats.pending} upcoming topics`}
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveDetailTab('attendance')}
                      className="no-theme-btn text-left p-4 rounded-2xl border border-slate-200 dark:border-[#373e4b] bg-white dark:bg-[#252b35] hover:border-brand hover:-translate-y-0.5 transition-all cursor-pointer space-y-1.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          <CheckSquare className="w-3.5 h-3.5 text-brand" />
                          <span>Attendance &amp; Class Roll</span>
                        </span>
                        <ChevronRight className="w-4 h-4 text-slate-400" />
                      </div>
                      <p
                        className={cn(
                          'text-lg font-black tabular-nums',
                          selectedFacultyData.studentAttToday.status === 'applied'
                            ? 'text-emerald-700 dark:text-emerald-300'
                            : selectedFacultyData.studentAttToday.status === 'pending'
                            ? 'text-rose-700 dark:text-rose-300'
                            : 'text-slate-800 dark:text-slate-200'
                        )}
                      >
                        {selectedFacultyData.studentAttToday.status === 'applied'
                          ? 'Applied Today'
                          : selectedFacultyData.studentAttToday.status === 'pending'
                          ? 'Not Applied Today'
                          : 'No Class Today'}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Duty: {selectedFacultyData.todayStatus.label} · {selectedFacultyData.studentAttSessions.length} class roll sessions
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setActiveDetailTab('notices')}
                      className="no-theme-btn text-left p-4 rounded-2xl border border-slate-200 dark:border-[#373e4b] bg-white dark:bg-[#252b35] hover:border-brand hover:-translate-y-0.5 transition-all cursor-pointer space-y-1.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          <Bell className="w-3.5 h-3.5 text-brand" />
                          <span>Notices</span>
                        </span>
                        <ChevronRight className="w-4 h-4 text-slate-400" />
                      </div>
                      <p className="text-lg font-black text-slate-950 dark:text-white tabular-nums">
                        {selectedFacultyData.notices.length}{' '}
                        <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                          Active
                        </span>
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Direct &amp; faculty-wide bulletins
                      </p>
                    </button>
                  </div>

                  {/* Academic Profile Details Grid */}
                  <div className="rounded-2xl border border-slate-200 dark:border-[#373e4b] bg-slate-50/70 dark:bg-[#1b212a] p-4 sm:p-5">
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-3">
                      Academic &amp; Office Profile
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-xs">
                      <div className="flex items-start gap-2.5">
                        <Building2 className="w-4 h-4 text-brand shrink-0 mt-0.5" />
                        <div>
                          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block">
                            Department
                          </span>
                          <span className="font-bold text-slate-900 dark:text-white break-words">
                            {selectedFaculty.department}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-start gap-2.5">
                        <BookOpen className="w-4 h-4 text-brand shrink-0 mt-0.5" />
                        <div>
                          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block">
                            Specialization
                          </span>
                          <span className="font-bold text-slate-900 dark:text-white break-words">
                            {selectedFaculty.specialization || 'Not specified'}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-start gap-2.5">
                        <MapPin className="w-4 h-4 text-brand shrink-0 mt-0.5" />
                        <div>
                          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block">
                            Office / Cabin
                          </span>
                          <span className="font-bold text-slate-900 dark:text-white break-words">
                            {selectedFaculty.officeRoom || 'Not assigned'}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-start gap-2.5">
                        <Award className="w-4 h-4 text-brand shrink-0 mt-0.5" />
                        <div>
                          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block">
                            Faculty Status &amp; Tenure
                          </span>
                          <span className="font-bold text-slate-900 dark:text-white tabular-nums">
                            {selectedFaculty.status} · Joined {selectedFaculty.joinedYear || 2026} ·{' '}
                            {selectedFaculty.publicationsCount || 0} Publications
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Assigned Teaching Subjects (Inline Admin Editor) */}
                  <div className="rounded-2xl border border-slate-200 dark:border-[#373e4b] bg-white dark:bg-[#252b35] p-4 sm:p-5 space-y-3">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2">
                        <GraduationCap className="w-4 h-4 text-brand" />
                        <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                          Assigned Teaching Subjects
                        </h4>
                      </div>
                      {role === 'Admin' && (
                        <button
                          type="button"
                          onClick={() => setIsEditingAssignments(!isEditingAssignments)}
                          className="no-theme-btn text-xs text-brand hover:underline font-bold cursor-pointer"
                        >
                          {isEditingAssignments ? 'Done Editing' : 'Edit Assigned Subjects'}
                        </button>
                      )}
                    </div>

                    {isEditingAssignments && role === 'Admin' ? (
                      <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-[#373e4b]">
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Select the subjects this faculty member teaches and marks attendance for:
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-44 overflow-y-auto p-2 bg-slate-50 dark:bg-[#1b212a] border border-slate-200 dark:border-[#373e4b] rounded-xl">
                          {catalogCourses.map((c) => {
                            const isAssigned = (selectedFaculty.coursesAssigned || []).includes(c.code);
                            return (
                              <label
                                key={c.code}
                                className={cn(
                                  'flex items-start gap-2 p-2 rounded-lg text-xs cursor-pointer transition-colors',
                                  isAssigned
                                    ? 'bg-brand-light text-slate-900 dark:text-white font-semibold'
                                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#252b35]'
                                )}
                              >
                                <input
                                  type="checkbox"
                                  checked={isAssigned}
                                  onChange={(e) => {
                                    const current = selectedFaculty.coursesAssigned || [];
                                    const updated = e.target.checked
                                      ? [...current, c.code]
                                      : current.filter((x) => x !== c.code);
                                    updateFaculty({ ...selectedFaculty, coursesAssigned: updated });
                                  }}
                                  className="rounded text-brand mt-0.5 shrink-0"
                                />
                                <span className="whitespace-normal break-words leading-snug">
                                  {c.code}: {c.title}
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {selectedFaculty.coursesAssigned && selectedFaculty.coursesAssigned.length > 0 ? (
                          selectedFaculty.coursesAssigned.map((code) => {
                            const courseObj = catalogCourses.find((c) => c.code === code);
                            return (
                              <span
                                key={code}
                                className="px-3 py-1 rounded-lg bg-slate-100 dark:bg-[#1b212a] text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-[#373e4b] text-xs font-bold"
                              >
                                {courseObj ? `${code} — ${courseObj.title}` : code}
                              </span>
                            );
                          })
                        ) : (
                          <span className="text-xs text-amber-600 dark:text-amber-400 font-semibold">
                            No subjects assigned yet
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Direct 1-Click ERP Module Shortcuts */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => openModuleFromFaculty('timetable')}
                      className="no-theme-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-[#373e4b] bg-slate-50 dark:bg-[#1b212a] hover:border-brand hover:text-brand text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer transition-colors"
                    >
                      <Calendar className="w-3.5 h-3.5 text-brand" />
                      <span>Open Timetable Module</span>
                      <ExternalLink className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openModuleFromFaculty('attendance')}
                      className="no-theme-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-[#373e4b] bg-slate-50 dark:bg-[#1b212a] hover:border-brand hover:text-brand text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer transition-colors"
                    >
                      <CheckSquare className="w-3.5 h-3.5 text-brand" />
                      <span>Open Attendance Register</span>
                      <ExternalLink className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openModuleFromFaculty('notices')}
                      className="no-theme-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-[#373e4b] bg-slate-50 dark:bg-[#1b212a] hover:border-brand hover:text-brand text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer transition-colors"
                    >
                      <Bell className="w-3.5 h-3.5 text-brand" />
                      <span>Open Notices Board</span>
                      <ExternalLink className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openModuleFromFaculty('lectureplan')}
                      className="no-theme-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-[#373e4b] bg-slate-50 dark:bg-[#1b212a] hover:border-brand hover:text-brand text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer transition-colors"
                    >
                      <FileText className="w-3.5 h-3.5 text-brand" />
                      <span>Open Lecture Plan</span>
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              )}

              {/* TAB 2: CONTACTS & MAIL */}
              {activeDetailTab === 'contacts' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="p-5 rounded-2xl border border-slate-200 dark:border-[#373e4b] bg-slate-50/75 dark:bg-[#1b212a] space-y-3">
                      <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        <Mail className="w-4 h-4 text-brand" />
                        <span>Official Email Address</span>
                      </span>
                      <p className="text-base sm:text-lg font-extrabold text-slate-950 dark:text-white break-all">
                        {selectedFaculty.email || 'Not provided'}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {selectedFaculty.email && (
                          <a
                            href={`mailto:${selectedFaculty.email}`}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand hover:bg-brand-hover text-white text-xs font-bold transition-colors"
                          >
                            <Mail className="w-3.5 h-3.5" />
                            <span>Compose Email</span>
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => handleCopy('contact-email', selectedFaculty.email)}
                          className="no-theme-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-[#3f4959] bg-white dark:bg-[#252b35] text-slate-700 dark:text-slate-200 hover:border-brand text-xs font-bold cursor-pointer"
                        >
                          {copiedKey === 'contact-email' ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>Copy Email</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="p-5 rounded-2xl border border-slate-200 dark:border-[#373e4b] bg-slate-50/75 dark:bg-[#1b212a] space-y-3">
                      <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        <Phone className="w-4 h-4 text-brand" />
                        <span>Phone / Direct Line</span>
                      </span>
                      <p className="text-base sm:text-lg font-extrabold text-slate-950 dark:text-white tabular-nums break-words">
                        {selectedFaculty.phone || 'Not provided'}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {selectedFaculty.phone && (
                          <a
                            href={`tel:${selectedFaculty.phone}`}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand hover:bg-brand-hover text-white text-xs font-bold transition-colors"
                          >
                            <Phone className="w-3.5 h-3.5" />
                            <span>Call Now</span>
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => handleCopy('contact-phone', selectedFaculty.phone)}
                          className="no-theme-btn inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-[#3f4959] bg-white dark:bg-[#252b35] text-slate-700 dark:text-slate-200 hover:border-brand text-xs font-bold cursor-pointer"
                        >
                          {copiedKey === 'contact-phone' ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>Copy Number</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="p-5 rounded-2xl border border-slate-200 dark:border-[#373e4b] bg-white dark:bg-[#252b35] grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                        Office Location
                      </span>
                      <p className="text-sm font-extrabold text-slate-900 dark:text-white mt-1 break-words">
                        {selectedFaculty.officeRoom || 'Not assigned'}
                      </p>
                    </div>
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                        Department
                      </span>
                      <p className="text-sm font-extrabold text-slate-900 dark:text-white mt-1 break-words">
                        {selectedFaculty.department}
                      </p>
                    </div>
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                        Faculty Employee ID
                      </span>
                      <p className="text-sm font-extrabold font-mono text-brand mt-1 break-all">
                        {selectedFaculty.employeeId}
                      </p>
                    </div>
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                        Designation
                      </span>
                      <p className="text-sm font-extrabold text-slate-900 dark:text-white mt-1 break-words">
                        {selectedFaculty.designation}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3: FACULTY TIMETABLE */}
              {activeDetailTab === 'timetable' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                        Weekly Teaching Schedule
                      </h4>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {selectedFacultyData.slots.length} scheduled{' '}
                        {selectedFacultyData.slots.length === 1 ? 'session' : 'sessions'} for{' '}
                        {selectedFaculty.name}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {role === 'Admin' && selectedFacultyData.slots.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            clearFacultyTimetable({
                              facultyId: selectedFaculty.id,
                              employeeId: selectedFaculty.employeeId,
                              email: selectedFaculty.email,
                              name: selectedFaculty.name,
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/45 text-rose-700 dark:text-rose-300 border border-rose-300 dark:border-rose-700 hover:bg-rose-600 hover:text-white hover:border-rose-600 text-xs font-extrabold transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Clear Timetable</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openModuleFromFaculty('timetable')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand hover:bg-brand-hover text-white text-xs font-bold transition-colors cursor-pointer"
                      >
                        <Calendar className="w-3.5 h-3.5" />
                        <span>Open Full Timetable</span>
                      </button>
                    </div>
                  </div>

                  {selectedFacultyData.slots.length > 0 ? (
                    <div className="space-y-2.5">
                      {selectedFacultyData.slots.map((slot) => (
                        <div
                          key={slot.id}
                          className="p-4 rounded-2xl border border-slate-200 dark:border-[#373e4b] bg-slate-50/75 dark:bg-[#1b212a] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="px-2.5 py-0.5 rounded-lg bg-brand text-white text-[11px] font-extrabold">
                                {slot.day}
                              </span>
                              <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                                <Clock className="w-3.5 h-3.5 text-brand shrink-0" />
                                <span>{slot.time}</span>
                              </span>
                              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                                · {slot.type}
                              </span>
                            </div>
                            <p className="text-sm font-extrabold text-slate-950 dark:text-white break-words">
                              {slot.courseCode} — {slot.courseTitle}
                            </p>
                          </div>

                          <div className="flex flex-wrap sm:flex-col sm:items-end gap-1 text-xs text-slate-600 dark:text-slate-300 shrink-0">
                            <span className="inline-flex items-center gap-1 font-bold">
                              <MapPin className="w-3.5 h-3.5 text-slate-400" />
                              <span>{slot.room || 'TBA'}</span>
                            </span>
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                              <GraduationCap className="w-3.5 h-3.5 text-brand" />
                              <span>{formatSlotCourseSemester(slot)}</span>
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="p-8 rounded-2xl border border-dashed border-slate-300 dark:border-[#3f4959] text-center space-y-2">
                      <Calendar className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
                      <p className="text-sm font-bold text-slate-800 dark:text-white">
                        No Timetable Slots Assigned Yet
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Open the Timetable module to schedule classes for {selectedFaculty.name}.
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3B: FACULTY LECTURE PLAN */}
              {activeDetailTab === 'lectureplan' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                        Lecture Plan &amp; Topic Delivery
                      </h4>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {selectedFacultyData.lecturePlanStats.covered} covered ·{' '}
                        {selectedFacultyData.lecturePlanStats.pending} upcoming ·{' '}
                        {selectedFacultyData.lecturePlanStats.missed} missed
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openModuleFromFaculty('lectureplan')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand hover:bg-brand-hover text-white text-xs font-bold transition-colors cursor-pointer"
                    >
                      <ClipboardList className="w-3.5 h-3.5" />
                      <span>Open Full Lecture Plan</span>
                    </button>
                  </div>

                  {selectedFacultyData.facultyLecturePlans.length > 0 ? (
                    <div className="space-y-2.5">
                      {selectedFacultyData.facultyLecturePlans.map((plan) => (
                        <div
                          key={plan.id}
                          className="p-4 rounded-2xl border border-slate-200 dark:border-[#373e4b] bg-slate-50/75 dark:bg-[#1b212a] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                              {plan.unit && (
                                <span className="px-2 py-0.5 rounded-md bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300">
                                  {plan.unit}
                                </span>
                              )}
                              <span className="text-slate-600 dark:text-slate-300">
                                {plan.courseCode} — {plan.courseTitle}
                              </span>
                              {plan.semester && (
                                <span className="text-slate-400">· Sem {plan.semester}</span>
                              )}
                            </div>
                            <p className="text-sm font-extrabold text-slate-950 dark:text-white break-words">
                              {plan.topicName}
                            </p>
                            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                              <span className="inline-flex items-center gap-1 font-semibold">
                                <Calendar className="w-3 h-3 text-brand" />
                                {plan.date}
                              </span>
                              {plan.timeSlot && <span>· {plan.timeSlot}</span>}
                              {plan.missedReason && (
                                <span className="text-rose-600 dark:text-rose-400 font-semibold">
                                  · Reason: {plan.missedReason}
                                </span>
                              )}
                            </div>
                          </div>

                          <span
                            className={cn(
                              'inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold border shrink-0 self-start sm:self-center capitalize',
                              plan.status === 'completed'
                                ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700'
                                : plan.status === 'missed'
                                ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-700'
                                : 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-700'
                            )}
                          >
                            {plan.status === 'completed'
                              ? 'Covered'
                              : plan.status === 'missed'
                              ? 'Missed'
                              : 'Scheduled'}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="p-8 rounded-2xl border border-dashed border-slate-300 dark:border-[#3f4959] text-center space-y-2">
                      <ClipboardList className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
                      <p className="text-sm font-bold text-slate-800 dark:text-white">
                        No Lecture Plan Topics Scheduled Yet
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Topics added by {selectedFaculty.name} will appear here automatically.
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 4: FACULTY ATTENDANCE */}
              {activeDetailTab === 'attendance' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                        Faculty Attendance Record
                      </h4>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Today ({todayIso}): {selectedFacultyData.todayStatus.label} —{' '}
                        {selectedFacultyData.todayStatus.detail}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openModuleFromFaculty('attendance')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand hover:bg-brand-hover text-white text-xs font-bold transition-colors cursor-pointer"
                    >
                      <CheckSquare className="w-3.5 h-3.5" />
                      <span>Open Attendance Register</span>
                    </button>
                  </div>

                  {/* Attendance Summary Strip */}
                  <div className="grid grid-cols-3 gap-3">
                    <div className="p-3.5 rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/30">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                        Present Days
                      </span>
                      <p className="text-xl font-black text-emerald-700 dark:text-emerald-300 tabular-nums mt-0.5">
                        {selectedFacultyData.attendanceStats.present}
                      </p>
                    </div>
                    <div className="p-3.5 rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/60 dark:bg-rose-950/30">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-400">
                        Absent / Leave
                      </span>
                      <p className="text-xl font-black text-rose-700 dark:text-rose-300 tabular-nums mt-0.5">
                        {selectedFacultyData.attendanceStats.absent}
                      </p>
                    </div>
                    <div className="p-3.5 rounded-2xl border border-slate-200 dark:border-[#373e4b] bg-slate-50/80 dark:bg-[#1b212a]">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Presence Rate
                      </span>
                      <p className="text-xl font-black text-slate-950 dark:text-white tabular-nums mt-0.5">
                        {selectedFacultyData.attendanceStats.rate}%
                      </p>
                    </div>
                  </div>

                  {selectedFacultyData.attendanceLogs.length > 0 ? (
                    <div className="rounded-2xl border border-slate-200 dark:border-[#373e4b] overflow-hidden divide-y divide-slate-200/80 dark:divide-[#373e4b]">
                      {selectedFacultyData.attendanceLogs.map((rec) => {
                        const present =
                          rec.status === 'Present' ||
                          rec.status === 'In Lecture' ||
                          rec.status === 'Late';
                        return (
                          <div
                            key={rec.id}
                            className="p-3.5 bg-white dark:bg-[#252b35] flex flex-wrap items-center justify-between gap-2 text-xs"
                          >
                            <div className="space-y-0.5">
                              <p className="font-extrabold text-slate-900 dark:text-white tabular-nums">
                                {rec.date}
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                {rec.checkInTime ? `Check-in: ${rec.checkInTime}` : 'No check-in timestamp'}
                                {rec.assignedLecture ? ` · ${rec.assignedLecture}` : ''}
                                {rec.leaveReason ? ` · ${rec.leaveReason}` : ''}
                              </p>
                            </div>
                            <span
                              className={cn(
                                'inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold border',
                                present
                                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700'
                                  : 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-700'
                              )}
                            >
                              {present ? (
                                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              ) : (
                                <XCircle className="w-3.5 h-3.5 shrink-0" />
                              )}
                              <span>{rec.status}</span>
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="p-8 rounded-2xl border border-dashed border-slate-300 dark:border-[#3f4959] text-center space-y-2">
                      <CheckSquare className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
                      <p className="text-sm font-bold text-slate-800 dark:text-white">
                        No Attendance Logs Recorded Yet
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Daily check-ins and status records for {selectedFaculty.name} will appear here automatically.
                      </p>
                    </div>
                  )}

                  {/* Student Classroom Attendance Applied by This Faculty */}
                  <div className="pt-3 border-t border-slate-200 dark:border-[#373e4b] space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h5 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                          Student Attendance Applied by {selectedFaculty.name}
                        </h5>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Today ({todayIso}):{' '}
                          <span
                            className={cn(
                              'font-bold',
                              selectedFacultyData.studentAttToday.status === 'applied'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : selectedFacultyData.studentAttToday.status === 'pending'
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-slate-500'
                            )}
                          >
                            {selectedFacultyData.studentAttToday.label}
                          </span>
                        </p>
                      </div>
                    </div>

                    {selectedFacultyData.studentAttSessions.length > 0 ? (
                      <div className="rounded-2xl border border-slate-200 dark:border-[#373e4b] overflow-hidden divide-y divide-slate-200/80 dark:divide-[#373e4b]">
                        {selectedFacultyData.studentAttSessions.slice(0, 12).map((sess) => (
                          <div
                            key={sess.key}
                            className="p-3.5 bg-white dark:bg-[#252b35] flex flex-wrap items-center justify-between gap-2 text-xs"
                          >
                            <div>
                              <p className="font-extrabold text-slate-900 dark:text-white">
                                {sess.courseCode} — {sess.courseTitle}
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                                Date: {sess.date} · {sess.total} students marked
                              </p>
                            </div>
                            <div className="flex items-center gap-2 text-[11px] font-bold tabular-nums">
                              <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                                {sess.present} P
                              </span>
                              <span className="px-2 py-0.5 rounded-md bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                                {sess.absent} A
                              </span>
                              {sess.late > 0 && (
                                <span className="px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                                  {sess.late} L
                                </span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="p-5 rounded-2xl border border-dashed border-slate-300 dark:border-[#3f4959] text-center">
                        <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                          No Student Attendance Records Marked Yet
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          Once {selectedFaculty.name} applies student attendance in the register, each class session will appear here.
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 5: FACULTY NOTICES */}
              {activeDetailTab === 'notices' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                        Relevant Notices &amp; Bulletins
                      </h4>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Direct assignments, authored circulars, and campus faculty announcements
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openModuleFromFaculty('notices')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand hover:bg-brand-hover text-white text-xs font-bold transition-colors cursor-pointer"
                    >
                      <Bell className="w-3.5 h-3.5" />
                      <span>Open Notices Board</span>
                    </button>
                  </div>

                  {selectedFacultyData.notices.length > 0 ? (
                    <div className="space-y-3">
                      {selectedFacultyData.notices.map(({ item, scope }) => (
                        <div
                          key={item.id}
                          className="p-4 rounded-2xl border border-slate-200 dark:border-[#373e4b] bg-slate-50/75 dark:bg-[#1b212a] space-y-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                              <span
                                className={cn(
                                  'px-2 py-0.5 rounded-md',
                                  scope === 'Direct'
                                    ? 'bg-brand text-white'
                                    : scope === 'Authored'
                                    ? 'bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                                    : 'bg-slate-200 dark:bg-[#2c3442] text-slate-700 dark:text-slate-200'
                                )}
                              >
                                {scope}
                              </span>
                              <span className="text-slate-500 dark:text-slate-400">{item.category}</span>
                              <span
                                className={cn(
                                  'font-extrabold',
                                  item.priority === 'Urgent'
                                    ? 'text-rose-600 dark:text-rose-400'
                                    : item.priority === 'High'
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-slate-500 dark:text-slate-400'
                                )}
                              >
                                · {item.priority}
                              </span>
                            </div>
                            <span className="text-[11px] font-semibold text-slate-400 tabular-nums">
                              {item.date}
                            </span>
                          </div>

                          <h5 className="text-sm font-extrabold text-slate-950 dark:text-white break-words">
                            {item.title}
                          </h5>
                          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed whitespace-normal break-words">
                            {item.snippet}
                          </p>
                          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                            Posted by: {item.author}
                          </p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="p-8 rounded-2xl border border-dashed border-slate-300 dark:border-[#3f4959] text-center space-y-2">
                      <Bell className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
                      <p className="text-sm font-bold text-slate-800 dark:text-white">
                        No Notices Found for This Faculty Member
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Open the Notices module to publish an announcement or direct circular.
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </RightSideModal>

      {/* =========================================================================
          ADD FACULTY MODAL
          ========================================================================= */}
      <RightSideModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        maxWidthClass="max-w-lg"
        panelClassName="bg-white dark:bg-[#1e2229] rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl p-5 space-y-4"
      >
        <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-700">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">Add Faculty Member</h3>
          <button
            type="button"
            onClick={() => setIsAddModalOpen(false)}
            className="no-theme-btn p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleAddFaculty} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Full Name *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Dr. Sarah Jenkins"
                value={newFaculty.name}
                onChange={(e) => setNewFaculty({ ...newFaculty, name: e.target.value })}
                className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-[#1b2028] border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-brand text-slate-800 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Employee ID
              </label>
              <input
                type="text"
                placeholder="e.g. FAC-2026-CS-01"
                value={newFaculty.employeeId}
                onChange={(e) => setNewFaculty({ ...newFaculty, employeeId: e.target.value })}
                className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-[#1b2028] border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-brand text-slate-800 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Department
              </label>
              <select
                value={newFaculty.department}
                onChange={(e) => setNewFaculty({ ...newFaculty, department: e.target.value })}
                className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-[#1b2028] border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-brand text-slate-800 dark:text-slate-100"
              >
                {departmentOptions
                  .filter((d) => d !== 'All')
                  .map((dept) => (
                    <option key={dept} value={dept}>
                      {dept}
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Designation
              </label>
              <select
                value={newFaculty.designation}
                onChange={(e) =>
                  setNewFaculty({
                    ...newFaculty,
                    designation: e.target.value as FacultyMember['designation'],
                  })
                }
                className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-[#1b2028] border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-brand text-slate-800 dark:text-slate-100"
              >
                {DESIGNATION_OPTIONS.map((desig) => (
                  <option key={desig} value={desig}>
                    {desig}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Email Address
              </label>
              <input
                type="email"
                placeholder="faculty@university.edu"
                value={newFaculty.email}
                onChange={(e) => setNewFaculty({ ...newFaculty, email: e.target.value })}
                className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-[#1b2028] border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-brand text-slate-800 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Phone Number
              </label>
              <input
                type="tel"
                placeholder="+91 98765 43210"
                value={newFaculty.phone}
                onChange={(e) => setNewFaculty({ ...newFaculty, phone: e.target.value })}
                className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-[#1b2028] border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-brand text-slate-800 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Specialization
              </label>
              <input
                type="text"
                placeholder="e.g. Quantum Algorithms"
                value={newFaculty.specialization}
                onChange={(e) =>
                  setNewFaculty({ ...newFaculty, specialization: e.target.value })
                }
                className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-[#1b2028] border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-brand text-slate-800 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Office / Laboratory Location
              </label>
              <input
                type="text"
                placeholder="e.g. Room 402, CS Tech Building"
                value={newFaculty.officeRoom}
                onChange={(e) =>
                  setNewFaculty({ ...newFaculty, officeRoom: e.target.value })
                }
                className="w-full px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-[#1b2028] border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-brand text-slate-800 dark:text-slate-100"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                Assigned Teaching Subjects
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-36 overflow-y-auto p-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-[#1b2028]">
                {catalogCourses.map((c) => {
                  const isChecked = newFaculty.coursesAssigned.includes(c.code);
                  return (
                    <label
                      key={c.code}
                      className={cn(
                        'flex items-start gap-2 p-1.5 rounded text-xs cursor-pointer transition-colors',
                        isChecked
                          ? 'bg-brand-light text-slate-900 dark:text-white font-semibold'
                          : 'hover:bg-slate-100 dark:hover:bg-[#252b35] text-slate-700 dark:text-slate-300'
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setNewFaculty({
                              ...newFaculty,
                              coursesAssigned: [...newFaculty.coursesAssigned, c.code],
                            });
                          } else {
                            setNewFaculty({
                              ...newFaculty,
                              coursesAssigned: newFaculty.coursesAssigned.filter(
                                (code) => code !== c.code
                              ),
                            });
                          }
                        }}
                        className="rounded text-brand focus:ring-brand mt-0.5 shrink-0"
                      />
                      <span className="whitespace-normal break-words leading-snug">
                        {c.code}: {c.title}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setIsAddModalOpen(false)}
              className="no-theme-btn px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-brand hover:bg-brand-hover text-white text-xs font-bold transition-colors cursor-pointer"
            >
              Save Faculty Member
            </button>
          </div>
        </form>
      </RightSideModal>
    </div>
  );
};

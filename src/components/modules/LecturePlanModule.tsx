import React, { useState, useMemo, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ClipboardList,
  Plus,
  Check,
  X,
  Pencil,
  Trash2,
  Send,
  Calendar,
  BookOpen,
  Search,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ShieldAlert,
  Lock,
  User,
  Save,
  Filter,
  ArrowLeft,
  UserCheck,
  UserPlus,
  Bell,
  BellRing,
  CheckCheck,
  Users,
  Ban,
  Repeat,
  Upload,
  Sparkles,
  GraduationCap,
  Layers,
  Crown,
} from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { LecturePlanItem, LecturePlanStatus, TimetableSlot } from '../../types';
import { cn } from '../../lib/utils';
import { formatRealTimestamp } from '../../utils/timeHelpers';
import {
  LECTURE_PLAN_TIME_SLOTS,
  TIMETABLE_PROGRAMS,
  getSubjectsForProgramSemester,
  inferSlotProgramAndSemester,
  getLectureSlotDurationHours,
  isValidLecturePlanDuration,
  parseTimeToMinutes,
  slotOverlapsLunchBreak,
} from '../timetable/TimetableTypes';
import {
  validateManualLectureDate,
  getNextValidTeachingDateIso,
  capitalizeTopicFirstLetter,
} from '../../utils/syllabusScheduler';
import { SyllabusUploadModal } from './SyllabusUploadModal';

type StatusFilter = 'all' | LecturePlanStatus;

interface SubjectOption {
  code: string;
  name: string;
}

const CS_SEMESTER_SUBJECTS: Record<number, SubjectOption[]> = {
  1: [
    { code: 'CS101', name: 'Engineering Mathematics I' },
    { code: 'CS102', name: 'Programming for Problem Solving' },
    { code: 'CS103', name: 'Digital Logic & Fundamentals' },
    { code: 'CS104', name: 'Engineering Physics' },
    { code: 'CS105', name: 'C Programming Lab' },
    { code: 'CS106', name: 'Computer Hardware & Workshop Lab' },
  ],
  2: [
    { code: 'CS201', name: 'Engineering Mathematics II' },
    { code: 'CS202', name: 'Data Structures & Algorithms' },
    { code: 'CS203', name: 'Object-Oriented Programming' },
    { code: 'CS204', name: 'Discrete Mathematics' },
    { code: 'CS205', name: 'Data Structures Lab' },
    { code: 'CS206', name: 'Object-Oriented Programming Lab' },
  ],
  3: [
    { code: 'CS301', name: 'Computer Organization & Architecture' },
    { code: 'CS302', name: 'Operating Systems' },
    { code: 'CS303', name: 'Database Management Systems' },
    { code: 'CS304', name: 'Theory of Computation' },
    { code: 'CS305', name: 'Operating Systems Lab' },
    { code: 'CS306', name: 'DBMS Lab' },
  ],
  4: [
    { code: 'CS401', name: 'Design & Analysis of Algorithms' },
    { code: 'CS402', name: 'Computer Networks' },
    { code: 'CS403', name: 'Software Engineering' },
    { code: 'CS404', name: 'Microprocessors & Interfacing' },
    { code: 'CS405', name: 'Algorithms Lab' },
    { code: 'CS406', name: 'Computer Networks Lab' },
  ],
  5: [
    { code: 'CS501', name: 'Compiler Design' },
    { code: 'CS502', name: 'Artificial Intelligence' },
    { code: 'CS503', name: 'Web Technologies' },
    { code: 'CS504', name: 'Computer Graphics' },
    { code: 'CS505', name: 'Web Technologies Lab' },
    { code: 'CS506', name: 'Artificial Intelligence Lab' },
  ],
  6: [
    { code: 'CS601', name: 'Machine Learning' },
    { code: 'CS602', name: 'Cloud Computing' },
    { code: 'CS603', name: 'Information & Network Security' },
    { code: 'CS604', name: 'Mobile Application Development' },
    { code: 'CS605', name: 'Machine Learning Lab' },
    { code: 'CS606', name: 'Cloud & Security Lab' },
  ],
  7: [
    { code: 'CS701', name: 'Data Warehouse' },
    { code: 'CS702', name: 'Deep Learning' },
    { code: 'CS703', name: 'Distributed System' },
    { code: 'CS704', name: 'Big Data' },
    { code: 'CS705', name: 'Deep Learning Lab' },
    { code: 'CS706', name: 'Minor Project Lab' },
  ],
  8: [
    { code: 'CS801', name: 'Natural Language Processing' },
    { code: 'CS802', name: 'Blockchain & Decentralized Systems' },
    { code: 'CS803', name: 'Internet of Things' },
    { code: 'CS804', name: 'Software Testing & Quality Assurance' },
    { code: 'CS805', name: 'Major Project & Dissertation' },
    { code: 'CS806', name: 'Industrial Training Seminar' },
  ],
};

const getSubjectsForSemester = (sem: string | number | undefined): SubjectOption[] => {
  const num = typeof sem === 'number' ? sem : Number(sem);
  if (!Number.isFinite(num) || !CS_SEMESTER_SUBJECTS[num]) return [];
  return CS_SEMESTER_SUBJECTS[num];
};

const formatDisplayDate = (isoDate: string): { main: string; weekday: string } => {
  if (!isoDate) return { main: 'No Date', weekday: '' };
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) {
    return { main: isoDate, weekday: '' };
  }
  return {
    main: parsed.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }),
    weekday: parsed.toLocaleDateString('en-IN', { weekday: 'short' }),
  };
};

const formatTimestamp = (iso?: string): string => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const getWeekdayFromIsoDate = (isoDate: string): string => {
  if (!isoDate) return '';
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toLocaleDateString('en-US', { weekday: 'long' });
};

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

interface LecturePlanModuleProps {
  onBackToTimetable?: () => void;
}

export const LecturePlanModule: React.FC<LecturePlanModuleProps> = ({ onBackToTimetable }) => {
  const {
    role,
    currentUser,
    faculty,
    lecturePlans,
    timetableSlots,
    addLecturePlan,
    addLecturePlansBatch,
    updateLecturePlan,
    deleteLecturePlan,
    addNotification,
  } = useERP();

  const isDirector = role === 'Director';
  const [directorScope, setDirectorScope] = useState<'my_plan' | 'all_faculty'>(() => {
    if (role === 'Director' && typeof window !== 'undefined') {
      const pending = sessionStorage.getItem('omnicampus_director_inspect_lectureplan');
      if (pending) return 'all_faculty';
    }
    return 'my_plan';
  });
  const [pendingInspectFaculty, setPendingInspectFaculty] = useState<{
    name?: string;
    email?: string;
    uid?: string;
  } | null>(() => {
    if (role === 'Director' && typeof window !== 'undefined') {
      const raw = sessionStorage.getItem('omnicampus_director_inspect_lectureplan');
      if (raw) {
        sessionStorage.removeItem('omnicampus_director_inspect_lectureplan');
        try {
          return JSON.parse(raw);
        } catch {
          return null;
        }
      }
    }
    return null;
  });

  // Director gets full Faculty edit/manage capabilities in 'my_plan' mode,
  // and full Admin-grade oversight of all faculties in 'all_faculty' mode.
  const isFaculty = role === 'Faculty' || (isDirector && directorScope === 'my_plan');
  const isAdmin = role === 'Admin' || (isDirector && directorScope === 'all_faculty');
  const isStudent = role === 'Student';

  const todayIso = getLocalTodayIso();

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [courseFilter, setCourseFilter] = useState<string>('all');
  const [semesterFilter, setSemesterFilter] = useState<string>('all');
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [selectedTeacherKey, setSelectedTeacherKey] = useState<string>('all');

  // AI Syllabus Upload Modal (Faculty & Director personal mode)
  const [isSyllabusModalOpen, setIsSyllabusModalOpen] = useState(false);

  // Corner Replacement Requests Notification Popover / Drawer (Faculty only)
  const [isNotificationDrawerOpen, setIsNotificationDrawerOpen] = useState(false);
  const [notifTab, setNotifTab] = useState<'incoming' | 'accepted' | 'mine'>('incoming');

  // Inline Quick-Add Row State (Faculty only — mirrors Image 1 `+` cells)
  const [isDateInputActive, setIsDateInputActive] = useState(false);
  const [isTopicInputActive, setIsTopicInputActive] = useState(false);
  const [newDate, setNewDate] = useState(todayIso);
  const [newDurationHours, setNewDurationHours] = useState<1 | 2>(1);
  const [newTimeSlot, setNewTimeSlot] = useState<string>(LECTURE_PLAN_TIME_SLOTS[0].label);
  const [newTopic, setNewTopic] = useState('');
  const [newUnit, setNewUnit] = useState('Unit 1');
  const [newProgram, setNewProgram] = useState<string>('B.Tech CSE');
  const [newSemester, setNewSemester] = useState<string>('7');
  const [newSubjectName, setNewSubjectName] = useState<string>('');
  const [addError, setAddError] = useState<string | null>(null);
  const [isSubmittingNew, setIsSubmittingNew] = useState(false);

  const dateInputRef = useRef<HTMLInputElement>(null);
  const topicInputRef = useRef<HTMLInputElement>(null);

  // Inline Edit State (Faculty only)
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editDurationHours, setEditDurationHours] = useState<1 | 2>(1);
  const [editTimeSlot, setEditTimeSlot] = useState('');
  const [editTopic, setEditTopic] = useState('');
  const [editUnit, setEditUnit] = useState('');
  const [editProgram, setEditProgram] = useState<string>('B.Tech CSE');
  const [editSemester, setEditSemester] = useState<string>('7');
  const [editSubjectName, setEditSubjectName] = useState<string>('');

  const unitSuggestions = useMemo(() => {
    const defaults = ['Unit 1', 'Unit 2', 'Unit 3', 'Unit 4', 'Unit 5'];
    const seen = new Set<string>();
    const list: string[] = [];
    lecturePlans.forEach((p) => {
      const u = (p.unit || '').trim();
      if (u && !seen.has(u.toLowerCase())) {
        seen.add(u.toLowerCase());
        list.push(u);
      }
    });
    defaults.forEach((u) => {
      if (!seen.has(u.toLowerCase())) {
        seen.add(u.toLowerCase());
        list.push(u);
      }
    });
    return list;
  }, [lecturePlans]);

  const resolveLectureUnit = (unit?: string): string => {
    const trimmed = (unit || '').trim();
    return trimmed || 'Unit 1';
  };

  const renderUnitBadge = (unit?: string) => (
    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-700/50 text-[11px] font-bold max-w-full">
      <Layers className="w-3 h-3 shrink-0" />
      <span className="break-words">{resolveLectureUnit(unit)}</span>
    </span>
  );

  const activeFilterSubjects = useMemo(() => {
    if (semesterFilter === 'all') return [];
    const semNum = Number(semesterFilter);
    if (!Number.isFinite(semNum)) return [];
    const catalog = getSubjectsForProgramSemester(
      semNum,
      courseFilter === 'all' ? 'B.Tech CSE' : courseFilter
    );
    return catalog.length > 0 ? catalog : getSubjectsForSemester(semesterFilter);
  }, [semesterFilter, courseFilter]);

  const newRowSubjects = useMemo(() => {
    const semNum = Number(newSemester);
    const catalog = getSubjectsForProgramSemester(semNum, newProgram);
    return catalog.length > 0 ? catalog : getSubjectsForSemester(newSemester);
  }, [newSemester, newProgram]);

  const editRowSubjects = useMemo(() => {
    const semNum = Number(editSemester);
    const catalog = getSubjectsForProgramSemester(semNum, editProgram);
    return catalog.length > 0 ? catalog : getSubjectsForSemester(editSemester);
  }, [editSemester, editProgram]);

  // Cross (✕) Reason / Cover Request Box State (Faculty only)
  const [reasonTargetId, setReasonTargetId] = useState<string | null>(null);
  const [reasonMode, setReasonMode] = useState<'cover' | 'missed'>('cover');
  const [reasonText, setReasonText] = useState('');
  const [coverTimeSlot, setCoverTimeSlot] = useState<string>(LECTURE_PLAN_TIME_SLOTS[0].label);
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [isSavingReason, setIsSavingReason] = useState(false);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);

  // Feedback banner
  const [feedbackBanner, setFeedbackBanner] = useState<{
    type: 'success' | 'warning' | 'info';
    message: string;
  } | null>(null);

  const showFeedback = (type: 'success' | 'warning' | 'info', message: string) => {
    setFeedbackBanner({ type, message });
    window.setTimeout(() => {
      setFeedbackBanner((prev) => (prev?.message === message ? null : prev));
    }, 4500);
  };

  // Faculty identity helpers
  const currentFacultyUid = (currentUser.uid || '').trim();
  const currentFacultyId = (currentUser.idNumber || '').trim().toLowerCase();
  const currentFacultyEmail = (currentUser.email || '').trim().toLowerCase();
  const currentFacultyName = (currentUser.name || '').trim().toLowerCase();

  const isCurrentUserLectureOwner = (item: LecturePlanItem): boolean => {
    if (item.facultyUid && currentFacultyUid && item.facultyUid === currentFacultyUid) return true;
    if (item.facultyEmail && currentFacultyEmail && item.facultyEmail.trim().toLowerCase() === currentFacultyEmail) return true;
    if (!item.facultyUid && item.facultyName && currentFacultyName && item.facultyName.trim().toLowerCase() === currentFacultyName) return true;
    return false;
  };

  const isCurrentUserSubstitute = (item: LecturePlanItem): boolean => {
    if (item.substituteStatus !== 'accepted') return false;
    if (item.substituteFacultyUid && currentFacultyUid && item.substituteFacultyUid === currentFacultyUid) return true;
    if (item.substituteFacultyEmail && currentFacultyEmail && item.substituteFacultyEmail.trim().toLowerCase() === currentFacultyEmail) return true;
    if (!item.substituteFacultyUid && item.substituteFacultyName && currentFacultyName && item.substituteFacultyName.trim().toLowerCase() === currentFacultyName) return true;
    return false;
  };

  const getTeacherCanonicalKey = (name?: string, email?: string, uid?: string): string => {
    const cleanEmail = (email || '').trim().toLowerCase();
    if (cleanEmail) return `email:${cleanEmail}`;
    const cleanUid = (uid || '').trim();
    if (cleanUid) return `uid:${cleanUid}`;
    return `name:${(name || 'Unknown Faculty').trim().toLowerCase()}`;
  };

  // Sort lecture plans chronologically by date, then createdAt
  const sortedPlans = useMemo(() => {
    return [...lecturePlans].sort((a, b) => {
      const dateCmp = (a.date || '').localeCompare(b.date || '');
      if (dateCmp !== 0) return dateCmp;
      return (a.createdAt || '').localeCompare(b.createdAt || '');
    });
  }, [lecturePlans]);

  // Build unified Teachers Directory for Admin (and Student) filtering
  const teacherDirectory = useMemo(() => {
    type TeacherEntry = {
      key: string;
      name: string;
      email: string;
      uid: string;
      department: string;
      subjects: Set<string>;
      ownedCount: number;
      replacementCount: number;
    };

    const byKey = new Map<string, TeacherEntry>();

    const upsertTeacher = (params: {
      name?: string;
      email?: string;
      uid?: string;
      department?: string;
      subject?: string;
    }): TeacherEntry => {
      const key = getTeacherCanonicalKey(params.name, params.email, params.uid);
      // Also match by email or exact name if already present under a slightly different key
      let existing = byKey.get(key);
      if (!existing && params.email) {
        const cleanEmail = params.email.trim().toLowerCase();
        existing = Array.from(byKey.values()).find((t) => t.email && t.email.toLowerCase() === cleanEmail);
      }
      if (!existing && params.name) {
        const cleanName = params.name.trim().toLowerCase();
        existing = Array.from(byKey.values()).find((t) => t.name.toLowerCase() === cleanName);
      }
      if (!existing) {
        existing = {
          key,
          name: (params.name || 'Faculty Member').trim(),
          email: (params.email || '').trim(),
          uid: (params.uid || '').trim(),
          department: (params.department || '').trim(),
          subjects: new Set<string>(),
          ownedCount: 0,
          replacementCount: 0,
        };
        byKey.set(key, existing);
      } else {
        if (!existing.email && params.email) existing.email = params.email.trim();
        if (!existing.uid && params.uid) existing.uid = params.uid.trim();
        if (!existing.department && params.department) existing.department = params.department.trim();
      }
      if (params.subject && params.subject.trim()) {
        existing.subjects.add(params.subject.trim());
      }
      return existing;
    };

    // 1. Seed from registered Faculty directory
    faculty.forEach((f) => {
      const entry = upsertTeacher({
        name: f.name,
        email: f.email,
        uid: f.id,
        department: f.department,
      });
      (f.coursesAssigned || []).forEach((c) => {
        if (c && c.trim()) entry.subjects.add(c.trim());
      });
    });

    // 2. Seed subjects from timetable slots
    timetableSlots.forEach((slot) => {
      if (slot.type === 'Break' || !slot.instructor) return;
      upsertTeacher({
        name: slot.instructor,
        email: slot.facultyEmail,
        department: slot.department,
        subject: slot.courseTitle || slot.courseCode,
      });
    });

    // 3. Aggregate lecture plans ownership & replacements
    sortedPlans.forEach((item) => {
      const owner = upsertTeacher({
        name: item.facultyName,
        email: item.facultyEmail,
        uid: item.facultyUid,
        department: item.department,
        subject: item.courseTitle || item.courseCode,
      });
      owner.ownedCount += 1;

      if (item.substituteStatus === 'accepted' && item.substituteFacultyName) {
        const sub = upsertTeacher({
          name: item.substituteFacultyName,
          email: item.substituteFacultyEmail,
          uid: item.substituteFacultyUid,
          department: item.department,
        });
        sub.replacementCount += 1;
      }
    });

    return Array.from(byKey.values())
      .map((t) => ({
        ...t,
        subjectsList: Array.from(t.subjects),
      }))
      .sort((a, b) => {
        if (b.ownedCount !== a.ownedCount) return b.ownedCount - a.ownedCount;
        return a.name.localeCompare(b.name);
      });
  }, [faculty, timetableSlots, sortedPlans]);

  const selectedTeacherInfo = useMemo(
    () => teacherDirectory.find((t) => t.key === selectedTeacherKey) || null,
    [teacherDirectory, selectedTeacherKey]
  );

  // Apply deep-linked faculty selection when Director jumps from Attendance Monitor or Faculty Directory
  useEffect(() => {
    if (!isDirector || !pendingInspectFaculty || teacherDirectory.length === 0) return;
    const targetEmail = (pendingInspectFaculty.email || '').trim().toLowerCase();
    const targetUid = (pendingInspectFaculty.uid || '').trim();
    const targetName = (pendingInspectFaculty.name || '').trim().toLowerCase();

    const matched = teacherDirectory.find(
      (t) =>
        (targetUid && t.uid === targetUid) ||
        (targetEmail && t.email.toLowerCase() === targetEmail) ||
        (targetName && t.name.toLowerCase() === targetName)
    );
    if (matched) {
      setDirectorScope('all_faculty');
      setSelectedTeacherKey(matched.key);
    }
    setPendingInspectFaculty(null);
  }, [isDirector, pendingInspectFaculty, teacherDirectory]);

  const itemMatchesSelectedTeacher = (item: LecturePlanItem): boolean => {
    if (selectedTeacherKey === 'all' || !selectedTeacherInfo) return true;
    const itemEmail = (item.facultyEmail || '').trim().toLowerCase();
    const itemName = (item.facultyName || '').trim().toLowerCase();
    if (selectedTeacherInfo.uid && item.facultyUid && item.facultyUid === selectedTeacherInfo.uid) return true;
    if (selectedTeacherInfo.email && itemEmail && itemEmail === selectedTeacherInfo.email.toLowerCase()) return true;
    if (itemName && itemName === selectedTeacherInfo.name.toLowerCase()) return true;
    return false;
  };

  // STRICT FACULTY ISOLATION:
  // - Faculty ONLY see their own lecture plan rows (cannot view or edit any other faculty's plan).
  // - Admin sees ALL faculties' lecture plans (filterable by Teacher).
  // - Students see published lecture plans (filterable by Teacher / Semester / Subject).
  const myOwnedPlans = useMemo(() => {
    if (!isFaculty) return [] as LecturePlanItem[];
    return sortedPlans.filter((item) => isCurrentUserLectureOwner(item));
  }, [sortedPlans, isFaculty, currentFacultyUid, currentFacultyEmail, currentFacultyName]);

  const baseVisiblePlans = useMemo(() => {
    if (isFaculty) return myOwnedPlans;
    if (selectedTeacherKey === 'all') return sortedPlans;
    return sortedPlans.filter((item) => itemMatchesSelectedTeacher(item));
  }, [isFaculty, myOwnedPlans, sortedPlans, selectedTeacherKey, selectedTeacherInfo]);

  // Distinct subjects taught/planned by currently logged-in faculty (for quick subject switching)
  const myPlanSubjects = useMemo(() => {
    if (!isFaculty) return [] as string[];
    const set = new Set<string>();
    myOwnedPlans.forEach((p) => {
      if (p.courseTitle) set.add(p.courseTitle);
      else if (p.courseCode) set.add(p.courseCode);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [isFaculty, myOwnedPlans]);

  const resolveItemProgram = (item: LecturePlanItem): string => {
    if (item.program?.trim()) return item.program.trim();
    return inferSlotProgramAndSemester({
      courseCode: item.courseCode,
      semester: item.semester,
    }).program;
  };

  const availableCourses = useMemo(() => {
    const set = new Set<string>(TIMETABLE_PROGRAMS);
    baseVisiblePlans.forEach((p) => {
      if (p.program?.trim()) set.add(p.program.trim());
    });
    timetableSlots.forEach((s) => {
      const meta = inferSlotProgramAndSemester(s);
      if (meta.program) set.add(meta.program);
    });
    return Array.from(set);
  }, [baseVisiblePlans, timetableSlots]);

  // Filtered list for display (always built on top of role-isolated baseVisiblePlans)
  const filteredPlans = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matchedSubject =
      subjectFilter !== 'all'
        ? activeFilterSubjects.find((s) => s.name === subjectFilter)
        : undefined;

    return baseVisiblePlans.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (courseFilter !== 'all') {
        const itemProg = resolveItemProgram(item).toLowerCase();
        if (itemProg !== courseFilter.toLowerCase()) return false;
      }
      if (semesterFilter !== 'all' && String(item.semester || '') !== semesterFilter) return false;
      if (subjectFilter !== 'all') {
        const titleMatches = (item.courseTitle || '').toLowerCase() === subjectFilter.toLowerCase();
        const codeMatches = matchedSubject
          ? (item.courseCode || '').toLowerCase() === matchedSubject.code.toLowerCase()
          : (item.courseCode || '').toLowerCase() === subjectFilter.toLowerCase();
        if (!titleMatches && !codeMatches) return false;
      }
      if (!q) return true;
      return (
        item.topicName.toLowerCase().includes(q) ||
        (item.unit || '').toLowerCase().includes(q) ||
        (item.program || '').toLowerCase().includes(q) ||
        item.date.toLowerCase().includes(q) ||
        (item.courseCode || '').toLowerCase().includes(q) ||
        (item.courseTitle || '').toLowerCase().includes(q) ||
        (item.facultyName || '').toLowerCase().includes(q) ||
        (item.substituteFacultyName || '').toLowerCase().includes(q) ||
        (isAdmin && (item.missedReason || '').toLowerCase().includes(q))
      );
    });
  }, [
    baseVisiblePlans,
    statusFilter,
    courseFilter,
    semesterFilter,
    subjectFilter,
    activeFilterSubjects,
    searchQuery,
    isAdmin,
  ]);

  // Missed lectures directed to Admin (respects Admin's selected teacher filter)
  const missedReports = useMemo(() => {
    return baseVisiblePlans
      .filter((item) => item.status === 'missed')
      .sort((a, b) => (b.missedReportedAt || b.updatedAt || '').localeCompare(a.missedReportedAt || a.updatedAt || ''));
  }, [baseVisiblePlans]);

  // Current logged-in faculty's assigned timetable slots (used for syllabus scheduling & cover request conflicts)
  const myTimetableSlots = useMemo(() => {
    if (!isFaculty) return [] as TimetableSlot[];

    const normalizePersonName = (raw?: string): string =>
      (raw || '')
        .trim()
        .toLowerCase()
        .replace(/^(?:dr|prof|mr|ms|mrs|shri)\.?\s+/i, '')
        .replace(/\s+/g, ' ');

    const candidateIds = new Set<string>();
    const candidateEmails = new Set<string>();
    const candidateNames = new Set<string>();

    if (currentFacultyUid) candidateIds.add(currentFacultyUid.toLowerCase());
    if (currentFacultyId) candidateIds.add(currentFacultyId);
    if (currentFacultyEmail) candidateEmails.add(currentFacultyEmail);
    if (currentFacultyName) candidateNames.add(normalizePersonName(currentFacultyName));

    // Cross-reference registered faculty directory record (often holds the employeeId stored on TimetableSlot.facultyId)
    const matchedFacultyRecord = faculty.find((f) => {
      const fEmail = (f.email || '').trim().toLowerCase();
      const fId = (f.id || '').trim().toLowerCase();
      const fEmp = (f.employeeId || '').trim().toLowerCase();
      const fName = normalizePersonName(f.name);
      if (fEmail && candidateEmails.has(fEmail)) return true;
      if (fId && candidateIds.has(fId)) return true;
      if (fEmp && candidateIds.has(fEmp)) return true;
      if (fName && candidateNames.has(fName)) return true;
      return false;
    });

    if (matchedFacultyRecord) {
      if (matchedFacultyRecord.id) candidateIds.add(matchedFacultyRecord.id.trim().toLowerCase());
      if (matchedFacultyRecord.employeeId) candidateIds.add(matchedFacultyRecord.employeeId.trim().toLowerCase());
      if (matchedFacultyRecord.email) candidateEmails.add(matchedFacultyRecord.email.trim().toLowerCase());
      if (matchedFacultyRecord.name) candidateNames.add(normalizePersonName(matchedFacultyRecord.name));
    }

    return timetableSlots.filter((slot) => {
      const slotFacultyId = (slot.facultyId || '').trim().toLowerCase();
      if (slotFacultyId && candidateIds.has(slotFacultyId)) {
        return true;
      }
      const slotEmail = (slot.facultyEmail || '').trim().toLowerCase();
      if (slotEmail && candidateEmails.has(slotEmail)) {
        return true;
      }
      const slotInst = normalizePersonName(slot.instructor);
      if (slotInst) {
        for (const name of candidateNames) {
          if (name && (slotInst === name || slotInst.includes(name) || name.includes(slotInst))) {
            return true;
          }
        }
      }
      return false;
    });
  }, [timetableSlots, faculty, isFaculty, currentFacultyUid, currentFacultyId, currentFacultyEmail, currentFacultyName]);

  // Check if currently logged-in faculty has a class conflicting with a requested lecture's date & timeSlot
  const checkAvailabilityForLecture = (
    item: LecturePlanItem
  ): { available: boolean; weekday: string; conflictingSlot: TimetableSlot | null } => {
    const weekday = getWeekdayFromIsoDate(item.date);
    if (!weekday || !item.timeSlot) {
      return { available: true, weekday, conflictingSlot: null };
    }
    const reqRange = parseTimeToMinutes(item.timeSlot);
    const conflictingSlot =
      myTimetableSlots.find((slot) => {
        if (slot.day.toLowerCase() !== weekday.toLowerCase()) return false;
        if (slot.type === 'Break') return false;
        const slotRange = parseTimeToMinutes(slot.time);
        return Math.max(reqRange.start, slotRange.start) < Math.min(reqRange.end, slotRange.end);
      }) || null;

    return {
      available: !conflictingSlot,
      weekday,
      conflictingSlot,
    };
  };

  // Available non-lunch time slot choices strictly limited to 1-hour (60m) or 2-hour (120m) lectures
  const getTimeSlotOptionsForDate = (isoDate: string, durationHours?: 1 | 2): string[] => {
    const weekday = getWeekdayFromIsoDate(isoDate);
    const set = new Set<string>();
    if (weekday) {
      myTimetableSlots
        .filter((s) => {
          if (s.day.toLowerCase() !== weekday.toLowerCase() || s.type === 'Break') return false;
          if (slotOverlapsLunchBreak(s.time, s.durationMinutes)) return false;
          const hrs = getLectureSlotDurationHours(s.time);
          if (!hrs) return false;
          if (durationHours && hrs !== durationHours) return false;
          return true;
        })
        .forEach((s) => set.add(s.time));
    }
    LECTURE_PLAN_TIME_SLOTS.filter((p) => !durationHours || p.durationHours === durationHours).forEach((p) =>
      set.add(p.label)
    );
    return Array.from(set);
  };

  // Replacement requests FROM OTHER FACULTIES received inside the corner Notification Button (today & future only)
  const incomingOtherCoverRequests = useMemo(() => {
    if (!isFaculty) return [] as LecturePlanItem[];
    return sortedPlans
      .filter(
        (item) =>
          item.substituteStatus === 'requested' &&
          !isCurrentUserLectureOwner(item) &&
          !isPastDate(item.date)
      )
      .sort((a, b) => (b.substituteRequestedAt || b.updatedAt || '').localeCompare(a.substituteRequestedAt || a.updatedAt || ''));
  }, [sortedPlans, isFaculty, currentFacultyUid, currentFacultyEmail, currentFacultyName]);

  // Replacement lectures accepted by the currently logged-in faculty
  const myAcceptedReplacements = useMemo(() => {
    if (!isFaculty) return [] as LecturePlanItem[];
    return sortedPlans
      .filter((item) => isCurrentUserSubstitute(item))
      .sort((a, b) => (b.substituteAcceptedAt || b.updatedAt || '').localeCompare(a.substituteAcceptedAt || a.updatedAt || ''));
  }, [sortedPlans, isFaculty, currentFacultyUid, currentFacultyEmail, currentFacultyName]);

  // Current faculty's own outgoing cover requests & accepted covers
  const myOwnCoverActivity = useMemo(() => {
    if (!isFaculty) return [] as LecturePlanItem[];
    return myOwnedPlans
      .filter((item) => item.substituteStatus === 'requested' || item.substituteStatus === 'accepted')
      .sort((a, b) => (b.substituteAcceptedAt || b.substituteRequestedAt || b.updatedAt || '').localeCompare(a.substituteAcceptedAt || a.substituteRequestedAt || a.updatedAt || ''));
  }, [isFaculty, myOwnedPlans]);

  // Acknowledgements pending for the requesting faculty (active/non-past lectures)
  const pendingAcknowledgements = useMemo(() => {
    if (!isFaculty) return [] as LecturePlanItem[];
    return myOwnedPlans.filter(
      (item) =>
        item.substituteStatus === 'accepted' &&
        !item.substituteAcknowledged &&
        !isPastDate(item.date)
    );
  }, [isFaculty, myOwnedPlans]);

  const cornerNotificationCount = incomingOtherCoverRequests.length + pendingAcknowledgements.length;

  // Summary counts (computed strictly on role-isolated / teacher-filtered baseVisiblePlans)
  const counts = useMemo(() => {
    const total = baseVisiblePlans.length;
    const completed = baseVisiblePlans.filter((l) => l.status === 'completed').length;
    const missed = baseVisiblePlans.filter((l) => l.status === 'missed').length;
    const pending = baseVisiblePlans.filter((l) => l.status === 'pending').length;
    const covered = baseVisiblePlans.filter((l) => l.substituteStatus === 'accepted').length;
    const openRequests = baseVisiblePlans.filter((l) => l.substituteStatus === 'requested').length;
    const takenByAssigned = baseVisiblePlans.filter(
      (l) => l.status === 'completed' && l.substituteStatus !== 'accepted'
    ).length;
    return { total, completed, missed, pending, covered, openRequests, takenByAssigned };
  }, [baseVisiblePlans]);

  const activateDateAdd = () => {
    if (!isFaculty) return;
    setIsDateInputActive(true);
    setAddError(null);
    window.setTimeout(() => {
      dateInputRef.current?.focus();
    }, 30);
  };

  const activateTopicAdd = () => {
    if (!isFaculty) return;
    setIsTopicInputActive(true);
    setAddError(null);
    window.setTimeout(() => {
      topicInputRef.current?.focus();
    }, 30);
  };

  const handleQuickAddLecture = async (initialAction: 'pending' | 'completed' | 'open-reason' = 'pending') => {
    if (!isFaculty) return;
    if (!newDate.trim()) {
      setIsDateInputActive(true);
      setAddError('Please select a date of lecture.');
      return;
    }
    if (isPastDate(newDate.trim())) {
      setIsDateInputActive(true);
      setAddError('Cannot add a lecture on a past date. Please select today or a future date.');
      return;
    }
    const dateCheck = validateManualLectureDate(newDate.trim(), myTimetableSlots);
    if (!dateCheck.valid) {
      setIsDateInputActive(true);
      setAddError(dateCheck.reason || 'Selected date is not a valid teaching day.');
      return;
    }
    if (!newTopic.trim()) {
      setIsTopicInputActive(true);
      setAddError('Please enter the name of the lecture.');
      topicInputRef.current?.focus();
      return;
    }
    if (!isValidLecturePlanDuration(newTimeSlot)) {
      setIsDateInputActive(true);
      setAddError('Lecture duration in Lecture Plan can only be 1 hour or 2 hours.');
      return;
    }
    if (slotOverlapsLunchBreak(newTimeSlot)) {
      setIsDateInputActive(true);
      setAddError('Lectures cannot overlap the 01:00 PM - 02:00 PM Lunch Break.');
      return;
    }

    setAddError(null);
    setIsSubmittingNew(true);
    try {
      const selectedSubject = newRowSubjects.find((s) => s.name === newSubjectName);
      const effectiveSemester = newSemester ? Number(newSemester) : undefined;
      const created = await addLecturePlan({
        date: newDate.trim(),
        timeSlot: newTimeSlot || undefined,
        topicName: capitalizeTopicFirstLetter(newTopic.trim()),
        unit: resolveLectureUnit(newUnit),
        program: newProgram || 'B.Tech CSE',
        courseCode: selectedSubject?.code || undefined,
        courseTitle: selectedSubject?.name || (newSubjectName || undefined),
        semester: effectiveSemester,
        department: currentUser.department || 'Computer Science & Engineering',
        status: initialAction === 'completed' ? 'completed' : 'pending',
        completedAt: initialAction === 'completed' ? new Date().toISOString() : undefined,
        facultyUid: currentUser.uid || undefined,
        facultyName: currentUser.name,
        facultyEmail: currentUser.email,
        takenByFacultyUid: initialAction === 'completed' ? currentUser.uid || undefined : undefined,
        takenByFacultyName: initialAction === 'completed' ? currentUser.name : undefined,
        takenByFacultyEmail: initialAction === 'completed' ? currentUser.email : undefined,
      });

      if (!created) {
        setAddError('Cannot add a lecture on a past date. Please select today or a future date.');
        return;
      }

      setNewTopic('');
      setIsTopicInputActive(false);
      setIsDateInputActive(false);

      if (initialAction === 'open-reason') {
        setReasonTargetId(created.id);
        setReasonMode('cover');
        setCoverTimeSlot(
          created.timeSlot && isValidLecturePlanDuration(created.timeSlot)
            ? created.timeSlot
            : LECTURE_PLAN_TIME_SLOTS[0].label
        );
        setReasonText('');
        setReasonError(null);
        showFeedback('info', 'Lecture added. You can now raise a cover request to all faculty or submit a missed reason to Admin.');
      } else if (initialAction === 'completed') {
        showFeedback('success', 'Lecture added and marked completed (✓).');
      } else {
        showFeedback('success', 'Lecture added to the lecture plan.');
      }
    } catch {
      setAddError('Could not save lecture plan entry. Please try again.');
    } finally {
      setIsSubmittingNew(false);
    }
  };

  const handleMarkCompleted = async (item: LecturePlanItem) => {
    if (!isFaculty) return;
    if (!isCurrentUserLectureOwner(item) && !isCurrentUserSubstitute(item)) return;
    if (isPastDate(item.date)) {
      showFeedback('warning', 'Past-dated lectures cannot be modified.');
      return;
    }
    if (reasonTargetId === item.id) {
      setReasonTargetId(null);
      setReasonText('');
      setReasonError(null);
    }

    const nextStatus: LecturePlanStatus = item.status === 'completed' ? 'pending' : 'completed';
    const isCovered = item.substituteStatus === 'accepted' && Boolean(item.substituteFacultyName);

    await updateLecturePlan(item.id, {
      status: nextStatus,
      completedAt: nextStatus === 'completed' ? new Date().toISOString() : undefined,
      missedReason: undefined,
      missedReportedAt: undefined,
      takenByFacultyUid:
        nextStatus === 'completed'
          ? isCovered
            ? item.substituteFacultyUid
            : currentUser.uid || item.facultyUid
          : isCovered
          ? item.substituteFacultyUid
          : undefined,
      takenByFacultyName:
        nextStatus === 'completed'
          ? isCovered
            ? item.substituteFacultyName
            : currentUser.name
          : isCovered
          ? item.substituteFacultyName
          : undefined,
      takenByFacultyEmail:
        nextStatus === 'completed'
          ? isCovered
            ? item.substituteFacultyEmail
            : currentUser.email
          : isCovered
          ? item.substituteFacultyEmail
          : undefined,
    });

    if (nextStatus === 'completed') {
      showFeedback(
        'success',
        `Marked "${item.topicName}" as completed (✓) — recorded as taken by ${
          isCovered ? item.substituteFacultyName : currentUser.name
        }.`
      );
    } else {
      showFeedback('info', `Reset "${item.topicName}" status to pending.`);
    }
  };

  const handleOpenReasonBox = (item: LecturePlanItem, defaultMode: 'cover' | 'missed' = 'cover') => {
    if (!isFaculty || !isCurrentUserLectureOwner(item)) return;
    if (isPastDate(item.date)) {
      showFeedback('warning', 'Past-dated lectures cannot be modified.');
      return;
    }
    if (reasonTargetId === item.id && reasonMode === defaultMode) {
      setReasonTargetId(null);
      setReasonError(null);
      return;
    }
    setEditingId(null);
    setReasonTargetId(item.id);
    setReasonMode(defaultMode);
    const defaultSlots = getTimeSlotOptionsForDate(item.date);
    setCoverTimeSlot(
      item.timeSlot && isValidLecturePlanDuration(item.timeSlot)
        ? item.timeSlot
        : defaultSlots[0] || LECTURE_PLAN_TIME_SLOTS[0].label
    );
    setReasonText(
      defaultMode === 'cover'
        ? item.substituteReason || item.missedReason || ''
        : item.missedReason || ''
    );
    setReasonError(null);
  };

  // Broadcast Cover / Substitute Request to ALL Faculty Logins
  const handleRaiseCoverRequest = async (item: LecturePlanItem) => {
    if (!isFaculty) return;
    if (isPastDate(item.date)) {
      showFeedback('warning', 'Past-dated lectures cannot be modified.');
      return;
    }
    const trimmed = reasonText.trim();
    if (!coverTimeSlot) {
      setReasonError('Please choose the lecture time slot so other faculty availability can be checked.');
      return;
    }
    if (!isValidLecturePlanDuration(coverTimeSlot)) {
      setReasonError('Lecture duration can only be 1 hour or 2 hours.');
      return;
    }
    if (slotOverlapsLunchBreak(coverTimeSlot)) {
      setReasonError('Lectures cannot be scheduled during the 01:00 PM - 02:00 PM Lunch Break.');
      return;
    }
    if (!trimmed) {
      setReasonError('Please enter a short reason or handover note for available faculty.');
      return;
    }

    setIsSavingReason(true);
    setReasonError(null);
    try {
      const nowIso = new Date().toISOString();
      await updateLecturePlan(item.id, {
        timeSlot: coverTimeSlot,
        status: item.status === 'missed' ? 'pending' : item.status,
        substituteStatus: 'requested',
        substituteRequestedAt: nowIso,
        substituteReason: trimmed,
        substituteFacultyUid: undefined,
        substituteFacultyId: undefined,
        substituteFacultyName: undefined,
        substituteFacultyEmail: undefined,
        substituteAcceptedAt: undefined,
        substituteAcknowledged: false,
        substituteAcknowledgedAt: undefined,
        facultyUid: item.facultyUid || currentUser.uid || undefined,
        facultyName: item.facultyName || currentUser.name,
        facultyEmail: item.facultyEmail || currentUser.email,
      });

      const formatted = formatDisplayDate(item.date);
      // Broadcast to ALL faculty logins (no recipientId -> visible to every faculty account)
      addNotification({
        recipientRole: 'Faculty',
        title: `Lecture Cover Request • ${item.courseTitle || item.courseCode || item.topicName}`,
        desc: `${currentUser.name} is unable to take "${item.topicName}" on ${formatted.main} (${coverTimeSlot}). Available faculty with no class at this slot can take charge. Note: ${trimmed}`,
        time: formatRealTimestamp(Date.now()),
        read: false,
        type: 'substitute',
        metadata: {
          courseCode: item.courseCode,
          courseTitle: item.courseTitle || item.topicName,
          date: item.date,
          status: 'Cover Requested',
          markedBy: currentUser.name,
        },
      });

      // Inform Admin of the cover request
      addNotification({
        recipientRole: 'Admin',
        title: `Cover Request Raised • ${item.courseTitle || item.topicName}`,
        desc: `${currentUser.name} requested a substitute faculty for "${item.topicName}" on ${formatted.main} (${coverTimeSlot}). Reason: ${trimmed}`,
        time: formatRealTimestamp(Date.now()),
        read: false,
        type: 'substitute',
        metadata: {
          courseCode: item.courseCode,
          courseTitle: item.courseTitle || item.topicName,
          date: item.date,
          status: 'Cover Requested',
          markedBy: currentUser.name,
        },
      });

      setReasonTargetId(null);
      setReasonText('');
      showFeedback(
        'info',
        `Cover request for "${item.topicName}" (${coverTimeSlot}) broadcast to all faculty logins.`
      );
    } catch {
      setReasonError('Unable to broadcast cover request right now. Please try again.');
    } finally {
      setIsSavingReason(false);
    }
  };

  // Cancel an open cover request (Requester only)
  const handleCancelCoverRequest = async (item: LecturePlanItem) => {
    if (!isFaculty) return;
    if (isPastDate(item.date)) {
      showFeedback('warning', 'Past-dated lectures cannot be modified.');
      return;
    }
    setBusyActionId(item.id);
    try {
      await updateLecturePlan(item.id, {
        substituteStatus: 'none',
        substituteRequestedAt: undefined,
        substituteReason: undefined,
        substituteFacultyUid: undefined,
        substituteFacultyId: undefined,
        substituteFacultyName: undefined,
        substituteFacultyEmail: undefined,
        substituteAcceptedAt: undefined,
        substituteAcknowledged: undefined,
        substituteAcknowledgedAt: undefined,
      });
      showFeedback('info', `Cancelled cover request for "${item.topicName}".`);
    } finally {
      setBusyActionId(null);
    }
  };

  // Available Faculty Takes Charge of a Requested Lecture
  const handleTakeChargeOfLecture = async (item: LecturePlanItem) => {
    if (!isFaculty) return;
    if (isPastDate(item.date)) {
      showFeedback('warning', 'Cannot take charge of a past-dated lecture.');
      return;
    }
    if (isCurrentUserLectureOwner(item)) {
      showFeedback('warning', 'You cannot take charge of your own cover request.');
      return;
    }

    const availability = checkAvailabilityForLecture(item);
    if (!availability.available && availability.conflictingSlot) {
      showFeedback(
        'warning',
        `Schedule conflict: You already have ${availability.conflictingSlot.courseCode} (${availability.conflictingSlot.time}) on ${availability.weekday}.`
      );
      return;
    }

    setBusyActionId(item.id);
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

      const formatted = formatDisplayDate(item.date);
      const slotLabel = item.timeSlot ? ` (${item.timeSlot})` : '';

      // Direct Acknowledgement Notification to the Requesting Faculty
      addNotification({
        recipientRole: 'Faculty',
        recipientId: item.facultyEmail || item.facultyUid || undefined,
        title: `Acknowledgement: Lecture Covered • ${item.courseTitle || item.topicName}`,
        desc: `${currentUser.name} has accepted and taken charge of your lecture "${item.topicName}" scheduled on ${formatted.main}${slotLabel}.`,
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

      // Notify Admin so Admin knows which faculty took charge of the lecture
      addNotification({
        recipientRole: 'Admin',
        title: `Lecture Taken Over • ${item.courseTitle || item.topicName}`,
        desc: `${currentUser.name} took charge of ${item.facultyName}'s lecture "${item.topicName}" on ${formatted.main}${slotLabel}.`,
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

      showFeedback(
        'success',
        `You have taken charge of "${item.topicName}". Acknowledgement sent to ${item.facultyName} and logged for Admin.`
      );
    } finally {
      setBusyActionId(null);
    }
  };

  // Requesting Faculty Acknowledges Substitute Coverage
  const handleAcknowledgeCoverage = async (item: LecturePlanItem) => {
    if (!isFaculty) return;
    if (isPastDate(item.date)) {
      showFeedback('warning', 'Past-dated lectures cannot be modified.');
      return;
    }
    setBusyActionId(item.id);
    try {
      await updateLecturePlan(item.id, {
        substituteAcknowledged: true,
        substituteAcknowledgedAt: new Date().toISOString(),
      });
      showFeedback(
        'success',
        `Acknowledged that ${item.substituteFacultyName} has taken charge of "${item.topicName}".`
      );
    } finally {
      setBusyActionId(null);
    }
  };

  const handleSubmitMissedReason = async (item: LecturePlanItem) => {
    if (!isFaculty) return;
    if (isPastDate(item.date)) {
      showFeedback('warning', 'Past-dated lectures cannot be modified.');
      return;
    }
    const trimmed = reasonText.trim();
    if (!trimmed) {
      setReasonError('Please enter the reason why you were unable to take this lecture.');
      return;
    }

    setIsSavingReason(true);
    setReasonError(null);
    try {
      const reportedAt = new Date().toISOString();
      await updateLecturePlan(item.id, {
        status: 'missed',
        missedReason: trimmed,
        missedReportedAt: reportedAt,
        completedAt: undefined,
        facultyName: item.facultyName || currentUser.name,
        facultyEmail: item.facultyEmail || currentUser.email,
      });

      // Direct notification to Admin
      addNotification({
        recipientRole: 'Admin',
        title: `Missed Lecture Reason • ${item.courseCode || formatDisplayDate(item.date).main}`,
        desc: `${currentUser.name} was unable to take "${item.topicName}" on ${formatDisplayDate(item.date).main}. Reason: ${trimmed}`,
        time: formatRealTimestamp(Date.now()),
        read: false,
        type: 'warning',
        metadata: {
          courseCode: item.courseCode,
          courseTitle: item.courseTitle || item.topicName,
          date: item.date,
          status: 'Missed',
          markedBy: currentUser.name,
        },
      });

      setReasonTargetId(null);
      setReasonText('');
      showFeedback('warning', `Marked "${item.topicName}" as not taken (✕) and sent reason directly to Admin.`);
    } catch {
      setReasonError('Unable to submit reason right now. Please try again.');
    } finally {
      setIsSavingReason(false);
    }
  };

  const startInlineEdit = (item: LecturePlanItem) => {
    if (!isFaculty || !isCurrentUserLectureOwner(item)) return;
    if (isPastDate(item.date)) {
      showFeedback('warning', 'Past-dated lectures cannot be modified.');
      return;
    }
    setReasonTargetId(null);
    setEditingId(item.id);
    setEditDate(item.date);
    const existingHours = getLectureSlotDurationHours(item.timeSlot);
    const resolvedHours: 1 | 2 = existingHours === 2 ? 2 : 1;
    setEditDurationHours(resolvedHours);
    const validSlotsForDuration = getTimeSlotOptionsForDate(item.date, resolvedHours);
    setEditTimeSlot(
      item.timeSlot && existingHours === resolvedHours
        ? item.timeSlot
        : validSlotsForDuration[0] || LECTURE_PLAN_TIME_SLOTS[0].label
    );
    setEditTopic(item.topicName);
    setEditUnit(resolveLectureUnit(item.unit));
    const resolvedProg = resolveItemProgram(item);
    setEditProgram(resolvedProg);
    const semStr = item.semester ? String(item.semester) : '7';
    setEditSemester(semStr);
    const semSubjects = getSubjectsForProgramSemester(Number(semStr), resolvedProg);
    const matchedByTitleOrCode = semSubjects.find(
      (s) =>
        (item.courseTitle && s.name.toLowerCase() === item.courseTitle.toLowerCase()) ||
        (item.courseCode && s.code.toLowerCase() === item.courseCode.toLowerCase())
    );
    setEditSubjectName(matchedByTitleOrCode?.name || item.courseTitle || '');
  };

  const saveInlineEdit = async (item: LecturePlanItem) => {
    if (!isFaculty || !isCurrentUserLectureOwner(item)) return;
    if (isPastDate(item.date)) {
      setEditingId(null);
      showFeedback('warning', 'Past-dated lectures cannot be modified.');
      return;
    }
    if (!editDate.trim() || !editTopic.trim()) return;
    if (isPastDate(editDate.trim())) {
      showFeedback('warning', 'Cannot move a lecture to a past date. Please choose today or a future date.');
      return;
    }
    const dateCheck = validateManualLectureDate(editDate.trim(), myTimetableSlots);
    if (!dateCheck.valid) {
      showFeedback('warning', dateCheck.reason || 'Selected date is not a valid teaching day.');
      return;
    }
    if (!isValidLecturePlanDuration(editTimeSlot)) {
      showFeedback('warning', 'Lecture duration can only be 1 hour or 2 hours.');
      return;
    }
    const selectedSubject = editRowSubjects.find((s) => s.name === editSubjectName);
    await updateLecturePlan(item.id, {
      date: editDate.trim(),
      timeSlot: editTimeSlot || undefined,
      topicName: capitalizeTopicFirstLetter(editTopic.trim()),
      unit: resolveLectureUnit(editUnit),
      program: editProgram || 'B.Tech CSE',
      courseCode: selectedSubject?.code || undefined,
      courseTitle: selectedSubject?.name || (editSubjectName || undefined),
      semester: editSemester ? Number(editSemester) : undefined,
    });
    setEditingId(null);
    showFeedback('success', 'Lecture plan entry updated.');
  };

  const handleDeleteRow = async (item: LecturePlanItem) => {
    if (!isFaculty || !isCurrentUserLectureOwner(item)) return;
    if (isPastDate(item.date)) {
      showFeedback('warning', 'Past-dated lectures cannot be deleted.');
      return;
    }
    if (reasonTargetId === item.id) setReasonTargetId(null);
    if (editingId === item.id) setEditingId(null);
    await deleteLecturePlan(item.id);
    showFeedback('info', `Removed "${item.topicName}" from your lecture plan.`);
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200 pb-10">
      {onBackToTimetable && (
        <div className="flex items-center">
          <button
            type="button"
            id="back-to-timetable-btn"
            onClick={onBackToTimetable}
            className="theme-btn-soft inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span>Back to Class Timetable</span>
          </button>
        </div>
      )}

      {/* Compact Header Bar */}
      <div className="theme-header-banner relative rounded-2xl px-4 py-3 sm:px-5 sm:py-3.5 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {/* Left: Title + Quiet Scope Label (+ Director Switcher) */}
          <div className="flex items-center gap-3 min-w-0 flex-wrap">
            <div className="w-9 h-9 rounded-xl bg-brand-light dark:bg-[#29a19c]/25 border border-brand/25 dark:border-[#a3f7bf]/30 flex items-center justify-center text-brand dark:text-[#a3f7bf] shrink-0">
              <ClipboardList className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-slate-950 dark:text-white tracking-tight leading-tight truncate">
                {isFaculty
                  ? `${currentUser.name}'s Lecture Plan`
                  : isAdmin && selectedTeacherInfo
                  ? `${selectedTeacherInfo.name}'s Lecture Plan`
                  : isDirector
                  ? 'All Faculty Lecture Plans'
                  : 'Lecture Plan'}
              </h2>
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-300 mt-0.5 flex items-center gap-1.5">
                {isDirector ? (
                  <span>
                    {directorScope === 'my_plan'
                      ? 'Director personal plan'
                      : 'Director oversight · All faculty plans'}
                  </span>
                ) : isFaculty ? (
                  <span>Private plan · Only visible to you</span>
                ) : isAdmin ? (
                  <span>Admin view · All faculties &amp; replacements</span>
                ) : (
                  <span>Read-only schedule</span>
                )}
              </p>
            </div>

            {isDirector && (
              <div className="inline-flex items-center gap-1 p-0.5 rounded-xl bg-slate-100 dark:bg-[#2c363b] border border-slate-200 dark:border-[#55666d] sm:ml-2">
                <button
                  type="button"
                  onClick={() => setDirectorScope('my_plan')}
                  className={cn(
                    'no-theme-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer',
                    directorScope === 'my_plan'
                      ? 'bg-brand text-white shadow-xs'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-white/70 dark:hover:bg-[#3a474e]'
                  )}
                >
                  <User className="w-3 h-3" />
                  <span>My Plan</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDirectorScope('all_faculty')}
                  className={cn(
                    'no-theme-btn inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer',
                    directorScope === 'all_faculty'
                      ? 'bg-amber-600 text-white shadow-xs'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-white/70 dark:hover:bg-[#3a474e]'
                  )}
                >
                  <Users className="w-3 h-3" />
                  <span>All Faculty ({teacherDirectory.length})</span>
                </button>
              </div>
            )}
          </div>

          {/* Right: Inline Compact Stats Strip + Replacement Requests Button */}
          <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2.5 shrink-0">
            <div className="inline-flex items-center divide-x divide-slate-200/90 dark:divide-[#4a575e] rounded-xl bg-white/80 dark:bg-[#2c363b]/90 border border-slate-200/80 dark:border-[#4b5860] px-1 py-1">
              <div className="px-2.5 py-0.5 flex items-baseline gap-1.5">
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-300">Planned</span>
                <span className="text-sm font-extrabold tabular-nums text-slate-950 dark:text-white">
                  {counts.total}
                </span>
              </div>
              <div className="px-2.5 py-0.5 flex items-baseline gap-1.5">
                <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">Done</span>
                <span className="text-sm font-extrabold tabular-nums text-emerald-700 dark:text-emerald-300">
                  {counts.completed}
                </span>
              </div>
              <div className="px-2.5 py-0.5 flex items-baseline gap-1.5">
                <span className="text-[11px] font-medium text-violet-700 dark:text-violet-300">Replaced</span>
                <span className="text-sm font-extrabold tabular-nums text-violet-700 dark:text-violet-300">
                  {counts.covered}
                </span>
              </div>
              <div className="px-2.5 py-0.5 flex items-baseline gap-1.5">
                <span className="text-[11px] font-medium text-rose-700 dark:text-rose-300">Missed</span>
                <span className="text-sm font-extrabold tabular-nums text-rose-700 dark:text-rose-300">
                  {counts.missed}
                </span>
              </div>
            </div>

            {isFaculty && (
              <button
                type="button"
                id="lecture-plan-replacement-bell-btn"
                onClick={() => {
                  setIsNotificationDrawerOpen((prev) => !prev);
                  if (incomingOtherCoverRequests.length > 0) {
                    setNotifTab('incoming');
                  } else if (pendingAcknowledgements.length > 0) {
                    setNotifTab('mine');
                  }
                }}
                className={cn(
                  'no-theme-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition-all cursor-pointer',
                  cornerNotificationCount > 0
                    ? 'bg-amber-500 hover:bg-amber-600 border-amber-400 text-white'
                    : 'bg-white dark:bg-[#354146] hover:bg-slate-50 dark:hover:bg-[#3e4c52] border-slate-200 dark:border-[#55666d] text-slate-800 dark:text-white'
                )}
                title="View incoming lecture replacement requests"
                aria-label="Replacement Requests"
                aria-expanded={isNotificationDrawerOpen}
              >
                {cornerNotificationCount > 0 ? (
                  <BellRing className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Bell className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>Replacements</span>
                <span
                  className={cn(
                    'tabular-nums font-extrabold text-[11px]',
                    cornerNotificationCount > 0
                      ? 'text-white'
                      : 'text-slate-500 dark:text-slate-300'
                  )}
                >
                  {cornerNotificationCount}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* FACULTY CORNER NOTIFICATION DRAWER: Receives Replacement Requests from Other Faculties */}
      <AnimatePresence>
        {isFaculty && isNotificationDrawerOpen && (
          <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/45 backdrop-blur-[2px]">
            <div
              className="flex-1"
              onClick={() => setIsNotificationDrawerOpen(false)}
              aria-hidden="true"
            />
            <motion.aside
              initial={{ x: '100%', opacity: 0.8 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: '100%', opacity: 0.8 }}
              transition={{ type: 'spring', damping: 28, stiffness: 300 }}
              className="w-full max-w-lg bg-white dark:bg-[#2f393e] border-l border-slate-200 dark:border-[#55666d] shadow-2xl h-[100dvh] flex flex-col overflow-hidden"
            >
              {/* Drawer Header */}
              <div className="px-5 py-4 bg-slate-50 dark:bg-[#354146] border-b border-slate-200 dark:border-[#55666d] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/25 flex items-center justify-center shrink-0">
                    <BellRing className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm sm:text-base font-extrabold text-slate-950 dark:text-white truncate">
                      Replacement Request Alerts
                    </h3>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300">
                      Requests from other faculties needing a substitute when unable to take class
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsNotificationDrawerOpen(false)}
                  className="p-2 rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-[#435055] cursor-pointer"
                  aria-label="Close replacement notifications"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Drawer Tabs */}
              <div className="px-5 py-3 bg-white dark:bg-[#2f393e] border-b border-slate-200 dark:border-[#55666d] flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setNotifTab('incoming')}
                  className={cn(
                    'no-theme-btn flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-extrabold transition-colors cursor-pointer',
                    notifTab === 'incoming'
                      ? 'bg-amber-600 text-white shadow-xs'
                      : 'bg-slate-100 dark:bg-[#354146] text-slate-700 dark:text-slate-200 hover:bg-slate-200/80 dark:hover:bg-[#435055]'
                  )}
                >
                  <span>Incoming</span>
                  <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-black/15">
                    {incomingOtherCoverRequests.length}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setNotifTab('accepted')}
                  className={cn(
                    'no-theme-btn flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-extrabold transition-colors cursor-pointer',
                    notifTab === 'accepted'
                      ? 'bg-violet-600 text-white shadow-xs'
                      : 'bg-slate-100 dark:bg-[#354146] text-slate-700 dark:text-slate-200 hover:bg-slate-200/80 dark:hover:bg-[#435055]'
                  )}
                >
                  <span>Taken by Me</span>
                  <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-black/15">
                    {myAcceptedReplacements.length}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setNotifTab('mine')}
                  className={cn(
                    'no-theme-btn flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-extrabold transition-colors cursor-pointer',
                    notifTab === 'mine'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'bg-slate-100 dark:bg-[#354146] text-slate-700 dark:text-slate-200 hover:bg-slate-200/80 dark:hover:bg-[#435055]'
                  )}
                >
                  <span>My Requests</span>
                  <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-black/15">
                    {myOwnCoverActivity.length}
                  </span>
                </button>
              </div>

              {/* Drawer Body */}
              <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5">
                {notifTab === 'incoming' && (
                  <>
                    {incomingOtherCoverRequests.length === 0 ? (
                      <div className="py-12 text-center space-y-2">
                        <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-[#354146] text-slate-400 dark:text-slate-300 flex items-center justify-center mx-auto">
                          <Bell className="w-6 h-6" />
                        </div>
                        <p className="text-sm font-extrabold text-slate-800 dark:text-white">
                          No incoming replacement requests
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-300 max-w-xs mx-auto">
                          When another faculty member is unable to take their lecture and raises a request, it will appear here with your timetable availability check.
                        </p>
                      </div>
                    ) : (
                      incomingOtherCoverRequests.map((req) => {
                        const formatted = formatDisplayDate(req.date);
                        const availability = checkAvailabilityForLecture(req);

                        return (
                          <div
                            key={req.id}
                            className="rounded-2xl border-2 border-amber-200/90 dark:border-amber-500/35 bg-amber-50/40 dark:bg-[#354146] p-4 space-y-3"
                          >
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="inline-flex items-center gap-1 text-xs font-extrabold text-amber-800 dark:text-amber-200 bg-amber-500/15 px-2 py-0.5 rounded-md border border-amber-500/25">
                                  <Calendar className="w-3 h-3" />
                                  {formatted.main}
                                  {formatted.weekday ? ` (${formatted.weekday})` : ''}
                                </span>
                                {req.timeSlot && (
                                  <span className="inline-flex items-center gap-1 text-xs font-mono font-extrabold text-slate-800 dark:text-white bg-white dark:bg-[#2c363b] px-2 py-0.5 rounded-md border border-slate-200 dark:border-[#55666d]">
                                    <Clock className="w-3 h-3 text-brand dark:text-[#a3f7bf]" />
                                    {req.timeSlot}
                                  </span>
                                )}
                              </div>
                              {req.semester && (
                                <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-slate-200/80 dark:bg-[#435055] text-slate-700 dark:text-slate-200">
                                  Sem {req.semester}
                                </span>
                              )}
                            </div>

                            <div>
                              <p className="text-sm font-extrabold text-slate-950 dark:text-white">
                                {capitalizeTopicFirstLetter(req.topicName)}
                              </p>
                              <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                                {renderUnitBadge(req.unit)}
                              </div>
                              {(req.courseTitle || req.courseCode) && (
                                <p className="text-xs font-bold text-slate-600 dark:text-slate-300 mt-1">
                                  Subject: {req.courseTitle || req.courseCode}
                                  {req.courseTitle && req.courseCode ? ` (${req.courseCode})` : ''}
                                </p>
                              )}
                            </div>

                            <div className="rounded-xl bg-white dark:bg-[#2c363b] border border-slate-200/80 dark:border-[#55666d] p-2.5 text-xs text-slate-700 dark:text-slate-200">
                              <span className="font-extrabold text-slate-900 dark:text-white">
                                Requested by {req.facultyName}:
                              </span>{' '}
                              {req.substituteReason || 'Unable to take scheduled lecture.'}
                            </div>

                            <div className="pt-2 border-t border-amber-200/70 dark:border-[#55666d] flex items-center justify-between gap-2 flex-wrap">
                              {availability.available ? (
                                <>
                                  <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 px-2.5 py-1 rounded-lg border border-emerald-500/25">
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    Available (No Class)
                                  </span>
                                  <button
                                    type="button"
                                    disabled={busyActionId === req.id}
                                    onClick={() => handleTakeChargeOfLecture(req)}
                                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-60 text-white text-xs font-extrabold shadow-xs cursor-pointer transition-colors"
                                  >
                                    <UserCheck className="w-3.5 h-3.5" />
                                    <span>{busyActionId === req.id ? 'Accepting...' : 'Take Replacement'}</span>
                                  </button>
                                </>
                              ) : (
                                <>
                                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-700 dark:text-rose-300 bg-rose-500/10 px-2.5 py-1 rounded-lg border border-rose-500/25">
                                    <Ban className="w-3.5 h-3.5 shrink-0" />
                                    Busy: {availability.conflictingSlot?.courseCode} ({availability.conflictingSlot?.time})
                                  </span>
                                  <button
                                    type="button"
                                    disabled
                                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-200 dark:bg-[#2c363b] text-slate-500 dark:text-slate-400 text-xs font-bold cursor-not-allowed"
                                  >
                                    <span>Class Conflict</span>
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </>
                )}

                {notifTab === 'accepted' && (
                  <>
                    {myAcceptedReplacements.length === 0 ? (
                      <div className="py-12 text-center space-y-2">
                        <div className="w-12 h-12 rounded-2xl bg-violet-500/10 text-violet-600 dark:text-violet-300 flex items-center justify-center mx-auto">
                          <Repeat className="w-6 h-6" />
                        </div>
                        <p className="text-sm font-extrabold text-slate-800 dark:text-white">
                          No accepted replacements yet
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-300 max-w-xs mx-auto">
                          Lectures you accept on behalf of other faculty members appear here so you can mark them completed after teaching.
                        </p>
                      </div>
                    ) : (
                      myAcceptedReplacements.map((req) => {
                        const formatted = formatDisplayDate(req.date);
                        const isPastReq = isPastDate(req.date);
                        return (
                          <div
                            key={req.id}
                            className="rounded-2xl border-2 border-violet-300/80 dark:border-violet-500/40 bg-violet-50/70 dark:bg-violet-950/25 p-4 space-y-2.5"
                          >
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <span className="inline-flex items-center gap-1 text-xs font-extrabold text-white bg-violet-600 px-2.5 py-0.5 rounded-md">
                                <Repeat className="w-3 h-3" />
                                Replacement for {req.facultyName}
                              </span>
                              <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                                {formatted.main}
                                {req.timeSlot ? ` • ${req.timeSlot}` : ''}
                              </span>
                            </div>
                            <p className="text-sm font-extrabold text-slate-950 dark:text-white">
                              {capitalizeTopicFirstLetter(req.topicName)}
                            </p>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {renderUnitBadge(req.unit)}
                            </div>
                            {(req.courseTitle || req.courseCode) && (
                              <p className="text-xs font-bold text-violet-800 dark:text-violet-200">
                                Subject: {req.courseTitle || req.courseCode}
                                {req.semester ? ` • Sem ${req.semester}` : ''}
                              </p>
                            )}
                            <div className="pt-2 border-t border-violet-200/80 dark:border-violet-500/30 flex items-center justify-between gap-2">
                              <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                                {req.status === 'completed'
                                  ? 'Recorded as Taken by You ✓'
                                  : isPastReq
                                  ? 'Past lecture (locked)'
                                  : 'Click after delivering the lecture'}
                              </span>
                              {isPastReq ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-200 dark:bg-[#2c363b] text-slate-600 dark:text-slate-300 text-xs font-bold">
                                  <Lock className="w-3 h-3" />
                                  <span>{req.status === 'completed' ? 'Completed' : 'Past'}</span>
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleMarkCompleted(req)}
                                  className={cn(
                                    'no-theme-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold cursor-pointer transition-colors',
                                    req.status === 'completed'
                                      ? 'bg-emerald-600 text-white'
                                      : 'bg-white dark:bg-[#354146] border border-violet-300 dark:border-violet-500/40 text-violet-800 dark:text-violet-200 hover:bg-emerald-600 hover:text-white hover:border-emerald-600'
                                  )}
                                >
                                  <Check className="w-3.5 h-3.5 stroke-[3]" />
                                  <span>{req.status === 'completed' ? 'Completed ✓' : 'Mark Taken (✓)'}</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </>
                )}

                {notifTab === 'mine' && (
                  <>
                    {myOwnCoverActivity.length === 0 ? (
                      <div className="py-12 text-center space-y-2">
                        <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-[#354146] text-slate-400 dark:text-slate-300 flex items-center justify-center mx-auto">
                          <UserPlus className="w-6 h-6" />
                        </div>
                        <p className="text-sm font-extrabold text-slate-800 dark:text-white">
                          No outgoing replacement requests
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-300 max-w-xs mx-auto">
                          Click ✕ on any upcoming lecture in your plan to notify other available faculties.
                        </p>
                      </div>
                    ) : (
                      myOwnCoverActivity.map((item) => {
                        const formatted = formatDisplayDate(item.date);
                        const isAccepted = item.substituteStatus === 'accepted' && Boolean(item.substituteFacultyName);
                        const isPastItem = isPastDate(item.date);

                        return (
                          <div
                            key={item.id}
                            className={cn(
                              'rounded-2xl border-2 p-4 space-y-2.5',
                              isAccepted
                                ? 'border-emerald-300/80 dark:border-emerald-500/40 bg-emerald-50/50 dark:bg-[#354146]'
                                : 'border-amber-200/90 dark:border-amber-500/35 bg-amber-50/40 dark:bg-[#354146]'
                            )}
                          >
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <span
                                className={cn(
                                  'inline-flex items-center gap-1 text-xs font-extrabold px-2 py-0.5 rounded-md text-white',
                                  isAccepted ? 'bg-violet-600' : 'bg-amber-600'
                                )}
                              >
                                {isAccepted ? (
                                  <>
                                    <Repeat className="w-3 h-3" />
                                    Replacement by {item.substituteFacultyName}
                                  </>
                                ) : (
                                  <>
                                    <Clock className="w-3 h-3" />
                                    Awaiting Available Faculty
                                  </>
                                )}
                              </span>
                              <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                                {formatted.main}
                                {item.timeSlot ? ` • ${item.timeSlot}` : ''}
                              </span>
                            </div>
                            <p className="text-sm font-extrabold text-slate-950 dark:text-white">
                              {capitalizeTopicFirstLetter(item.topicName)}
                            </p>
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {renderUnitBadge(item.unit)}
                            </div>
                            <div className="pt-2 border-t border-slate-200/80 dark:border-[#55666d] flex items-center justify-between gap-2 flex-wrap">
                              {isAccepted ? (
                                item.substituteAcknowledged ? (
                                  <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                                    <CheckCheck className="w-4 h-4" />
                                    Acknowledged
                                  </span>
                                ) : isPastItem ? (
                                  <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-500 dark:text-slate-300">
                                    <Lock className="w-3.5 h-3.5" />
                                    Past lecture (locked)
                                  </span>
                                ) : (
                                  <>
                                    <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                                      Accepted by {item.substituteFacultyName}
                                    </span>
                                    <button
                                      type="button"
                                      disabled={busyActionId === item.id}
                                      onClick={() => handleAcknowledgeCoverage(item)}
                                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer"
                                    >
                                      <CheckCheck className="w-3.5 h-3.5" />
                                      Acknowledge
                                    </button>
                                  </>
                                )
                              ) : (
                                <>
                                  <span className="text-xs font-bold text-amber-700 dark:text-amber-300">
                                    Sent to all faculty notifications
                                  </span>
                                  {isPastItem ? (
                                    <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-500 dark:text-slate-300">
                                      <Lock className="w-3.5 h-3.5" />
                                      Past (Locked)
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={busyActionId === item.id}
                                      onClick={() => handleCancelCoverRequest(item)}
                                      className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#2c363b] border border-slate-300 dark:border-[#55666d] text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                                    >
                                      Cancel Request
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </>
                )}
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Feedback Banner */}
      <AnimatePresence>
        {feedbackBanner && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className={cn(
              'rounded-2xl px-4 py-3 border flex items-center justify-between gap-3 text-sm font-bold shadow-xs',
              feedbackBanner.type === 'success' &&
                'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-700/60 text-emerald-800 dark:text-emerald-200',
              feedbackBanner.type === 'warning' &&
                'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-700/60 text-rose-800 dark:text-rose-200',
              feedbackBanner.type === 'info' &&
                'bg-blue-50 dark:bg-blue-950/50 border-blue-200 dark:border-blue-700/60 text-blue-800 dark:text-blue-200'
            )}
          >
            <div className="flex items-center gap-2.5">
              {feedbackBanner.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : feedbackBanner.type === 'warning' ? (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              ) : (
                <Clock className="w-4 h-4 shrink-0" />
              )}
              <span>{feedbackBanner.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setFeedbackBanner(null)}
              className="p-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              aria-label="Dismiss message"
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* FACULTY ACKNOWLEDGEMENT BANNER: Requesting faculty receives instant acknowledgement when a replacement takes charge */}
      {isFaculty && pendingAcknowledgements.length > 0 && (
        <div className="bg-white dark:bg-[#435055] rounded-3xl border-2 border-emerald-300/90 dark:border-emerald-500/40 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 bg-emerald-50/90 dark:bg-emerald-950/35 border-b border-emerald-200/80 dark:border-emerald-500/25 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                <CheckCheck className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-slate-950 dark:text-white">
                  Replacement Acknowledgement Received
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  An available faculty member has accepted and taken charge of your requested lecture.
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-emerald-600 text-white text-xs font-extrabold self-start sm:self-center">
              {pendingAcknowledgements.length} Pending Ack
            </span>
          </div>

          <div className="p-4 sm:p-5 space-y-3">
            {pendingAcknowledgements.map((item) => {
              const formatted = formatDisplayDate(item.date);
              return (
                <div
                  key={item.id}
                  className="rounded-2xl border border-emerald-200/80 dark:border-emerald-500/30 bg-emerald-50/50 dark:bg-[#354146] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="inline-flex items-center gap-1 text-xs font-extrabold px-2 py-0.5 rounded-md bg-violet-600 text-white">
                        <Repeat className="w-3.5 h-3.5" />
                        Replacement by {item.substituteFacultyName}
                      </span>
                      <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                        {formatted.main}
                        {item.timeSlot ? ` • ${item.timeSlot}` : ''}
                      </span>
                    </div>
                    <p className="text-sm font-extrabold text-slate-950 dark:text-white">
                      {capitalizeTopicFirstLetter(item.topicName)}
                      {item.courseTitle ? ` — ${item.courseTitle}` : ''}
                    </p>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {renderUnitBadge(item.unit)}
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      {item.substituteFacultyName}
                      {item.substituteFacultyEmail ? ` (${item.substituteFacultyEmail})` : ''} accepted charge
                      {item.substituteAcceptedAt ? ` on ${formatTimestamp(item.substituteAcceptedAt)}` : ''}.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busyActionId === item.id}
                    onClick={() => handleAcknowledgeCoverage(item)}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-extrabold shadow-xs cursor-pointer transition-colors shrink-0"
                  >
                    <CheckCheck className="w-4 h-4" />
                    <span>{busyActionId === item.id ? 'Saving...' : 'Acknowledge'}</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ADMIN TEACHERS FILTER BAR: Switch between All Faculties or inspect an individual teacher's separate Lecture Plan */}
      {isAdmin && (
        <div className="theme-section-card rounded-3xl p-4 sm:p-5 shadow-xs space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-brand dark:text-[#a3f7bf] shrink-0" />
              <h3 className="text-sm font-extrabold text-slate-950 dark:text-white">
                Filter by Teacher / Faculty Lecture Plan
              </h3>
            </div>
            <span className="text-xs font-bold text-slate-500 dark:text-slate-300">
              {selectedTeacherInfo
                ? `Showing ${selectedTeacherInfo.name}'s separate lecture plan (${baseVisiblePlans.length} ${
                    baseVisiblePlans.length === 1 ? 'lecture' : 'lectures'
                  })`
                : `Showing all ${teacherDirectory.length} ${
                    teacherDirectory.length === 1 ? 'teacher' : 'teachers'
                  } (${sortedPlans.length} total lectures)`}
            </span>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setSelectedTeacherKey('all')}
              className={cn(
                'no-theme-btn inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl text-xs font-extrabold border transition-all cursor-pointer',
                selectedTeacherKey === 'all'
                  ? 'bg-brand text-white border-brand shadow-xs'
                  : 'bg-slate-50 dark:bg-[#354146] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-[#55666d] hover:border-brand/50'
              )}
            >
              <Users className="w-3.5 h-3.5" />
              <span>All Teachers</span>
              <span
                className={cn(
                  'px-1.5 py-0.5 rounded-md text-[10px] font-extrabold',
                  selectedTeacherKey === 'all'
                    ? 'bg-white/20 text-white'
                    : 'bg-slate-200 dark:bg-[#2c363b] text-slate-700 dark:text-slate-200'
                )}
              >
                {sortedPlans.length}
              </span>
            </button>

            {teacherDirectory.map((teacher) => {
              const isActive = selectedTeacherKey === teacher.key;
              return (
                <button
                  key={teacher.key}
                  type="button"
                  onClick={() => setSelectedTeacherKey(teacher.key)}
                  className={cn(
                    'no-theme-btn inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl text-xs font-extrabold border transition-all cursor-pointer text-left',
                    isActive
                      ? 'bg-brand text-white border-brand shadow-xs'
                      : 'bg-slate-50 dark:bg-[#354146] text-slate-800 dark:text-slate-100 border-slate-200 dark:border-[#55666d] hover:border-brand/50'
                  )}
                >
                  <User className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate max-w-[160px]">{teacher.name}</span>
                  {teacher.subjectsList.length > 0 && (
                    <span
                      className={cn(
                        'hidden md:inline truncate max-w-[140px] text-[10px] font-bold px-1.5 py-0.5 rounded-md',
                        isActive
                          ? 'bg-white/15 text-white'
                          : 'bg-brand-light/75 dark:bg-[#2c363b] text-brand-dark dark:text-[#a3f7bf]'
                      )}
                    >
                      {teacher.subjectsList[0]}
                      {teacher.subjectsList.length > 1 ? ` +${teacher.subjectsList.length - 1}` : ''}
                    </span>
                  )}
                  <span
                    className={cn(
                      'px-1.5 py-0.5 rounded-md text-[10px] font-extrabold',
                      isActive
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-200 dark:bg-[#2c363b] text-slate-700 dark:text-slate-200'
                    )}
                  >
                    {teacher.ownedCount}
                  </span>
                  {teacher.replacementCount > 0 && (
                    <span
                      className={cn(
                        'px-1.5 py-0.5 rounded-md text-[10px] font-extrabold',
                        isActive
                          ? 'bg-violet-300/30 text-white'
                          : 'bg-violet-500/15 text-violet-700 dark:text-violet-300'
                      )}
                      title={`Took ${teacher.replacementCount} replacement lecture(s)`}
                    >
                      +{teacher.replacementCount} Rep
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ADMIN SECTION 1: Full Lecture Plan Delivery & Faculty Coverage Ledger */}
      {isAdmin && (
        <div className="bg-white dark:bg-[#435055] rounded-3xl border-2 border-brand/30 dark:border-[#62757d] shadow-xs overflow-hidden">
          <div className="px-5 py-4 bg-brand-light/70 dark:bg-[#354146] border-b border-brand/20 dark:border-[#55666d] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-brand text-white flex items-center justify-center shrink-0">
                <Users className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-slate-950 dark:text-white">
                  Lecture Delivery &amp; Faculty Coverage Details
                  {selectedTeacherInfo ? ` — ${selectedTeacherInfo.name}` : ' (All Teachers)'}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Shows which faculty took every lecture. Replaced classes are highlighted in violet with &ldquo;Replacement by&rdquo;.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2.5 py-1 rounded-xl bg-emerald-600 text-white text-xs font-extrabold">
                {counts.takenByAssigned} Assigned Taken
              </span>
              <span className="px-2.5 py-1 rounded-xl bg-violet-600 text-white text-xs font-extrabold">
                {counts.covered} Replacement Taken
              </span>
              {counts.openRequests > 0 && (
                <span className="px-2.5 py-1 rounded-xl bg-amber-600 text-white text-xs font-extrabold">
                  {counts.openRequests} Open Requests
                </span>
              )}
            </div>
          </div>

          <div className="p-4 sm:p-5">
            {baseVisiblePlans.length === 0 ? (
              <div className="py-6 text-center text-slate-500 dark:text-slate-300 text-sm">
                {selectedTeacherInfo
                  ? `No lectures planned yet for ${selectedTeacherInfo.name}.`
                  : 'No lecture plan records available yet. Faculty entries and replacement handovers will appear here automatically.'}
              </div>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-[#55666d]">
                <table className="w-full border-collapse min-w-[760px] text-left">
                  <thead>
                    <tr className="bg-slate-100/90 dark:bg-[#354146] text-[11px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-[#55666d]">
                      <th className="px-3.5 py-3">Subject &amp; Lecture Topic</th>
                      <th className="px-3.5 py-3">Date &amp; Slot</th>
                      <th className="px-3.5 py-3">Scheduled Faculty</th>
                      <th className="px-3.5 py-3">Lecture Taken By</th>
                      <th className="px-3.5 py-3">Delivery / Replacement Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-[#55666d] text-xs">
                    {baseVisiblePlans.map((entry) => {
                      const formatted = formatDisplayDate(entry.date);
                      const isSubstituted =
                        entry.substituteStatus === 'accepted' && Boolean(entry.substituteFacultyName);
                      const isCoverRequested = entry.substituteStatus === 'requested';
                      const actualFacultyName = isSubstituted
                        ? entry.substituteFacultyName
                        : entry.status === 'completed'
                        ? entry.takenByFacultyName || entry.facultyName
                        : null;

                      return (
                        <tr
                          key={`admin-log-${entry.id}`}
                          className={cn(
                            'transition-colors',
                            isSubstituted
                              ? 'bg-violet-50/90 dark:bg-violet-950/35 border-l-4 border-l-violet-500 hover:bg-violet-100/70 dark:hover:bg-violet-950/45'
                              : 'bg-white dark:bg-[#435055] hover:bg-slate-50/80 dark:hover:bg-[#3c484d]'
                          )}
                        >
                          <td className="px-3.5 py-3 align-top">
                            <p className="font-extrabold text-slate-950 dark:text-white">
                              {capitalizeTopicFirstLetter(entry.topicName)}
                            </p>
                            <div className="flex items-center gap-1.5 flex-wrap mt-1">
                              {renderUnitBadge(entry.unit)}
                              {entry.program && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#354146] text-slate-700 dark:text-slate-200">
                                  {entry.program}
                                </span>
                              )}
                              {(entry.courseTitle || entry.courseCode) && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-brand-light/85 dark:bg-[#354146] text-brand-dark dark:text-[#a3f7bf]">
                                  {entry.courseTitle || entry.courseCode}
                                </span>
                              )}
                              {entry.semester && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#354146] text-slate-700 dark:text-slate-200">
                                  Sem {entry.semester}
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-3.5 py-3 align-top whitespace-nowrap">
                            <p className="font-extrabold text-slate-900 dark:text-white">
                              {formatted.main}
                              {formatted.weekday ? ` (${formatted.weekday})` : ''}
                            </p>
                            {entry.timeSlot && (
                              <p className="text-[11px] font-mono font-bold text-slate-500 dark:text-slate-300 mt-0.5">
                                {entry.timeSlot}
                              </p>
                            )}
                          </td>
                          <td className="px-3.5 py-3 align-top">
                            <p className="font-bold text-slate-900 dark:text-white">
                              {entry.facultyName}
                            </p>
                            {entry.facultyEmail && (
                              <p className="text-[10px] text-slate-500 dark:text-slate-300">
                                {entry.facultyEmail}
                              </p>
                            )}
                          </td>
                          <td className="px-3.5 py-3 align-top">
                            {isSubstituted ? (
                              <div className="space-y-1">
                                <span className="inline-flex items-center gap-1.5 font-extrabold text-white bg-violet-600 px-2.5 py-1 rounded-lg shadow-xs">
                                  <Repeat className="w-3.5 h-3.5 shrink-0" />
                                  Replacement by {entry.substituteFacultyName}
                                </span>
                                <p className="text-[10px] font-bold text-violet-800 dark:text-violet-200">
                                  {entry.substituteAcknowledged
                                    ? 'Acknowledged by Scheduled Faculty ✓'
                                    : 'Acknowledgement Sent to Requester'}
                                </p>
                              </div>
                            ) : actualFacultyName ? (
                              <div className="space-y-0.5">
                                <span className="inline-flex items-center gap-1 font-extrabold text-emerald-800 dark:text-emerald-200 bg-emerald-500/15 px-2.5 py-0.5 rounded-lg border border-emerald-500/25">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  {actualFacultyName}
                                </span>
                                <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-300">
                                  Assigned Faculty
                                </p>
                              </div>
                            ) : isCoverRequested ? (
                              <span className="inline-flex items-center gap-1 font-bold text-amber-800 dark:text-amber-200 bg-amber-500/15 px-2 py-0.5 rounded-md border border-amber-500/25">
                                <BellRing className="w-3 h-3" />
                                Awaiting Replacement Faculty
                              </span>
                            ) : entry.status === 'missed' ? (
                              <span className="inline-flex items-center gap-1 font-bold text-rose-700 dark:text-rose-300 bg-rose-500/10 px-2 py-0.5 rounded-md border border-rose-500/25">
                                <X className="w-3 h-3" />
                                Not Taken (Missed)
                              </span>
                            ) : (
                              <span className="text-slate-600 dark:text-slate-300 font-semibold">
                                {entry.facultyName} (Scheduled)
                              </span>
                            )}
                          </td>
                          <td className="px-3.5 py-3 align-top">
                            {entry.status === 'completed' ? (
                              <div className="space-y-0.5">
                                <span
                                  className={cn(
                                    'inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-white font-extrabold text-[10px]',
                                    isSubstituted ? 'bg-violet-600' : 'bg-emerald-600'
                                  )}
                                >
                                  <Check className="w-3 h-3 stroke-[3]" />
                                  {isSubstituted ? 'Completed (Replacement)' : 'Completed'}
                                </span>
                                {entry.completedAt && (
                                  <p className="text-[10px] text-slate-500 dark:text-slate-300">
                                    {formatTimestamp(entry.completedAt)}
                                  </p>
                                )}
                              </div>
                            ) : isSubstituted ? (
                              <div className="space-y-0.5">
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-violet-600 text-white font-extrabold text-[10px]">
                                  <Repeat className="w-3 h-3" />
                                  Replacement Assigned
                                </span>
                                {entry.substituteAcceptedAt && (
                                  <p className="text-[10px] text-slate-500 dark:text-slate-300">
                                    {formatTimestamp(entry.substituteAcceptedAt)}
                                  </p>
                                )}
                              </div>
                            ) : isCoverRequested ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-600 text-white font-extrabold text-[10px]">
                                Replacement Requested
                              </span>
                            ) : entry.status === 'missed' ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-600 text-white font-extrabold text-[10px]">
                                Missed
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-200 dark:bg-[#354146] text-slate-700 dark:text-slate-200 font-extrabold text-[10px]">
                                Scheduled
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ADMIN SECTION 2: Missed Lecture Reasons Directed to Admin */}
      {isAdmin && (
        <div className="bg-white dark:bg-[#435055] rounded-3xl border-2 border-rose-200/90 dark:border-rose-500/35 shadow-xs overflow-hidden">
          <div className="px-5 py-4 bg-rose-50/80 dark:bg-rose-950/30 border-b border-rose-200/80 dark:border-rose-500/25 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-300 flex items-center justify-center shrink-0">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-slate-950 dark:text-white">
                  Faculty Missed Lecture Reasons (Directed to Admin)
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Every time a faculty member marks ✕ on a lecture, their explanation appears here immediately.
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-rose-600 text-white text-xs font-extrabold self-start sm:self-center">
              {missedReports.length} {missedReports.length === 1 ? 'Report' : 'Reports'}
            </span>
          </div>

          <div className="p-4 sm:p-5">
            {missedReports.length === 0 ? (
              <div className="py-6 text-center text-slate-500 dark:text-slate-300 text-sm">
                No missed lecture reasons have been submitted by faculty yet.
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                {missedReports.map((report) => {
                  const formatted = formatDisplayDate(report.date);
                  return (
                    <div
                      key={report.id}
                      className="rounded-2xl border border-rose-200/80 dark:border-rose-500/30 bg-slate-50/80 dark:bg-[#354146] p-4 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="inline-flex items-center gap-1 text-xs font-extrabold text-rose-700 dark:text-rose-300 bg-rose-500/10 px-2 py-0.5 rounded-md border border-rose-500/20">
                              <Calendar className="w-3 h-3" />
                              {formatted.main}
                            </span>
                            {(report.courseTitle || report.courseCode) && (
                              <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-brand-light/85 dark:bg-[#435055] text-brand-dark dark:text-slate-200 border border-brand/20 dark:border-[#55666d]">
                                {report.courseTitle || report.courseCode}
                              </span>
                            )}
                            {report.semester && (
                              <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-slate-200/80 dark:bg-[#435055] text-slate-700 dark:text-slate-200">
                                Sem {report.semester}
                              </span>
                            )}
                          </div>
                          <p className="text-sm font-extrabold text-slate-950 dark:text-white mt-1.5">
                            {capitalizeTopicFirstLetter(report.topicName)}
                          </p>
                          <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                            {renderUnitBadge(report.unit)}
                          </div>
                        </div>
                        <span className="w-7 h-7 rounded-lg bg-rose-600 text-white flex items-center justify-center shrink-0">
                          <X className="w-4 h-4 stroke-[3]" />
                        </span>
                      </div>

                      <div className="rounded-xl bg-white dark:bg-[#2c363b] border border-rose-200/70 dark:border-rose-500/25 p-3">
                        <p className="text-[11px] uppercase tracking-wider text-rose-600 dark:text-rose-300 font-extrabold mb-1">
                          Reason Submitted by Teacher
                        </p>
                        <p className="text-sm text-slate-900 dark:text-slate-100 leading-relaxed whitespace-pre-wrap">
                          {report.missedReason || 'No reason provided.'}
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-300 pt-0.5 flex-wrap">
                        <span className="inline-flex items-center gap-1.5 font-bold text-slate-700 dark:text-slate-200">
                          <User className="w-3.5 h-3.5 text-brand dark:text-[#a3f7bf]" />
                          {report.facultyName}
                          {report.department ? ` • ${report.department}` : ''}
                        </span>
                        {report.missedReportedAt && (
                          <span>Reported {formatTimestamp(report.missedReportedAt)}</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Search, Filters & Faculty Quick Action Bar */}
      <div className="theme-section-card rounded-3xl p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="relative flex-1 min-w-0 w-full xl:max-w-md">
            <Search className="w-4 h-4 text-slate-400 dark:text-slate-300 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search lecture topic, date, subject, or faculty..."
              className="w-full pl-10 pr-4 py-2 text-sm"
            />
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Teacher Filter Dropdown (Admin & Students) */}
            {!isFaculty && (
              <div className="flex items-center gap-1.5 w-full sm:w-auto min-w-0">
                <Users className="w-3.5 h-3.5 text-brand dark:text-[#a3f7bf] shrink-0" />
                <select
                  id="lecture-plan-teacher-select"
                  value={selectedTeacherKey}
                  onChange={(e) => setSelectedTeacherKey(e.target.value)}
                  aria-label="Filter by teacher"
                  className="py-1.5 px-2.5 text-xs font-bold rounded-xl w-full sm:w-auto sm:max-w-[220px]"
                >
                  <option value="all">All Teachers ({sortedPlans.length})</option>
                  {teacherDirectory.map((t) => (
                    <option key={t.key} value={t.key}>
                      {t.name} ({t.ownedCount})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Status Filter */}
            <div className="inline-flex items-center bg-brand-light/70 dark:bg-[#354146] p-1 rounded-xl border border-brand/20 dark:border-[#55666d]">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'pending', label: 'Pending' },
                  { id: 'completed', label: '✓ Done' },
                  { id: 'missed', label: '✕ Missed' },
                ] as { id: StatusFilter; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={cn(
                    'no-theme-btn px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer',
                    statusFilter === tab.id
                      ? 'bg-brand text-white shadow-xs'
                      : 'text-brand-dark/80 dark:text-slate-300 hover:text-brand-dark dark:hover:text-white'
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Course / Program Filter */}
            <div className="flex items-center gap-1.5 w-full sm:w-auto min-w-0">
              <GraduationCap className="w-3.5 h-3.5 text-brand dark:text-[#a3f7bf] shrink-0" />
              <select
                id="lecture-plan-course-select"
                value={courseFilter}
                onChange={(e) => {
                  const nextCourse = e.target.value;
                  setCourseFilter(nextCourse);
                  setSubjectFilter('all');
                  if (nextCourse !== 'all') {
                    setNewProgram(nextCourse);
                    setNewSubjectName('');
                  }
                }}
                aria-label="Filter by course"
                className="py-1.5 px-2.5 text-xs font-bold rounded-xl w-full sm:w-auto sm:max-w-[190px]"
              >
                <option value="all">All Courses</option>
                {availableCourses.map((prog) => (
                  <option key={prog} value={prog}>
                    {prog}
                  </option>
                ))}
              </select>
            </div>

            {/* Semester Filter */}
            <div className="flex items-center gap-1.5 w-full sm:w-auto min-w-0">
              <Filter className="w-3.5 h-3.5 text-brand dark:text-[#a3f7bf] shrink-0" />
              <select
                id="lecture-plan-semester-select"
                value={semesterFilter}
                onChange={(e) => {
                  const nextSem = e.target.value;
                  setSemesterFilter(nextSem);
                  setSubjectFilter('all');
                  if (nextSem !== 'all') {
                    setNewSemester(nextSem);
                    setNewSubjectName('');
                  }
                }}
                aria-label="Filter by semester"
                className="py-1.5 px-2.5 text-xs font-bold rounded-xl w-full sm:w-auto"
              >
                <option value="all">All Semesters</option>
                {[1, 2, 3, 4, 5, 6, 7, 8].map((sem) => (
                  <option key={sem} value={String(sem)}>
                    Semester {sem}
                  </option>
                ))}
              </select>
            </div>

            {/* Semester-Specific Subject Dropdown */}
            <div className="flex items-center gap-1.5 w-full sm:w-auto min-w-0">
              <BookOpen className="w-3.5 h-3.5 text-brand dark:text-[#a3f7bf] shrink-0" />
              <select
                id="lecture-plan-subject-select"
                value={subjectFilter}
                disabled={semesterFilter === 'all'}
                onChange={(e) => {
                  const nextSub = e.target.value;
                  setSubjectFilter(nextSub);
                  if (nextSub !== 'all' && semesterFilter !== 'all') {
                    setNewSemester(semesterFilter);
                    setNewSubjectName(nextSub);
                  }
                }}
                aria-label="Filter by subject"
                className="py-1.5 px-2.5 text-xs font-bold rounded-xl w-full sm:w-auto sm:max-w-[230px] disabled:opacity-60"
              >
                {semesterFilter === 'all' ? (
                  <option value="all">Select Semester for Subjects</option>
                ) : (
                  <>
                    <option value="all">All Sem {semesterFilter} Subjects</option>
                    {activeFilterSubjects.map((sub) => (
                      <option key={sub.code} value={sub.name}>
                        {sub.name}
                      </option>
                    ))}
                  </>
                )}
              </select>
            </div>

            {/* Faculty Syllabus Upload & Auto-Schedule Trigger */}
            {isFaculty && (
              <button
                type="button"
                id="lecture-plan-upload-syllabus-btn"
                onClick={() => setIsSyllabusModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold shadow-xs cursor-pointer transition-all"
              >
                <Upload className="w-3.5 h-3.5 shrink-0" />
                <span>Upload Syllabus</span>
              </button>
            )}

            {/* Faculty Add Trigger */}
            {isFaculty && (
              <button
                type="button"
                onClick={() => {
                  const safeNextDate = getNextValidTeachingDateIso(todayIso, myTimetableSlots);
                  setNewDate(safeNextDate);
                  setIsDateInputActive(true);
                  setIsTopicInputActive(true);
                  window.setTimeout(() => topicInputRef.current?.focus(), 40);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand hover:bg-brand-hover text-white text-xs font-extrabold shadow-xs cursor-pointer transition-all"
              >
                <Plus className="w-4 h-4 stroke-[2.5]" />
                <span>Add Lecture</span>
              </button>
            )}
          </div>
        </div>

        {/* Faculty Subject Quick-Switcher (only shows subjects belonging to THIS faculty's private plan) */}
        {isFaculty && myPlanSubjects.length > 0 && (
          <div className="flex items-center gap-2 flex-wrap pt-1">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-300">
              Your Subjects:
            </span>
            <button
              type="button"
              onClick={() => setSubjectFilter('all')}
              className={cn(
                'no-theme-btn px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors cursor-pointer',
                subjectFilter === 'all'
                  ? 'bg-brand text-white border-brand'
                  : 'bg-slate-50 dark:bg-[#354146] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-[#55666d]'
              )}
            >
              All ({myOwnedPlans.length})
            </button>
            {myPlanSubjects.map((subName) => {
              const subCount = myOwnedPlans.filter(
                (p) => (p.courseTitle || p.courseCode || '').toLowerCase() === subName.toLowerCase()
              ).length;
              const isSelected = subjectFilter.toLowerCase() === subName.toLowerCase();
              return (
                <button
                  key={subName}
                  type="button"
                  onClick={() => setSubjectFilter(isSelected ? 'all' : subName)}
                  className={cn(
                    'no-theme-btn px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors cursor-pointer',
                    isSelected
                      ? 'bg-brand text-white border-brand'
                      : 'bg-slate-50 dark:bg-[#354146] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-[#55666d] hover:border-brand/50'
                  )}
                >
                  {subName} ({subCount})
                </button>
              );
            })}
          </div>
        )}

        {/* Active Filter Notice when saved lecture plans exist outside current filter */}
        {baseVisiblePlans.length > 0 && filteredPlans.length === 0 && (
          <div className="flex items-center justify-between gap-3 flex-wrap rounded-2xl px-4 py-2.5 bg-brand-light/70 dark:bg-[#354146] border border-brand/25 dark:border-[#55666d] text-xs">
            <span className="font-bold text-slate-800 dark:text-slate-100">
              {baseVisiblePlans.length} saved {baseVisiblePlans.length === 1 ? 'lecture plan' : 'lecture plans'} found, hidden by your active filter.
            </span>
            <button
              type="button"
              onClick={() => {
                setCourseFilter('all');
                setSemesterFilter('all');
                setSubjectFilter('all');
                setStatusFilter('all');
                setSearchQuery('');
              }}
              className="px-3 py-1 rounded-lg bg-brand hover:bg-brand-hover text-white font-extrabold cursor-pointer transition-colors"
            >
              Show All Lectures
            </button>
          </div>
        )}

        {/* =================================================================
            LECTURE PLAN LIST TABLE — 6-COLUMN STRUCTURE WITH DATE AFTER TOPIC NAME
            | S. No. | Name of Lecture | Date of Lecture | Lecture Taken By | ✓ | ✕ |
            ================================================================= */}
        <div className="overflow-x-auto rounded-2xl border-2 border-slate-300 dark:border-[#62757d]">
          <table className="w-full border-collapse min-w-[780px]">
            <thead>
              <tr className="bg-slate-100 dark:bg-[#354146] text-slate-900 dark:text-white border-b-2 border-slate-300 dark:border-[#62757d]">
                <th className="w-16 px-3 py-3.5 text-center text-xs sm:text-sm font-extrabold uppercase tracking-wider border-r-2 border-slate-300 dark:border-[#62757d]">
                  S. No.
                </th>
                <th className="min-w-[320px] px-4 py-3.5 text-center text-xs sm:text-sm font-extrabold uppercase tracking-wider border-r-2 border-slate-300 dark:border-[#62757d]">
                  Name of Lecture
                </th>
                <th className="w-44 sm:w-52 px-4 py-3.5 text-center text-xs sm:text-sm font-extrabold uppercase tracking-wider border-r-2 border-slate-300 dark:border-[#62757d]">
                  Date of Lecture
                </th>
                <th className="w-52 sm:w-60 px-3.5 py-3.5 text-center text-xs sm:text-sm font-extrabold uppercase tracking-wider border-r-2 border-slate-300 dark:border-[#62757d]">
                  Lecture Taken By
                </th>
                <th
                  className="w-24 px-3 py-3.5 text-center text-xs sm:text-sm font-extrabold uppercase tracking-wider border-r-2 border-slate-300 dark:border-[#62757d]"
                  title="Mark Lecture Completed"
                >
                  <span className="inline-flex items-center justify-center gap-1 text-emerald-700 dark:text-emerald-300">
                    <Check className="w-4 h-4 stroke-[3]" />
                    <span className="hidden sm:inline">Done</span>
                  </span>
                </th>
                <th
                  className="w-24 px-3 py-3.5 text-center text-xs sm:text-sm font-extrabold uppercase tracking-wider"
                  title="Unable to Take Lecture (Request Replacement or Notify Admin)"
                >
                  <span className="inline-flex items-center justify-center gap-1 text-rose-700 dark:text-rose-300">
                    <X className="w-4 h-4 stroke-[3]" />
                    <span className="hidden sm:inline">Missed</span>
                  </span>
                </th>
              </tr>
            </thead>

            <tbody className="divide-y-2 divide-slate-200 dark:divide-[#55666d] bg-white dark:bg-[#435055]">
              {filteredPlans.map((item, idx) => {
                const isPastLecture = isPastDate(item.date);
                const isEditing = isFaculty && !isPastLecture && editingId === item.id;
                const isReasonOpen = isFaculty && !isPastLecture && reasonTargetId === item.id;
                const formattedDate = formatDisplayDate(item.date);
                const isReplaced =
                  item.substituteStatus === 'accepted' && Boolean(item.substituteFacultyName);

                return (
                  <React.Fragment key={item.id}>
                    <tr
                      className={cn(
                        'transition-colors',
                        isReplaced
                          ? 'bg-violet-50/90 dark:bg-violet-950/35 border-l-4 border-l-violet-500 hover:bg-violet-100/70 dark:hover:bg-violet-950/45'
                          : item.status === 'completed'
                          ? 'bg-emerald-50/40 dark:bg-emerald-950/15'
                          : item.status === 'missed'
                          ? 'bg-rose-50/40 dark:bg-rose-950/15'
                          : 'hover:bg-slate-50/80 dark:hover:bg-[#3c484d]'
                      )}
                    >
                      {/* Column 1: S. No. */}
                      <td className="px-3 py-3.5 text-center font-extrabold text-sm sm:text-base text-slate-900 dark:text-white border-r-2 border-slate-200 dark:border-[#55666d] align-middle">
                        {idx + 1}.
                      </td>

                      {/* Column 2: Name of Lecture (Placed BEFORE Date of Lecture) */}
                      <td className="px-4 py-3.5 border-r-2 border-slate-200 dark:border-[#55666d] align-middle">
                        {isEditing ? (
                          <div className="space-y-2">
                            <input
                              type="text"
                              value={editTopic}
                              onChange={(e) => setEditTopic(e.target.value)}
                              placeholder="Enter lecture topic name..."
                              className="w-full px-3 py-1.5 text-sm font-bold"
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') saveInlineEdit(item);
                                if (e.key === 'Escape') setEditingId(null);
                              }}
                            />
                            <div className="flex items-center gap-2 flex-wrap">
                              <input
                                type="text"
                                list="lecture-unit-suggestions"
                                value={editUnit}
                                onChange={(e) => setEditUnit(e.target.value)}
                                placeholder="Unit (e.g. Unit I – Basics & Flow)"
                                aria-label="Edit lecture unit"
                                className="px-2.5 py-1 text-xs font-bold rounded-lg bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-700/50 w-48"
                              />
                              <select
                                value={editProgram}
                                onChange={(e) => {
                                  setEditProgram(e.target.value);
                                  setEditSubjectName('');
                                }}
                                aria-label="Edit lecture course"
                                className="px-2 py-1 text-xs font-bold rounded-lg"
                              >
                                {availableCourses.map((prog) => (
                                  <option key={prog} value={prog}>
                                    {prog}
                                  </option>
                                ))}
                              </select>
                              <select
                                value={editSemester}
                                onChange={(e) => {
                                  setEditSemester(e.target.value);
                                  setEditSubjectName('');
                                }}
                                aria-label="Edit lecture semester"
                                className="px-2 py-1 text-xs font-bold rounded-lg"
                              >
                                {[1, 2, 3, 4, 5, 6, 7, 8].map((sem) => (
                                  <option key={sem} value={String(sem)}>
                                    Semester {sem}
                                  </option>
                                ))}
                              </select>
                              <select
                                value={editSubjectName}
                                onChange={(e) => setEditSubjectName(e.target.value)}
                                aria-label="Edit lecture subject"
                                className="px-2 py-1 text-xs font-bold rounded-lg"
                              >
                                <option value="">Select Subject (Sem {editSemester})</option>
                                {editRowSubjects.map((sub) => (
                                  <option key={sub.code} value={sub.name}>
                                    {sub.name}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                onClick={() => saveInlineEdit(item)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-brand text-white text-xs font-bold cursor-pointer"
                              >
                                <Save className="w-3.5 h-3.5" />
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingId(null)}
                                className="px-2.5 py-1 rounded-lg bg-slate-200 dark:bg-[#354146] text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="w-full space-y-2.5">
                            {/* Top Row: Lecture Title (full available width) + Compact Pencil/Trash (or Past lock badge) */}
                            <div className="flex items-start justify-between gap-2.5 w-full">
                              <p
                                className={cn(
                                  'flex-1 min-w-0 break-words text-sm sm:text-base font-extrabold leading-snug',
                                  isReplaced
                                    ? 'text-violet-950 dark:text-violet-100'
                                    : item.status === 'completed'
                                    ? 'text-emerald-950 dark:text-emerald-100'
                                    : 'text-slate-950 dark:text-white'
                                )}
                              >
                                {capitalizeTopicFirstLetter(item.topicName)}
                              </p>

                              {isFaculty && (
                                <div className="flex items-center gap-1 shrink-0">
                                  {isPastLecture ? (
                                    <span
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-[#354146] text-slate-500 dark:text-slate-300 border border-slate-200 dark:border-[#55666d] text-[10px] font-bold whitespace-nowrap"
                                      title="Past-dated lectures cannot be modified or deleted"
                                    >
                                      <Lock className="w-3 h-3 shrink-0" />
                                      <span>Past</span>
                                    </span>
                                  ) : (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => startInlineEdit(item)}
                                        className="no-theme-btn p-1.5 rounded-lg text-slate-500 dark:text-slate-300 hover:text-brand dark:hover:text-[#a3f7bf] hover:bg-brand-light/70 dark:hover:bg-[#354146] transition-colors cursor-pointer"
                                        title="Edit lecture"
                                        aria-label={`Edit ${item.topicName}`}
                                      >
                                        <Pencil className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteRow(item)}
                                        className="no-theme-btn p-1.5 rounded-lg text-slate-500 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                                        title="Delete lecture"
                                        aria-label={`Delete ${item.topicName}`}
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </>
                                  )}
                                </div>
                              )}
                            </div>

                            {/* Second Row: Unit, Course, Subject & Semester Badges */}
                            <div className="w-full flex items-center gap-2 flex-wrap text-[11px] font-bold text-slate-500 dark:text-slate-300">
                              {renderUnitBadge(item.unit)}
                              {item.program && (
                                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-slate-100 dark:bg-[#354146] text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-[#55666d] whitespace-nowrap">
                                    <GraduationCap className="w-3 h-3 shrink-0 text-brand dark:text-[#a3f7bf]" />
                                    <span>{item.program}</span>
                                  </span>
                                )}
                                {(item.courseTitle || item.courseCode) && (
                                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-brand-light/85 dark:bg-[#354146] text-brand-dark dark:text-[#a3f7bf] border border-brand/25 dark:border-[#55666d] max-w-full">
                                    <BookOpen className="w-3 h-3 shrink-0" />
                                    <span className="break-words">
                                      {item.courseTitle || item.courseCode}
                                      {item.courseTitle && item.courseCode ? ` (${item.courseCode})` : ''}
                                    </span>
                                  </span>
                                )}
                                {item.semester && (
                                  <span className="px-2.5 py-0.5 rounded-md bg-brand-light/65 dark:bg-[#354146] text-brand-dark dark:text-slate-200 border border-brand/20 dark:border-[#55666d] whitespace-nowrap">
                                    Sem {item.semester}
                                  </span>
                                )}
                              </div>

                            {/* Full-width Cover Request Open Callout (Faculty & Admin only) */}
                            {item.substituteStatus === 'requested' && !isStudent && (
                              <div className="w-full rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-300/80 dark:border-amber-500/35 px-3.5 py-2.5 text-xs text-amber-950 dark:text-amber-100 space-y-2 overflow-hidden">
                                <div className="flex items-start gap-1.5 w-full">
                                  <BellRing className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-700 dark:text-amber-300" />
                                  <span className="flex-1 min-w-0 font-extrabold uppercase tracking-wide text-[10px] leading-snug text-amber-800 dark:text-amber-300 break-words">
                                    Replacement Requested (Sent to Faculty Notifications)
                                  </span>
                                </div>
                                {item.substituteReason && (
                                  <p className="w-full text-xs leading-relaxed text-amber-900 dark:text-amber-100 break-words whitespace-normal">
                                    {item.substituteReason}
                                  </p>
                                )}
                                {isFaculty && isCurrentUserLectureOwner(item) && !isPastLecture && (
                                  <div className="pt-0.5 flex items-center justify-end">
                                    <button
                                      type="button"
                                      disabled={busyActionId === item.id}
                                      onClick={() => handleCancelCoverRequest(item)}
                                      className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#354146] border border-amber-300 dark:border-amber-600/50 text-amber-900 dark:text-amber-200 text-[11px] font-bold hover:bg-amber-100 cursor-pointer shrink-0"
                                    >
                                      Cancel Request
                                    </button>
                                  </div>
                                )}
                              </div>
                            )}

                            {/* Full-width Replacement Accepted Callout — Visible to Admin, Students, AND Faculty Owner */}
                            {isReplaced && (
                              <div className="w-full rounded-xl bg-violet-100/90 dark:bg-violet-950/50 border border-violet-300 dark:border-violet-500/45 px-3.5 py-2.5 text-xs text-violet-950 dark:text-violet-100 space-y-1.5 overflow-hidden">
                                <div className="flex items-start justify-between gap-2 flex-wrap w-full">
                                  <div className="flex-1 min-w-0 space-y-0.5">
                                    <div className="flex items-center gap-1.5 font-extrabold text-violet-800 dark:text-violet-200">
                                      <Repeat className="w-3.5 h-3.5 shrink-0" />
                                      <span className="break-words">Replacement by {item.substituteFacultyName}</span>
                                    </div>
                                    <p className="text-[11px] leading-relaxed text-violet-700 dark:text-violet-300 break-words">
                                      Scheduled Faculty: {item.facultyName}
                                      {!isStudent &&
                                        (item.substituteAcknowledged
                                          ? ' • Acknowledged ✓'
                                          : ' • Acknowledgement sent to requester')}
                                    </p>
                                  </div>
                                  {isFaculty &&
                                    isCurrentUserLectureOwner(item) &&
                                    !item.substituteAcknowledged &&
                                    !isPastLecture && (
                                      <button
                                        type="button"
                                        disabled={busyActionId === item.id}
                                        onClick={() => handleAcknowledgeCoverage(item)}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold cursor-pointer shrink-0"
                                      >
                                        <CheckCheck className="w-3.5 h-3.5 shrink-0" />
                                        <span>Acknowledge</span>
                                      </button>
                                    )}
                                </div>
                              </div>
                            )}

                            {/* Full-width Missed Reason Callout (Visible ONLY to Admin & Faculty; NOT Students) */}
                            {item.status === 'missed' && item.missedReason && !isStudent && (
                              <div className="w-full rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-900 dark:text-rose-100 space-y-1 overflow-hidden">
                                <span className="font-extrabold uppercase tracking-wider text-[10px] text-rose-700 dark:text-rose-300 block">
                                  {isAdmin ? 'Reason Received from Faculty:' : 'Reason Sent to Admin:'}
                                </span>
                                <p className="w-full leading-relaxed break-words whitespace-normal">
                                  {item.missedReason}
                                </p>
                              </div>
                            )}
                          </div>
                        )}
                      </td>

                      {/* Column 3: Date of Lecture (Shifted AFTER Name of Lecture) */}
                      <td className="px-4 py-3.5 text-center border-r-2 border-slate-200 dark:border-[#55666d] align-middle">
                        {isEditing ? (
                          <div className="space-y-1.5">
                            <input
                              type="date"
                              min={todayIso}
                              value={editDate}
                              onChange={(e) => setEditDate(e.target.value)}
                              className="w-full px-2.5 py-1.5 text-xs sm:text-sm font-bold"
                            />
                            {/* Strict 1 Hour / 2 Hours Duration Switch */}
                            <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-[#2c363a] border border-slate-200 dark:border-[#55666d]">
                              {([1, 2] as const).map((hrs) => (
                                <button
                                  key={hrs}
                                  type="button"
                                  onClick={() => {
                                    setEditDurationHours(hrs);
                                    const nextOpts = getTimeSlotOptionsForDate(editDate, hrs);
                                    if (nextOpts.length > 0 && !nextOpts.includes(editTimeSlot)) {
                                      setEditTimeSlot(nextOpts[0]);
                                    }
                                  }}
                                  className={cn(
                                    'no-theme-btn py-1 rounded-md text-[11px] font-extrabold transition-all cursor-pointer',
                                    editDurationHours === hrs
                                      ? 'bg-brand text-white shadow-2xs'
                                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                                  )}
                                >
                                  {hrs} {hrs === 1 ? 'Hour' : 'Hours'}
                                </button>
                              ))}
                            </div>
                            <select
                              value={editTimeSlot}
                              onChange={(e) => setEditTimeSlot(e.target.value)}
                              aria-label="Edit lecture time slot"
                              className="w-full px-2 py-1 text-[11px] font-bold rounded-lg"
                            >
                              {getTimeSlotOptionsForDate(editDate, editDurationHours).map((slotStr) => (
                                <option key={slotStr} value={slotStr}>
                                  {slotStr} ({editDurationHours} {editDurationHours === 1 ? 'hr' : 'hrs'})
                                </option>
                              ))}
                            </select>
                          </div>
                        ) : (
                          <div className="inline-flex flex-col items-center gap-0.5">
                            <span className="text-sm font-extrabold text-slate-900 dark:text-white">
                              {formattedDate.main}
                            </span>
                            {formattedDate.weekday && (
                              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-300">
                                {formattedDate.weekday}
                              </span>
                            )}
                            {item.timeSlot && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-[#354146] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-[#55666d] mt-0.5">
                                <Clock className="w-2.5 h-2.5 text-brand dark:text-[#a3f7bf]" />
                                {item.timeSlot}
                                {getLectureSlotDurationHours(item.timeSlot) && (
                                  <span className="text-brand dark:text-[#a3f7bf] font-extrabold">
                                    · {getLectureSlotDurationHours(item.timeSlot)}h
                                  </span>
                                )}
                              </span>
                            )}
                          </div>
                        )}
                      </td>

                      {/* Column 4: Lecture Taken By (Distinct Violet color for Replacement by Another Faculty in Admin & Student portals) */}
                      <td className="px-3.5 py-3.5 text-center border-r-2 border-slate-200 dark:border-[#55666d] align-middle">
                        {isReplaced ? (
                          <div className="inline-flex flex-col items-center gap-1">
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-violet-600 text-white text-xs font-extrabold shadow-xs">
                              <Repeat className="w-3.5 h-3.5 shrink-0" />
                              <span>Replacement by {item.substituteFacultyName}</span>
                            </span>
                            <span className="text-[11px] font-bold text-violet-800 dark:text-violet-200">
                              Scheduled: {item.facultyName}
                            </span>
                          </div>
                        ) : item.status === 'completed' ? (
                          <div className="inline-flex flex-col items-center gap-1">
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border border-emerald-500/30 text-xs font-extrabold">
                              <UserCheck className="w-3.5 h-3.5 shrink-0" />
                              <span>{item.takenByFacultyName || item.facultyName}</span>
                            </span>
                            <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                              Assigned Faculty
                            </span>
                          </div>
                        ) : item.status === 'missed' ? (
                          <div className="inline-flex flex-col items-center gap-1">
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30 text-xs font-extrabold">
                              <X className="w-3 h-3" />
                              Not Taken
                            </span>
                            <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                              {item.facultyName}
                            </span>
                          </div>
                        ) : item.substituteStatus === 'requested' && !isStudent ? (
                          <div className="inline-flex flex-col items-center gap-1">
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-amber-500/15 text-amber-800 dark:text-amber-200 border border-amber-500/30 text-[11px] font-extrabold">
                              <BellRing className="w-3 h-3" />
                              Replacement Pending
                            </span>
                            <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                              {item.facultyName}
                            </span>
                          </div>
                        ) : (
                          <div className="inline-flex flex-col items-center gap-0.5">
                            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-900 dark:text-white">
                              <User className="w-3.5 h-3.5 text-brand dark:text-[#a3f7bf] shrink-0" />
                              <span>{item.facultyName}</span>
                            </span>
                            <span className="text-[10px] font-bold text-slate-500 dark:text-slate-300">
                              Scheduled
                            </span>
                          </div>
                        )}
                      </td>

                      {/* Column 5: Tick (✓) — Lecture Completed */}
                      <td className="px-3 py-3.5 text-center border-r-2 border-slate-200 dark:border-[#55666d] align-middle">
                        {isFaculty && !isPastLecture ? (
                          <button
                            type="button"
                            onClick={() => handleMarkCompleted(item)}
                            className={cn(
                              'no-theme-btn w-11 h-11 rounded-xl inline-flex items-center justify-center border-2 transition-all cursor-pointer mx-auto',
                              item.status === 'completed'
                                ? 'bg-emerald-600 border-emerald-600 text-white shadow-sm scale-105'
                                : 'bg-white dark:bg-[#354146] border-slate-300 dark:border-[#62757d] text-slate-600 dark:text-slate-200 hover:border-emerald-500 hover:text-emerald-600 dark:hover:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/30'
                            )}
                            title={
                              item.status === 'completed'
                                ? 'Completed (Click to reset to pending)'
                                : 'Mark lecture as completed'
                            }
                            aria-label={`Mark ${item.topicName} as completed`}
                            aria-pressed={item.status === 'completed'}
                          >
                            <Check className="w-6 h-6 stroke-[3]" />
                          </button>
                        ) : (
                          <div
                            className={cn(
                              'w-10 h-10 rounded-xl inline-flex items-center justify-center border-2 mx-auto',
                              isFaculty && isPastLecture && 'opacity-75 cursor-not-allowed',
                              item.status === 'completed'
                                ? isReplaced
                                  ? 'bg-violet-600 border-violet-600 text-white shadow-xs'
                                  : 'bg-emerald-600 border-emerald-600 text-white shadow-xs'
                                : 'bg-slate-50 dark:bg-[#354146]/60 border-slate-200 dark:border-[#55666d] text-slate-400 dark:text-slate-300'
                            )}
                            title={
                              isFaculty && isPastLecture
                                ? 'Past-dated lectures cannot be modified'
                                : item.status === 'completed'
                                ? isReplaced
                                  ? `Completed (Replacement by ${item.substituteFacultyName})`
                                  : 'Lecture Completed'
                                : 'Not marked completed'
                            }
                          >
                            <Check className="w-5 h-5 stroke-[3]" />
                          </div>
                        )}
                      </td>

                      {/* Column 6: Cross (✕) — Unable to Take Lecture */}
                      <td className="px-3 py-3.5 text-center align-middle">
                        {isFaculty && !isPastLecture ? (
                          <button
                            type="button"
                            onClick={() => handleOpenReasonBox(item)}
                            className={cn(
                              'no-theme-btn w-11 h-11 rounded-xl inline-flex items-center justify-center border-2 transition-all cursor-pointer mx-auto',
                              item.status === 'missed' || isReasonOpen
                                ? 'bg-rose-600 border-rose-600 text-white shadow-sm scale-105'
                                : 'bg-white dark:bg-[#354146] border-slate-300 dark:border-[#62757d] text-slate-600 dark:text-slate-200 hover:border-rose-500 hover:text-rose-600 dark:hover:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/30'
                            )}
                            title={
                              item.status === 'missed'
                                ? 'Marked not taken — click to view/edit reason sent to Admin'
                                : 'Unable to take lecture — request replacement or notify Admin'
                            }
                            aria-label={`Mark ${item.topicName} not taken or request replacement`}
                            aria-pressed={item.status === 'missed'}
                          >
                            <X className="w-6 h-6 stroke-[3]" />
                          </button>
                        ) : (
                          <div
                            className={cn(
                              'w-10 h-10 rounded-xl inline-flex items-center justify-center border-2 mx-auto',
                              isFaculty && isPastLecture && 'opacity-75 cursor-not-allowed',
                              item.status === 'missed'
                                ? 'bg-rose-600 border-rose-600 text-white shadow-xs'
                                : 'bg-slate-50 dark:bg-[#354146]/60 border-slate-200 dark:border-[#55666d] text-slate-400 dark:text-slate-300'
                            )}
                            title={
                              isFaculty && isPastLecture
                                ? 'Past-dated lectures cannot be modified'
                                : item.status === 'missed'
                                ? 'Lecture Not Taken'
                                : 'Not marked missed'
                            }
                          >
                            <X className="w-5 h-5 stroke-[3]" />
                          </div>
                        )}
                      </td>
                    </tr>

                    {/* Faculty Unable-to-Take Drawer (Dual Mode: Raise Cover Request to All Faculty OR Send Missed Reason to Admin) */}
                    {isReasonOpen && (
                      <tr className={reasonMode === 'cover' ? 'bg-amber-50/90 dark:bg-[#2f393e]' : 'bg-rose-50/90 dark:bg-[#2f393e]'}>
                        <td
                          colSpan={6}
                          className={cn(
                            'p-4 sm:p-5 border-t',
                            reasonMode === 'cover'
                              ? 'border-amber-200 dark:border-amber-500/35'
                              : 'border-rose-200 dark:border-rose-500/35'
                          )}
                        >
                          <div className="max-w-3xl mx-auto space-y-3.5">
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex items-center gap-2.5">
                                <div
                                  className={cn(
                                    'w-8 h-8 rounded-xl text-white flex items-center justify-center shrink-0',
                                    reasonMode === 'cover' ? 'bg-amber-600' : 'bg-rose-600'
                                  )}
                                >
                                  {reasonMode === 'cover' ? (
                                    <UserPlus className="w-4 h-4" />
                                  ) : (
                                    <AlertTriangle className="w-4 h-4" />
                                  )}
                                </div>
                                <div>
                                  <h4 className="text-sm font-extrabold text-slate-950 dark:text-white">
                                    {reasonMode === 'cover'
                                      ? 'Request Substitute Faculty (Broadcast to All Faculty)'
                                      : 'Reason for Unable to Take Lecture (Directed to Admin)'}
                                  </h4>
                                  <p className="text-xs text-slate-600 dark:text-slate-300">
                                    Lecture: <span className="font-bold">{item.topicName}</span> &bull;{' '}
                                    {formattedDate.main}
                                  </p>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setReasonTargetId(null);
                                  setReasonError(null);
                                }}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white cursor-pointer"
                                aria-label="Close action box"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>

                            {/* Mode Switcher */}
                            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-white/90 dark:bg-[#354146] border border-slate-200 dark:border-[#55666d]">
                              <button
                                type="button"
                                onClick={() => {
                                  setReasonMode('cover');
                                  setReasonError(null);
                                }}
                                className={cn(
                                  'no-theme-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold transition-colors cursor-pointer',
                                  reasonMode === 'cover'
                                    ? 'bg-amber-600 text-white shadow-xs'
                                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                                )}
                              >
                                <UserPlus className="w-3.5 h-3.5" />
                                Request Substitute (All Faculty)
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setReasonMode('missed');
                                  setReasonError(null);
                                }}
                                className={cn(
                                  'no-theme-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold transition-colors cursor-pointer',
                                  reasonMode === 'missed'
                                    ? 'bg-rose-600 text-white shadow-xs'
                                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                                )}
                              >
                                <AlertTriangle className="w-3.5 h-3.5" />
                                Mark Missed &amp; Notify Admin
                              </button>
                            </div>

                            {/* Time Slot Selector when raising a Cover Request (for availability matching) */}
                            {reasonMode === 'cover' && (
                              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                                <label className="text-xs font-extrabold text-slate-700 dark:text-slate-200 shrink-0">
                                  Lecture Time Slot (1 hr or 2 hrs · Excludes 1–2 PM Lunch):
                                </label>
                                <select
                                  value={coverTimeSlot}
                                  onChange={(e) => setCoverTimeSlot(e.target.value)}
                                  className="px-3 py-1.5 text-xs font-bold rounded-xl"
                                >
                                  {getTimeSlotOptionsForDate(item.date).map((slotStr) => {
                                    const hrs = getLectureSlotDurationHours(slotStr);
                                    return (
                                      <option key={slotStr} value={slotStr}>
                                        {slotStr}{hrs ? ` (${hrs} ${hrs === 1 ? 'hr' : 'hrs'})` : ''}
                                      </option>
                                    );
                                  })}
                                </select>
                              </div>
                            )}

                            <textarea
                              rows={3}
                              value={reasonText}
                              onChange={(e) => {
                                setReasonText(e.target.value);
                                if (reasonError) setReasonError(null);
                              }}
                              placeholder={
                                reasonMode === 'cover'
                                  ? 'Add reason and handover instructions for available faculty (e.g., medical appointment — Unit 3 slides and attendance sheet are ready)...'
                                  : 'Enter why you were unable to take this lecture (e.g., medical leave, official academic duty, seminar conflict, emergency)...'
                              }
                              className="w-full p-3 text-sm rounded-xl"
                              autoFocus
                            />

                            {reasonError && (
                              <p className="text-xs font-bold text-rose-600 dark:text-rose-300">
                                {reasonError}
                              </p>
                            )}

                            <div className="flex items-center justify-between gap-3 flex-wrap">
                              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-300">
                                {reasonMode === 'cover'
                                  ? 'Broadcasts to all faculty logins. Any faculty member with no class at this time can take charge and send you an acknowledgement.'
                                  : 'Submitting will mark this lecture as ✕ and deliver your reason directly to the Admin.'}
                              </span>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReasonTargetId(null);
                                    setReasonError(null);
                                  }}
                                  className="px-3.5 py-2 rounded-xl bg-white dark:bg-[#354146] border border-slate-300 dark:border-[#55666d] text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer hover:bg-slate-50"
                                >
                                  Cancel
                                </button>
                                {reasonMode === 'cover' ? (
                                  <button
                                    type="button"
                                    disabled={isSavingReason}
                                    onClick={() => handleRaiseCoverRequest(item)}
                                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white text-xs font-extrabold shadow-xs cursor-pointer transition-colors"
                                  >
                                    <BellRing className="w-3.5 h-3.5" />
                                    <span>
                                      {isSavingReason
                                        ? 'Broadcasting...'
                                        : 'Broadcast Cover Request to All Faculty'}
                                    </span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={isSavingReason}
                                    onClick={() => handleSubmitMissedReason(item)}
                                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-xs font-extrabold shadow-xs cursor-pointer transition-colors"
                                  >
                                    <Send className="w-3.5 h-3.5" />
                                    <span>{isSavingReason ? 'Sending...' : 'Send Reason to Admin'}</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}

              {/* FACULTY INLINE "+" ADD ROW — Faithful to Image 1: | N. | + | + | ✓ | ✕ | */}
              {isFaculty && (
                <tr className="bg-slate-50/70 dark:bg-[#3a464b]">
                  {/* S. No. */}
                  <td className="px-3 py-4 text-center font-extrabold text-sm sm:text-base text-slate-600 dark:text-slate-200 border-r-2 border-slate-200 dark:border-[#55666d] align-middle">
                    {filteredPlans.length + 1}.
                  </td>

                  {/* Name of Lecture (+) — Placed BEFORE Date of Lecture */}
                  <td className="px-4 py-3.5 border-r-2 border-slate-200 dark:border-[#55666d] align-middle">
                    {isTopicInputActive || newTopic ? (
                      <div className="space-y-2">
                        <div className="flex items-center gap-2">
                          <input
                            ref={topicInputRef}
                            type="text"
                            value={newTopic}
                            onChange={(e) => {
                              setNewTopic(e.target.value);
                              setAddError(null);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleQuickAddLecture('pending');
                              }
                            }}
                            placeholder="Enter lecture topic name..."
                            className="flex-1 px-3 py-2 text-sm font-bold"
                          />
                          <button
                            type="button"
                            disabled={isSubmittingNew}
                            onClick={() => handleQuickAddLecture('pending')}
                            className="px-3.5 py-2 rounded-xl bg-brand hover:bg-brand-hover disabled:opacity-60 text-white text-xs font-extrabold cursor-pointer shrink-0 transition-colors"
                          >
                            Add
                          </button>
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <input
                            type="text"
                            list="lecture-unit-suggestions"
                            value={newUnit}
                            onChange={(e) => setNewUnit(e.target.value)}
                            placeholder="Unit (e.g. Unit I – Basics & Flow)"
                            className="px-2.5 py-1 text-xs font-bold rounded-lg bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-700/50 w-48"
                            aria-label="Lecture unit"
                          />
                          <select
                            value={newProgram}
                            onChange={(e) => {
                              setNewProgram(e.target.value);
                              setNewSubjectName('');
                            }}
                            className="px-2 py-1 text-xs font-bold rounded-lg"
                            aria-label="Lecture course"
                          >
                            {availableCourses.map((prog) => (
                              <option key={prog} value={prog}>
                                {prog}
                              </option>
                            ))}
                          </select>
                          <select
                            value={newSemester}
                            onChange={(e) => {
                              setNewSemester(e.target.value);
                              setNewSubjectName('');
                            }}
                            className="px-2 py-1 text-xs font-bold rounded-lg"
                            aria-label="Lecture semester"
                          >
                            {[1, 2, 3, 4, 5, 6, 7, 8].map((sem) => (
                              <option key={sem} value={String(sem)}>
                                Semester {sem}
                              </option>
                            ))}
                          </select>
                          <select
                            value={newSubjectName}
                            onChange={(e) => setNewSubjectName(e.target.value)}
                            className="px-2 py-1 text-xs font-bold rounded-lg"
                            aria-label="Lecture subject"
                          >
                            <option value="">Select Subject (Sem {newSemester})</option>
                            {newRowSubjects.map((sub) => (
                              <option key={sub.code} value={sub.name}>
                                {sub.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        {addError && (
                          <p className="text-xs font-bold text-rose-600 dark:text-rose-300">
                            {addError}
                          </p>
                        )}
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={activateTopicAdd}
                        className="no-theme-btn w-full py-2.5 px-3 rounded-xl border-2 border-dashed border-brand/35 dark:border-[#62757d] hover:border-brand dark:hover:border-[#a3f7bf] hover:bg-white dark:hover:bg-[#435055] text-slate-700 dark:text-slate-100 flex items-center justify-center gap-1.5 transition-all cursor-pointer group"
                        title="Add Name of Lecture"
                        aria-label="Add Name of Lecture"
                      >
                        <Plus className="w-5 h-5 stroke-[2.75] text-brand-dark dark:text-[#a3f7bf] group-hover:scale-110 transition-transform" />
                        <span className="text-xs font-bold text-brand-dark/75 dark:text-slate-300">
                          Click + to add lecture name
                        </span>
                      </button>
                    )}
                  </td>

                  {/* Date & Time Slot of Lecture (+) — Placed AFTER Name of Lecture */}
                  <td className="px-4 py-3.5 text-center border-r-2 border-slate-200 dark:border-[#55666d] align-middle">
                    {isDateInputActive ? (
                      <div className="space-y-1.5">
                        <input
                          ref={dateInputRef}
                          type="date"
                          min={todayIso}
                          value={newDate}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val && isPastDate(val)) {
                              setAddError('Cannot add a lecture on a past date. Please select today or a future date.');
                              return;
                            }
                            if (val) {
                              const dateCheck = validateManualLectureDate(val, myTimetableSlots);
                              if (!dateCheck.valid) {
                                setAddError(dateCheck.reason || 'Selected date is not a valid teaching day.');
                                setNewDate(val);
                                return;
                              }
                            }
                            setNewDate(val);
                            setAddError(null);
                          }}
                          className="w-full px-2.5 py-2 text-xs sm:text-sm font-bold"
                        />
                        {/* Strict 1 Hour / 2 Hours Duration Switch */}
                        <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-[#2c363a] border border-slate-200 dark:border-[#55666d]">
                          {([1, 2] as const).map((hrs) => (
                            <button
                              key={hrs}
                              type="button"
                              onClick={() => {
                                setNewDurationHours(hrs);
                                const nextOpts = getTimeSlotOptionsForDate(newDate, hrs);
                                if (nextOpts.length > 0 && !nextOpts.includes(newTimeSlot)) {
                                  setNewTimeSlot(nextOpts[0]);
                                }
                                setAddError(null);
                              }}
                              className={cn(
                                'no-theme-btn py-1 rounded-md text-[11px] font-extrabold transition-all cursor-pointer',
                                newDurationHours === hrs
                                  ? 'bg-brand text-white shadow-2xs'
                                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                              )}
                            >
                              {hrs} {hrs === 1 ? 'Hour' : 'Hours'}
                            </button>
                          ))}
                        </div>
                        <select
                          value={newTimeSlot}
                          onChange={(e) => {
                            setNewTimeSlot(e.target.value);
                            setAddError(null);
                          }}
                          aria-label="Lecture time slot"
                          className="w-full px-2 py-1 text-[11px] font-bold rounded-lg"
                        >
                          {getTimeSlotOptionsForDate(newDate, newDurationHours).map((slotStr) => (
                            <option key={slotStr} value={slotStr}>
                              {slotStr} ({newDurationHours} {newDurationHours === 1 ? 'hr' : 'hrs'})
                            </option>
                          ))}
                        </select>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={activateDateAdd}
                        className="no-theme-btn w-full py-2.5 px-3 rounded-xl border-2 border-dashed border-brand/35 dark:border-[#62757d] hover:border-brand dark:hover:border-[#a3f7bf] hover:bg-white dark:hover:bg-[#435055] text-slate-700 dark:text-slate-100 flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer group"
                        title="Add Date, Duration (1 hr or 2 hrs) & Time Slot"
                        aria-label="Add Date of Lecture"
                      >
                        <div className="flex items-center gap-1.5">
                          <Plus className="w-5 h-5 stroke-[2.75] text-brand-dark dark:text-[#a3f7bf] group-hover:scale-110 transition-transform" />
                          <span className="text-xs font-bold text-brand-dark/75 dark:text-slate-300">
                            {newDate ? formatDisplayDate(newDate).main : 'Date'}
                          </span>
                        </div>
                        <span className="text-[10px] font-mono text-slate-500 dark:text-slate-300">
                          {newTimeSlot} · {newDurationHours} {newDurationHours === 1 ? 'hr' : 'hrs'}
                        </span>
                      </button>
                    )}
                  </td>

                  {/* Quick-Add Lecture Taken By (Logged-in Faculty) */}
                  <td className="px-3.5 py-3.5 text-center border-r-2 border-slate-200 dark:border-[#55666d] align-middle">
                    <div className="inline-flex flex-col items-center gap-0.5">
                      <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-800 dark:text-white">
                        <User className="w-3.5 h-3.5 text-brand dark:text-[#a3f7bf] shrink-0" />
                        <span>{currentUser.name}</span>
                      </span>
                      <span className="text-[10px] font-bold text-slate-500 dark:text-slate-300">
                        Your Plan
                      </span>
                    </div>
                  </td>

                  {/* Quick-Add Tick (✓) */}
                  <td className="px-3 py-3.5 text-center border-r-2 border-slate-200 dark:border-[#55666d] align-middle">
                    <button
                      type="button"
                      disabled={isSubmittingNew}
                      onClick={() => handleQuickAddLecture('completed')}
                      className="no-theme-btn w-11 h-11 rounded-xl inline-flex items-center justify-center border-2 border-slate-300 dark:border-[#62757d] bg-white dark:bg-[#354146] text-slate-700 dark:text-slate-100 hover:border-emerald-500 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 transition-all cursor-pointer mx-auto disabled:opacity-50"
                      title="Add lecture and mark Completed (✓)"
                      aria-label="Add lecture and mark completed"
                    >
                      <Check className="w-6 h-6 stroke-[3]" />
                    </button>
                  </td>

                  {/* Quick-Add Cross (✕) */}
                  <td className="px-3 py-3.5 text-center align-middle">
                    <button
                      type="button"
                      disabled={isSubmittingNew}
                      onClick={() => handleQuickAddLecture('open-reason')}
                      className="no-theme-btn w-11 h-11 rounded-xl inline-flex items-center justify-center border-2 border-slate-300 dark:border-[#62757d] bg-white dark:bg-[#354146] text-slate-700 dark:text-slate-100 hover:border-rose-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-all cursor-pointer mx-auto disabled:opacity-50"
                      title="Add lecture and request replacement / enter reason (✕)"
                      aria-label="Add lecture and open replacement or reason box"
                    >
                      <X className="w-6 h-6 stroke-[3]" />
                    </button>
                  </td>
                </tr>
              )}

              {/* Empty state for non-faculty roles when no rows match */}
              {!isFaculty && filteredPlans.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center">
                    <div className="max-w-sm mx-auto space-y-2">
                      <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-[#354146] border border-slate-200 dark:border-[#55666d] flex items-center justify-center mx-auto text-slate-400 dark:text-slate-300">
                        <ClipboardList className="w-6 h-6" />
                      </div>
                      <p className="text-sm font-extrabold text-slate-800 dark:text-white">
                        {baseVisiblePlans.length === 0
                          ? selectedTeacherInfo
                            ? `No lectures planned yet by ${selectedTeacherInfo.name}`
                            : 'No lectures planned yet'
                          : 'No lectures match your current filter'}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-300">
                        {baseVisiblePlans.length === 0
                          ? 'Each faculty manages their own private lecture plan. Once added, entries will appear here automatically.'
                          : 'Try clearing the search query or switching teacher, status, or semester filters.'}
                      </p>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Legend Footer */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-200 pt-1">
          <div className="flex items-center gap-4 flex-wrap">
            <span className="inline-flex items-center gap-1.5 font-bold">
              <span className="w-5 h-5 rounded-md bg-emerald-600 text-white inline-flex items-center justify-center">
                <Check className="w-3.5 h-3.5 stroke-[3]" />
              </span>
              Taken by Assigned Faculty
            </span>
            <span className="inline-flex items-center gap-1.5 font-bold">
              <span className="w-5 h-5 rounded-md bg-violet-600 text-white inline-flex items-center justify-center">
                <Repeat className="w-3.5 h-3.5" />
              </span>
              Replacement by Another Faculty
            </span>
            {!isStudent && (
              <span className="inline-flex items-center gap-1.5 font-bold">
                <span className="w-5 h-5 rounded-md bg-amber-600 text-white inline-flex items-center justify-center">
                  <UserPlus className="w-3.5 h-3.5" />
                </span>
                Replacement Requested
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 font-bold">
              <span className="w-5 h-5 rounded-md bg-rose-600 text-white inline-flex items-center justify-center">
                <X className="w-3.5 h-3.5 stroke-[3]" />
              </span>
              Lecture Not Taken (Missed)
            </span>
          </div>
        </div>
      </div>

      {/* Faculty Only: Syllabus Upload & Timetable Auto-Scheduler Modal */}
      {isFaculty && (
        <SyllabusUploadModal
          isOpen={isSyllabusModalOpen}
          onClose={() => setIsSyllabusModalOpen(false)}
          facultyTimetableSlots={myTimetableSlots}
          existingFacultyPlans={myOwnedPlans}
          defaultProgram={courseFilter !== 'all' ? courseFilter : undefined}
          defaultSemester={semesterFilter !== 'all' ? Number(semesterFilter) : undefined}
          defaultSubject={subjectFilter !== 'all' ? subjectFilter : undefined}
          facultyName={currentUser.name}
          facultyEmail={currentUser.email}
          facultyUid={currentUser.uid}
          department={currentUser.department}
          onCommitScheduledLectures={async (items) => {
            const created = await addLecturePlansBatch(items);
            if (created.length > 0) {
              showFeedback(
                'success',
                `Scheduled ${created.length} lecture ${
                  created.length === 1 ? 'topic' : 'topics'
                } onto your timetable dates.`
              );
            }
            return created.length;
          }}
        />
      )}

      <datalist id="lecture-unit-suggestions">
        {unitSuggestions.map((u) => (
          <option key={u} value={u} />
        ))}
      </datalist>
    </div>
  );
};

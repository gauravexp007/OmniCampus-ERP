import React, { useMemo, useState, useEffect } from 'react';
import {
  Users,
  GraduationCap,
  CheckCircle2,
  XCircle,
  Phone,
  Mail,
  Building2,
  BookOpen,
  Calendar,
  Filter,
  ShieldCheck,
} from 'lucide-react';
import { useERP } from '../../../context/ERPContext';
import { cn } from '../../../lib/utils';

export type AdminAttendanceSection = 'faculty' | 'student';
type FacultyRoleFilter =
  | 'All'
  | 'Directors'
  | 'HODs'
  | 'Coordinators'
  | 'Professors'
  | 'Associate Professors'
  | 'Assistant Professors';

interface FacultyAttendanceListItem {
  id: string;
  name: string;
  facultyId: string;
  designation: string;
  department: string;
  status: 'Present' | 'Absent';
  statusDetail: string;
  phone: string;
  email: string;
}

interface StudentAttendanceListItem {
  id: string;
  name: string;
  enrollmentNo: string;
  courseLabel: string;
  courseCode: string;
  status: 'Present' | 'Absent';
  statusDetail: string;
  phone: string;
  email: string;
}

const ADMIN_ATTENDANCE_TAB_KEY = 'omnicampus_admin_attendance_tab';

const STANDARD_DEPARTMENTS = [
  'Computer Science & AI',
  'Computer Science & Engineering',
  'Electronics & Robotics',
  'Mechanical & Aerospace',
  'Biomedical Engineering',
  'School of Management',
];

function matchesRoleCategory(designation: string, category: FacultyRoleFilter): boolean {
  if (category === 'All') return true;
  const d = (designation || '').toLowerCase().trim();
  if (category === 'Directors') {
    return d.includes('director') || d.includes('dean');
  }
  if (category === 'HODs') {
    return (
      d === 'hod' ||
      d.includes('hod') ||
      d.includes('head of department') ||
      d.includes('department chair') ||
      d.includes('chair')
    );
  }
  if (category === 'Coordinators') {
    return d.includes('coordinator') || d.includes('co-ordinator');
  }
  if (category === 'Assistant Professors') {
    return (
      d.includes('assistant professor') ||
      d.includes('asst. professor') ||
      d.includes('asst professor')
    );
  }
  if (category === 'Associate Professors') {
    return (
      d.includes('associate professor') ||
      d.includes('assoc. professor') ||
      d.includes('assoc professor')
    );
  }
  if (category === 'Professors') {
    return (
      d.includes('professor') &&
      !d.includes('assistant') &&
      !d.includes('asst') &&
      !d.includes('associate') &&
      !d.includes('assoc')
    );
  }
  return true;
}

export const AdminAttendanceRegister: React.FC = () => {
  const {
    faculty,
    facultyAttendanceRecords,
    students,
    studentAttendanceRecords,
    courses,
  } = useERP();

  const todayIso = useMemo(() => new Date().toISOString().split('T')[0], []);

  const [activeSection, setActiveSection] = useState<AdminAttendanceSection>(() => {
    if (typeof window !== 'undefined') {
      const saved = sessionStorage.getItem(ADMIN_ATTENDANCE_TAB_KEY);
      if (saved === 'faculty' || saved === 'student') {
        sessionStorage.removeItem(ADMIN_ATTENDANCE_TAB_KEY);
        return saved;
      }
    }
    return 'faculty';
  });

  // Sync if user navigated here from the Admin dashboard card while already mounted
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const saved = sessionStorage.getItem(ADMIN_ATTENDANCE_TAB_KEY);
      if (saved === 'faculty' || saved === 'student') {
        setActiveSection(saved);
        sessionStorage.removeItem(ADMIN_ATTENDANCE_TAB_KEY);
      }
    }
  }, []);

  // Faculty Section Filters: Department + Directors / HODs / Coordinators + Date
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);
  const [selectedDepartment, setSelectedDepartment] = useState<string>('All');
  const [selectedRoleCategory, setSelectedRoleCategory] = useState<FacultyRoleFilter>('All');

  // Student Section Filter: ONLY Courses filter
  const [selectedCourse, setSelectedCourse] = useState<string>('All');

  // Build available departments list dynamically from real faculty + records
  const departmentOptions = useMemo(() => {
    const deptSet = new Set<string>(STANDARD_DEPARTMENTS);
    faculty.forEach((f) => {
      if (f.department?.trim()) deptSet.add(f.department.trim());
    });
    facultyAttendanceRecords.forEach((rec) => {
      if (rec.department?.trim()) deptSet.add(rec.department.trim());
    });
    return ['All', ...Array.from(deptSet).sort((a, b) => a.localeCompare(b))];
  }, [faculty, facultyAttendanceRecords]);

  // Build Faculty Today's (or selected date) Present/Absent Roster
  const facultyRows = useMemo<FacultyAttendanceListItem[]>(() => {
    const recordsForDate = facultyAttendanceRecords.filter((rec) => rec.date === selectedDate);

    // Map records by facultyId, employeeId, and lowercase name for reliable matching
    const findRecordForFaculty = (facId: string, empId: string, name: string) => {
      const cleanName = (name || '').trim().toLowerCase();
      const cleanEmp = (empId || '').trim().toLowerCase();
      return recordsForDate.find(
        (rec) =>
          (facId && rec.facultyId === facId) ||
          (cleanEmp && (rec.employeeId || '').trim().toLowerCase() === cleanEmp) ||
          (cleanName && (rec.facultyName || '').trim().toLowerCase() === cleanName)
      );
    };

    const matchedRecordIds = new Set<string>();
    const list: FacultyAttendanceListItem[] = [];

    faculty.forEach((f) => {
      const rec = findRecordForFaculty(f.id, f.employeeId, f.name);
      if (rec) matchedRecordIds.add(rec.id);

      const isPresent =
        rec !== undefined &&
        (rec.status === 'Present' || rec.status === 'In Lecture' || rec.status === 'Late');

      list.push({
        id: f.id,
        name: f.name,
        facultyId: f.employeeId || f.id,
        designation: f.designation || 'Faculty',
        department: f.department || 'General',
        status: isPresent ? 'Present' : 'Absent',
        statusDetail: rec
          ? isPresent
            ? rec.checkInTime
              ? `Present • ${rec.checkInTime}`
              : rec.status
            : rec.status === 'On Leave'
            ? 'Absent (On Leave)'
            : 'Absent'
          : 'Absent',
        phone: f.phone || 'Not provided',
        email: f.email || 'Not provided',
      });
    });

    // Include any attendance records for selectedDate whose faculty isn't in the directory yet
    recordsForDate.forEach((rec) => {
      if (matchedRecordIds.has(rec.id)) return;
      const isPresent =
        rec.status === 'Present' || rec.status === 'In Lecture' || rec.status === 'Late';
      list.push({
        id: rec.id,
        name: rec.facultyName,
        facultyId: rec.employeeId || rec.facultyId || '—',
        designation: rec.designation || 'Faculty',
        department: rec.department || 'General',
        status: isPresent ? 'Present' : 'Absent',
        statusDetail: isPresent
          ? rec.checkInTime
            ? `Present • ${rec.checkInTime}`
            : rec.status
          : rec.status === 'On Leave'
          ? 'Absent (On Leave)'
          : 'Absent',
        phone: '—',
        email: '—',
      });
    });

    return list;
  }, [faculty, facultyAttendanceRecords, selectedDate]);

  const filteredFacultyRows = useMemo(() => {
    return facultyRows.filter((row) => {
      const matchesDept =
        selectedDepartment === 'All' ||
        row.department.trim().toLowerCase() === selectedDepartment.trim().toLowerCase();
      const matchesRole = matchesRoleCategory(row.designation, selectedRoleCategory);
      return matchesDept && matchesRole;
    });
  }, [facultyRows, selectedDepartment, selectedRoleCategory]);

  const facultySummary = useMemo(() => {
    const present = filteredFacultyRows.filter((r) => r.status === 'Present').length;
    const absent = filteredFacultyRows.filter((r) => r.status === 'Absent').length;
    return { total: filteredFacultyRows.length, present, absent };
  }, [filteredFacultyRows]);

  // Build available courses list for Student Attendance (ONLY Courses filter)
  const courseOptions = useMemo(() => {
    const map = new Map<string, string>();
    courses.forEach((c) => {
      const key = c.code?.trim() || c.title?.trim();
      if (key) {
        map.set(key, c.code ? `${c.code} — ${c.title}` : c.title);
      }
    });
    studentAttendanceRecords.forEach((rec) => {
      const key = rec.courseCode?.trim() || rec.courseTitle?.trim();
      if (key && !map.has(key)) {
        map.set(
          key,
          rec.courseCode && rec.courseTitle
            ? `${rec.courseCode} — ${rec.courseTitle}`
            : rec.courseTitle || rec.courseCode
        );
      }
    });
    students.forEach((s) => {
      const prog = s.program?.trim();
      if (prog && !map.has(prog)) {
        map.set(prog, prog);
      }
    });
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [courses, studentAttendanceRecords, students]);

  // Build Student Today's Present & Absent Roster (read-only, filtered ONLY by Courses)
  const studentRows = useMemo<StudentAttendanceListItem[]>(() => {
    const recordsToday = studentAttendanceRecords.filter((rec) => rec.date === todayIso);
    const activeRecords =
      selectedCourse === 'All'
        ? recordsToday
        : recordsToday.filter(
            (rec) =>
              rec.courseCode?.trim().toLowerCase() === selectedCourse.trim().toLowerCase() ||
              rec.courseTitle?.trim().toLowerCase() === selectedCourse.trim().toLowerCase()
          );

    const matchedStudentKeys = new Set<string>();
    const list: StudentAttendanceListItem[] = [];

    // 1. Add all students who have an attendance record today
    activeRecords.forEach((rec) => {
      const matchedStudent = students.find(
        (s) =>
          (rec.studentId && s.id === rec.studentId) ||
          (rec.enrollmentNo &&
            s.enrollmentNo.trim().toLowerCase() === rec.enrollmentNo.trim().toLowerCase()) ||
          s.name.trim().toLowerCase() === rec.studentName.trim().toLowerCase()
      );

      if (matchedStudent) {
        matchedStudentKeys.add(matchedStudent.id);
      }

      const isPresent = rec.status === 'Present' || rec.status === 'Late';
      const courseLabel =
        rec.courseCode && rec.courseTitle
          ? `${rec.courseCode} — ${rec.courseTitle}`
          : rec.courseTitle || rec.courseCode || matchedStudent?.program || 'General';

      list.push({
        id: rec.id,
        name: rec.studentName,
        enrollmentNo: rec.enrollmentNo || matchedStudent?.enrollmentNo || '—',
        courseLabel,
        courseCode: rec.courseCode || matchedStudent?.program || '',
        status: isPresent ? 'Present' : 'Absent',
        statusDetail: rec.status === 'Late' ? 'Present (Late)' : rec.status,
        phone: matchedStudent?.phone || 'Not provided',
        email: matchedStudent?.email || 'Not provided',
      });
    });

    // 2. Include remaining students not marked present today as Absent
    students.forEach((s) => {
      if (matchedStudentKeys.has(s.id)) return;

      if (selectedCourse !== 'All') {
        const courseObj = courses.find(
          (c) =>
            c.code?.trim().toLowerCase() === selectedCourse.trim().toLowerCase() ||
            c.title?.trim().toLowerCase() === selectedCourse.trim().toLowerCase()
        );
        const matchesProgram =
          (s.program || '').trim().toLowerCase() === selectedCourse.trim().toLowerCase();
        const matchesCourseDept =
          courseObj &&
          (s.department || '').trim().toLowerCase() ===
            (courseObj.department || '').trim().toLowerCase();
        if (!matchesProgram && !matchesCourseDept) return;
      }

      const selectedCourseLabel =
        selectedCourse !== 'All'
          ? courseOptions.find(([code]) => code === selectedCourse)?.[1] || selectedCourse
          : s.program || 'Enrolled Course';

      list.push({
        id: s.id,
        name: s.name,
        enrollmentNo: s.enrollmentNo || s.id,
        courseLabel: selectedCourseLabel,
        courseCode: selectedCourse !== 'All' ? selectedCourse : s.program || '',
        status: 'Absent',
        statusDetail: 'Absent',
        phone: s.phone || 'Not provided',
        email: s.email || 'Not provided',
      });
    });

    return list;
  }, [studentAttendanceRecords, students, courses, courseOptions, selectedCourse, todayIso]);

  const studentSummary = useMemo(() => {
    const present = studentRows.filter((r) => r.status === 'Present').length;
    const absent = studentRows.filter((r) => r.status === 'Absent').length;
    return { total: studentRows.length, present, absent };
  }, [studentRows]);

  const roleFilterOptions: FacultyRoleFilter[] = [
    'All',
    'Directors',
    'HODs',
    'Coordinators',
    'Professors',
    'Associate Professors',
    'Assistant Professors',
  ];

  return (
    <div className="space-y-4">
      {/* 2-SECTION SWITCHER ONLY: Faculty Attendance | Student Attendance */}
      <div className="bg-white dark:bg-[#252b35] rounded-2xl p-3 border border-slate-200 dark:border-[#373e4b] shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-2 p-1 rounded-xl bg-slate-100 dark:bg-[#1b2028] border border-slate-200 dark:border-[#373e4b]">
          <button
            type="button"
            id="admin-attendance-faculty-tab"
            onClick={() => setActiveSection('faculty')}
            className={cn(
              'inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer',
              activeSection === 'faculty'
                ? 'bg-brand text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            )}
          >
            <Users className="w-4 h-4 shrink-0" />
            <span>Faculty Attendance</span>
            <span
              className={cn(
                'px-1.5 py-0.5 rounded-md text-[10px] font-extrabold',
                activeSection === 'faculty'
                  ? 'bg-white/20 text-white'
                  : 'bg-slate-200 dark:bg-[#2c3342] text-slate-700 dark:text-slate-200'
              )}
            >
              {facultySummary.present}P / {facultySummary.absent}A
            </span>
          </button>

          <button
            type="button"
            id="admin-attendance-student-tab"
            onClick={() => setActiveSection('student')}
            className={cn(
              'inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer',
              activeSection === 'student'
                ? 'bg-brand text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            )}
          >
            <GraduationCap className="w-4 h-4 shrink-0" />
            <span>Student Attendance</span>
            <span
              className={cn(
                'px-1.5 py-0.5 rounded-md text-[10px] font-extrabold',
                activeSection === 'student'
                  ? 'bg-white/20 text-white'
                  : 'bg-slate-200 dark:bg-[#2c3342] text-slate-700 dark:text-slate-200'
              )}
            >
              {studentSummary.present}P / {studentSummary.absent}A
            </span>
          </button>
        </div>

        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold bg-slate-50 dark:bg-[#1b2028] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-[#373e4b] self-start sm:self-auto">
          <ShieldCheck className="w-3.5 h-3.5 text-brand shrink-0" />
          <span>View-Only Register (No Marking in Admin Portal)</span>
        </div>
      </div>

      {/* =====================================================================
          SECTION 1: FACULTY PRESENT & ABSENT REGISTER (IMAGE 2 CAPSULE LIST)
          ===================================================================== */}
      {activeSection === 'faculty' && (
        <div className="space-y-4">
          {/* Summary KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="bg-white dark:bg-[#252b35] rounded-2xl p-4 border border-slate-200 dark:border-[#373e4b] flex items-center justify-between">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Total Faculties
                </p>
                <p className="text-2xl font-black text-slate-900 dark:text-white mt-0.5 tabular-nums">
                  {facultySummary.total}
                </p>
              </div>
              <span className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800/50 flex items-center justify-center">
                <Users className="w-5 h-5" />
              </span>
            </div>

            <div className="bg-white dark:bg-[#252b35] rounded-2xl p-4 border border-emerald-200 dark:border-emerald-900/60 flex items-center justify-between">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                  Present Today
                </p>
                <p className="text-2xl font-black text-emerald-700 dark:text-emerald-300 mt-0.5 tabular-nums">
                  {facultySummary.present}
                </p>
              </div>
              <span className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/50 flex items-center justify-center">
                <CheckCircle2 className="w-5 h-5" />
              </span>
            </div>

            <div className="bg-white dark:bg-[#252b35] rounded-2xl p-4 border border-rose-200 dark:border-rose-900/60 flex items-center justify-between">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-rose-700 dark:text-rose-400">
                  Absent Today
                </p>
                <p className="text-2xl font-black text-rose-700 dark:text-rose-300 mt-0.5 tabular-nums">
                  {facultySummary.absent}
                </p>
              </div>
              <span className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-300 border border-rose-200/70 dark:border-rose-800/50 flex items-center justify-center">
                <XCircle className="w-5 h-5" />
              </span>
            </div>
          </div>

          {/* Faculty Filters: Department + Directors / HODs / Coordinators + Date */}
          <div className="bg-white dark:bg-[#252b35] rounded-2xl p-4 border border-slate-200 dark:border-[#373e4b] shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              {/* Department Filter */}
              <div className="flex items-center gap-2 bg-slate-50 dark:bg-[#1b2028] border border-slate-200 dark:border-[#373e4b] rounded-xl px-3 py-1.5">
                <Building2 className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                <select
                  aria-label="Filter faculty by department"
                  value={selectedDepartment}
                  onChange={(e) => setSelectedDepartment(e.target.value)}
                  className="bg-transparent text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-hidden cursor-pointer"
                >
                  {departmentOptions.map((dept) => (
                    <option key={dept} value={dept} className="bg-white dark:bg-[#252b35]">
                      {dept === 'All' ? 'All Departments' : dept}
                    </option>
                  ))}
                </select>
              </div>

              {/* Role Filter: Directors, HODs, Coordinators */}
              <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-50 dark:bg-[#1b2028] border border-slate-200 dark:border-[#373e4b]">
                <span className="px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                  <Filter className="w-3 h-3" />
                  <span>Filter:</span>
                </span>
                {roleFilterOptions.map((roleOpt) => (
                  <button
                    key={roleOpt}
                    type="button"
                    onClick={() => setSelectedRoleCategory(roleOpt)}
                    className={cn(
                      'px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer',
                      selectedRoleCategory === roleOpt
                        ? 'bg-brand text-white shadow-2xs'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-[#2c3342]'
                    )}
                  >
                    {roleOpt}
                  </button>
                ))}
              </div>
            </div>

            {/* Date Filter (Defaults to Today) */}
            <div className="flex items-center gap-2 bg-slate-50 dark:bg-[#1b2028] border border-slate-200 dark:border-[#373e4b] rounded-xl px-3 py-1.5 self-start lg:self-auto">
              <Calendar className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <input
                type="date"
                aria-label="Select attendance date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value || todayIso)}
                className="bg-transparent text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-hidden cursor-pointer"
              />
            </div>
          </div>

          {/* IMAGE 2 CAPSULE ROW LIST STRUCTURE FOR FACULTY DATA (FULL FIELD VISIBILITY) */}
          <div className="overflow-x-auto pb-2">
            <div className="min-w-[1100px] space-y-2.5">
              {/* Capsule Column Header Row */}
              <div className="grid grid-cols-[64px_minmax(170px,1.25fr)_minmax(135px,0.95fr)_minmax(160px,1.1fr)_minmax(185px,1.3fr)_minmax(145px,1fr)_minmax(235px,1.6fr)] rounded-full border-2 border-slate-800 dark:border-slate-500 bg-slate-100 dark:bg-[#1f2630] divide-x-2 divide-slate-800 dark:divide-slate-500 text-xs font-extrabold text-slate-900 dark:text-white shadow-2xs overflow-hidden">
                <div className="px-3 py-3 flex items-center justify-center text-center">S. No.</div>
                <div className="px-4 py-3 flex items-center">Faculty Name</div>
                <div className="px-3 py-3 flex items-center justify-center text-center">Faculty ID</div>
                <div className="px-4 py-3 flex items-center">Designation</div>
                <div className="px-4 py-3 flex items-center">Department</div>
                <div className="px-3 py-3 flex items-center justify-center text-center">
                  Present / Absent
                </div>
                <div className="px-4 py-3 flex items-center">Contact / Mail</div>
              </div>

              {/* Faculty Capsule Rows — Zero Truncation so Every Field Is 100% Visible */}
              {filteredFacultyRows.length > 0 ? (
                filteredFacultyRows.map((row, index) => (
                  <div
                    key={row.id}
                    className="grid grid-cols-[64px_minmax(170px,1.25fr)_minmax(135px,0.95fr)_minmax(160px,1.1fr)_minmax(185px,1.3fr)_minmax(145px,1fr)_minmax(235px,1.6fr)] rounded-[28px] border-2 border-slate-800/80 dark:border-slate-500/80 bg-white dark:bg-[#252b35] hover:bg-slate-50/90 dark:hover:bg-[#2c3442] divide-x-2 divide-slate-800/75 dark:divide-slate-500/75 text-xs text-slate-800 dark:text-slate-100 shadow-2xs transition-colors overflow-hidden"
                  >
                    {/* 1. S. No. */}
                    <div className="px-3 py-3.5 flex items-center justify-center font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                      {index + 1}
                    </div>

                    {/* 2. Faculty Name */}
                    <div className="px-4 py-3.5 flex items-center min-w-0">
                      <span className="font-bold text-slate-900 dark:text-white whitespace-normal break-words leading-snug">
                        {row.name}
                      </span>
                    </div>

                    {/* 3. Faculty ID */}
                    <div className="px-3 py-3.5 flex items-center justify-center text-center min-w-0">
                      <span className="font-mono text-[11px] font-bold text-indigo-700 dark:text-indigo-300 whitespace-normal break-all leading-snug">
                        {row.facultyId}
                      </span>
                    </div>

                    {/* 4. Designation */}
                    <div className="px-4 py-3.5 flex items-center min-w-0">
                      <span className="font-semibold text-slate-700 dark:text-slate-200 whitespace-normal break-words leading-snug">
                        {row.designation}
                      </span>
                    </div>

                    {/* 5. Department */}
                    <div className="px-4 py-3.5 flex items-center min-w-0">
                      <span className="font-medium text-slate-700 dark:text-slate-300 whitespace-normal break-words leading-snug">
                        {row.department}
                      </span>
                    </div>

                    {/* 6. Present / Absent */}
                    <div className="px-3 py-3.5 flex flex-col items-center justify-center gap-1 text-center">
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold border whitespace-nowrap',
                          row.status === 'Present'
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700'
                            : 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-700'
                        )}
                      >
                        {row.status === 'Present' ? (
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>{row.status}</span>
                      </span>
                      {row.statusDetail && row.statusDetail !== row.status && (
                        <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 whitespace-normal break-words leading-tight">
                          {row.statusDetail}
                        </span>
                      )}
                    </div>

                    {/* 7. Contact / Mail */}
                    <div className="px-4 py-3 flex flex-col justify-center min-w-0 gap-1">
                      <span className="flex items-start gap-1.5 text-[11px] font-semibold text-slate-800 dark:text-slate-100 leading-snug">
                        <Phone className="w-3 h-3 text-slate-400 shrink-0 mt-0.5" />
                        <span className="whitespace-normal break-words">{row.phone}</span>
                      </span>
                      <span className="flex items-start gap-1.5 text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
                        <Mail className="w-3 h-3 text-slate-400 shrink-0 mt-0.5" />
                        <span className="whitespace-normal break-all">{row.email}</span>
                      </span>
                    </div>
                  </div>
                ))
              ) : (
                <div className="bg-white dark:bg-[#252b35] rounded-2xl border border-slate-200 dark:border-[#373e4b] p-10 text-center">
                  <Users className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
                  <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                    No Faculty Records Match This Filter
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Try choosing another Department or switching between All, Directors, HODs,
                    Coordinators, Professors, Associate Professors, and Assistant Professors.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          SECTION 2: STUDENT PRESENT & ABSENT REGISTER (ONLY COURSES FILTER)
          ===================================================================== */}
      {activeSection === 'student' && (
        <div className="space-y-4">
          {/* Summary Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="bg-white dark:bg-[#252b35] rounded-2xl p-4 border border-slate-200 dark:border-[#373e4b] flex items-center justify-between">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Total Students
                </p>
                <p className="text-2xl font-black text-slate-900 dark:text-white mt-0.5 tabular-nums">
                  {studentSummary.total}
                </p>
              </div>
              <span className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-300 border border-blue-200/70 dark:border-blue-800/50 flex items-center justify-center">
                <GraduationCap className="w-5 h-5" />
              </span>
            </div>

            <div className="bg-white dark:bg-[#252b35] rounded-2xl p-4 border border-emerald-200 dark:border-emerald-900/60 flex items-center justify-between">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                  Present Today
                </p>
                <p className="text-2xl font-black text-emerald-700 dark:text-emerald-300 mt-0.5 tabular-nums">
                  {studentSummary.present}
                </p>
              </div>
              <span className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/50 flex items-center justify-center">
                <CheckCircle2 className="w-5 h-5" />
              </span>
            </div>

            <div className="bg-white dark:bg-[#252b35] rounded-2xl p-4 border border-rose-200 dark:border-rose-900/60 flex items-center justify-between">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-rose-700 dark:text-rose-400">
                  Absent Today
                </p>
                <p className="text-2xl font-black text-rose-700 dark:text-rose-300 mt-0.5 tabular-nums">
                  {studentSummary.absent}
                </p>
              </div>
              <span className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-300 border border-rose-200/70 dark:border-rose-800/50 flex items-center justify-center">
                <XCircle className="w-5 h-5" />
              </span>
            </div>
          </div>

          {/* ONLY Courses Filter for Student Attendance */}
          <div className="bg-white dark:bg-[#252b35] rounded-2xl p-4 border border-slate-200 dark:border-[#373e4b] shadow-xs flex items-center justify-between flex-wrap gap-3">
            <div className="flex items-center gap-2.5">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <BookOpen className="w-4 h-4 text-brand shrink-0" />
                <span>Course Filter:</span>
              </span>
              <select
                aria-label="Filter student attendance by course"
                value={selectedCourse}
                onChange={(e) => setSelectedCourse(e.target.value)}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-50 dark:bg-[#1b2028] border border-slate-200 dark:border-[#373e4b] text-slate-800 dark:text-slate-100 focus:outline-hidden cursor-pointer min-w-[220px]"
              >
                <option value="All" className="bg-white dark:bg-[#252b35]">
                  All Courses
                </option>
                {courseOptions.map(([code, label]) => (
                  <option key={code} value={code} className="bg-white dark:bg-[#252b35]">
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Today: {todayIso}
            </span>
          </div>

          {/* Student Present / Absent List */}
          <div className="overflow-x-auto pb-2">
            <div className="min-w-[840px] space-y-2.5">
              <div className="grid grid-cols-[68px_minmax(160px,1.2fr)_minmax(130px,1fr)_minmax(180px,1.3fr)_minmax(130px,0.95fr)_minmax(195px,1.4fr)] rounded-full border-2 border-slate-800 dark:border-slate-500 bg-slate-100 dark:bg-[#1f2630] divide-x-2 divide-slate-800 dark:divide-slate-500 text-xs font-extrabold text-slate-900 dark:text-white shadow-2xs overflow-hidden">
                <div className="px-3 py-3 flex items-center justify-center text-center">S. No.</div>
                <div className="px-4 py-3 flex items-center">Student Name</div>
                <div className="px-3 py-3 flex items-center justify-center text-center">
                  Enrollment ID
                </div>
                <div className="px-4 py-3 flex items-center">Course</div>
                <div className="px-3 py-3 flex items-center justify-center text-center">
                  Present / Absent
                </div>
                <div className="px-4 py-3 flex items-center">Contact / Mail</div>
              </div>

              {studentRows.length > 0 ? (
                studentRows.map((row, index) => (
                  <div
                    key={row.id}
                    className="grid grid-cols-[68px_minmax(160px,1.2fr)_minmax(130px,1fr)_minmax(180px,1.3fr)_minmax(130px,0.95fr)_minmax(195px,1.4fr)] rounded-[28px] border-2 border-slate-800/80 dark:border-slate-500/80 bg-white dark:bg-[#252b35] hover:bg-slate-50/90 dark:hover:bg-[#2c3442] divide-x-2 divide-slate-800/75 dark:divide-slate-500/75 text-xs text-slate-800 dark:text-slate-100 shadow-2xs transition-colors overflow-hidden"
                  >
                    <div className="px-3 py-3.5 flex items-center justify-center font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                      {index + 1}
                    </div>

                    <div className="px-4 py-3.5 flex items-center min-w-0">
                      <span className="font-bold text-slate-900 dark:text-white whitespace-normal break-words leading-snug">
                        {row.name}
                      </span>
                    </div>

                    <div className="px-3 py-3.5 flex items-center justify-center text-center min-w-0">
                      <span className="font-mono text-[11px] font-bold text-indigo-700 dark:text-indigo-300 whitespace-normal break-all leading-snug">
                        {row.enrollmentNo}
                      </span>
                    </div>

                    <div className="px-4 py-3.5 flex items-center min-w-0">
                      <span className="font-medium text-slate-700 dark:text-slate-300 whitespace-normal break-words leading-snug">
                        {row.courseLabel}
                      </span>
                    </div>

                    <div className="px-3 py-3.5 flex items-center justify-center">
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold border whitespace-nowrap',
                          row.status === 'Present'
                            ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700'
                            : 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-700'
                        )}
                      >
                        {row.status === 'Present' ? (
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>{row.status}</span>
                      </span>
                    </div>

                    <div className="px-4 py-3 flex flex-col justify-center min-w-0 gap-1">
                      <span className="flex items-start gap-1.5 text-[11px] font-semibold text-slate-800 dark:text-slate-100 leading-snug">
                        <Phone className="w-3 h-3 text-slate-400 shrink-0 mt-0.5" />
                        <span className="whitespace-normal break-words">{row.phone}</span>
                      </span>
                      <span className="flex items-start gap-1.5 text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
                        <Mail className="w-3 h-3 text-slate-400 shrink-0 mt-0.5" />
                        <span className="whitespace-normal break-all">{row.email}</span>
                      </span>
                    </div>
                  </div>
                ))
              ) : (
                <div className="bg-white dark:bg-[#252b35] rounded-2xl border border-slate-200 dark:border-[#373e4b] p-10 text-center">
                  <GraduationCap className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
                  <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                    No Student Attendance Records Found
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Select another course or wait for faculty to submit today&apos;s class
                    attendance.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

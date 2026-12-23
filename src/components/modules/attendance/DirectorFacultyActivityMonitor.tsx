import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  Clock,
  Search,
  Building2,
  Calendar,
  CalendarDays,
  ClipboardList,
  ChevronDown,
  ChevronUp,
  Users,
  BookOpen,
  UserCheck,
  XCircle,
  Activity,
  Eye,
} from 'lucide-react';
import { useERP } from '../../../context/ERPContext';
import { FacultyMember, StudentAttendanceRecord, TimetableSlot, LecturePlanItem } from '../../../types';
import { cn } from '../../../lib/utils';
import { resolveProfileAvatar } from '../../../utils/sketchAvatars';
import { formatSlotCourseSemester } from '../../timetable/TimetableTypes';

type ComplianceFilter = 'all' | 'applied' | 'not_applied' | 'no_class';

const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

const getLocalTodayIso = (): string => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const getWeekdayName = (isoDate: string): string => {
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return 'Monday';
  return WEEKDAY_NAMES[parsed.getDay()];
};

const formatTimeFromTimestamp = (ts?: number): string => {
  if (!ts) return '';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
};

interface FacultyComplianceRow {
  member: FacultyMember;
  status: 'applied' | 'not_applied' | 'no_class';
  scheduledSlotsForDay: TimetableSlot[];
  totalWeeklySlots: number;
  studentMarkingsOnDate: StudentAttendanceRecord[];
  presentMarked: number;
  absentMarked: number;
  lateMarked: number;
  distinctCoursesMarked: string[];
  latestMarkedTimestamp?: number;
  dutyStatus: string;
  dutyCheckIn?: string;
  lecturePlansOnDate: LecturePlanItem[];
  totalLecturePlans: number;
  completedLecturePlans: number;
  missedLecturePlans: number;
  lastActivityLabel: string;
}

export const DirectorFacultyActivityMonitor: React.FC = () => {
  const {
    faculty,
    timetableSlots,
    studentAttendanceRecords,
    attendanceRecords,
    facultyAttendanceRecords,
    lecturePlans,
    setCurrentModule,
  } = useERP();

  const todayIso = useMemo(() => getLocalTodayIso(), []);
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDept, setSelectedDept] = useState('All');
  const [complianceFilter, setComplianceFilter] = useState<ComplianceFilter>('all');
  const [expandedFacultyId, setExpandedFacultyId] = useState<string | null>(null);

  const selectedWeekday = useMemo(() => getWeekdayName(selectedDate), [selectedDate]);

  const departmentOptions = useMemo(() => {
    const set = new Set<string>();
    faculty.forEach((f) => {
      if (f.department?.trim()) set.add(f.department.trim());
    });
    return ['All', ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [faculty]);

  // Compute live compliance & activity report for every faculty member on selectedDate
  const facultyRows = useMemo<FacultyComplianceRow[]>(() => {
    return faculty
      .map((member) => {
        const cleanId = (member.id || '').trim().toLowerCase();
        const cleanEmp = (member.employeeId || '').trim().toLowerCase();
        const cleanEmail = (member.email || '').trim().toLowerCase();
        const cleanName = (member.name || '').trim().toLowerCase();

        // 1. Timetable slots belonging to this faculty
        const memberSlots = timetableSlots.filter((slot) => {
          if (slot.type === 'Break') return false;
          const sFacId = (slot.facultyId || '').trim().toLowerCase();
          const sEmail = (slot.facultyEmail || '').trim().toLowerCase();
          const sInst = (slot.instructor || '').trim().toLowerCase();
          return (
            (Boolean(cleanEmp) && sFacId === cleanEmp) ||
            (Boolean(cleanId) && sFacId === cleanId) ||
            (Boolean(cleanEmail) && sEmail === cleanEmail) ||
            (Boolean(cleanName) && (sInst === cleanName || sInst.includes(cleanName) || cleanName.includes(sInst)))
          );
        });

        const scheduledSlotsForDay = memberSlots.filter(
          (s) => s.day.toLowerCase() === selectedWeekday.toLowerCase()
        );

        const memberCourseCodes = new Set<string>();
        memberSlots.forEach((s) => {
          if (s.courseCode) memberCourseCodes.add(s.courseCode.trim().toLowerCase());
        });
        (member.coursesAssigned || []).forEach((c) => {
          if (c) memberCourseCodes.add(c.trim().toLowerCase());
        });

        // 2. Student attendance markings applied by this faculty on selectedDate
        const studentMarkingsOnDate = studentAttendanceRecords.filter((rec) => {
          if (rec.date !== selectedDate) return false;
          if (rec.markedBy === 'Student') return false;
          const rFacId = (rec.facultyId || '').trim().toLowerCase();
          const rFacName = (rec.facultyName || '').trim().toLowerCase();
          if (cleanEmp && rFacId === cleanEmp) return true;
          if (cleanId && rFacId === cleanId) return true;
          if (cleanName && rFacName && (rFacName === cleanName || rFacName.includes(cleanName) || cleanName.includes(rFacName))) {
            return true;
          }
          return false;
        });

        // Also check session-level attendanceRecords for this date & faculty
        const sessionRecordsOnDate = attendanceRecords.filter((rec) => {
          if (rec.date !== selectedDate) return false;
          const rFacId = (rec.facultyId || '').trim().toLowerCase();
          const rInst = (rec.instructor || '').trim().toLowerCase();
          return (
            (Boolean(cleanEmp) && rFacId === cleanEmp) ||
            (Boolean(cleanId) && rFacId === cleanId) ||
            (Boolean(cleanName) && (rInst === cleanName || rInst.includes(cleanName)))
          );
        });

        const presentMarked = studentMarkingsOnDate.filter((r) => r.status === 'Present').length;
        const absentMarked = studentMarkingsOnDate.filter((r) => r.status === 'Absent').length;
        const lateMarked = studentMarkingsOnDate.filter((r) => r.status === 'Late').length;

        const courseSet = new Set<string>();
        studentMarkingsOnDate.forEach((r) => {
          courseSet.add(r.courseTitle ? `${r.courseCode} · ${r.courseTitle}` : r.courseCode);
        });
        sessionRecordsOnDate.forEach((r) => {
          courseSet.add(r.courseTitle ? `${r.courseCode} · ${r.courseTitle}` : r.courseCode);
        });

        const latestMarkedTimestamp = studentMarkingsOnDate.reduce<number | undefined>((max, r) => {
          if (!r.timestamp) return max;
          return !max || r.timestamp > max ? r.timestamp : max;
        }, undefined);

        const hasAppliedAttendance =
          studentMarkingsOnDate.length > 0 || sessionRecordsOnDate.length > 0;

        // 3. Faculty duty attendance on selectedDate
        const dutyRec = facultyAttendanceRecords.find(
          (rec) =>
            rec.date === selectedDate &&
            (rec.facultyId === member.id ||
              (cleanEmp && (rec.employeeId || '').trim().toLowerCase() === cleanEmp) ||
              (cleanName && (rec.facultyName || '').trim().toLowerCase() === cleanName))
        );

        // 4. Lecture plans belonging to this faculty
        const memberLecturePlans = lecturePlans.filter((lp) => {
          const lpUid = (lp.facultyUid || '').trim().toLowerCase();
          const lpEmail = (lp.facultyEmail || '').trim().toLowerCase();
          const lpName = (lp.facultyName || '').trim().toLowerCase();
          return (
            (Boolean(cleanId) && lpUid === cleanId) ||
            (Boolean(cleanEmail) && lpEmail === cleanEmail) ||
            (Boolean(cleanName) && lpName === cleanName)
          );
        });

        const lecturePlansOnDate = memberLecturePlans.filter((lp) => lp.date === selectedDate);
        const completedLecturePlans = memberLecturePlans.filter((lp) => lp.status === 'completed').length;
        const missedLecturePlans = memberLecturePlans.filter((lp) => lp.status === 'missed').length;

        // Determine compliance status
        let status: FacultyComplianceRow['status'] = 'no_class';
        if (hasAppliedAttendance) {
          status = 'applied';
        } else if (scheduledSlotsForDay.length > 0 || lecturePlansOnDate.length > 0) {
          status = 'not_applied';
        } else {
          status = 'no_class';
        }

        // Last activity summary
        let lastActivityLabel = 'No activity logged for this date';
        if (studentMarkingsOnDate.length > 0) {
          const tsStr = formatTimeFromTimestamp(latestMarkedTimestamp);
          lastActivityLabel = `Marked ${studentMarkingsOnDate.length} student${
            studentMarkingsOnDate.length === 1 ? '' : 's'
          }${tsStr ? ` at ${tsStr}` : ''}`;
        } else if (sessionRecordsOnDate.length > 0) {
          lastActivityLabel = `Logged ${sessionRecordsOnDate.length} lecture session${
            sessionRecordsOnDate.length === 1 ? '' : 's'
          }`;
        } else if (lecturePlansOnDate.some((lp) => lp.status === 'completed')) {
          lastActivityLabel = 'Completed lecture plan topic';
        } else if (lecturePlansOnDate.some((lp) => lp.status === 'missed')) {
          lastActivityLabel = 'Reported missed lecture';
        } else if (dutyRec) {
          lastActivityLabel = `Duty check-in: ${dutyRec.status}${dutyRec.checkInTime ? ` (${dutyRec.checkInTime})` : ''}`;
        }

        return {
          member,
          status,
          scheduledSlotsForDay,
          totalWeeklySlots: memberSlots.length,
          studentMarkingsOnDate,
          presentMarked,
          absentMarked,
          lateMarked,
          distinctCoursesMarked: Array.from(courseSet),
          latestMarkedTimestamp,
          dutyStatus: dutyRec?.status || 'Not Marked',
          dutyCheckIn: dutyRec?.checkInTime,
          lecturePlansOnDate,
          totalLecturePlans: memberLecturePlans.length,
          completedLecturePlans,
          missedLecturePlans,
          lastActivityLabel,
        };
      })
      .sort((a, b) => {
        const weight = { not_applied: 0, applied: 1, no_class: 2 };
        if (weight[a.status] !== weight[b.status]) return weight[a.status] - weight[b.status];
        return a.member.name.localeCompare(b.member.name);
      });
  }, [
    faculty,
    timetableSlots,
    studentAttendanceRecords,
    attendanceRecords,
    facultyAttendanceRecords,
    lecturePlans,
    selectedDate,
    selectedWeekday,
  ]);

  // KPI Metrics
  const stats = useMemo(() => {
    const total = facultyRows.length;
    const applied = facultyRows.filter((r) => r.status === 'applied').length;
    const notApplied = facultyRows.filter((r) => r.status === 'not_applied').length;
    const noClass = facultyRows.filter((r) => r.status === 'no_class').length;
    const totalStudentsMarked = facultyRows.reduce((sum, r) => sum + r.studentMarkingsOnDate.length, 0);
    const activeExpected = applied + notApplied;
    const complianceRate = activeExpected > 0 ? Math.round((applied / activeExpected) * 100) : 100;
    return { total, applied, notApplied, noClass, totalStudentsMarked, complianceRate };
  }, [facultyRows]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return facultyRows.filter((row) => {
      if (selectedDept !== 'All' && row.member.department !== selectedDept) return false;
      if (complianceFilter !== 'all' && row.status !== complianceFilter) return false;
      if (!q) return true;
      return (
        row.member.name.toLowerCase().includes(q) ||
        (row.member.employeeId || '').toLowerCase().includes(q) ||
        (row.member.department || '').toLowerCase().includes(q) ||
        (row.member.designation || '').toLowerCase().includes(q) ||
        (row.member.email || '').toLowerCase().includes(q)
      );
    });
  }, [facultyRows, selectedDept, complianceFilter, searchQuery]);

  const handleInspectLecturePlan = (member: FacultyMember) => {
    if (typeof window !== 'undefined') {
      sessionStorage.setItem(
        'omnicampus_director_inspect_lectureplan',
        JSON.stringify({
          name: member.name,
          email: member.email || '',
          uid: member.id || '',
        })
      );
    }
    setCurrentModule('lectureplan');
  };

  const handleInspectTimetable = (member: FacultyMember) => {
    if (typeof window !== 'undefined') {
      sessionStorage.setItem(
        'omnicampus_director_inspect_timetable',
        member.employeeId || member.id || member.name
      );
    }
    setCurrentModule('timetable');
  };

  return (
    <div className="space-y-4">
      {/* Live Oversight KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-[#252b35] rounded-2xl p-4 border border-slate-200 dark:border-[#373e4b] shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Attendance Applied
            </span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <p className="text-2xl font-black text-emerald-700 dark:text-emerald-300 tabular-nums mt-1">
            {stats.applied}
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 ml-1.5">
              / {stats.applied + stats.notApplied} scheduled
            </span>
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {stats.complianceRate}% compliance on {selectedWeekday}
          </p>
        </div>

        <div className="bg-white dark:bg-[#252b35] rounded-2xl p-4 border border-rose-200/80 dark:border-rose-800/50 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400">
              Not Applied Yet
            </span>
            <AlertTriangle className="w-4 h-4 text-rose-500" />
          </div>
          <p className="text-2xl font-black text-rose-700 dark:text-rose-300 tabular-nums mt-1">
            {stats.notApplied}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Faculty with classes pending attendance
          </p>
        </div>

        <div className="bg-white dark:bg-[#252b35] rounded-2xl p-4 border border-slate-200 dark:border-[#373e4b] shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Student Entries Logged
            </span>
            <UserCheck className="w-4 h-4 text-brand" />
          </div>
          <p className="text-2xl font-black text-slate-900 dark:text-white tabular-nums mt-1">
            {stats.totalStudentsMarked}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            Total student markings on {selectedDate}
          </p>
        </div>

        <div className="bg-white dark:bg-[#252b35] rounded-2xl p-4 border border-slate-200 dark:border-[#373e4b] shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Total Faculty Monitored
            </span>
            <Users className="w-4 h-4 text-indigo-500" />
          </div>
          <p className="text-2xl font-black text-slate-900 dark:text-white tabular-nums mt-1">
            {stats.total}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            {stats.noClass} with no classes on {selectedWeekday}
          </p>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="bg-white dark:bg-[#252b35] rounded-2xl p-4 border border-slate-200 dark:border-[#373e4b] shadow-xs space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center gap-2.5">
          {/* Search */}
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search faculty by name, ID, designation, or department..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 dark:bg-[#1b2028] border border-slate-200 dark:border-[#373e4b] rounded-xl text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-brand/25"
            />
          </div>

          {/* Date Picker */}
          <div className="flex items-center gap-2 bg-slate-50 dark:bg-[#1b2028] border border-slate-200 dark:border-[#373e4b] rounded-xl px-3 py-1.5">
            <Calendar className="w-3.5 h-3.5 text-brand shrink-0" />
            <input
              type="date"
              value={selectedDate}
              max={todayIso}
              onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
              aria-label="Inspect attendance date"
              className="bg-transparent text-xs font-bold text-slate-800 dark:text-slate-100 focus:outline-hidden cursor-pointer"
            />
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-brand-light text-brand">
              {selectedWeekday.slice(0, 3)}
            </span>
          </div>

          {/* Department */}
          <div className="flex items-center gap-2 bg-slate-50 dark:bg-[#1b2028] border border-slate-200 dark:border-[#373e4b] rounded-xl px-3 py-1.5 min-w-[180px]">
            <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <select
              value={selectedDept}
              onChange={(e) => setSelectedDept(e.target.value)}
              aria-label="Filter by department"
              className="w-full bg-transparent text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-hidden cursor-pointer"
            >
              {departmentOptions.map((dept) => (
                <option key={dept} value={dept} className="bg-white dark:bg-[#252b35]">
                  {dept === 'All' ? 'All Departments' : dept}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Status Filter Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100 dark:border-[#373e4b]">
          {(
            [
              { id: 'all', label: `All Faculty (${stats.total})` },
              { id: 'not_applied', label: `Not Applied (${stats.notApplied})` },
              { id: 'applied', label: `Applied Attendance (${stats.applied})` },
              { id: 'no_class', label: `No Scheduled Class (${stats.noClass})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setComplianceFilter(tab.id)}
              className={cn(
                'no-theme-btn px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer border',
                complianceFilter === tab.id
                  ? tab.id === 'not_applied'
                    ? 'bg-rose-600 text-white border-rose-600'
                    : tab.id === 'applied'
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-brand text-white border-brand'
                  : 'bg-slate-50 dark:bg-[#1b2028] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-[#373e4b] hover:border-brand/50'
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Faculty Attendance & Activity Monitoring List */}
      <div className="bg-white dark:bg-[#252b35] rounded-2xl border border-slate-200 dark:border-[#373e4b] shadow-xs overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 dark:border-[#373e4b] flex items-center justify-between flex-wrap gap-2 bg-slate-50/70 dark:bg-[#1f242d]">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-brand" />
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
              Faculty Student-Attendance &amp; Academic Activity Tracker ({selectedDate} · {selectedWeekday})
            </h3>
          </div>
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Showing {filteredRows.length} of {facultyRows.length} faculty members
          </span>
        </div>

        {filteredRows.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Users className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
            <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
              No faculty members match the active filters
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Try switching the date, department, or compliance filter.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-[#373e4b]">
            {filteredRows.map((row) => {
              const isExpanded = expandedFacultyId === row.member.id;
              return (
                <div key={row.member.id} className="transition-colors hover:bg-slate-50/60 dark:hover:bg-[#2b323e]/60">
                  <div className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    {/* Faculty Identity */}
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <img
                        src={resolveProfileAvatar(row.member.avatar)}
                        alt={row.member.name}
                        className="w-11 h-11 rounded-xl object-cover border border-slate-200 dark:border-[#373e4b] shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-extrabold text-slate-950 dark:text-white truncate">
                            {row.member.name}
                          </span>
                          <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-md bg-slate-100 dark:bg-[#1b2028] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-[#373e4b]">
                            {row.member.employeeId}
                          </span>
                          <span className="text-[10px] font-bold text-brand">
                            {row.member.designation}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {row.member.department} · {row.lastActivityLabel}
                        </p>
                      </div>
                    </div>

                    {/* Live Status Badges */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {/* Student Attendance Application Status */}
                      {row.status === 'applied' ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-extrabold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            Applied ({row.studentMarkingsOnDate.length} marked)
                          </span>
                        </span>
                      ) : row.status === 'not_applied' ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-extrabold bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-300 dark:border-rose-700">
                          <XCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            Not Applied ({row.scheduledSlotsForDay.length} class{row.scheduledSlotsForDay.length === 1 ? '' : 'es'})
                          </span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-bold bg-slate-100 dark:bg-[#1b2028] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-[#373e4b]">
                          <Clock className="w-3.5 h-3.5 shrink-0" />
                          <span>No Class on {selectedWeekday.slice(0, 3)}</span>
                        </span>
                      )}

                      {/* Lecture Plan Progress Pill */}
                      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/50">
                        <ClipboardList className="w-3 h-3" />
                        <span>
                          {row.completedLecturePlans}/{row.totalLecturePlans} Plan
                        </span>
                      </span>

                      {/* Direct 1-Click Section Buttons */}
                      <button
                        type="button"
                        onClick={() => handleInspectTimetable(row.member)}
                        className="no-theme-btn inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold bg-white dark:bg-[#1b2028] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-[#373e4b] hover:border-brand hover:text-brand transition-colors cursor-pointer"
                        title={`Open ${row.member.name}'s Timetable`}
                      >
                        <CalendarDays className="w-3.5 h-3.5" />
                        <span>Timetable ({row.totalWeeklySlots})</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleInspectLecturePlan(row.member)}
                        className="no-theme-btn inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold bg-white dark:bg-[#1b2028] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-[#373e4b] hover:border-brand hover:text-brand transition-colors cursor-pointer"
                        title={`Open ${row.member.name}'s Lecture Plan`}
                      >
                        <BookOpen className="w-3.5 h-3.5" />
                        <span>Lecture Plan</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setExpandedFacultyId(isExpanded ? null : row.member.id)}
                        className="no-theme-btn inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold bg-brand-light text-brand border border-brand/25 hover:bg-brand hover:text-white transition-colors cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>{isExpanded ? 'Hide' : 'Details'}</span>
                        {isExpanded ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Expanded Activity Details Panel */}
                  {isExpanded && (
                    <div className="px-4 pb-4 pt-2 bg-slate-50/80 dark:bg-[#1b212a] border-t border-slate-200/70 dark:border-[#373e4b] grid grid-cols-1 lg:grid-cols-3 gap-3">
                      {/* 1. Student Attendance Activity Breakdown */}
                      <div className="bg-white dark:bg-[#252b35] rounded-xl p-3.5 border border-slate-200 dark:border-[#373e4b] space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            Student Attendance ({selectedDate})
                          </span>
                          <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                            Duty: {row.dutyStatus}
                          </span>
                        </div>
                        {row.studentMarkingsOnDate.length > 0 ? (
                          <>
                            <div className="grid grid-cols-3 gap-1.5 text-center">
                              <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/50 p-2 border border-emerald-200/70 dark:border-emerald-800/50">
                                <p className="text-sm font-black text-emerald-700 dark:text-emerald-300 tabular-nums">
                                  {row.presentMarked}
                                </p>
                                <p className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">Present</p>
                              </div>
                              <div className="rounded-lg bg-rose-50 dark:bg-rose-950/50 p-2 border border-rose-200/70 dark:border-rose-800/50">
                                <p className="text-sm font-black text-rose-700 dark:text-rose-300 tabular-nums">
                                  {row.absentMarked}
                                </p>
                                <p className="text-[10px] font-bold text-rose-600 dark:text-rose-400">Absent</p>
                              </div>
                              <div className="rounded-lg bg-amber-50 dark:bg-amber-950/50 p-2 border border-amber-200/70 dark:border-amber-800/50">
                                <p className="text-sm font-black text-amber-700 dark:text-amber-300 tabular-nums">
                                  {row.lateMarked}
                                </p>
                                <p className="text-[10px] font-bold text-amber-600 dark:text-amber-400">Late</p>
                              </div>
                            </div>
                            <div className="space-y-1 pt-1">
                              <p className="text-[10px] font-bold uppercase text-slate-400">Courses Marked:</p>
                              <div className="flex flex-wrap gap-1">
                                {row.distinctCoursesMarked.map((course) => (
                                  <span
                                    key={course}
                                    className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20"
                                  >
                                    {course}
                                  </span>
                                ))}
                              </div>
                            </div>
                          </>
                        ) : (
                          <div className="p-3 rounded-lg bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-800/40 text-xs text-rose-700 dark:text-rose-300 font-semibold">
                            {row.scheduledSlotsForDay.length > 0
                              ? `No student attendance has been submitted by ${row.member.name} for ${selectedDate} yet.`
                              : `No student attendance entries recorded on ${selectedDate}.`}
                          </div>
                        )}
                      </div>

                      {/* 2. Scheduled Classes on Selected Day */}
                      <div className="bg-white dark:bg-[#252b35] rounded-xl p-3.5 border border-slate-200 dark:border-[#373e4b] space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            {selectedWeekday} Timetable ({row.scheduledSlotsForDay.length})
                          </span>
                          <button
                            type="button"
                            onClick={() => handleInspectTimetable(row.member)}
                            className="text-[11px] font-bold text-brand hover:underline cursor-pointer"
                          >
                            Full Week →
                          </button>
                        </div>
                        {row.scheduledSlotsForDay.length > 0 ? (
                          <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                            {row.scheduledSlotsForDay.map((slot) => {
                              const slotHasAttendance = row.studentMarkingsOnDate.some(
                                (m) =>
                                  (m.courseCode || '').toLowerCase() === (slot.courseCode || '').toLowerCase() ||
                                  (m.timeSlot || '').toLowerCase() === (slot.time || '').toLowerCase()
                              );
                              return (
                                <div
                                  key={slot.id}
                                  className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-50 dark:bg-[#1b2028] border border-slate-200/80 dark:border-[#373e4b]"
                                >
                                  <div className="min-w-0">
                                    <p className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                                      {slot.courseTitle || slot.courseCode}
                                    </p>
                                    <p className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                                      {slot.time} · {formatSlotCourseSemester(slot)} · {slot.room}
                                    </p>
                                  </div>
                                  <span
                                    className={cn(
                                      'shrink-0 px-1.5 py-0.5 rounded-md text-[10px] font-extrabold',
                                      slotHasAttendance
                                        ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300'
                                        : 'bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300'
                                    )}
                                  >
                                    {slotHasAttendance ? 'Marked' : 'Pending'}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                            No periods assigned in timetable on {selectedWeekday}. ({row.totalWeeklySlots} total weekly periods)
                          </p>
                        )}
                      </div>

                      {/* 3. Lecture Plan Activity */}
                      <div className="bg-white dark:bg-[#252b35] rounded-xl p-3.5 border border-slate-200 dark:border-[#373e4b] space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            Lecture Plan Activity
                          </span>
                          <button
                            type="button"
                            onClick={() => handleInspectLecturePlan(row.member)}
                            className="text-[11px] font-bold text-brand hover:underline cursor-pointer"
                          >
                            Open Plan →
                          </button>
                        </div>
                        <div className="grid grid-cols-3 gap-1.5 text-center">
                          <div className="rounded-lg bg-slate-50 dark:bg-[#1b2028] p-1.5 border border-slate-200/80 dark:border-[#373e4b]">
                            <p className="text-sm font-black text-slate-900 dark:text-white tabular-nums">
                              {row.totalLecturePlans}
                            </p>
                            <p className="text-[10px] font-bold text-slate-500">Total</p>
                          </div>
                          <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/40 p-1.5 border border-emerald-200/70 dark:border-emerald-800/40">
                            <p className="text-sm font-black text-emerald-700 dark:text-emerald-300 tabular-nums">
                              {row.completedLecturePlans}
                            </p>
                            <p className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">Done</p>
                          </div>
                          <div className="rounded-lg bg-rose-50 dark:bg-rose-950/40 p-1.5 border border-rose-200/70 dark:border-rose-800/40">
                            <p className="text-sm font-black text-rose-700 dark:text-rose-300 tabular-nums">
                              {row.missedLecturePlans}
                            </p>
                            <p className="text-[10px] font-bold text-rose-600 dark:text-rose-400">Missed</p>
                          </div>
                        </div>
                        {row.lecturePlansOnDate.length > 0 ? (
                          <div className="space-y-1 max-h-24 overflow-y-auto">
                            {row.lecturePlansOnDate.map((lp) => (
                              <div
                                key={lp.id}
                                className="flex items-center justify-between gap-2 text-[11px] px-2 py-1 rounded-lg bg-slate-50 dark:bg-[#1b2028]"
                              >
                                <span className="font-bold text-slate-800 dark:text-slate-100 truncate">
                                  {lp.topicName}
                                </span>
                                <span
                                  className={cn(
                                    'shrink-0 px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase',
                                    lp.status === 'completed'
                                      ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300'
                                      : lp.status === 'missed'
                                      ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300'
                                      : 'bg-amber-100 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300'
                                  )}
                                >
                                  {lp.status}
                                </span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            No lecture plan topics scheduled for {selectedDate}.
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import {
  Building2,
  Users,
  ShieldAlert,
  Download,
  Search,
  Lock,
  CheckCircle2,
  XCircle,
  QrCode,
  Award,
  History,
} from 'lucide-react';
import { useERP } from '../../../context/ERPContext';
import { exportQRAttendanceCSV } from '../../../services/qrAttendanceService';

export const DirectorQRAttendanceAnalytics: React.FC = () => {
  const { qrAttendanceSessions, qrAttendanceRecords, qrAttendanceAuditLogs } = useERP();

  const [subView, setSubView] = useState<'departments' | 'faculty' | 'students' | 'audit'>('departments');
  const [departmentFilter, setDepartmentFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Present' | 'Absent'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [auditFilter, setAuditFilter] = useState<'ALL' | 'BLOCKED' | 'SCANS' | 'SESSIONS'>('ALL');

  const departmentsList = useMemo(
    () =>
      Array.from(
        new Set([
          ...qrAttendanceSessions.map((s) => s.department),
          ...qrAttendanceRecords.map((r) => r.department),
        ].filter(Boolean))
      ).sort(),
    [qrAttendanceSessions, qrAttendanceRecords]
  );

  // Institution-wide KPIs
  const totalSessions = qrAttendanceSessions.length;
  const totalPresent = qrAttendanceRecords.filter((r) => r.status === 'Present').length;
  const totalAbsent = qrAttendanceRecords.filter((r) => r.status === 'Absent').length;
  const totalRecords = totalPresent + totalAbsent;
  const institutionRate = totalRecords > 0 ? Math.round((totalPresent / totalRecords) * 100) : 0;
  const blockedAnomalies = qrAttendanceAuditLogs.filter((l) => l.action.includes('BLOCKED')).length;

  // Department-wise analytics
  const departmentMetrics = useMemo(() => {
    const map = new Map<
      string,
      { department: string; sessions: number; present: number; absent: number }
    >();

    qrAttendanceSessions.forEach((s) => {
      const dept = s.department || 'General';
      const cur = map.get(dept) || { department: dept, sessions: 0, present: 0, absent: 0 };
      cur.sessions += 1;
      map.set(dept, cur);
    });

    qrAttendanceRecords.forEach((r) => {
      const dept = r.department || 'General';
      const cur = map.get(dept) || { department: dept, sessions: 0, present: 0, absent: 0 };
      if (r.status === 'Present') cur.present += 1;
      else cur.absent += 1;
      map.set(dept, cur);
    });

    return Array.from(map.values())
      .map((d) => {
        const total = d.present + d.absent;
        return {
          ...d,
          total,
          rate: total > 0 ? Math.round((d.present / total) * 100) : 0,
        };
      })
      .sort((a, b) => b.rate - a.rate);
  }, [qrAttendanceSessions, qrAttendanceRecords]);

  // Daily trend chart
  const dailyTrendData = useMemo(() => {
    const map = new Map<string, { date: string; present: number; absent: number }>();
    qrAttendanceRecords.forEach((r) => {
      const cur = map.get(r.date) || { date: r.date, present: 0, absent: 0 };
      if (r.status === 'Present') cur.present += 1;
      else cur.absent += 1;
      map.set(r.date, cur);
    });
    return Array.from(map.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-14)
      .map((d) => {
        const total = d.present + d.absent;
        return { ...d, rate: total > 0 ? Math.round((d.present / total) * 100) : 0 };
      });
  }, [qrAttendanceRecords]);

  // Faculty QR activity breakdown
  const facultyActivityRows = useMemo(() => {
    const map = new Map<
      string,
      {
        facultyId: string;
        facultyName: string;
        department: string;
        sessions: number;
        present: number;
        absent: number;
        lastActiveMs: number;
      }
    >();

    qrAttendanceSessions.forEach((s) => {
      const key = s.facultyId || s.facultyUid;
      const cur = map.get(key) || {
        facultyId: s.facultyId,
        facultyName: s.facultyName,
        department: s.department,
        sessions: 0,
        present: 0,
        absent: 0,
        lastActiveMs: 0,
      };
      cur.sessions += 1;
      cur.lastActiveMs = Math.max(cur.lastActiveMs, s.openedAtMs);
      map.set(key, cur);
    });

    qrAttendanceRecords.forEach((r) => {
      const key = r.facultyId || r.facultyUid;
      const cur = map.get(key) || {
        facultyId: r.facultyId,
        facultyName: r.facultyName,
        department: r.department,
        sessions: 0,
        present: 0,
        absent: 0,
        lastActiveMs: 0,
      };
      if (r.status === 'Present') cur.present += 1;
      else cur.absent += 1;
      cur.lastActiveMs = Math.max(cur.lastActiveMs, r.serverTimestampMs);
      map.set(key, cur);
    });

    return Array.from(map.values())
      .filter((f) => departmentFilter === 'ALL' || f.department === departmentFilter)
      .map((f) => {
        const total = f.present + f.absent;
        return { ...f, total, rate: total > 0 ? Math.round((f.present / total) * 100) : 0 };
      })
      .sort((a, b) => b.sessions - a.sessions);
  }, [qrAttendanceSessions, qrAttendanceRecords, departmentFilter]);

  // Filtered student records across institution
  const filteredStudentRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return qrAttendanceRecords
      .filter((r) => {
        if (departmentFilter !== 'ALL' && r.department !== departmentFilter) return false;
        if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
        if (!q) return true;
        return (
          r.studentName.toLowerCase().includes(q) ||
          r.enrollmentNo.toLowerCase().includes(q) ||
          r.courseCode.toLowerCase().includes(q) ||
          r.courseTitle.toLowerCase().includes(q) ||
          r.facultyName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.serverTimestampMs - a.serverTimestampMs);
  }, [qrAttendanceRecords, departmentFilter, statusFilter, searchQuery]);

  // Filtered immutable audit logs
  const filteredAuditLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return qrAttendanceAuditLogs
      .filter((l) => {
        if (departmentFilter !== 'ALL' && l.department !== departmentFilter) return false;
        if (auditFilter === 'BLOCKED' && !l.action.includes('BLOCKED')) return false;
        if (
          auditFilter === 'SCANS' &&
          l.action !== 'STUDENT_MARKED_PRESENT' &&
          l.action !== 'STUDENT_AUTO_MARKED_ABSENT'
        ) {
          return false;
        }
        if (
          auditFilter === 'SESSIONS' &&
          l.action !== 'SESSION_CREATED' &&
          l.action !== 'SESSION_CLOSED'
        ) {
          return false;
        }
        if (!q) return true;
        return (
          l.actorName.toLowerCase().includes(q) ||
          l.courseCode.toLowerCase().includes(q) ||
          l.details.toLowerCase().includes(q) ||
          l.sessionId.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.serverTimestampMs - a.serverTimestampMs);
  }, [qrAttendanceAuditLogs, departmentFilter, auditFilter, searchQuery]);

  return (
    <div className="space-y-6">
      {/* Institution KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="rounded-2xl p-4 bg-teal-50/80 dark:bg-teal-950/30 border border-teal-200/70 dark:border-teal-800/50">
          <p className="text-xs font-semibold text-teal-800 dark:text-teal-300">Institution Rate</p>
          <p className="text-2xl font-extrabold tabular-nums text-teal-950 dark:text-teal-100 mt-1">
            {totalRecords > 0 ? `${institutionRate}%` : '—'}
          </p>
          <p className="text-[11px] text-teal-700/80 dark:text-teal-300/80 mt-1">
            Across {departmentsList.length || 0} departments
          </p>
        </div>

        <div className="rounded-2xl p-4 bg-sky-50/80 dark:bg-sky-950/30 border border-sky-200/70 dark:border-sky-800/50">
          <p className="text-xs font-semibold text-sky-800 dark:text-sky-300">QR Sessions Run</p>
          <p className="text-2xl font-extrabold tabular-nums text-sky-950 dark:text-sky-100 mt-1">
            {totalSessions}
          </p>
          <p className="text-[11px] text-sky-700/80 dark:text-sky-300/80 mt-1">
            Timetable-verified
          </p>
        </div>

        <div className="rounded-2xl p-4 bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800/50">
          <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">QR Presents</p>
          <p className="text-2xl font-extrabold tabular-nums text-emerald-950 dark:text-emerald-100 mt-1">
            {totalPresent}
          </p>
          <p className="text-[11px] text-emerald-700/80 dark:text-emerald-300/80 mt-1">
            5-sec rotated tokens
          </p>
        </div>

        <div className="rounded-2xl p-4 bg-rose-50/80 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-800/50">
          <p className="text-xs font-semibold text-rose-800 dark:text-rose-300">Auto-Absents</p>
          <p className="text-2xl font-extrabold tabular-nums text-rose-950 dark:text-rose-100 mt-1">
            {totalAbsent}
          </p>
          <p className="text-[11px] text-rose-700/80 dark:text-rose-300/80 mt-1">
            10-min window timeouts
          </p>
        </div>

        <div className="rounded-2xl p-4 bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-800/50 col-span-2 lg:col-span-1">
          <p className="text-xs font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1">
            <ShieldAlert className="w-3.5 h-3.5" />
            Blocked Attempts
          </p>
          <p className="text-2xl font-extrabold tabular-nums text-amber-950 dark:text-amber-100 mt-1">
            {blockedAnomalies}
          </p>
          <p className="text-[11px] text-amber-700/80 dark:text-amber-300/80 mt-1">
            Duplicates &amp; replays stopped
          </p>
        </div>
      </div>

      {/* Institutional Analytics Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 rounded-2xl bg-white dark:bg-[#252b35] border border-slate-200 dark:border-[#373e4b] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Building2 className="w-4 h-4 text-teal-600" />
              Department-Wise QR Attendance Comparison
            </h4>
            <span className="text-[11px] text-slate-500">Present vs Absent</span>
          </div>
          {departmentMetrics.length === 0 ? (
            <div className="h-60 flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">
              Department charts will appear once faculty run live QR attendance sessions.
            </div>
          ) : (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={departmentMetrics}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                  <XAxis dataKey="department" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="present" name="Present" fill="#34d399" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="absent" name="Absent" fill="#fb7185" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#252b35] border border-slate-200 dark:border-[#373e4b] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <QrCode className="w-4 h-4 text-teal-600" />
              Daily Attendance Trend (%)
            </h4>
            <span className="text-[11px] text-slate-500">Last 14 active days</span>
          </div>
          {dailyTrendData.length === 0 ? (
            <div className="h-60 flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">
              Trend timeline will populate as daily sessions conclude.
            </div>
          ) : (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={dailyTrendData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                  <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
                  <Tooltip formatter={(v: number) => [`${v}%`, 'Attendance Rate']} />
                  <Area
                    type="monotone"
                    dataKey="rate"
                    stroke="#0d9488"
                    fill="#5eead4"
                    fillOpacity={0.35}
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Institutional Reports Explorer */}
      <div className="rounded-2xl bg-white dark:bg-[#252b35] border border-slate-200 dark:border-[#373e4b] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex flex-wrap rounded-xl bg-slate-100 dark:bg-slate-900/60 p-1 gap-1">
            {(
              [
                { id: 'departments', label: 'Department Reports', icon: Building2 },
                { id: 'faculty', label: 'Faculty QR Activity', icon: Award },
                { id: 'students', label: 'Student Records', icon: Users },
                { id: 'audit', label: 'Security & Audit Trail', icon: History },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSubView(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    subView === tab.id
                      ? 'bg-white dark:bg-[#2a313e] text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {departmentsList.length > 0 && (
              <select
                value={departmentFilter}
                onChange={(e) => setDepartmentFilter(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/50 text-xs text-slate-800 dark:text-slate-100"
              >
                <option value="ALL">All Departments</option>
                {departmentsList.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              disabled={filteredStudentRecords.length === 0}
              onClick={() =>
                exportQRAttendanceCSV(filteredStudentRecords, 'institution-qr-attendance-report')
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold hover:opacity-90 disabled:opacity-40 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV ({filteredStudentRecords.length})
            </button>
          </div>
        </div>

        {/* Sub-view: Department Reports */}
        {subView === 'departments' && (
          <div className="overflow-x-auto rounded-xl border border-slate-200/80 dark:border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-900/60 text-slate-600 dark:text-slate-300 border-b border-slate-200/70 dark:border-slate-800">
                <tr>
                  <th className="px-4 py-3 font-bold">Department</th>
                  <th className="px-4 py-3 font-bold">QR Sessions</th>
                  <th className="px-4 py-3 font-bold">Present</th>
                  <th className="px-4 py-3 font-bold">Absent</th>
                  <th className="px-4 py-3 font-bold">Attendance %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {departmentMetrics.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500 dark:text-slate-400">
                      No department QR attendance sessions recorded yet.
                    </td>
                  </tr>
                ) : (
                  departmentMetrics.map((d) => (
                    <tr key={d.department} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">
                        {d.department}
                      </td>
                      <td className="px-4 py-3 tabular-nums font-medium">{d.sessions}</td>
                      <td className="px-4 py-3 tabular-nums font-bold text-emerald-700 dark:text-emerald-300">
                        {d.present}
                      </td>
                      <td className="px-4 py-3 tabular-nums font-bold text-rose-700 dark:text-rose-300">
                        {d.absent}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2.5 py-0.5 rounded-md font-bold tabular-nums ${
                            d.rate >= 75
                              ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200'
                              : d.rate >= 60
                              ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200'
                              : 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-200'
                          }`}
                        >
                          {d.rate}%
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Sub-view: Faculty Activity */}
        {subView === 'faculty' && (
          <div className="overflow-x-auto rounded-xl border border-slate-200/80 dark:border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-900/60 text-slate-600 dark:text-slate-300 border-b border-slate-200/70 dark:border-slate-800">
                <tr>
                  <th className="px-4 py-3 font-bold">Faculty</th>
                  <th className="px-4 py-3 font-bold">Department</th>
                  <th className="px-4 py-3 font-bold">Sessions Conducted</th>
                  <th className="px-4 py-3 font-bold">Present / Absent</th>
                  <th className="px-4 py-3 font-bold">Avg Attendance</th>
                  <th className="px-4 py-3 font-bold">Last Session</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {facultyActivityRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-500 dark:text-slate-400">
                      No faculty QR attendance activity recorded yet.
                    </td>
                  </tr>
                ) : (
                  facultyActivityRows.map((row) => (
                    <tr key={row.facultyId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3">
                        <p className="text-sm font-semibold text-slate-900 dark:text-white">{row.facultyName}</p>
                        <p className="text-[11px] text-slate-500 font-mono">{row.facultyId}</p>
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{row.department}</td>
                      <td className="px-4 py-3 tabular-nums font-bold text-slate-900 dark:text-white">
                        {row.sessions}
                      </td>
                      <td className="px-4 py-3 tabular-nums">
                        <span className="text-emerald-700 dark:text-emerald-300 font-bold">
                          {row.present}P
                        </span>{' '}
                        /{' '}
                        <span className="text-rose-700 dark:text-rose-300 font-bold">
                          {row.absent}A
                        </span>
                      </td>
                      <td className="px-4 py-3 font-bold tabular-nums">{row.rate}%</td>
                      <td className="px-4 py-3 text-[13px] tabular-nums text-slate-500">
                        {row.lastActiveMs ? new Date(row.lastActiveMs).toLocaleString() : '—'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Sub-view: Student Records */}
        {subView === 'students' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search student, enrollment, course, or faculty…"
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/50 text-xs text-slate-800 dark:text-slate-100"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'Present' | 'Absent')}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/50 text-xs text-slate-800 dark:text-slate-100"
              >
                <option value="ALL">All Statuses</option>
                <option value="Present">Present</option>
                <option value="Absent">Absent</option>
              </select>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200/80 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-900/60 text-slate-600 dark:text-slate-300 border-b border-slate-200/70 dark:border-slate-800">
                  <tr>
                    <th className="px-4 py-3 font-bold">Date &amp; Time</th>
                    <th className="px-4 py-3 font-bold">Student</th>
                    <th className="px-4 py-3 font-bold">Subject &amp; Faculty</th>
                    <th className="px-4 py-3 font-bold">Status</th>
                    <th className="px-4 py-3 font-bold">Immutable Lock</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredStudentRecords.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-slate-500 dark:text-slate-400">
                        No student QR attendance records found.
                      </td>
                    </tr>
                  ) : (
                    filteredStudentRecords.slice(0, 100).map((rec) => (
                      <tr key={rec.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-2.5 tabular-nums">
                          <p className="text-sm font-semibold text-slate-900 dark:text-white">{rec.date}</p>
                          <p className="text-[13px] text-slate-500">{rec.timeSlot}</p>
                        </td>
                        <td className="px-4 py-2.5">
                          <p className="text-sm font-semibold text-slate-900 dark:text-white">{rec.studentName}</p>
                          <p className="text-[11px] text-slate-500 font-mono">{rec.enrollmentNo}</p>
                        </td>
                        <td className="px-4 py-2.5">
                          <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                            {rec.courseCode} · {rec.courseTitle}
                          </p>
                          <p className="text-[13px] text-slate-500">
                            {rec.facultyName} · {rec.department}
                          </p>
                        </td>
                        <td className="px-4 py-2.5">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md font-bold ${
                              rec.status === 'Present'
                                ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200'
                                : 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-200'
                            }`}
                          >
                            {rec.status === 'Present' ? (
                              <CheckCircle2 className="w-3 h-3" />
                            ) : (
                              <XCircle className="w-3 h-3" />
                            )}
                            {rec.status}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[11px] text-teal-700 dark:text-teal-300">
                          <span className="inline-flex items-center gap-1">
                            <Lock className="w-3 h-3" />
                            {rec.verificationSignature.slice(0, 10).toUpperCase()}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Sub-view: Security & Audit Trail */}
        {subView === 'audit' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter audit trail by actor, course, or session…"
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/50 text-xs text-slate-800 dark:text-slate-100"
                />
              </div>
              <select
                value={auditFilter}
                onChange={(e) => setAuditFilter(e.target.value as typeof auditFilter)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/50 text-xs text-slate-800 dark:text-slate-100"
              >
                <option value="ALL">All Audit Events</option>
                <option value="BLOCKED">Blocked Security Events</option>
                <option value="SCANS">Present &amp; Auto-Absent Marks</option>
                <option value="SESSIONS">Session Lifecycles</option>
              </select>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200/80 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-900/60 text-slate-600 dark:text-slate-300 border-b border-slate-200/70 dark:border-slate-800">
                  <tr>
                    <th className="px-4 py-3 font-bold">Server Timestamp</th>
                    <th className="px-4 py-3 font-bold">Event</th>
                    <th className="px-4 py-3 font-bold">Actor</th>
                    <th className="px-4 py-3 font-bold">Department &amp; Course</th>
                    <th className="px-4 py-3 font-bold">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredAuditLogs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-slate-500 dark:text-slate-400">
                        No audit log events match your filters.
                      </td>
                    </tr>
                  ) : (
                    filteredAuditLogs.slice(0, 100).map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-2.5 text-[13px] tabular-nums text-slate-500 whitespace-nowrap">
                          {new Date(log.serverTimestampMs).toLocaleString()}
                        </td>
                        <td className="px-4 py-2.5">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold whitespace-nowrap ${
                              log.action.includes('BLOCKED')
                                ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-200'
                                : log.action === 'STUDENT_MARKED_PRESENT'
                                ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200'
                                : log.action === 'STUDENT_AUTO_MARKED_ABSENT'
                                ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-200'
                                : 'bg-sky-100 dark:bg-sky-950/60 text-sky-800 dark:text-sky-200'
                            }`}
                          >
                            {log.action.replace(/_/g, ' ')}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-sm font-medium text-slate-800 dark:text-slate-100">
                          {log.actorName} ({log.actorRole})
                        </td>
                        <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">
                          {log.department} · <span className="text-sm font-semibold">{log.courseCode}</span>
                        </td>
                        <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300 max-w-md">
                          {log.details}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

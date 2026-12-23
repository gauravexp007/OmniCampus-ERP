import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  QrCode,
  CheckCircle2,
  XCircle,
  Lock,
  Search,
  BookOpen,
  ShieldCheck,
  ArrowRight,
  Clock,
  Sparkles,
  X,
} from 'lucide-react';
import { useERP } from '../../../context/ERPContext';
import { safeStorageGet, safeStorageRemove } from '../../../utils/authHelpers';
import { getMergedAttendanceForStudent } from '../../../utils/studentStats';
import { CompactMonthlyBlockChart } from './CompactMonthlyBlockChart';

const LAST_QR_PRESENT_REDIRECT_KEY = 'omnicampus_last_qr_present_redirect';

interface RecentQRPresentBanner {
  id: string;
  courseCode: string;
  courseTitle: string;
  facultyName: string;
  date: string;
  timeSlot: string;
  status: string;
  serverTimestampMs: number;
}

function loadRecentQRPresentBanner(): RecentQRPresentBanner | null {
  if (typeof window === 'undefined') return null;
  const raw = safeStorageGet(LAST_QR_PRESENT_REDIRECT_KEY, 'session');
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as RecentQRPresentBanner;
    return parsed && parsed.status === 'Present' ? parsed : null;
  } catch {
    return null;
  }
}

export const StudentQRAttendancePanel: React.FC = () => {
  const {
    currentUser,
    firebaseUser,
    students,
    studentAttendanceRecords,
    qrAttendanceRecords,
    qrAttendanceSessions,
  } = useERP();

  const [subjectFilter, setSubjectFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Present' | 'Absent'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [manualQrUrl, setManualQrUrl] = useState('');
  const [manualUrlError, setManualUrlError] = useState<string | null>(null);
  const [redirectBanner, setRedirectBanner] = useState<RecentQRPresentBanner | null>(() =>
    loadRecentQRPresentBanner()
  );

  const myStudentProfile = useMemo(() => {
    const emailLower = (currentUser.email || firebaseUser?.email || '').trim().toLowerCase();
    const idNum = (currentUser.idNumber || '').trim().toLowerCase();
    const uid = firebaseUser?.uid || '';
    return (
      students.find(
        (s) =>
          (uid && s.id === uid) ||
          (emailLower && s.email?.trim().toLowerCase() === emailLower) ||
          (idNum && s.enrollmentNo?.trim().toLowerCase() === idNum)
      ) || null
    );
  }, [students, currentUser, firebaseUser]);

  const myRecords = useMemo(() => {
    const emailLower = (currentUser.email || firebaseUser?.email || '').trim().toLowerCase();
    const idNum = (myStudentProfile?.enrollmentNo || currentUser.idNumber || '').trim().toLowerCase();
    const sid = myStudentProfile?.id || firebaseUser?.uid || '';
    const uid = firebaseUser?.uid || '';

    return qrAttendanceRecords
      .filter(
        (r) =>
          (uid && r.studentUid === uid) ||
          (sid && r.studentId === sid) ||
          (emailLower && r.studentEmail?.trim().toLowerCase() === emailLower) ||
          (idNum && r.enrollmentNo?.trim().toLowerCase() === idNum)
      )
      .sort((a, b) => b.serverTimestampMs - a.serverTimestampMs);
  }, [qrAttendanceRecords, currentUser, firebaseUser, myStudentProfile]);

  const activeCampusSessions = useMemo(() => {
    const now = Date.now();
    return qrAttendanceSessions.filter(
      (s) => s.status === 'accepting' && s.submissionDeadlineMs > now
    );
  }, [qrAttendanceSessions]);

  const totalCount = myRecords.length;
  const presentCount = myRecords.filter((r) => r.status === 'Present').length;
  const absentCount = myRecords.filter((r) => r.status === 'Absent').length;
  const overallPct = totalCount > 0 ? Math.round((presentCount / totalCount) * 100) : 0;

  const mergedMonthlyRecords = useMemo(
    () =>
      getMergedAttendanceForStudent(
        {
          id: myStudentProfile?.id || firebaseUser?.uid || currentUser.uid,
          enrollmentNo: myStudentProfile?.enrollmentNo || currentUser.idNumber,
          email: currentUser.email || firebaseUser?.email || '',
          name: myStudentProfile?.name || currentUser.name,
        },
        studentAttendanceRecords,
        qrAttendanceRecords
      ),
    [myStudentProfile, firebaseUser, currentUser, studentAttendanceRecords, qrAttendanceRecords]
  );

  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const activePresentBanner = useMemo(() => {
    if (redirectBanner) return redirectBanner;
    const latestToday = myRecords.find((r) => r.date === todayIso && r.status === 'Present');
    return latestToday
      ? {
          id: latestToday.id,
          courseCode: latestToday.courseCode,
          courseTitle: latestToday.courseTitle,
          facultyName: latestToday.facultyName,
          date: latestToday.date,
          timeSlot: latestToday.timeSlot,
          status: latestToday.status,
          serverTimestampMs: latestToday.serverTimestampMs,
        }
      : null;
  }, [redirectBanner, myRecords, todayIso]);

  const handleDismissBanner = () => {
    safeStorageRemove(LAST_QR_PRESENT_REDIRECT_KEY, 'session');
    setRedirectBanner(null);
  };

  const subjectStats = useMemo(() => {
    const map = new Map<
      string,
      { courseCode: string; courseTitle: string; present: number; absent: number }
    >();
    myRecords.forEach((r) => {
      const entry = map.get(r.courseCode) || {
        courseCode: r.courseCode,
        courseTitle: r.courseTitle,
        present: 0,
        absent: 0,
      };
      if (r.status === 'Present') entry.present += 1;
      else entry.absent += 1;
      map.set(r.courseCode, entry);
    });
    return Array.from(map.values())
      .map((s) => {
        const total = s.present + s.absent;
        return {
          ...s,
          total,
          pct: total > 0 ? Math.round((s.present / total) * 100) : 0,
        };
      })
      .sort((a, b) => a.pct - b.pct);
  }, [myRecords]);

  const filteredHistory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return myRecords.filter((r) => {
      if (subjectFilter !== 'ALL' && r.courseCode !== subjectFilter) return false;
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.courseCode.toLowerCase().includes(q) ||
        r.courseTitle.toLowerCase().includes(q) ||
        r.facultyName.toLowerCase().includes(q) ||
        r.date.toLowerCase().includes(q)
      );
    });
  }, [myRecords, subjectFilter, statusFilter, searchQuery]);

  const donutData = [
    { name: 'Present', value: presentCount, color: '#34d399' },
    { name: 'Absent', value: absentCount, color: '#fb7185' },
  ];

  const handleOpenScannedLink = (e: React.FormEvent) => {
    e.preventDefault();
    setManualUrlError(null);
    const trimmed = manualQrUrl.trim();
    if (!trimmed) return;
    try {
      const parsed = new URL(trimmed, window.location.origin);
      const mode = parsed.searchParams.get('mode');
      const sid = parsed.searchParams.get('sid');
      const tok = parsed.searchParams.get('tok');
      if (mode !== 'qrAttendance' || !sid || !tok) {
        setManualUrlError('Please paste a valid OmniCampus QR Attendance verification link scanned in class.');
        return;
      }
      const safeTarget = `${window.location.origin}${window.location.pathname}?mode=qrAttendance&sid=${encodeURIComponent(
        sid
      )}&tok=${encodeURIComponent(tok)}`;
      window.location.assign(safeTarget);
    } catch {
      setManualUrlError('Invalid QR link format. Scan directly with your mobile camera or Google Lens.');
    }
  };

  return (
    <div className="space-y-5">
      {/* FIRST-SIGHT HERO: Present Marked Tick + Compact Responsive Monthly Block Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Left: Immediate Present Tick (after QR mark) + Compact QR Scan Strip */}
        <div className="lg:col-span-7 flex flex-col gap-3">
          {activePresentBanner ? (
            <div className="rounded-2xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800/60 p-4 sm:p-5 flex items-start justify-between gap-3 shadow-xs">
              <div className="flex items-start gap-3.5 min-w-0">
                <div className="w-12 h-12 rounded-2xl bg-emerald-500 text-white flex items-center justify-center shrink-0 shadow-sm">
                  <CheckCircle2 className="w-7 h-7" strokeWidth={2.5} />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                    Present Marked
                  </p>
                  <h3 className="text-base sm:text-lg font-extrabold text-emerald-950 dark:text-emerald-50 leading-snug truncate">
                    {activePresentBanner.courseCode} · {activePresentBanner.courseTitle}
                  </h3>
                  <p className="text-xs text-emerald-800/90 dark:text-emerald-200/90 mt-0.5 tabular-nums">
                    {activePresentBanner.date} · {activePresentBanner.timeSlot} · {activePresentBanner.facultyName}
                  </p>
                </div>
              </div>
              {redirectBanner && (
                <button
                  type="button"
                  onClick={handleDismissBanner}
                  aria-label="Dismiss confirmation"
                  className="p-1 rounded-lg text-emerald-700 dark:text-emerald-300 hover:bg-emerald-200/50 dark:hover:bg-emerald-900/50 cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          ) : null}

          {/* Live Camera / Google Lens Scan Banner */}
          <div className="rounded-2xl bg-gradient-to-r from-teal-50/90 via-sky-50/70 to-emerald-50/80 dark:from-teal-950/35 dark:via-slate-900 dark:to-emerald-950/25 border border-teal-200/80 dark:border-teal-800/60 p-4 flex flex-col gap-3 flex-1 justify-between">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-white dark:bg-slate-900 border border-teal-200 dark:border-teal-800 flex items-center justify-center text-teal-600 dark:text-teal-300 shrink-0 shadow-xs">
                <QrCode className="w-5 h-5" />
              </div>
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    QR Attendance Scanner
                  </h3>
                  {activeCampusSessions.length > 0 && (
                    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-200 text-[10px] font-bold">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                      {activeCampusSessions.length} Live
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Scan the classroom QR with your phone camera or Google Lens to mark Present instantly.
                </p>
              </div>
            </div>

            <form onSubmit={handleOpenScannedLink} className="flex flex-col sm:flex-row gap-2 w-full">
              <input
                type="text"
                value={manualQrUrl}
                onChange={(e) => setManualQrUrl(e.target.value)}
                placeholder="Paste scanned QR link…"
                className="flex-1 px-3 py-2 rounded-xl border border-teal-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
              />
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold transition-colors cursor-pointer shrink-0"
              >
                Verify Link
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </form>
            {manualUrlError && (
              <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">
                {manualUrlError}
              </p>
            )}
          </div>
        </div>

        {/* Right: Compact Responsive Monthly Attendance Block Chart (always visible at first sight) */}
        <div className="lg:col-span-5 flex flex-col">
          <CompactMonthlyBlockChart
            records={mergedMonthlyRecords}
            initialDate={activePresentBanner?.date || todayIso}
            className="h-full"
          />
        </div>
      </div>

      {/* Pastel KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl p-4 bg-teal-50/80 dark:bg-teal-950/30 border border-teal-200/70 dark:border-teal-800/50">
          <p className="text-xs font-semibold text-teal-800 dark:text-teal-300">Overall QR Attendance</p>
          <p className="text-2xl font-extrabold tabular-nums text-teal-950 dark:text-teal-100 mt-1">
            {overallPct}%
          </p>
          <p className="text-[11px] text-teal-700/90 dark:text-teal-300/80 mt-1">
            {totalCount === 0
              ? 'No QR lectures recorded yet'
              : overallPct >= 75
              ? 'Meets 75% eligibility target'
              : 'Below 75% attendance target'}
          </p>
        </div>

        <div className="rounded-2xl p-4 bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800/50">
          <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">Verified Present</p>
          <p className="text-2xl font-extrabold tabular-nums text-emerald-950 dark:text-emerald-100 mt-1">
            {presentCount}
          </p>
          <p className="text-[11px] text-emerald-700/90 dark:text-emerald-300/80 mt-1">
            Server-signed QR scans
          </p>
        </div>

        <div className="rounded-2xl p-4 bg-rose-50/80 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-800/50">
          <p className="text-xs font-semibold text-rose-800 dark:text-rose-300">Recorded Absent</p>
          <p className="text-2xl font-extrabold tabular-nums text-rose-950 dark:text-rose-100 mt-1">
            {absentCount}
          </p>
          <p className="text-[11px] text-rose-700/90 dark:text-rose-300/80 mt-1">
            Missed 10-min window
          </p>
        </div>

        <div className="rounded-2xl p-4 bg-sky-50/80 dark:bg-sky-950/30 border border-sky-200/70 dark:border-sky-800/50">
          <p className="text-xs font-semibold text-sky-800 dark:text-sky-300">Subjects Tracked</p>
          <p className="text-2xl font-extrabold tabular-nums text-sky-950 dark:text-sky-100 mt-1">
            {subjectStats.length}
          </p>
          <p className="text-[11px] text-sky-700/90 dark:text-sky-300/80 mt-1">
            Immutable ERP ledger
          </p>
        </div>
      </div>

      {/* Analytics Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 rounded-2xl bg-white dark:bg-[#252b35] border border-slate-200 dark:border-[#373e4b] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-teal-600" />
              Subject-Wise Attendance Percentage
            </h4>
            <span className="text-[11px] font-medium text-slate-500">Target ≥ 75%</span>
          </div>

          {subjectStats.length === 0 ? (
            <div className="h-56 flex flex-col items-center justify-center text-center text-xs text-slate-500 dark:text-slate-400">
              <Sparkles className="w-6 h-6 text-slate-300 mb-2" />
              Subject analytics will populate automatically after your first verified QR lecture.
            </div>
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={subjectStats}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.2} />
                  <XAxis dataKey="courseCode" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} unit="%" />
                  <Tooltip formatter={(val: number) => [`${val}%`, 'Attendance']} />
                  <Bar dataKey="pct" radius={[8, 8, 0, 0]}>
                    {subjectStats.map((entry) => (
                      <Cell
                        key={entry.courseCode}
                        fill={entry.pct >= 75 ? '#34d399' : entry.pct >= 60 ? '#fbbf24' : '#fb7185'}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-4 rounded-2xl bg-white dark:bg-[#252b35] border border-slate-200 dark:border-[#373e4b] p-5 space-y-3">
          <h4 className="text-sm font-bold text-slate-900 dark:text-white">Present vs Absent Split</h4>
          {totalCount === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-slate-500 dark:text-slate-400 text-center">
              No attendance data yet
            </div>
          ) : (
            <div className="h-56 w-full flex flex-col items-center justify-center">
              <ResponsiveContainer width="100%" height={180}>
                <PieChart>
                  <Pie
                    data={donutData}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={52}
                    outerRadius={76}
                    paddingAngle={4}
                  >
                    {donutData.map((d) => (
                      <Cell key={d.name} fill={d.color} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
              <div className="flex items-center gap-4 text-xs font-semibold">
                <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                  Present ({presentCount})
                </span>
                <span className="inline-flex items-center gap-1.5 text-rose-700 dark:text-rose-300">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-400" />
                  Absent ({absentCount})
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Personal Immutable Attendance History Table */}
      <div className="rounded-2xl bg-white dark:bg-[#252b35] border border-slate-200 dark:border-[#373e4b] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-teal-600" />
              Personal QR Attendance Ledger
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Every record is timestamped by the server and cryptographically locked.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search subject or faculty…"
                className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/50 text-xs text-slate-800 dark:text-slate-100"
              />
            </div>

            <select
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/50 text-xs text-slate-800 dark:text-slate-100"
            >
              <option value="ALL">All Subjects</option>
              {subjectStats.map((s) => (
                <option key={s.courseCode} value={s.courseCode}>
                  {s.courseCode} — {s.courseTitle}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'Present' | 'Absent')}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/50 text-xs text-slate-800 dark:text-slate-100"
            >
              <option value="ALL">All Statuses</option>
              <option value="Present">Present Only</option>
              <option value="Absent">Absent Only</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200/80 dark:border-slate-800">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-900/60 text-slate-600 dark:text-slate-300 border-b border-slate-200/70 dark:border-slate-800">
              <tr>
                <th className="px-4 py-3 font-bold">Date &amp; Slot</th>
                <th className="px-4 py-3 font-bold">Subject</th>
                <th className="px-4 py-3 font-bold">Faculty</th>
                <th className="px-4 py-3 font-bold">Status</th>
                <th className="px-4 py-3 font-bold">Verification</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredHistory.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500 dark:text-slate-400">
                    No QR attendance records match your filters yet.
                  </td>
                </tr>
              ) : (
                filteredHistory.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3 tabular-nums">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">{rec.date}</p>
                      <p className="text-[13px] text-slate-500 flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" />
                        {rec.timeSlot}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        {rec.courseCode} · {rec.courseTitle}
                      </p>
                      <p className="text-[11px] text-slate-500">Room {rec.room}</p>
                    </td>
                    <td className="px-4 py-3 text-sm font-medium text-slate-700 dark:text-slate-300">{rec.facultyName}</td>
                    <td className="px-4 py-3">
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
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                        <Lock className="w-3 h-3 text-teal-600 shrink-0" />
                        <span className="font-mono">
                          #{rec.verificationSignature.slice(0, 10).toUpperCase()}
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-400 tabular-nums mt-0.5">
                        {new Date(rec.serverTimestampMs).toLocaleTimeString()}
                      </p>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

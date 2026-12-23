import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import { QRCodeSVG } from 'qrcode.react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Lock,
  RefreshCw,
  Search,
  Square,
  Users,
  X,
  XCircle,
  Calendar,
  Clock,
} from 'lucide-react';
import { QRAttendanceRecord, QRAttendanceSession } from '../../../types';
import {
  exportQRAttendanceCSV,
  formatCountdown,
  QR_ROTATION_SECONDS,
} from '../../../services/qrAttendanceService';

export interface AttendanceSessionSheet {
  sessionId: string;
  courseCode: string;
  courseTitle: string;
  department: string;
  batch: string;
  room: string;
  date: string;
  timeRange: string;
  facultyName?: string;
  status: 'accepting' | 'submission_closed' | 'closed';
  openedAtMs: number;
  expiresAtMs?: number;
  eligibleCount: number;
  presentCount: number;
  absentCount: number;
  totalStudents: number;
  rate: number;
  isDemo?: boolean;
  records: QRAttendanceRecord[];
}

function formatMarkedTime(ms: number): string {
  if (!ms || Number.isNaN(ms)) return '—';
  return new Date(ms).toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
}

function formatMarkedDateShort(ms: number, fallbackDate?: string): string {
  if (!ms || Number.isNaN(ms)) return fallbackDate || '—';
  return new Date(ms).toLocaleDateString([], {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

interface LiveQRAttendanceModalProps {
  isOpen: boolean;
  session: QRAttendanceSession | null;
  qrUrl: string;
  tokenWindowIndex: number;
  tokenRemainingMs: number;
  submissionRemainingSec: number;
  sessionRemainingSec: number;
  records: QRAttendanceRecord[];
  totalStudents: number;
  presentCount: number;
  pendingCount: number;
  absentCount: number;
  lastRefreshedAtMs: number | null;
  isRefreshing: boolean;
  finalizing: boolean;
  onMinimize: () => void;
  onCloseSession: () => void;
  onDismissClosedStage: () => void;
  onManualRefresh: () => void;
  onJumpToHistory: () => void;
}

export const LiveQRAttendanceModal: React.FC<LiveQRAttendanceModalProps> = ({
  isOpen,
  session,
  qrUrl,
  tokenWindowIndex,
  tokenRemainingMs,
  submissionRemainingSec,
  sessionRemainingSec,
  records,
  totalStudents,
  presentCount,
  pendingCount,
  absentCount,
  lastRefreshedAtMs,
  isRefreshing,
  finalizing,
  onMinimize,
  onCloseSession,
  onDismissClosedStage,
  onManualRefresh,
  onJumpToHistory,
}) => {
  const [copiedUrl, setCopiedUrl] = useState(false);

  // Lock body scroll and support Escape to minimize (keeps live QR running)
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onMinimize();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onMinimize]);

  const tokenProgressFraction = Math.min(
    1,
    Math.max(0, tokenRemainingMs / (QR_ROTATION_SECONDS * 1000))
  );
  const tokenSecondsDisplay = Math.max(1, Math.ceil(tokenRemainingMs / 1000));
  const isAccepting = Boolean(
    session && session.status === 'accepting' && sessionRemainingSec > 0
  );
  const effectiveCountdownSec = Math.min(submissionRemainingSec, sessionRemainingSec);

  const handleCopyLink = async () => {
    if (!qrUrl) return;
    try {
      await navigator.clipboard.writeText(qrUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // Clipboard may be restricted in sandboxed iframe
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && session && (
        <motion.div
          key="live-qr-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-[120] flex bg-white dark:bg-[#1e242e]"
          role="dialog"
          aria-modal="true"
          aria-label={`Live QR Attendance for ${session.courseCode} ${session.courseTitle}`}
        >
          <motion.div
            key="live-qr-window"
            initial={{ opacity: 0, scale: 0.99 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.99 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="w-screen h-[100dvh] flex flex-col bg-white dark:bg-[#1e242e] overflow-hidden"
          >
            {/* Full-Screen Window Header */}
            <div className="px-4 sm:px-6 lg:px-8 py-4 border-b border-slate-200/80 dark:border-slate-700/80 bg-slate-50/90 dark:bg-[#181d26] flex flex-wrap items-center justify-between gap-4 shrink-0">
              <div className="flex items-start sm:items-center gap-3 sm:gap-4 min-w-0 flex-1">
                <button
                  type="button"
                  onClick={onMinimize}
                  title="Go back to attendance page while keeping QR live"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#252c38] hover:bg-slate-100 dark:hover:bg-slate-700 text-sm font-bold text-slate-800 dark:text-slate-100 transition-colors cursor-pointer shrink-0"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Back
                </button>

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-bold tracking-wide">
                    <span
                      className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                        isAccepting ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500'
                      }`}
                    />
                    <span
                      className={
                        isAccepting
                          ? 'text-teal-700 dark:text-teal-300'
                          : 'text-rose-700 dark:text-rose-300'
                      }
                    >
                      {isAccepting
                        ? session.isDemo
                          ? 'DEMO ATTENDANCE QR · LIVE WINDOW (10 MIN)'
                          : 'LIVE ATTENDANCE QR · OPEN FOR 10 MINUTES'
                        : 'QR WINDOW CLOSED · ATTENDANCE LOCKED'}
                    </span>
                  </div>

                  <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white leading-tight truncate">
                    {session.courseCode} · {session.courseTitle}
                  </h2>

                  <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-slate-600 dark:text-slate-300">
                    <span className="inline-flex items-center gap-1.5 text-base sm:text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                      <Calendar className="w-4 h-4 sm:w-5 sm:h-5 text-teal-600 dark:text-teal-400 shrink-0" />
                      {session.date}
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-base sm:text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                      <Clock className="w-4 h-4 sm:w-5 sm:h-5 text-teal-600 dark:text-teal-400 shrink-0" />
                      {session.scheduledTimeRange}
                    </span>
                    <span className="text-sm sm:text-base font-medium text-slate-700 dark:text-slate-300">
                      {session.facultyName}
                    </span>
                    <span className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                      Batch {session.batch} · Room {session.room}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {session.status !== 'closed' ? (
                  <button
                    type="button"
                    disabled={finalizing}
                    onClick={onCloseSession}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                    {finalizing ? 'Closing…' : 'Close QR & Mark Absents'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onDismissClosedStage}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs sm:text-sm font-bold cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                    Close Window
                  </button>
                )}
              </div>
            </div>

            {/* Full-Size Side-by-Side Body: QR Code on LEFT & Live Students List on RIGHT */}
            <div className="flex-1 overflow-y-auto lg:overflow-hidden px-4 sm:px-6 lg:px-8 py-4 sm:py-6">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-stretch lg:h-full">
                {/* LEFT COLUMN: Larger Rotating QR Code, Token Bar, Actions & Countdown */}
                <div className="lg:col-span-5 flex flex-col items-center justify-between gap-5 rounded-2xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/70 dark:bg-[#191f28]/80 p-5 sm:p-6">
                  <div className="flex-1 flex flex-col items-center justify-center text-center gap-4 w-full">
                    <div className="relative p-4 sm:p-5 rounded-2xl bg-white border-2 border-slate-200 shadow-sm">
                      {isAccepting && qrUrl ? (
                        <motion.div
                          key={tokenWindowIndex}
                          initial={{ opacity: 0.72, scale: 0.985 }}
                          animate={{ opacity: 1, scale: 1 }}
                          transition={{ duration: 0.18 }}
                        >
                          <QRCodeSVG
                            value={qrUrl}
                            size={316}
                            level="M"
                            includeMargin={false}
                            bgColor="#ffffff"
                            fgColor="#0f172a"
                            className="w-[228px] h-[228px] sm:w-[272px] sm:h-[272px] xl:w-[316px] xl:h-[316px]"
                          />
                        </motion.div>
                      ) : (
                        <div className="w-[228px] h-[228px] sm:w-[272px] sm:h-[272px] xl:w-[316px] xl:h-[316px] flex flex-col items-center justify-center gap-2.5 bg-slate-50 rounded-xl text-slate-500 px-4">
                          <Lock className="w-12 h-12 text-rose-400" />
                          <p className="text-base font-bold text-slate-700">10-Minute QR Window Closed</p>
                          <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">
                            Attendance submission is locked. Remaining eligible students are recorded as Absent.
                          </p>
                        </div>
                      )}
                    </div>

                    {/* Token rotation + URL actions */}
                    {isAccepting && (
                      <div className="w-full max-w-[300px] space-y-2">
                        <div className="flex items-center justify-between text-xs">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-teal-700 dark:text-teal-300">
                            <RefreshCw
                              className="w-3.5 h-3.5 animate-spin"
                              style={{ animationDuration: '5s' }}
                            />
                            Token Rotation
                          </span>
                          <span className="font-mono font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                            {tokenSecondsDisplay}s · #{tokenWindowIndex % 10000}
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full bg-teal-500 rounded-full transition-all duration-200"
                            style={{ width: `${tokenProgressFraction * 100}%` }}
                          />
                        </div>
                        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => void handleCopyLink()}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#252c38] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                          >
                            {copiedUrl ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            {copiedUrl ? 'Copied URL' : 'Copy Scan URL'}
                          </button>
                          <a
                            href={qrUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-teal-200 dark:border-teal-800/70 bg-teal-50/70 dark:bg-teal-950/30 text-xs font-semibold text-teal-700 dark:text-teal-300 hover:bg-teal-100/70 dark:hover:bg-teal-900/40 transition-colors"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            Open Page
                          </a>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Unified 10-Minute Countdown */}
                  <div
                    className={`w-full rounded-xl px-4 py-3 border flex items-center justify-between gap-3 ${
                      sessionRemainingSec > 120
                        ? 'bg-emerald-50/80 dark:bg-emerald-950/25 border-emerald-200/80 dark:border-emerald-800/50'
                        : sessionRemainingSec > 0
                        ? 'bg-amber-50/80 dark:bg-amber-950/25 border-amber-200/80 dark:border-amber-800/50'
                        : 'bg-rose-50/80 dark:bg-rose-950/25 border-rose-200/80 dark:border-rose-800/50'
                    }`}
                  >
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                        Time Remaining
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Auto-closes at 00:00
                      </p>
                    </div>
                    <p className="text-2xl sm:text-3xl font-extrabold tabular-nums text-slate-900 dark:text-white">
                      {formatCountdown(effectiveCountdownSec)}
                    </p>
                  </div>
                </div>

                {/* RIGHT COLUMN: Live Attendance Counters + Full-Height Auto-Refreshing Students List */}
                <div className="lg:col-span-7 flex flex-col gap-3.5 min-h-[320px] lg:min-h-0 lg:h-full overflow-hidden">
                  {/* Counters Row */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 shrink-0">
                    <div className="rounded-xl px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700">
                      <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                        Total
                      </p>
                      <p className="text-xl font-extrabold tabular-nums text-slate-900 dark:text-white">
                        {totalStudents}
                      </p>
                    </div>
                    <div className="rounded-xl px-3.5 py-2.5 bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800/50">
                      <p className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                        Present
                      </p>
                      <p className="text-xl font-extrabold tabular-nums text-emerald-900 dark:text-emerald-100">
                        {presentCount}
                      </p>
                    </div>
                    <div className="rounded-xl px-3.5 py-2.5 bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-800/50">
                      <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                        Awaiting
                      </p>
                      <p className="text-xl font-extrabold tabular-nums text-amber-900 dark:text-amber-100">
                        {pendingCount}
                      </p>
                    </div>
                    <div className="rounded-xl px-3.5 py-2.5 bg-rose-50/80 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-800/50">
                      <p className="text-[11px] font-semibold text-rose-800 dark:text-rose-300">
                        Absent
                      </p>
                      <p className="text-xl font-extrabold tabular-nums text-rose-900 dark:text-rose-100">
                        {absentCount}
                      </p>
                    </div>
                  </div>

                  {/* Live Auto-Refreshing Students List */}
                  <div className="flex-1 min-h-[260px] lg:min-h-0 flex flex-col rounded-2xl border border-slate-200 dark:border-slate-700/80 overflow-hidden bg-white dark:bg-[#222832]">
                    <div className="px-4 py-3 bg-slate-50 dark:bg-[#191f28] border-b border-slate-200/80 dark:border-slate-700/80 flex flex-wrap items-center justify-between gap-2 shrink-0">
                      <div className="flex items-center gap-2">
                        <Users className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                        <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                          Live Students ({presentCount} Present)
                        </h3>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-300">
                          <span
                            className={`w-2 h-2 rounded-full ${
                              isAccepting ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
                            }`}
                          />
                          {isAccepting ? 'Auto-refreshing (2s)' : 'Finalized'}
                        </span>
                        {lastRefreshedAtMs && (
                          <span className="text-slate-500 dark:text-slate-400 tabular-nums hidden sm:inline">
                            {formatMarkedTime(lastRefreshedAtMs)}
                          </span>
                        )}
                        {session.status !== 'closed' && (
                          <button
                            type="button"
                            onClick={onManualRefresh}
                            disabled={isRefreshing}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#252c38] hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer disabled:opacity-60"
                          >
                            <RefreshCw
                              className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`}
                            />
                            Refresh
                          </button>
                        )}
                      </div>
                    </div>

                    {records.length === 0 ? (
                      <div className="flex-1 flex flex-col items-center justify-center px-6 py-10 text-center space-y-1.5">
                        <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                          Waiting for students to scan the QR code…
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm">
                          Students who scan and mark attendance will appear here automatically with their name, enrollment number, and marked time.
                        </p>
                      </div>
                    ) : (
                      <div className="flex-1 overflow-auto">
                        <table className="w-full text-left border-collapse">
                          <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-[#191f28] text-xs sm:text-sm text-slate-500 dark:text-slate-400 border-b border-slate-200/80 dark:border-slate-700/80">
                            <tr>
                              <th className="px-4 py-3 font-bold w-12">#</th>
                              <th className="px-4 py-3 font-bold">Student</th>
                              <th className="px-4 py-3 font-bold">Date &amp; Time</th>
                              <th className="px-4 py-3 font-bold text-right">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {records.map((rec, idx) => (
                              <motion.tr
                                key={rec.id}
                                initial={{ opacity: 0, y: -6 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.22 }}
                                className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                              >
                                <td className="px-4 py-3 text-xs sm:text-sm font-semibold text-slate-400 tabular-nums align-middle">
                                  {idx + 1}
                                </td>
                                <td className="px-4 py-3 align-middle">
                                  <p className="text-[15px] sm:text-base font-semibold text-slate-900 dark:text-white leading-snug">
                                    {rec.studentName}
                                  </p>
                                  <p className="text-xs sm:text-sm font-mono text-slate-500 dark:text-slate-400">
                                    {rec.enrollmentNo}
                                  </p>
                                </td>
                                <td className="px-4 py-3 text-slate-800 dark:text-slate-100 tabular-nums whitespace-nowrap align-middle">
                                  <p className="text-sm sm:text-base font-bold leading-snug">
                                    {formatMarkedTime(rec.serverTimestampMs)}
                                  </p>
                                  <p className="text-xs sm:text-sm font-medium text-slate-500 dark:text-slate-400">
                                    {rec.date || formatMarkedDateShort(rec.serverTimestampMs)}
                                  </p>
                                </td>
                                <td className="px-3.5 py-2.5 text-right whitespace-nowrap align-middle">
                                  <span
                                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold ${
                                      rec.status === 'Present'
                                        ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200'
                                        : 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-200'
                                    }`}
                                  >
                                    {rec.status === 'Present' ? (
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                    ) : (
                                      <XCircle className="w-3.5 h-3.5" />
                                    )}
                                    {rec.status}
                                  </span>
                                </td>
                              </motion.tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="px-4 sm:px-6 lg:px-8 py-3 border-t border-slate-200/80 dark:border-slate-700/80 bg-slate-50/80 dark:bg-[#181d26] flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm shrink-0">
              <p className="text-slate-500 dark:text-slate-400">
                Tip: Going back keeps this QR session active while you inspect past attendance records.
              </p>
              <button
                type="button"
                onClick={onJumpToHistory}
                className="font-bold text-teal-700 dark:text-teal-300 hover:underline cursor-pointer"
              >
                View All Attendance Sessions (Date &amp; Time) →
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};

interface SessionStudentsListModalProps {
  sheet: AttendanceSessionSheet | null;
  nowMs: number;
  onClose: () => void;
}

export const SessionStudentsListModal: React.FC<SessionStudentsListModalProps> = ({
  sheet,
  nowMs,
  onClose,
}) => {
  const [studentSearch, setStudentSearch] = useState('');

  useEffect(() => {
    setStudentSearch('');
  }, [sheet?.sessionId]);

  useEffect(() => {
    if (!sheet) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [sheet, onClose]);

  const filteredRecords = useMemo(() => {
    if (!sheet) return [];
    const q = studentSearch.trim().toLowerCase();
    if (!q) return sheet.records;
    return sheet.records.filter(
      (r) =>
        r.studentName.toLowerCase().includes(q) ||
        r.enrollmentNo.toLowerCase().includes(q) ||
        r.status.toLowerCase().includes(q)
    );
  }, [sheet, studentSearch]);

  const isActuallyLive = Boolean(
    sheet &&
      sheet.status === 'accepting' &&
      (sheet.expiresAtMs ? sheet.expiresAtMs > nowMs : false)
  );

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {sheet && (
        <motion.div
          key="session-students-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-[130] flex items-center justify-center p-2 sm:p-4 md:p-6 bg-slate-950/65 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={`Attendance student list for ${sheet.courseCode} ${sheet.date}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            key="session-students-panel"
            initial={{ opacity: 0, y: 16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.97 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl bg-white dark:bg-[#1e242e] border border-slate-200 dark:border-slate-700/80 shadow-2xl overflow-hidden"
          >
            {/* Header */}
            <div className="px-4 sm:px-6 py-4 border-b border-slate-200/80 dark:border-slate-700/80 bg-slate-50/90 dark:bg-[#181d26] flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white">
                    {sheet.courseCode} · {sheet.courseTitle}
                  </h2>
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-bold ${
                      isActuallyLive
                        ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200'
                        : 'bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <Lock className="w-3 h-3" />
                    {isActuallyLive ? 'Live' : 'Closed'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-slate-600 dark:text-slate-300">
                  <span className="inline-flex items-center gap-1.5 text-base sm:text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                    <Calendar className="w-4 h-4 sm:w-5 sm:h-5 text-teal-600 dark:text-teal-400" />
                    {sheet.date}
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-base sm:text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                    <Clock className="w-4 h-4 sm:w-5 sm:h-5 text-teal-600 dark:text-teal-400" />
                    {sheet.timeRange}
                  </span>
                  <span className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                    Batch {sheet.batch} · Room {sheet.room}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close student list"
                className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#252c38] hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Summary Strip + Controls */}
            <div className="px-4 sm:px-6 py-4 border-b border-slate-100 dark:border-slate-800 space-y-3 shrink-0">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div className="rounded-xl px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700">
                  <p className="font-semibold text-slate-500 dark:text-slate-400">Total Students</p>
                  <p className="text-lg font-extrabold tabular-nums text-slate-900 dark:text-white">
                    {sheet.totalStudents}
                  </p>
                </div>
                <div className="rounded-xl px-3.5 py-2.5 bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-800/50">
                  <p className="font-semibold text-emerald-800 dark:text-emerald-300">Present</p>
                  <p className="text-lg font-extrabold tabular-nums text-emerald-900 dark:text-emerald-100">
                    {sheet.presentCount}
                  </p>
                </div>
                <div className="rounded-xl px-3.5 py-2.5 bg-rose-50/80 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-800/50">
                  <p className="font-semibold text-rose-800 dark:text-rose-300">Absent</p>
                  <p className="text-lg font-extrabold tabular-nums text-rose-900 dark:text-rose-100">
                    {sheet.absentCount}
                  </p>
                </div>
                <div className="rounded-xl px-3.5 py-2.5 bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200/70 dark:border-teal-800/50">
                  <p className="font-semibold text-teal-800 dark:text-teal-300">Attendance Rate</p>
                  <p className="text-lg font-extrabold tabular-nums text-teal-900 dark:text-teal-100">
                    {sheet.rate}%
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="relative flex-1 min-w-[200px] max-w-sm">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={studentSearch}
                    onChange={(e) => setStudentSearch(e.target.value)}
                    placeholder="Filter student name or enrollment…"
                    className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/50 text-xs sm:text-sm text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
                  />
                </div>
                <button
                  type="button"
                  disabled={sheet.records.length === 0}
                  onClick={() =>
                    exportQRAttendanceCSV(
                      sheet.records,
                      `${sheet.courseCode}-${sheet.date}-attendance`
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold hover:opacity-90 disabled:opacity-40 transition-opacity cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export CSV ({sheet.records.length})
                </button>
              </div>
            </div>

            {/* Complete Unclipped Students Table */}
            <div className="flex-1 overflow-auto">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-[#191f28] text-xs text-slate-500 dark:text-slate-400 border-b border-slate-200/80 dark:border-slate-700/80">
                  <tr>
                    <th className="px-4 py-3 font-bold w-12">#</th>
                    <th className="px-4 py-3 font-bold">Student Name</th>
                    <th className="px-4 py-3 font-bold">Enrollment No</th>
                    <th className="px-4 py-3 font-bold">Marked Time</th>
                    <th className="px-4 py-3 font-bold">Method</th>
                    <th className="px-4 py-3 font-bold text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredRecords.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="px-4 py-10 text-center text-sm text-slate-500 dark:text-slate-400"
                      >
                        {sheet.records.length === 0
                          ? 'No students have marked attendance for this session yet.'
                          : 'No students match your search filter.'}
                      </td>
                    </tr>
                  ) : (
                    filteredRecords.map((rec, idx) => (
                      <tr
                        key={rec.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                      >
                        <td className="px-4 py-3 text-xs font-semibold text-slate-400 tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="px-4 py-3 text-[15px] font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                          {rec.studentName}
                        </td>
                        <td className="px-4 py-3 text-xs sm:text-sm font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {rec.enrollmentNo}
                        </td>
                        <td className="px-4 py-3 text-sm sm:text-base font-bold text-slate-800 dark:text-slate-100 tabular-nums whitespace-nowrap">
                          {formatMarkedTime(rec.serverTimestampMs)}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {rec.markedMethod === 'QR_SCAN' ? 'QR Scan' : 'Auto Absent'}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold ${
                              rec.status === 'Present'
                                ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200'
                                : 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-200'
                            }`}
                          >
                            {rec.status === 'Present' ? (
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            ) : (
                              <XCircle className="w-3.5 h-3.5" />
                            )}
                            {rec.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};

import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { doc, getDoc } from 'firebase/firestore';
import {
  ShieldCheck,
  Clock,
  CheckCircle2,
  XCircle,
  Lock,
  UserCheck,
  BookOpen,
  MapPin,
  ArrowLeft,
  Loader2,
  QrCode,
  Calendar,
  Hash,
  Send,
} from 'lucide-react';
import { db } from '../../../lib/firebase';
import { useERP } from '../../../context/ERPContext';
import { QRAttendanceRecord, QRAttendanceSession } from '../../../types';
import {
  fetchQRSessionStatusAPI,
  formatCountdown,
  QRApiError,
  QRSessionStatusResponse,
  syncServerTimeOffset,
  verifyStudentQRAttendanceAPI,
  verifyStudentQRFirestoreSessionAPI,
} from '../../../services/qrAttendanceService';
import { safeStorageGet, safeStorageRemove, safeStorageSet } from '../../../utils/authHelpers';
import { getMergedAttendanceForStudent } from '../../../utils/studentStats';
import { CompactMonthlyBlockChart } from './CompactMonthlyBlockChart';

const PENDING_QR_STORAGE_KEY = 'omnicampus_pending_qr_attendance';
const DEVICE_ID_STORAGE_KEY = 'omnicampus_qr_device_id';
const RECEIPT_STORAGE_PREFIX = 'omnicampus_qr_receipt_';
const LAST_QR_PRESENT_REDIRECT_KEY = 'omnicampus_last_qr_present_redirect';

function getOrCreateDeviceId(): string {
  if (typeof window === 'undefined') return '';
  const existing = safeStorageGet(DEVICE_ID_STORAGE_KEY, 'local');
  if (existing && existing.length >= 8) return existing;
  try {
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    const created = `dev-${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
    safeStorageSet(DEVICE_ID_STORAGE_KEY, created, 'local');
    return created;
  } catch {
    return '';
  }
}

function loadSavedReceipt(sessionId: string): QRAttendanceRecord | null {
  if (typeof window === 'undefined' || !sessionId) return null;
  const raw = safeStorageGet(`${RECEIPT_STORAGE_PREFIX}${sessionId}`, 'local');
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as QRAttendanceRecord;
    return parsed && parsed.sessionId === sessionId ? parsed : null;
  } catch {
    return null;
  }
}

interface QRStudentVerificationPageProps {
  sessionId: string;
  token: string;
  onExitToDashboard: () => void;
}

export const QRStudentVerificationPage: React.FC<QRStudentVerificationPageProps> = ({
  sessionId,
  token,
  onExitToDashboard,
}) => {
  const {
    role,
    currentUser,
    firebaseUser,
    students,
    studentAttendanceRecords,
    qrAttendanceSessions,
    qrAttendanceRecords,
    commitImmutableQRAttendanceRecord,
    appendQRAuditLog,
    addNotification,
  } = useERP();

  const deviceId = useMemo(() => getOrCreateDeviceId(), []);

  const [sessionStatus, setSessionStatus] = useState<QRSessionStatusResponse | null>(null);
  const [directFirestoreSession, setDirectFirestoreSession] = useState<QRAttendanceSession | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [manualEnrollment, setManualEnrollment] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [submittedRecord, setSubmittedRecord] = useState<QRAttendanceRecord | null>(() =>
    loadSavedReceipt(sessionId)
  );
  const [verifyError, setVerifyError] = useState<{ code?: string; message: string } | null>(null);

  // Resolve authenticated ERP user's student directory record
  const matchedStudentProfile = useMemo(() => {
    const emailLower = (currentUser.email || firebaseUser?.email || '').trim().toLowerCase();
    const idNum = (currentUser.idNumber || '').trim().toLowerCase();
    const uid = (firebaseUser?.uid || currentUser.uid || '').trim();
    return (
      students.find(
        (s) =>
          (uid && s.id === uid) ||
          (emailLower && s.email?.trim().toLowerCase() === emailLower) ||
          (idNum && s.enrollmentNo?.trim().toLowerCase() === idNum)
      ) || null
    );
  }, [students, currentUser, firebaseUser]);

  const profileEnrollmentNo = (
    matchedStudentProfile?.enrollmentNo ||
    currentUser.idNumber ||
    ''
  ).trim();
  const needsEnrollmentInput = profileEnrollmentNo.length < 2;

  const resolvedStudentId =
    matchedStudentProfile?.id || firebaseUser?.uid || currentUser.uid || '';
  const resolvedEnrollmentNo = (profileEnrollmentNo || manualEnrollment).trim();
  const resolvedStudentName = (
    matchedStudentProfile?.name ||
    currentUser.name ||
    firebaseUser?.displayName ||
    currentUser.email?.split('@')[0] ||
    ''
  ).trim();
  const resolvedStudentEmail = (
    matchedStudentProfile?.email ||
    currentUser.email ||
    firebaseUser?.email ||
    ''
  )
    .trim()
    .toLowerCase();
  const resolvedDepartment =
    matchedStudentProfile?.department ||
    currentUser.department ||
    sessionStatus?.session.department ||
    directFirestoreSession?.department ||
    'General';

  // Firestore session metadata from either context live stream or direct read
  const contextFirestoreSession = useMemo(
    () => qrAttendanceSessions.find((s) => s.id === sessionId) || null,
    [qrAttendanceSessions, sessionId]
  );
  const resolvedFirestoreSession = directFirestoreSession || contextFirestoreSession;

  // Check if logged-in student already has a permanent record for this session in Firestore
  const existingPermanentRecord = useMemo(() => {
    const emailLower = resolvedStudentEmail.toLowerCase();
    return (
      qrAttendanceRecords.find(
        (r) =>
          r.sessionId === sessionId &&
          ((resolvedStudentId && r.studentId === resolvedStudentId) ||
            (firebaseUser?.uid && r.studentUid === firebaseUser.uid) ||
            (emailLower && r.studentEmail?.toLowerCase() === emailLower) ||
            (resolvedEnrollmentNo &&
              r.enrollmentNo?.toLowerCase() === resolvedEnrollmentNo.toLowerCase()))
      ) || null
    );
  }, [
    qrAttendanceRecords,
    sessionId,
    resolvedStudentId,
    firebaseUser,
    resolvedStudentEmail,
    resolvedEnrollmentNo,
  ]);

  // Dual-source session loader: checks both server RAM and Cloud Firestore so cross-container scans
  // (e.g., Faculty on ais-dev-* -> Student on ais-pre-* / custom OmniCampus domain) ALWAYS work.
  useEffect(() => {
    let active = true;
    const loadSession = async () => {
      setLoadingStatus(true);
      setStatusError(null);

      const [timeRes, apiStatusRes, fsDocRes] = await Promise.allSettled([
        syncServerTimeOffset(),
        fetchQRSessionStatusAPI(sessionId),
        getDoc(doc(db, 'attendance', `qrsess__${sessionId}`)),
      ]);

      if (!active) return;

      if (timeRes.status === 'fulfilled') {
        setServerOffsetMs(timeRes.value.serverOffsetMs);
        setNowMs(Date.now() + timeRes.value.serverOffsetMs);
      }

      let foundServerStatus: QRSessionStatusResponse | null = null;
      if (apiStatusRes.status === 'fulfilled') {
        foundServerStatus = apiStatusRes.value;
        setSessionStatus(foundServerStatus);
      }

      let foundFsSession: QRAttendanceSession | null = null;
      if (fsDocRes.status === 'fulfilled' && fsDocRes.value.exists()) {
        const raw = fsDocRes.value.data() as Record<string, unknown>;
        foundFsSession = {
          ...(raw as unknown as QRAttendanceSession),
          id: typeof raw.id === 'string' && raw.id.trim() ? raw.id : sessionId,
        };
        setDirectFirestoreSession(foundFsSession);
      }

      if (!foundServerStatus && !foundFsSession && !contextFirestoreSession) {
        const apiReason =
          apiStatusRes.status === 'rejected'
            ? ((apiStatusRes.reason as QRApiError)?.message || '')
            : '';
        setStatusError(
          apiReason ||
            'This QR attendance session has expired or could not be found. Please ask your faculty to show the active QR code.'
        );
      }

      setLoadingStatus(false);
    };

    void loadSession();
    return () => {
      active = false;
    };
  }, [sessionId, contextFirestoreSession]);

  // Smooth server-synchronized clock tick
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now() + serverOffsetMs);
    }, 500);
    return () => window.clearInterval(timer);
  }, [serverOffsetMs]);

  const activeMeta = sessionStatus?.session || resolvedFirestoreSession;
  const submissionDeadlineMs = activeMeta?.submissionDeadlineMs || 0;
  const submissionRemainingSec = submissionDeadlineMs
    ? Math.max(0, Math.ceil((submissionDeadlineMs - nowMs) / 1000))
    : sessionStatus?.submissionRemainingSec ?? 0;

  const submissionProgressPct = Math.min(100, Math.max(0, (submissionRemainingSec / 600) * 100));
  const isDeadlineExpired =
    !loadingStatus &&
    Boolean(activeMeta) &&
    (submissionRemainingSec <= 0 ||
      sessionStatus?.status === 'submission_closed' ||
      sessionStatus?.status === 'closed' ||
      resolvedFirestoreSession?.status === 'closed');

  const finalRecord = submittedRecord || existingPermanentRecord;

  // Clear pending QR redirect once receipt is confirmed so page refresh returns normally
  useEffect(() => {
    if (finalRecord) {
      safeStorageRemove(PENDING_QR_STORAGE_KEY, 'session');
    }
  }, [finalRecord]);

  const canSubmit =
    !submitting &&
    Boolean(activeMeta) &&
    !isDeadlineExpired &&
    Boolean(token) &&
    Boolean(firebaseUser) &&
    resolvedStudentName.length >= 2 &&
    resolvedEnrollmentNo.length >= 2;

  const handleConfirmAttendance = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (submitting || !firebaseUser) return;

    if (resolvedStudentName.length < 2 || resolvedEnrollmentNo.length < 2) {
      setVerifyError({
        code: 'MISSING_STUDENT_DETAILS',
        message: 'Please enter your Enrollment / Roll Number to mark attendance.',
      });
      return;
    }

    setSubmitting(true);
    setVerifyError(null);

    try {
      // Check Firestore immutability directly before verifying so duplicate scans are caught across containers
      if (resolvedStudentId) {
        try {
          const existingSnap = await getDoc(
            doc(db, 'student_attendance', `qrrec__${sessionId}__${resolvedStudentId}`)
          );
          if (existingSnap.exists()) {
            const existingData = existingSnap.data() as QRAttendanceRecord;
            setSubmittedRecord({
              ...existingData,
              id: existingData.id || `${sessionId}__${resolvedStudentId}`,
            });
            safeStorageRemove(PENDING_QR_STORAGE_KEY, 'session');
            return;
          }
        } catch {
          // Continue to server verification if direct read check is transiently unavailable
        }
      }

      let response;
      try {
        response = await verifyStudentQRAttendanceAPI({
          sessionId,
          token,
          studentId: resolvedStudentId || undefined,
          enrollmentNo: resolvedEnrollmentNo,
          studentName: resolvedStudentName,
          studentEmail: resolvedStudentEmail || undefined,
          department: resolvedDepartment,
          deviceId: deviceId || undefined,
        });
      } catch (primaryErr) {
        const apiErr = primaryErr as QRApiError;
        // Cross-container fallback: Faculty generated QR on ais-dev-* and Student scanned on ais-pre-* / custom domain
        if (
          (apiErr?.code === 'SESSION_NOT_FOUND' || apiErr?.status === 404) &&
          resolvedFirestoreSession
        ) {
          response = await verifyStudentQRFirestoreSessionAPI({
            sessionId,
            token,
            session: resolvedFirestoreSession,
            studentId: resolvedStudentId || undefined,
            enrollmentNo: resolvedEnrollmentNo,
            studentName: resolvedStudentName,
            studentEmail: resolvedStudentEmail || undefined,
            department: resolvedDepartment,
            deviceId: deviceId || undefined,
          });
        } else {
          throw primaryErr;
        }
      }

      const permanentRecord: QRAttendanceRecord = {
        id: response.recordId,
        sessionId: response.sessionId,
        timetableSlotId: response.timetableSlotId,
        studentId: response.student.studentId,
        studentUid: response.studentUid || firebaseUser.uid,
        enrollmentNo: response.student.enrollmentNo,
        studentName: response.student.studentName,
        studentEmail: response.student.email || resolvedStudentEmail || '',
        facultyId: response.facultyId,
        facultyUid: response.facultyUid,
        facultyName: response.facultyName,
        department: response.department,
        courseCode: response.courseCode,
        courseTitle: response.courseTitle,
        lectureLabel: response.lectureLabel,
        program: response.program,
        semester: response.semester,
        batch: response.batch,
        room: response.room,
        date: response.date,
        timeSlot: response.timeSlot,
        status: 'Present',
        markedMethod: 'QR_SCAN',
        serverTimestampMs: response.serverTimestampMs,
        markedAtIso: response.markedAtIso,
        tokenWindowIndex: response.tokenWindowIndex,
        verificationSignature: response.verificationSignature,
        immutable: true,
      };

      // Persist permanent immutable Present record directly to Cloud Firestore so the generating
      // faculty's live attendance table receives it immediately in real time.
      await commitImmutableQRAttendanceRecord(permanentRecord);

      // Save local receipt, redirect Present-tick marker & clear pending scan redirect
      safeStorageSet(
        `${RECEIPT_STORAGE_PREFIX}${sessionId}`,
        JSON.stringify(permanentRecord),
        'local'
      );
      if (permanentRecord.status === 'Present') {
        safeStorageSet(
          LAST_QR_PRESENT_REDIRECT_KEY,
          JSON.stringify({
            id: permanentRecord.id,
            courseCode: permanentRecord.courseCode,
            courseTitle: permanentRecord.courseTitle,
            facultyName: permanentRecord.facultyName,
            date: permanentRecord.date,
            timeSlot: permanentRecord.timeSlot,
            status: permanentRecord.status,
            serverTimestampMs: permanentRecord.serverTimestampMs,
          }),
          'session'
        );
      }
      safeStorageRemove(PENDING_QR_STORAGE_KEY, 'session');

      // Append audit trail & deliver live attendance notification to the faculty who generated the QR
      const markedClock = new Date(response.serverTimestampMs).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      });
      await Promise.allSettled([
        appendQRAuditLog({
          sessionId: response.sessionId,
          action: 'STUDENT_MARKED_PRESENT',
          targetStudentId: permanentRecord.studentId,
          targetEnrollmentNo: permanentRecord.enrollmentNo,
          courseCode: permanentRecord.courseCode,
          courseTitle: permanentRecord.courseTitle,
          department: permanentRecord.department,
          date: permanentRecord.date,
          details: `${permanentRecord.studentName} (${permanentRecord.enrollmentNo}) logged in and verified QR token #${response.tokenWindowIndex} -> PRESENT.`,
          serverTimestampMs: response.serverTimestampMs,
        }),
        addNotification({
          id: `qr-present__${permanentRecord.id}`,
          recipientRole: 'Faculty',
          recipientId: permanentRecord.facultyUid || permanentRecord.facultyId || undefined,
          title: `Attendance Marked: ${permanentRecord.studentName}`,
          desc: `${permanentRecord.studentName} (${permanentRecord.enrollmentNo}) marked PRESENT for ${permanentRecord.courseCode} · ${permanentRecord.courseTitle} on ${permanentRecord.date} at ${markedClock}.`,
          time: markedClock,
          timestamp: response.serverTimestampMs,
          read: false,
          type: 'attendance',
          metadata: {
            courseCode: permanentRecord.courseCode,
            courseTitle: permanentRecord.courseTitle,
            date: permanentRecord.date,
            status: 'Present',
            markedBy: 'Student',
            studentName: permanentRecord.studentName,
          },
        }),
      ]);

      setSubmittedRecord(permanentRecord);
    } catch (err) {
      const apiErr = err as QRApiError;
      const code = apiErr?.code || 'VERIFICATION_FAILED';
      const message = apiErr?.message || 'Attendance verification failed. Please scan the live QR again.';
      setVerifyError({ code, message });

      const auditAction =
        code === 'DUPLICATE_SCAN'
          ? 'DUPLICATE_SCAN_BLOCKED'
          : code === 'DEADLINE_EXPIRED'
          ? 'DEADLINE_EXPIRED_BLOCKED'
          : code === 'TOKEN_EXPIRED' ||
            code === 'INVALID_TOKEN' ||
            code === 'TOKEN_REPLAY_OR_FORGED' ||
            code === 'INVALID_SIGNATURE'
          ? 'INVALID_OR_EXPIRED_TOKEN_BLOCKED'
          : 'UNAUTHORIZED_ATTEMPT_BLOCKED';

      try {
        await appendQRAuditLog({
          sessionId,
          action: auditAction,
          targetStudentId: resolvedStudentId || undefined,
          targetEnrollmentNo: resolvedEnrollmentNo || undefined,
          courseCode: activeMeta?.courseCode || 'UNKNOWN',
          courseTitle: activeMeta?.courseTitle || 'QR Attendance Verification',
          department: activeMeta?.department || resolvedDepartment,
          date: activeMeta?.date || new Date().toISOString().split('T')[0],
          details: `Blocked (${code}): ${message}`,
          serverTimestampMs: apiErr?.serverNowMs || Date.now(),
        });
      } catch {
        // Non-blocking audit notice
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[100dvh] w-full bg-slate-50 dark:bg-[#111419] text-slate-900 dark:text-slate-100 flex flex-col items-center justify-center p-4 sm:p-6">
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#191d24] border border-slate-200/80 dark:border-slate-800 shadow-xl overflow-hidden"
      >
        {/* Top Bar */}
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3 bg-slate-50/70 dark:bg-[#1e232c]/60">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-teal-50 dark:bg-teal-950/50 border border-teal-200/70 dark:border-teal-800/60 flex items-center justify-center text-teal-700 dark:text-teal-300 shrink-0">
              <QrCode className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-teal-700 dark:text-teal-300">
                OmniCampus Attendance
              </p>
              <h1 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                Mark Lecture Attendance
              </h1>
            </div>
          </div>

          <button
            type="button"
            onClick={onExitToDashboard}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            ERP Home
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          {loadingStatus ? (
            <div className="py-12 flex flex-col items-center justify-center gap-3 text-center">
              <Loader2 className="w-8 h-8 text-teal-600 animate-spin" />
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                Synchronizing OmniCampus lecture session…
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Session {sessionId}</p>
            </div>
          ) : finalRecord ? (
            /* Permanent Immutable Confirmation Receipt */
            <div className="space-y-4">
              <div
                className={`rounded-2xl p-5 border text-center space-y-2.5 ${
                  finalRecord.status === 'Present'
                    ? 'bg-emerald-50/90 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60'
                    : 'bg-rose-50/90 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/60'
                }`}
              >
                <div
                  className={`mx-auto w-12 h-12 rounded-2xl flex items-center justify-center ${
                    finalRecord.status === 'Present'
                      ? 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300'
                      : 'bg-rose-100 dark:bg-rose-900/60 text-rose-700 dark:text-rose-300'
                  }`}
                >
                  {finalRecord.status === 'Present' ? (
                    <CheckCircle2 className="w-7 h-7" />
                  ) : (
                    <XCircle className="w-7 h-7" />
                  )}
                </div>

                <div>
                  <h2
                    className={`text-lg font-bold ${
                      finalRecord.status === 'Present'
                        ? 'text-emerald-950 dark:text-emerald-100'
                        : 'text-rose-950 dark:text-rose-100'
                    }`}
                  >
                    {finalRecord.status === 'Present'
                      ? 'Attendance Marked: PRESENT'
                      : 'Attendance Recorded: ABSENT'}
                  </h2>
                  <p
                    className={`text-xs mt-1 ${
                      finalRecord.status === 'Present'
                        ? 'text-emerald-800 dark:text-emerald-200/90'
                        : 'text-rose-800 dark:text-rose-200/90'
                    }`}
                  >
                    {finalRecord.status === 'Present'
                      ? `Verified and delivered live to ${finalRecord.facultyName}.`
                      : 'The 10-minute lecture attendance window closed before verification was completed.'}
                  </p>
                </div>
              </div>

              {/* Immutable Receipt Breakdown */}
              <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 p-4 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200/70 dark:border-slate-800">
                  <span className="font-semibold text-slate-500 dark:text-slate-400">Subject</span>
                  <span className="font-bold text-slate-900 dark:text-white text-right">
                    {finalRecord.courseCode} · {finalRecord.courseTitle}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Student</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-100">
                    {finalRecord.studentName} ({finalRecord.enrollmentNo})
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Sent to Faculty</span>
                  <span className="font-semibold text-teal-700 dark:text-teal-300 inline-flex items-center gap-1">
                    <Send className="w-3 h-3" />
                    {finalRecord.facultyName}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Lecture Time</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-100 tabular-nums">
                    {finalRecord.date} · {finalRecord.timeSlot}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500 dark:text-slate-400">Server Timestamp</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-100 tabular-nums">
                    {new Date(finalRecord.serverTimestampMs).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                  <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                    <Lock className="w-3.5 h-3.5 text-teal-600" />
                    Record Lock
                  </span>
                  <span className="font-mono text-[11px] font-semibold text-teal-700 dark:text-teal-300">
                    IMMUTABLE · #{finalRecord.verificationSignature.slice(0, 12).toUpperCase()}
                  </span>
                </div>
              </div>

              {/* Compact Responsive Monthly Attendance Block Chart right at first sight */}
              <CompactMonthlyBlockChart
                compact
                initialDate={finalRecord.date}
                records={getMergedAttendanceForStudent(
                  {
                    id: matchedStudentProfile?.id || firebaseUser?.uid || currentUser.uid,
                    enrollmentNo: matchedStudentProfile?.enrollmentNo || currentUser.idNumber,
                    email: currentUser.email || firebaseUser?.email || '',
                    name: matchedStudentProfile?.name || currentUser.name,
                  },
                  studentAttendanceRecords,
                  qrAttendanceRecords.some((r) => r.id === finalRecord.id)
                    ? qrAttendanceRecords
                    : [finalRecord, ...qrAttendanceRecords]
                )}
              />

              <button
                type="button"
                onClick={() => {
                  if (finalRecord.status === 'Present') {
                    safeStorageSet(
                      LAST_QR_PRESENT_REDIRECT_KEY,
                      JSON.stringify({
                        id: finalRecord.id,
                        courseCode: finalRecord.courseCode,
                        courseTitle: finalRecord.courseTitle,
                        facultyName: finalRecord.facultyName,
                        date: finalRecord.date,
                        timeSlot: finalRecord.timeSlot,
                        status: finalRecord.status,
                        serverTimestampMs: finalRecord.serverTimestampMs,
                      }),
                      'session'
                    );
                  }
                  onExitToDashboard();
                }}
                className="w-full py-3 px-4 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-semibold text-sm shadow-sm transition-colors cursor-pointer"
              >
                Open My Attendance Dashboard
              </button>
            </div>
          ) : (
            /* Authenticated Student Mark Present Form */
            <form onSubmit={(e) => void handleConfirmAttendance(e)} className="space-y-5">
              {/* Lecture Metadata Card */}
              {activeMeta ? (
                <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-teal-700 dark:text-teal-300">
                        {activeMeta.courseCode} · {activeMeta.department}
                      </p>
                      <h2 className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
                        {activeMeta.courseTitle}
                      </h2>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold shrink-0 ${
                        isDeadlineExpired
                          ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-200'
                          : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200'
                      }`}
                    >
                      {isDeadlineExpired ? 'Window Closed' : 'Accepting Scans'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-slate-200/70 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
                    <div className="flex items-center gap-1.5">
                      <BookOpen className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">{activeMeta.facultyName}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">
                        Room {activeMeta.room} · {activeMeta.batch}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="tabular-nums">{activeMeta.date}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="tabular-nums truncate">{activeMeta.scheduledTimeRange}</span>
                    </div>
                  </div>
                </div>
              ) : null}

              {/* Submission Countdown Timer */}
              {activeMeta && (
                <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-4 space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-teal-600" />
                      10-Minute Attendance Window
                    </span>
                    <span
                      className={`font-bold text-sm tabular-nums ${
                        submissionRemainingSec <= 60
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-teal-700 dark:text-teal-300'
                      }`}
                    >
                      {isDeadlineExpired ? '00:00' : formatCountdown(submissionRemainingSec)}
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        submissionRemainingSec <= 60 ? 'bg-rose-500' : 'bg-teal-500'
                      }`}
                      style={{ width: `${isDeadlineExpired ? 0 : submissionProgressPct}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Verified Signed-in Student Profile */}
              <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-4 space-y-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-teal-50 dark:bg-teal-950/50 border border-teal-200/70 dark:border-teal-800/50 flex items-center justify-center text-teal-700 dark:text-teal-300 shrink-0">
                    <UserCheck className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Signed-In OmniCampus {role}
                    </p>
                    <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {resolvedStudentName}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 truncate">
                      {profileEnrollmentNo ? `${profileEnrollmentNo} · ` : ''}
                      {resolvedStudentEmail}
                    </p>
                  </div>
                </div>

                {needsEnrollmentInput && (
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                    <label
                      htmlFor="qr-student-enrollment"
                      className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1"
                    >
                      Confirm Enrollment / Roll Number *
                    </label>
                    <div className="relative">
                      <Hash className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="qr-student-enrollment"
                        type="text"
                        required
                        value={manualEnrollment}
                        onChange={(e) => setManualEnrollment(e.target.value)}
                        placeholder="e.g., OMNI-2026-N0XO"
                        className="w-full pl-9 pr-3 py-2.5 text-sm rounded-xl bg-white dark:bg-[#191d24] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-teal-500/40 focus:border-teal-500 uppercase"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Error Banner */}
              {(statusError || verifyError) && (
                <div className="rounded-xl p-4 bg-rose-50/90 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-800/70 flex items-start gap-3">
                  <XCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                  <div className="space-y-1 text-xs">
                    <p className="font-bold text-rose-950 dark:text-rose-100">
                      {verifyError?.code === 'TOKEN_EXPIRED'
                        ? 'QR Code Expired'
                        : verifyError?.code === 'DUPLICATE_SCAN'
                        ? 'Already Marked Present'
                        : verifyError?.code === 'DEADLINE_EXPIRED'
                        ? '10-Minute Attendance Window Closed'
                        : verifyError?.code === 'MISSING_STUDENT_DETAILS'
                        ? 'Enrollment Number Required'
                        : 'Attendance Verification Notice'}
                    </p>
                    <p className="text-rose-800 dark:text-rose-200/90 leading-relaxed">
                      {verifyError?.message || statusError}
                    </p>
                  </div>
                </div>
              )}

              {/* Primary Submission Action */}
              <div className="space-y-2.5">
                <button
                  type="submit"
                  disabled={!canSubmit}
                  className="w-full py-3.5 px-4 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:bg-slate-300 dark:disabled:bg-slate-800 disabled:text-slate-500 text-white font-bold text-sm shadow-sm transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Recording Present Attendance…
                    </>
                  ) : isDeadlineExpired ? (
                    <>
                      <Lock className="w-4 h-4" />
                      Attendance Window Closed
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-4 h-4" />
                      Mark My Attendance PRESENT
                    </>
                  )}
                </button>

                <p className="text-[11px] text-center text-slate-500 dark:text-slate-400 flex items-center justify-center gap-1.5">
                  <Lock className="w-3 h-3" />
                  Sent immediately to {activeMeta?.facultyName || 'your faculty'} · Permanent once submitted
                </p>
              </div>
            </form>
          )}
        </div>
      </motion.div>
    </div>
  );
};

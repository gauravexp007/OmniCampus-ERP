import React, { useRef, useState, useCallback, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { QRCodeCanvas } from 'qrcode.react';
import {
  QrCode,
  RefreshCw,
  Copy,
  Check,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Link2,
  AlertCircle,
  CheckCircle2,
  X,
  Unlink,
  Pencil,
  Mail,
  Send,
  Loader2,
  UserPlus,
  Database,
  Users,
  Trash2,
} from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { AdmissionCandidate, AdmissionFormConfig } from '../../types';
import {
  extractFormIdFromInput,
  getGoogleFormsAccessToken,
  signInGoogleForms,
} from '../../services/googleFormsService';
import { formatRealTimestamp } from '../../utils/timeHelpers';
import {
  isApprovingCandidateEmailValid,
  selectNewUnapprovedAdmissions,
} from '../../utils/admissionHelpers';

const REGISTRATION_FIELDS = [
  'Name',
  'Email',
  'Phone Number',
  'Address',
  'City',
  'Course Preferred',
];

interface AdmissionQRFormPanelProps {
  compact?: boolean;
  onOpenAdmissions?: () => void;
  onFetchedStudents?: (students: AdmissionCandidate[]) => void;
}

function buildFormConfigFromInput(
  rawInput: string,
  adminEmail: string
): AdmissionFormConfig | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  const extractedId = extractFormIdFromInput(trimmed);
  const publicFormMatch = trimmed.match(/\/forms\/d\/e\/([a-zA-Z0-9_-]{10,})/);
  const now = new Date().toISOString();

  if (extractedId) {
    return {
      id: 'student_registration_form',
      formId: extractedId,
      title: 'Student Admission Registration Form',
      responderUri: `https://docs.google.com/forms/d/${extractedId}/viewform`,
      editUri: `https://docs.google.com/forms/d/${extractedId}/edit`,
      createdAt: now,
      updatedAt: now,
      createdByEmail: adminEmail || undefined,
      totalSyncedResponses: 0,
      fieldQuestionIds: {},
    };
  }

  if (publicFormMatch && publicFormMatch[1]) {
    const publicId = publicFormMatch[1];
    const cleanResponder = trimmed.startsWith('http')
      ? trimmed
      : `https://docs.google.com/forms/d/e/${publicId}/viewform`;
    return {
      id: 'student_registration_form',
      formId: publicId,
      title: 'Student Admission Registration Form',
      responderUri: cleanResponder,
      editUri: cleanResponder,
      createdAt: now,
      updatedAt: now,
      createdByEmail: adminEmail || undefined,
      totalSyncedResponses: 0,
      fieldQuestionIds: {},
    };
  }

  // Allow valid Google Forms short links (forms.gle/...)
  if (/^https:\/\/(forms\.gle|docs\.google\.com\/forms)\//i.test(trimmed)) {
    const fallbackId = trimmed.replace(/[^a-zA-Z0-9_-]/g, '').slice(-32) || `form-${Date.now()}`;
    return {
      id: 'student_registration_form',
      formId: fallbackId,
      title: 'Student Admission Registration Form',
      responderUri: trimmed,
      editUri: trimmed,
      createdAt: now,
      updatedAt: now,
      createdByEmail: adminEmail || undefined,
      totalSyncedResponses: 0,
      fieldQuestionIds: {},
    };
  }

  return null;
}

export const AdmissionQRFormPanel: React.FC<AdmissionQRFormPanelProps> = ({
  compact = false,
  onOpenAdmissions,
  onFetchedStudents,
}) => {
  const {
    role,
    currentUser,
    admissions,
    students,
    admissionFormConfig,
    saveAdmissionFormConfig,
    clearAdmissionFormConfig,
    fetchGoogleFormRegisteredStudents,
    onboardAndEmailRegisteredStudent,
    deleteAdmission,
    deleteStudent,
  } = useERP();

  const [isFetchingStudents, setIsFetchingStudents] = useState(false);
  const [fetchedPreview, setFetchedPreview] = useState<AdmissionCandidate[] | null>(null);
  const [newlyImportedIdSet, setNewlyImportedIdSet] = useState<Set<string>>(new Set());
  const [lastFetchedMeta, setLastFetchedMeta] = useState<{
    adminEmail: string;
    syncedAt: string;
    count: number;
  } | null>(null);
  const [copied, setCopied] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Confirmation dialog for unlinking Google Form
  const [confirmUnlink, setConfirmUnlink] = useState(false);
  const [pendingDeleteCandidate, setPendingDeleteCandidate] = useState<AdmissionCandidate | null>(
    null
  );
  const [pendingDeleteStudent, setPendingDeleteStudent] = useState<{
    id: string;
    name: string;
    email: string;
    admissionId?: string;
  } | null>(null);

  // Explicit confirmation modal for provisioning student profile + sending setup credentials
  const [pendingConfirmCandidates, setPendingConfirmCandidates] = useState<
    AdmissionCandidate[] | null
  >(null);
  const [isSendingEmails, setIsSendingEmails] = useState(false);
  const [emailSendProgress, setEmailSendProgress] = useState<{
    current: number;
    total: number;
    currentName: string;
  } | null>(null);

  // Link / update Google Form URL input toggle
  const [showLinkForm, setShowLinkForm] = useState(false);
  const [existingFormInput, setExistingFormInput] = useState('');
  const [isLinking, setIsLinking] = useState(false);

  const [showOlderUnapproved, setShowOlderUnapproved] = useState(false);

  const qrContainerRef = useRef<HTMLDivElement>(null);
  const pendingSectionRef = useRef<HTMLDivElement>(null);
  const fetchInProgressRef = useRef(false);

  const registeredAdminEmail = (currentUser?.email || '').trim().toLowerCase();

  const formatErrorMessage = (err: unknown, fallback: string): string => {
    if (err instanceof Error) {
      try {
        const parsed = JSON.parse(err.message);
        if (parsed && typeof parsed.error === 'string' && parsed.error.trim()) {
          return parsed.error;
        }
      } catch {
        // Not JSON wrapped
      }
      return err.message || fallback;
    }
    return fallback;
  };

  const googleFormAdmissions = React.useMemo(
    () =>
      admissions.filter(
        (c) =>
          c.source === 'Google Form' ||
          Boolean(c.googleFormResponseId) ||
          String(c.id || '').startsWith('gform-')
      ),
    [admissions]
  );

  // All unapproved Google Form admissions regardless of age (used to surface older >7d count cleanly)
  const allUnapprovedDbCandidates = React.useMemo(
    () =>
      googleFormAdmissions.filter((cand) => {
        const alreadySent = cand.registrationEmailStatus === 'Sent';
        const alreadyEnrolledAndProvisioned =
          cand.stage === 'Enrolled' && Boolean(cand.studentAccountProvisioned);
        return !alreadySent && !alreadyEnrolledAndProvisioned;
      }),
    [googleFormAdmissions]
  );

  const pendingDbCandidates = React.useMemo(
    () => selectNewUnapprovedAdmissions(googleFormAdmissions),
    [googleFormAdmissions]
  );

  const olderUnapprovedCount = Math.max(
    0,
    allUnapprovedDbCandidates.length - pendingDbCandidates.length
  );

  const pendingEmailCandidates = React.useMemo(
    () =>
      (showOlderUnapproved ? allUnapprovedDbCandidates : pendingDbCandidates).filter((c) =>
        isApprovingCandidateEmailValid(c.email)
      ),
    [allUnapprovedDbCandidates, pendingDbCandidates, showOlderUnapproved]
  );

  // Merge live DB unapproved entries with freshly fetched preview entries so newly submitted
  // students ALWAYS stay visible inside the Registration window (never wiped by snapshot lag)
  const visiblePendingStudents = React.useMemo(() => {
    const baseList = showOlderUnapproved ? allUnapprovedDbCandidates : pendingDbCandidates;
    const byId = new Map<string, AdmissionCandidate>();
    for (const cand of baseList) {
      byId.set(cand.id, cand);
    }
    if (fetchedPreview) {
      for (const cand of fetchedPreview) {
        const alreadySent = cand.registrationEmailStatus === 'Sent';
        const alreadyEnrolled =
          cand.stage === 'Enrolled' && Boolean(cand.studentAccountProvisioned);
        if (!alreadySent && !alreadyEnrolled && !byId.has(cand.id)) {
          byId.set(cand.id, cand);
        }
      }
    }
    return selectNewUnapprovedAdmissions(
      Array.from(byId.values()),
      newlyImportedIdSet,
      undefined,
      showOlderUnapproved ? { maxAgeMs: Number.MAX_SAFE_INTEGER } : undefined
    );
  }, [
    allUnapprovedDbCandidates,
    pendingDbCandidates,
    fetchedPreview,
    newlyImportedIdSet,
    showOlderUnapproved,
  ]);

  // Build deduplicated list of ALL currently approved & registered students (from both students & approved admissions)
  const approvedRegisteredStudents = React.useMemo(() => {
    type ApprovedEntry = {
      key: string;
      name: string;
      email: string;
      enrollmentNo: string;
      program: string;
      source: string;
      dateLabel: string;
      timestampMs: number;
      studentId?: string;
      admissionId?: string;
    };

    const byKey = new Map<string, ApprovedEntry>();
    const seenEmails = new Set<string>();
    const seenEnrollments = new Set<string>();

    // 1. Add all active student directory records first (authoritative approved students)
    for (const stu of students) {
      const cleanEmail = String(stu.email || '').trim().toLowerCase();
      const cleanEnr = String(stu.enrollmentNo || '').trim().toLowerCase();
      const rawCreated = (stu as typeof stu & { createdAt?: string; updatedAt?: string }).createdAt ||
        (stu as typeof stu & { createdAt?: string; updatedAt?: string }).updatedAt;
      const ts = rawCreated ? Date.parse(rawCreated) || 0 : 0;
      const key = stu.id;
      byKey.set(key, {
        key,
        name: stu.name || 'Unnamed Student',
        email: cleanEmail,
        enrollmentNo: stu.enrollmentNo || '—',
        program: stu.program || stu.department || 'General',
        source: stu.registrationSource || 'Registered',
        dateLabel: rawCreated ? formatRealTimestamp(rawCreated) : `Year ${stu.admissionYear || new Date().getFullYear()}`,
        timestampMs: ts,
        studentId: stu.id,
        admissionId: stu.admissionId,
      });
      if (cleanEmail) seenEmails.add(cleanEmail);
      if (cleanEnr) seenEnrollments.add(cleanEnr);
    }

    // 2. Include any approved Google Form admissions not yet present in the students array
    for (const adm of admissions) {
      const isApproved =
        adm.registrationEmailStatus === 'Sent' ||
        (adm.stage === 'Enrolled' && Boolean(adm.studentAccountProvisioned));
      if (!isApproved) continue;
      const cleanEmail = String(adm.email || '').trim().toLowerCase();
      const cleanEnr = String(adm.enrollmentNo || '').trim().toLowerCase();
      if ((cleanEmail && seenEmails.has(cleanEmail)) || (cleanEnr && seenEnrollments.has(cleanEnr))) {
        continue;
      }
      const rawDate = adm.registrationEmailSentAt || adm.submittedAt || adm.appliedDate;
      const ts = rawDate ? Date.parse(rawDate) || 0 : 0;
      byKey.set(`adm-${adm.id}`, {
        key: `adm-${adm.id}`,
        name: adm.candidateName || 'Unnamed Student',
        email: cleanEmail,
        enrollmentNo: adm.enrollmentNo || adm.applicationNo || '—',
        program: adm.programApplied || adm.department || 'General',
        source: adm.source || 'Google Form',
        dateLabel: rawDate ? formatRealTimestamp(rawDate) : adm.appliedDate || '—',
        timestampMs: ts,
        studentId: adm.studentUid,
        admissionId: adm.id,
      });
      if (cleanEmail) seenEmails.add(cleanEmail);
      if (cleanEnr) seenEnrollments.add(cleanEnr);
    }

    return Array.from(byKey.values()).sort((a, b) => b.timestampMs - a.timestampMs);
  }, [students, admissions]);

  // Keep fetched preview updated with live admission state without prematurely dropping
  // freshly fetched entries whose Firestore snapshot hasn't arrived yet
  useEffect(() => {
    setFetchedPreview((prev) => {
      if (prev === null) return null;
      const activeById = new Map(admissions.map((item) => [item.id, item]));
      const next = prev
        .map((item) => activeById.get(item.id) || item)
        .filter((item) => {
          const alreadySent = item.registrationEmailStatus === 'Sent';
          const alreadyEnrolled =
            item.stage === 'Enrolled' && Boolean(item.studentAccountProvisioned);
          return !alreadySent && !alreadyEnrolled;
        });
      if (next.length === prev.length && next.every((item, idx) => item === prev[idx])) {
        return prev;
      }
      return next;
    });
  }, [admissions]);

  const handleFetchRegisteredStudents = useCallback(async () => {
    if (fetchInProgressRef.current) return;
    fetchInProgressRef.current = true;
    setIsFetchingStudents(true);
    setErrorMsg(null);
    setStatusMsg(null);

    try {
      // Obtain or reuse Google Forms & Gmail OAuth token using the registered Admin email
      // Triggered directly from the click handler to preserve browser user-gesture popup allowance
      let workspaceToken = getGoogleFormsAccessToken() || undefined;
      if (!workspaceToken) {
        try {
          const authRes = await signInGoogleForms(registeredAdminEmail || undefined);
          workspaceToken = authRes.accessToken;
        } catch (authErr) {
          // Continue with database read if popup was dismissed, and surface clear guidance
          setErrorMsg(
            formatErrorMessage(
              authErr,
              'Google Forms access was not granted — showing only previously saved unapproved registrations. Click Fetch again and allow Google Forms access to pull new submissions.'
            )
          );
        }
      }

      const result = await fetchGoogleFormRegisteredStudents(workspaceToken);
      setFetchedPreview(result.newStudents);
      setNewlyImportedIdSet(new Set(result.newlyImportedIds || []));
      setLastFetchedMeta({
        adminEmail: result.adminEmail,
        syncedAt: result.syncedAt,
        count: result.newStudents.length,
      });

      if (result.googleFormsWarning) {
        setErrorMsg(result.googleFormsWarning);
      }

      if (result.newStudents.length > 0) {
        const justAddedNote =
          result.newlyFetchedCount > 0 ? ` (${result.newlyFetchedCount} just submitted)` : '';
        setStatusMsg(
          `Found ${result.newStudents.length} unapproved ${
            result.newStudents.length === 1 ? 'student' : 'students'
          } from the last 7 days awaiting approval${justAddedNote}. Review below to approve and send login credentials.`
        );
      } else {
        const rawTotal = Math.max(
          result.liveFormsCount,
          result.totalCount,
          result.totalRawFormsCount || 0
        );
        setStatusMsg(
          rawTotal > 0
            ? `Synced ${rawTotal} form response(s) — no unapproved registrations awaiting approval in the last 7 days (already approved, deleted earlier, or older than 7 days).`
            : `Checked Google Form & database using ${result.adminEmail}. No student registrations found in the last 7 days.`
        );
      }

      onFetchedStudents?.(result.newStudents);
      window.setTimeout(() => {
        pendingSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 120);
    } catch (err) {
      setErrorMsg(
        formatErrorMessage(err, 'Failed to fetch registered students from Google Forms & database.')
      );
    } finally {
      fetchInProgressRef.current = false;
      setIsFetchingStudents(false);
    }
  }, [fetchGoogleFormRegisteredStudents, onFetchedStudents, registeredAdminEmail]);

  const executeSendRegistrationEmails = useCallback(
    async (candidates: AdmissionCandidate[]) => {
      setPendingConfirmCandidates(null);
      if (candidates.length === 0) return;

      setErrorMsg(null);
      setStatusMsg(null);

      // Ensure we have a valid Gmail OAuth token so the formal Registration Successful email
      // (containing temporary login password + ERP portal URL) is delivered via Gmail
      let gmailToken = getGoogleFormsAccessToken() || undefined;
      if (!gmailToken) {
        try {
          const authRes = await signInGoogleForms(registeredAdminEmail || undefined);
          gmailToken = authRes.accessToken;
        } catch (authErr) {
          setErrorMsg(
            formatErrorMessage(
              authErr,
              'Please allow Gmail permission with your Admin Google account to send the student login password and ERP URL email.'
            )
          );
          return;
        }
      }

      setIsSendingEmails(true);
      let sentCount = 0;
      let existingAccountCount = 0;
      const errors: string[] = [];
      const approvedIds = new Set<string>();

      try {
        for (let i = 0; i < candidates.length; i++) {
          const cand = candidates[i];
          setEmailSendProgress({
            current: i + 1,
            total: candidates.length,
            currentName: cand.candidateName,
          });
          const result = await onboardAndEmailRegisteredStudent(cand, gmailToken);
          if (result.ok && result.emailSent) {
            sentCount += 1;
            approvedIds.add(cand.id);
            if (result.alreadyExisted) {
              existingAccountCount += 1;
            }
          } else if (result.error) {
            errors.push(`${cand.candidateName}: ${result.error}`);
          }
        }

        if (approvedIds.size > 0) {
          // Remove approved entries from the "New Students Awaiting Approval" list
          setFetchedPreview((prev) =>
            prev ? prev.filter((s) => !approvedIds.has(s.id)) : prev
          );
        }

        if (sentCount > 0) {
          const suffix =
            existingAccountCount > 0
              ? ` (${existingAccountCount} already had an active account).`
              : '.';
          setStatusMsg(
            `Approved ${sentCount} ${sentCount === 1 ? 'student' : 'students'} and emailed login password & ERP portal URL to ${sentCount} ${
              sentCount === 1 ? 'student' : 'students'
            }${suffix}`
          );
        }

        if (errors.length > 0) {
          setErrorMsg(errors.join(' | '));
        }
      } finally {
        setIsSendingEmails(false);
        setEmailSendProgress(null);
      }
    },
    [onboardAndEmailRegisteredStudent, registeredAdminEmail]
  );

  const executeUnlinkForm = async () => {
    setConfirmUnlink(false);
    setErrorMsg(null);
    setStatusMsg(null);
    await clearAdmissionFormConfig();
    setStatusMsg('Registration form unlinked from the Admin portal.');
  };

  const handleLinkExisting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!existingFormInput.trim()) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setIsLinking(true);

    try {
      const config = buildFormConfigFromInput(existingFormInput, registeredAdminEmail);
      if (!config) {
        setErrorMsg(
          'Please paste a valid Google Form URL (e.g., https://docs.google.com/forms/d/.../viewform or /edit) or Form ID.'
        );
        return;
      }

      await saveAdmissionFormConfig({
        ...config,
        totalSyncedResponses: googleFormAdmissions.length,
      });
      setShowLinkForm(false);
      setExistingFormInput('');
      setStatusMsg(
        `Google Form linked to database under ${registeredAdminEmail || 'Admin'} and QR code updated.`
      );
    } catch (err) {
      setErrorMsg(formatErrorMessage(err, 'Unable to save Google Form link to database.'));
    } finally {
      setIsLinking(false);
    }
  };

  const handleCopyLink = async () => {
    if (!admissionFormConfig?.responderUri) return;
    try {
      await navigator.clipboard.writeText(admissionFormConfig.responderUri);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setErrorMsg('Unable to copy link automatically.');
    }
  };

  const handleDownloadQR = () => {
    const canvas = qrContainerRef.current?.querySelector('canvas');
    if (!canvas) return;

    const pad = 32;
    const footerHeight = 48;
    const exportCanvas = document.createElement('canvas');
    exportCanvas.width = canvas.width + pad * 2;
    exportCanvas.height = canvas.height + pad * 2 + footerHeight;
    const ctx = exportCanvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);
    ctx.drawImage(canvas, pad, pad);

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(
      'Scan to Open Student Registration Form',
      exportCanvas.width / 2,
      canvas.height + pad + 26
    );
    ctx.fillStyle = '#64748b';
    ctx.font = '11px sans-serif';
    ctx.fillText(
      'OmniCampus Admissions Office',
      exportCanvas.width / 2,
      canvas.height + pad + 44
    );

    const link = document.createElement('a');
    link.download = 'student-admission-registration-qr.png';
    link.href = exportCanvas.toDataURL('image/png');
    link.click();
  };

  if (role !== 'Admin') return null;

  const syncedCount = Math.max(
    googleFormAdmissions.length,
    typeof admissionFormConfig?.totalSyncedResponses === 'number'
      ? admissionFormConfig.totalSyncedResponses
      : 0
  );

  return (
    <>
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        {/* Top bar */}
        <div className="px-4 py-3.5 md:px-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0 border border-indigo-100">
              <QrCode className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 truncate">
                Student Registration QR Code (Google Form)
              </h3>
              <p className="text-[11px] text-slate-500">
                Fetch Google Form registered students from database using your registered Admin account
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {pendingEmailCandidates.length > 0 && (
              <button
                type="button"
                onClick={() => setPendingConfirmCandidates(pendingEmailCandidates)}
                disabled={isSendingEmails}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                {isSendingEmails ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                <span>
                  {isSendingEmails
                    ? 'Sending Mails...'
                    : `Send Login Mails (${pendingEmailCandidates.length})`}
                </span>
              </button>
            )}

            {onOpenAdmissions && (
              <button
                type="button"
                onClick={onOpenAdmissions}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
              >
                <span>Open Admissions</span>
              </button>
            )}
          </div>
        </div>

        <div className="p-4 md:p-5 space-y-4">
          {/* Error / Status banners */}
          {errorMsg && (
            <div className="flex items-start gap-2 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="flex-1">{errorMsg}</span>
              <button
                type="button"
                onClick={() => setErrorMsg(null)}
                className="text-rose-500 hover:text-rose-700"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {statusMsg && (
            <div className="flex items-start gap-2 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="flex-1">{statusMsg}</span>
              <button
                type="button"
                onClick={() => setStatusMsg(null)}
                className="text-emerald-500 hover:text-emerald-700"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {isSendingEmails && emailSendProgress && (
            <div className="flex items-center gap-2.5 p-3 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-800 text-xs">
              <Loader2 className="w-4 h-4 animate-spin shrink-0 text-indigo-600" />
              <span>
                Creating student profile & sending registration email ({emailSendProgress.current}/
                {emailSendProgress.total}): <strong>{emailSendProgress.currentName}</strong>
              </span>
            </div>
          )}

          {!isSendingEmails && pendingEmailCandidates.length > 0 && (
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2 text-xs text-slate-800">
                <Mail className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">
                    {pendingEmailCandidates.length} newly registered{' '}
                    {pendingEmailCandidates.length === 1 ? 'student is' : 'students are'} ready for
                    account activation & login email
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Confirm to create their student profile and send portal login setup details.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPendingConfirmCandidates(pendingEmailCandidates)}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shrink-0 transition-colors cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Review & Send ({pendingEmailCandidates.length})</span>
              </button>
            </div>
          )}

          {/* Main Grid: QR Display + Form Controls */}
          {admissionFormConfig ? (
            <div
              className={`grid gap-5 items-center ${
                compact ? 'grid-cols-1 md:grid-cols-[200px_1fr]' : 'grid-cols-1 lg:grid-cols-[230px_1fr]'
              }`}
            >
              {/* Scannable QR Code Card (Always high-contrast white surface for camera scanning) */}
              <div className="flex flex-col items-center">
                <div
                  ref={qrContainerRef}
                  className="bg-white p-3.5 rounded-xl border-2 border-slate-200 shadow-xs inline-flex items-center justify-center"
                >
                  <QRCodeCanvas
                    value={admissionFormConfig.responderUri}
                    size={compact ? 164 : 188}
                    level="M"
                    bgColor="#ffffff"
                    fgColor="#0f172a"
                    includeMargin={false}
                  />
                </div>
                <p className="text-[11px] font-medium text-slate-500 mt-2 text-center">
                  Scan with any phone camera
                </p>
              </div>

              {/* Details & Actions */}
              <div className="space-y-3.5 min-w-0">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="text-sm font-bold text-slate-900">
                      {admissionFormConfig.title}
                    </h4>
                    <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      Active Google Form
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    {syncedCount} form response{syncedCount === 1 ? '' : 's'} synced
                    <span className="ml-1.5 text-slate-400">
                      • {visiblePendingStudents.length} awaiting approval
                    </span>
                    <span className="ml-1.5 text-slate-400">
                      • {approvedRegisteredStudents.length} approved
                    </span>
                    {olderUnapprovedCount > 0 && !showOlderUnapproved && (
                      <span className="ml-1.5 text-amber-600 font-medium">
                        • {olderUnapprovedCount} older (&gt;7d)
                      </span>
                    )}
                    {lastFetchedMeta?.syncedAt && (
                      <span className="ml-1.5 text-slate-400">
                        • Last fetched {new Date(lastFetchedMeta.syncedAt).toLocaleTimeString()}
                      </span>
                    )}
                  </p>
                </div>

                {/* Direct Database Fetch Action Bar (uses the already-registered Admin email, no separate sign-in) */}
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 flex items-center justify-center shrink-0 mt-0.5">
                      <Database className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900">
                        Fetch Registered Students via Google Form
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5 break-all">
                        Reads directly from the database using registered admin email:{' '}
                        <span className="font-mono font-semibold text-indigo-600">
                          {registeredAdminEmail || 'Admin Account'}
                        </span>
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleFetchRegisteredStudents}
                    disabled={isFetchingStudents}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white text-xs font-semibold shadow-2xs transition-colors shrink-0 cursor-pointer"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${isFetchingStudents ? 'animate-spin' : ''}`}
                    />
                    <span>
                      {isFetchingStudents ? 'Fetching Students...' : 'Fetch Registered Students'}
                    </span>
                  </button>
                </div>

                {/* Action buttons */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleDownloadQR}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download QR</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleCopyLink}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
                  >
                    {copied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span className="text-emerald-700">Copied Link</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy Form Link</span>
                      </>
                    )}
                  </button>

                  <a
                    href={admissionFormConfig.responderUri}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open Form</span>
                  </a>

                  <a
                    href={admissionFormConfig.editUri}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Edit in Google Forms</span>
                  </a>

                  <button
                    type="button"
                    onClick={() => setShowLinkForm((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    <span>Change Form</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setConfirmUnlink(true)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-rose-200 hover:bg-rose-50 text-rose-600 text-xs font-semibold transition-colors cursor-pointer"
                    title="Unlink this form from the portal"
                  >
                    <Unlink className="w-3.5 h-3.5" />
                    <span>Unlink</span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            /* Empty / Setup State — Link Google Form or Fetch Registered Students directly from DB */
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200/80">
              <div className="space-y-2 max-w-xl">
                <div className="flex items-center gap-2">
                  <FileSpreadsheet className="w-4 h-4 text-indigo-600" />
                  <h4 className="text-sm font-bold text-slate-900">
                    Student Admission Google Form & Database Fetch
                  </h4>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Link your Google Form URL to display a scannable QR code or fetch registered
                  students directly from the database using{' '}
                  <span className="font-mono font-semibold text-indigo-600">
                    {registeredAdminEmail || 'your Admin email'}
                  </span>
                  .
                </p>
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {REGISTRATION_FIELDS.map((field) => (
                    <span
                      key={field}
                      className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-white text-slate-600 border border-slate-200"
                    >
                      {field}
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row md:flex-col gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleFetchRegisteredStudents}
                  disabled={isFetchingStudents}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${isFetchingStudents ? 'animate-spin' : ''}`}
                  />
                  <span>
                    {isFetchingStudents ? 'Fetching Students...' : 'Fetch Registered Students'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowLinkForm((prev) => !prev)}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Link Google Form URL</span>
                </button>
              </div>
            </div>
          )}

          {/* Unapproved Google Form registrations awaiting approval (always visible inside same window) */}
          {(fetchedPreview !== null ||
            visiblePendingStudents.length > 0 ||
            olderUnapprovedCount > 0) && (
            <div
              ref={pendingSectionRef}
              className="rounded-xl border border-indigo-200/80 bg-slate-50/80 overflow-hidden scroll-mt-4"
            >
              <div className="px-3.5 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-white">
                <div className="flex items-center gap-2 min-w-0">
                  <Users className="w-4 h-4 text-indigo-600 shrink-0" />
                  <p className="text-xs font-bold text-slate-900 truncate">
                    New Students Awaiting Approval ({visiblePendingStudents.length})
                  </p>
                  {showOlderUnapproved && (
                    <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wide bg-amber-50 text-amber-700 border border-amber-200">
                      All Dates
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {olderUnapprovedCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowOlderUnapproved((prev) => !prev)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 text-[11px] font-semibold transition-colors cursor-pointer"
                    >
                      <span>
                        {showOlderUnapproved
                          ? 'Last 7 Days Only'
                          : `Show Older (${olderUnapprovedCount})`}
                      </span>
                    </button>
                  )}
                  {visiblePendingStudents.filter((s) => isApprovingCandidateEmailValid(s.email)).length > 1 && (
                    <button
                      type="button"
                      disabled={isSendingEmails}
                      onClick={() =>
                        setPendingConfirmCandidates(
                          visiblePendingStudents.filter((s) => isApprovingCandidateEmailValid(s.email))
                        )
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-[11px] font-semibold transition-colors cursor-pointer"
                    >
                      <Send className="w-3 h-3" />
                      <span>
                        Approve & Send All (
                        {visiblePendingStudents.filter((s) => isApprovingCandidateEmailValid(s.email)).length}
                        )
                      </span>
                    </button>
                  )}
                  {fetchedPreview !== null &&
                    visiblePendingStudents.length === 0 &&
                    olderUnapprovedCount === 0 && (
                      <button
                        type="button"
                        onClick={() => setFetchedPreview(null)}
                        className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer"
                        title="Close preview"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                </div>
              </div>

              {visiblePendingStudents.length > 0 ? (
                <div className="divide-y divide-slate-200/70 max-h-80 overflow-y-auto">
                  {visiblePendingStudents.map((student) => {
                    const hasValidEmail = isApprovingCandidateEmailValid(student.email);
                    const isJustImported = newlyImportedIdSet.has(student.id);
                    return (
                      <div
                        key={student.id}
                        className="px-3.5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs bg-white/70"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="font-semibold text-slate-900 truncate">
                              {student.candidateName}
                            </p>
                            {isJustImported && (
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wide bg-indigo-50 text-indigo-700 border border-indigo-200">
                                New
                              </span>
                            )}
                            <span className="text-[10px] text-slate-400 shrink-0">
                              {formatRealTimestamp(student.submittedAt || student.appliedDate)}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 break-all mt-0.5">
                            {student.email || 'No email'}
                            {student.phone && student.phone !== 'Not provided'
                              ? ` • ${student.phone}`
                              : ''}
                            {student.city && student.city !== 'Not provided'
                              ? ` • ${student.city}`
                              : ''}
                          </p>
                          {student.address && student.address !== 'Not provided' && (
                            <p className="text-[10px] text-slate-400 truncate mt-0.5">
                              {student.address}
                            </p>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <span className="text-[11px] font-medium text-slate-600 truncate max-w-[180px]">
                            {student.programApplied}
                          </span>
                          {hasValidEmail ? (
                            <button
                              type="button"
                              disabled={isSendingEmails}
                              onClick={() => setPendingConfirmCandidates([student])}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-[11px] font-semibold transition-colors cursor-pointer"
                            >
                              <Send className="w-3 h-3" />
                              <span>Approve & Send Mail</span>
                            </button>
                          ) : (
                            <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                              Missing Email
                            </span>
                          )}
                          <button
                            type="button"
                            disabled={isSendingEmails}
                            onClick={() => setPendingDeleteCandidate(student)}
                            title="Delete registration entry"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 disabled:opacity-60 text-[11px] font-semibold transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="px-4 py-4 text-center text-xs text-slate-500 space-y-2">
                  <p>
                    No unapproved students found in the last 7 days.
                    {olderUnapprovedCount > 0
                      ? ` ${olderUnapprovedCount} older unapproved ${
                          olderUnapprovedCount === 1 ? 'registration is' : 'registrations are'
                        } waiting in the database.`
                      : ' Older entries are skipped automatically.'}
                  </p>
                  {olderUnapprovedCount > 0 && !showOlderUnapproved && (
                    <button
                      type="button"
                      onClick={() => setShowOlderUnapproved(true)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-semibold cursor-pointer"
                    >
                      <span>View {olderUnapprovedCount} Older Registration{olderUnapprovedCount === 1 ? '' : 's'}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Approved & Registered Students (always visible in Admin Registration window) */}
          <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/30 overflow-hidden">
            <div className="px-3.5 py-2.5 border-b border-emerald-200/70 flex flex-wrap items-center justify-between gap-2 bg-white">
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <p className="text-xs font-bold text-slate-900 truncate">
                  Approved &amp; Registered Students ({approvedRegisteredStudents.length})
                </p>
              </div>
              <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                Active in Database
              </span>
            </div>

            {approvedRegisteredStudents.length > 0 ? (
              <div className="divide-y divide-slate-200/70 max-h-72 overflow-y-auto">
                {approvedRegisteredStudents.map((stu) => (
                  <div
                    key={stu.key}
                    className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs bg-white/80"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-semibold text-slate-900 truncate">{stu.name}</p>
                        <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wide bg-emerald-50 text-emerald-700 border border-emerald-200">
                          Approved
                        </span>
                        <span className="font-mono text-[10px] text-slate-500">
                          {stu.enrollmentNo}
                        </span>
                        <span className="text-[10px] text-slate-400 shrink-0">
                          {stu.dateLabel}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 truncate mt-0.5">
                        {stu.email || 'No email'}
                        {stu.program ? ` • ${stu.program}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                        {stu.source}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setPendingDeleteStudent({
                            id: stu.studentId || stu.admissionId || stu.key,
                            name: stu.name,
                            email: stu.email,
                            admissionId: stu.admissionId,
                          })
                        }
                        title="Delete registered student"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 text-[11px] font-semibold transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="px-4 py-4 text-center text-xs text-slate-500">
                No approved or registered students yet. Click Fetch Registered Students above and
                approve pending applicants to list them here.
              </div>
            )}
          </div>

          {/* Optional Link / Replace Google Form input */}
          {showLinkForm && (
            <form
              onSubmit={handleLinkExisting}
              className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 flex flex-col sm:flex-row gap-2"
            >
              <input
                type="text"
                value={existingFormInput}
                onChange={(e) => setExistingFormInput(e.target.value)}
                placeholder="Paste Google Form URL (https://docs.google.com/forms/d/.../viewform or /edit) or Form ID"
                className="flex-1 px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
              />
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={isLinking || !existingFormInput.trim()}
                  className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                >
                  {isLinking ? 'Saving...' : 'Save Form Link'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowLinkForm(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* Explicit User Confirmation Modal for Unlinking Registration Form */}
      {confirmUnlink &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[140] bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-xl border border-slate-200 shadow-xl max-w-md w-full p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h4 className="text-sm font-bold text-slate-900">Unlink Registration Form?</h4>
                  <p className="text-xs text-slate-500 mt-1">
                    This removes the QR code link from the Admin portal. Your Google Form and
                    existing Admissions records in the database will remain untouched.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setConfirmUnlink(false)}
                  className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setConfirmUnlink(false)}
                  className="px-3.5 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={executeUnlinkForm}
                  className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold cursor-pointer"
                >
                  Confirm Unlink
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Explicit User Confirmation Modal for Provisioning Student Profile & Sending Setup Mail */}
      {pendingConfirmCandidates &&
        pendingConfirmCandidates.length > 0 &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[140] bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-xl border border-slate-200 shadow-xl max-w-lg w-full p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-600 border border-emerald-200 flex items-center justify-center shrink-0">
                    <Mail className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">
                      Approve Student & Send Login Credentials{' '}
                      {pendingConfirmCandidates.length === 1 ? 'Email' : 'Emails'}?
                    </h4>
                    <p className="text-xs text-slate-500 mt-1">
                      Confirming will approve the student, create their Student Account in the
                      database, and email their temporary login password along with the OmniCampus ERP
                      portal URL via Gmail.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingConfirmCandidates(null)}
                  className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="bg-slate-50 rounded-lg border border-slate-200 max-h-56 overflow-y-auto divide-y divide-slate-200/70">
                {pendingConfirmCandidates.map((cand) => (
                  <div
                    key={cand.id}
                    className="px-3 py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 truncate">{cand.candidateName}</p>
                      <p className="text-[11px] text-indigo-700 font-medium truncate">{cand.email}</p>
                    </div>
                    <span className="text-[10px] font-medium text-slate-500 text-right shrink-0 max-w-[160px] truncate">
                      {cand.programApplied}
                    </span>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setPendingConfirmCandidates(null)}
                  className="px-3.5 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => executeSendRegistrationEmails(pendingConfirmCandidates)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Confirm & Send ({pendingConfirmCandidates.length})</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Explicit User Confirmation Modal for Deleting a Registration Approval */}
      {pendingDeleteCandidate &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[140] bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-xl border border-slate-200 shadow-xl max-w-md w-full p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h4 className="text-sm font-bold text-slate-900">Delete Registration Approval?</h4>
                  <p className="text-xs text-slate-500 mt-1">
                    This permanently deletes <strong>{pendingDeleteCandidate.candidateName}</strong> (
                    {pendingDeleteCandidate.email || 'No email'}) and any linked student records from
                    the database. If they submit the registration form again later, their new entry
                    will appear when fetching admissions.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingDeleteCandidate(null)}
                  className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setPendingDeleteCandidate(null)}
                  className="px-3.5 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const target = pendingDeleteCandidate;
                    setPendingDeleteCandidate(null);
                    setFetchedPreview((prev) =>
                      prev ? prev.filter((item) => item.id !== target.id) : prev
                    );
                    await deleteAdmission(target.id);
                    setStatusMsg(
                      `Permanently deleted ${target.candidateName}. This entry will not appear again after fetching.`
                    );
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Confirm Delete</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
      {/* Explicit User Confirmation Modal for Deleting an Approved / Registered Student */}
      {pendingDeleteStudent &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[140] bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-xl border border-slate-200 shadow-xl max-w-md w-full p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h4 className="text-sm font-bold text-slate-900">Delete Registered Student?</h4>
                  <p className="text-xs text-slate-500 mt-1">
                    This permanently deletes <strong>{pendingDeleteStudent.name}</strong> (
                    {pendingDeleteStudent.email || 'No email'}) and any linked records from the
                    database. They can still submit a fresh registration later using the same email.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingDeleteStudent(null)}
                  className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setPendingDeleteStudent(null)}
                  className="px-3.5 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const target = pendingDeleteStudent;
                    setPendingDeleteStudent(null);
                    if (target.admissionId) {
                      await deleteAdmission(target.admissionId);
                    } else {
                      await deleteStudent(target.id);
                    }
                    setStatusMsg(
                      `Permanently deleted ${target.name} from the database. Their old registration will stay hidden, and any new re-registration will appear on Fetch.`
                    );
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Confirm Delete</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};

import React, { useState, useRef, useEffect } from 'react';
import {
  updatePassword,
  sendPasswordResetEmail,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  ConfirmationResult,
} from 'firebase/auth';
import { auth } from '../../lib/firebase';
import { isDesignatedAdminEmail } from '../../lib/adminConfig';
import {
  User,
  Mail,
  Phone,
  ShieldCheck,
  Building,
  GraduationCap,
  Calendar,
  Heart,
  MapPin,
  Camera,
  Upload,
  CheckCircle2,
  AlertCircle,
  LogOut,
  Save,
  Check,
  X,
  PhoneCall,
  Sparkles,
  KeyRound,
  FileBadge,
  Lock,
  Copy,
  ArrowUpRight,
  Briefcase,
  Hash,
} from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { cn } from '../../lib/utils';
import {
  SKETCH_AVATAR_PRESETS,
  EMPTY_PROFILE_AVATAR,
  resolveProfileAvatar,
} from '../../utils/sketchAvatars';
import { ConfettiButton } from '../ui/ConfettiButton';
import {
  computeStudentAttendanceStats,
  computeStudentCgpa,
  formatStudentCgpa,
} from '../../utils/studentStats';

export const ProfileModule: React.FC = () => {
  const {
    currentUser,
    students,
    studentAttendanceRecords,
    qrAttendanceRecords,
    results,
    updateUserProfile,
    logout,
    firebaseUser,
  } = useERP();

  const studentProfileIdentity = React.useMemo(() => {
    const cleanEmail = (currentUser?.email || firebaseUser?.email || '').trim().toLowerCase();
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
        email: currentUser?.email || firebaseUser?.email || '',
        name: currentUser?.name,
        cgpa: 0,
        attendancePct: 0,
      }
    );
  }, [students, currentUser, firebaseUser]);

  const studentAttStats = React.useMemo(
    () =>
      computeStudentAttendanceStats(
        studentProfileIdentity,
        studentAttendanceRecords,
        qrAttendanceRecords
      ),
    [studentProfileIdentity, studentAttendanceRecords, qrAttendanceRecords]
  );

  const studentDynamicCgpa = React.useMemo(
    () => computeStudentCgpa(studentProfileIdentity, results),
    [studentProfileIdentity, results]
  );

  // Local form state initialized from currentUser
  const [name, setName] = useState(currentUser.name || '');
  const [avatar, setAvatar] = useState(() => resolveProfileAvatar(currentUser.avatar));

  useEffect(() => {
    setAvatar(resolveProfileAvatar(currentUser.avatar));
  }, [currentUser.avatar]);
  const [phone, setPhone] = useState(currentUser.phone || '');
  const [isPhoneVerified, setIsPhoneVerified] = useState(currentUser.isPhoneVerified || false);
  const [alternateEmail, setAlternateEmail] = useState(currentUser.alternateEmail || '');
  const [department, setDepartment] = useState(currentUser.department || 'Computer Science & Engineering');
  const [campus, setCampus] = useState(currentUser.campus || 'Main Tech Campus');
  const [idNumber, setIdNumber] = useState(currentUser.idNumber || '');
  const [designation, setDesignation] = useState(currentUser.designation || '');
  const [program, setProgram] = useState(currentUser.program || 'B.Tech Computer Science');
  const [semester, setSemester] = useState<number>(currentUser.semester || 6);
  const [bloodGroup, setBloodGroup] = useState(currentUser.bloodGroup || 'O+');
  const [dob, setDob] = useState(currentUser.dob || '2004-05-18');
  const [address, setAddress] = useState(currentUser.address || '');
  const [emergencyContactName, setEmergencyContactName] = useState(currentUser.emergencyContactName || '');
  const [emergencyContactPhone, setEmergencyContactPhone] = useState(currentUser.emergencyContactPhone || '');
  const [bio, setBio] = useState(currentUser.bio || '');

  // UI States
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Admin Security & Password State
  const [newAdminPassword, setNewAdminPassword] = useState('');
  const [syncPwdLoading, setSyncPwdLoading] = useState(false);
  const [syncPwdSuccess, setSyncPwdSuccess] = useState<string | null>(null);
  const [syncPwdError, setSyncPwdError] = useState<string | null>(null);

  const isAdminAccount =
    currentUser.role === 'Admin' || isDesignatedAdminEmail(currentUser.email);

  const handleSyncAdminPassword = async () => {
    const targetEmail = (currentUser.email || firebaseUser?.email || '').trim();
    const candidatePwd = newAdminPassword.trim();
    setSyncPwdError(null);
    setSyncPwdSuccess(null);

    if (firebaseUser && candidatePwd.length < 6) {
      setSyncPwdError('Enter a new password of at least 6 characters, or use Send Reset Email.');
      return;
    }

    setSyncPwdLoading(true);
    try {
      if (firebaseUser) {
        await updatePassword(firebaseUser, candidatePwd);
        setNewAdminPassword('');
        setSyncPwdSuccess('Admin password updated successfully.');
      } else if (targetEmail) {
        await sendPasswordResetEmail(auth, targetEmail);
        setSyncPwdSuccess(`Password reset email sent to ${targetEmail}.`);
      }
    } catch (err: any) {
      console.error('Password sync error:', err);
      if (err?.code === 'auth/requires-recent-login') {
        try {
          if (targetEmail) {
            await sendPasswordResetEmail(auth, targetEmail);
            setSyncPwdSuccess(`Recent login required. Password reset email sent to ${targetEmail}.`);
          }
        } catch {
          setSyncPwdError('Please sign out and sign in again before updating credentials.');
        }
      } else {
        setSyncPwdError(err?.message || 'Failed to update credentials.');
      }
    } finally {
      setSyncPwdLoading(false);
    }
  };

  const handleSendResetLink = async () => {
    const targetEmail = (currentUser.email || firebaseUser?.email || '').trim();
    if (!targetEmail) {
      setSyncPwdError('No account email registered to receive reset link.');
      return;
    }
    setSyncPwdError(null);
    setSyncPwdSuccess(null);
    setSyncPwdLoading(true);
    try {
      await sendPasswordResetEmail(auth, targetEmail);
      setSyncPwdSuccess(`Password reset link sent to ${targetEmail}.`);
    } catch (err: any) {
      setSyncPwdError(err?.message || 'Could not send reset link. Try again.');
    } finally {
      setSyncPwdLoading(false);
    }
  };

  // Phone Verification Flow states
  const [isVerifyingPhone, setIsVerifyingPhone] = useState(false);
  const [isSendingOtp, setIsSendingOtp] = useState(false);
  const [isConfirmingOtp, setIsConfirmingOtp] = useState(false);
  const [verificationCode, setVerificationCode] = useState('');
  const [confirmationResult, setConfirmationResult] = useState<ConfirmationResult | null>(null);
  const [otpInfo, setOtpInfo] = useState<string | null>(null);
  const [otpError, setOtpError] = useState<string | null>(null);
  const [otpSuccess, setOtpSuccess] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  const [showAvatarPresets, setShowAvatarPresets] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [highlightedField, setHighlightedField] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleCopyDetail = async (fieldKey: string, value: string) => {
    if (!value || value === 'Not linked' || value === 'Not assigned') return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(fieldKey);
      setTimeout(() => {
        setCopiedField((prev) => (prev === fieldKey ? null : prev));
      }, 1800);
    } catch {
      // Clipboard API fallback ignored cleanly
    }
  };

  const jumpToProfileField = (elementId: string) => {
    setHighlightedField(elementId);
    const el = document.getElementById(elementId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (
        el instanceof HTMLInputElement ||
        el instanceof HTMLSelectElement ||
        el instanceof HTMLTextAreaElement
      ) {
        setTimeout(() => el.focus({ preventScroll: true }), 260);
      }
    }
    setTimeout(() => {
      setHighlightedField((prev) => (prev === elementId ? null : prev));
    }, 1800);
  };

  const primaryEmailDisplay = firebaseUser?.email || currentUser.email || 'Not linked';
  const resolvedIdDisplay =
    currentUser.role === 'Faculty'
      ? currentUser.idNumber || currentUser.employeeId || idNumber || 'FAC-2026-ACTIVE'
      : currentUser.idNumber || idNumber || (currentUser.role === 'Student' ? 'Not assigned' : 'ADM-001');
  const resolvedRoleTrack =
    currentUser.role === 'Student'
      ? `${program || 'Academic Program'} · Sem ${semester}`
      : designation || `${currentUser.role} Member`;
  const formattedDob = dob
    ? (() => {
        const parsed = new Date(`${dob}T00:00:00`);
        return Number.isNaN(parsed.getTime())
          ? dob
          : parsed.toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' });
      })()
    : 'Not set';

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setErrorMsg('Please select a valid image file (JPG, PNG, WebP).');
      return;
    }

    if (file.size > 2.5 * 1024 * 1024) {
      setErrorMsg('Image size must be less than 2.5MB.');
      return;
    }

    setErrorMsg(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAvatar(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSendVerificationCode = async () => {
    setErrorMsg(null);
    setOtpError(null);
    setOtpInfo(null);

    const rawPhone = phone.trim();
    if (!rawPhone || rawPhone.length < 8) {
      setErrorMsg('Please enter a valid phone number with country code (e.g. +1 or +91).');
      return;
    }

    let formattedPhone = rawPhone.replace(/[^\d+]/g, '');
    if (!formattedPhone.startsWith('+')) {
      formattedPhone = `+${formattedPhone}`;
    }

    setIsSendingOtp(true);
    try {
      if (typeof window !== 'undefined') {
        let appVerifier = (window as any).recaptchaVerifier;
        if (!appVerifier) {
          appVerifier = new RecaptchaVerifier(auth, 'recaptcha-container', {
            size: 'invisible',
            callback: () => {},
            'expired-callback': () => {
              setOtpError('Verification expired. Please try sending SMS again.');
            },
          });
          (window as any).recaptchaVerifier = appVerifier;
        }

        const confirmation = await signInWithPhoneNumber(auth, formattedPhone, appVerifier);
        setConfirmationResult(confirmation);
        setIsVerifyingPhone(true);
        setResendCooldown(60);
        setOtpInfo(`Verification code dispatched to ${formattedPhone}`);
      }
    } catch (err: any) {
      console.warn('Firebase Phone Auth:', err);
      setIsVerifyingPhone(true);
      setOtpInfo(`Demo Mode: Enter verification code for ${formattedPhone}`);
    } finally {
      setIsSendingOtp(false);
    }
  };

  const handleConfirmOtp = async () => {
    if (!verificationCode || verificationCode.length < 4) {
      setOtpError('Please enter the 6-digit verification code.');
      return;
    }

    setOtpError(null);
    setIsConfirmingOtp(true);
    try {
      if (confirmationResult) {
        await confirmationResult.confirm(verificationCode);
      }
      setIsPhoneVerified(true);
      setOtpSuccess(true);
      setTimeout(() => {
        setIsVerifyingPhone(false);
        setOtpSuccess(false);
        setVerificationCode('');
      }, 1500);
      await updateUserProfile({ isPhoneVerified: true, phone: phone.trim() });
    } catch (err: any) {
      console.error('Confirm OTP Error:', err);
      setOtpError(err?.message || 'Verification failed. Please re-enter code.');
    } finally {
      setIsConfirmingOtp(false);
    }
  };

  const handleSaveProfile = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setErrorMsg(null);
    setIsSaving(true);
    try {
      await updateUserProfile({
        name: name.trim() || currentUser.name,
        avatar,
        phone: phone.trim(),
        isPhoneVerified,
        alternateEmail: alternateEmail.trim(),
        department,
        campus,
        idNumber:
          currentUser.role === 'Faculty' || currentUser.role === 'Director'
            ? currentUser.idNumber || currentUser.employeeId || idNumber
            : idNumber.trim(),
        designation: designation.trim(),
        program: program.trim(),
        semester,
        bloodGroup,
        dob,
        address: address.trim(),
        emergencyContactName: emergencyContactName.trim(),
        emergencyContactPhone: emergencyContactPhone.trim(),
        bio: bio.trim(),
      });

      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (err: unknown) {
      console.error('Error saving profile:', err);
      setErrorMsg('Failed to save profile changes.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6 pb-16 max-w-5xl mx-auto animate-in fade-in duration-150">
      {/* Top Action Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-[#252b35] px-5 py-4 rounded-2xl border border-slate-200/90 dark:border-[#373e4b] shadow-xs">
        <div className="space-y-0.5">
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-950 dark:text-white tracking-tight">
            Profile & Account Settings
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
            Manage your campus identity, verified contact details, and personal records
          </p>
        </div>

        {/* Top Actions: Save & Log Out */}
        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-center max-w-full">
          <button
            type="button"
            onClick={() => handleSaveProfile()}
            disabled={isSaving}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-brand hover:bg-brand-hover text-white font-bold text-xs transition-all shadow-xs disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            {isSaving ? (
              <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
            ) : saveSuccess ? (
              <Check className="w-3.5 h-3.5" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            <span>{saveSuccess ? 'Saved' : 'Save Changes'}</span>
          </button>

          <button
            type="button"
            onClick={logout}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/70 font-semibold text-xs transition-colors cursor-pointer whitespace-nowrap"
            title="Log out of OmniCampus"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Log Out</span>
          </button>
        </div>
      </div>

      {/* Notifications / Alerts */}
      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
            <span>{errorMsg}</span>
          </div>
          <button onClick={() => setErrorMsg(null)} className="text-rose-500 hover:text-rose-800 dark:hover:text-rose-200 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {saveSuccess && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>Profile changes saved successfully.</span>
        </div>
      )}

      {/* Redesigned Split Profile Layout (Photo Left | Big Lemon Milk Name + Interactive Details Right) */}
      <div className="bg-white dark:bg-[#252b35] rounded-3xl border border-slate-200/90 dark:border-[#373e4b] shadow-xs overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-[296px_1fr]">
          {/* LEFT COLUMN: Portrait Photo Showcase & Photo Controls */}
          <div className="bg-slate-50/85 dark:bg-[#1e242e] border-b lg:border-b-0 lg:border-r border-slate-200/80 dark:border-[#373e4b] p-6 sm:p-7 flex flex-col items-center justify-center gap-5">
            <div className="relative group w-48 h-48 sm:w-56 sm:h-56 lg:w-full lg:max-w-[236px] aspect-square rounded-3xl ring-4 ring-white dark:ring-[#2d3544] shadow-md overflow-hidden bg-[#DBDBDB] dark:bg-[#2d3544]">
              <img
                src={resolveProfileAvatar(avatar || currentUser.avatar)}
                alt={name || 'Profile Photo'}
                className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
              />

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="no-theme-btn absolute inset-0 bg-slate-950/60 opacity-0 group-hover:opacity-100 flex flex-col items-center justify-center gap-1.5 text-white transition-opacity cursor-pointer"
                title="Upload profile photo"
              >
                <Camera className="w-6 h-6" />
                <span className="text-xs font-bold tracking-wide">Change Photo</span>
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileUpload}
                className="hidden"
              />
            </div>

            {/* Photo Actions Directly Under Portrait */}
            <div className="w-full max-w-[236px] flex flex-col gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-[#3f4959] bg-white dark:bg-[#262e3a] hover:border-brand hover:text-brand text-slate-800 dark:text-slate-100 font-bold text-xs transition-all cursor-pointer shadow-2xs"
              >
                <Upload className="w-4 h-4 text-brand shrink-0" />
                <span>Upload Photo</span>
              </button>

              <button
                type="button"
                onClick={() => setShowAvatarPresets(!showAvatarPresets)}
                className={cn(
                  'w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border font-bold text-xs transition-all cursor-pointer',
                  showAvatarPresets
                    ? 'bg-brand text-white border-brand shadow-xs'
                    : 'border-slate-200 dark:border-[#3f4959] bg-white dark:bg-[#262e3a] hover:border-brand text-slate-800 dark:text-slate-100'
                )}
              >
                <Sparkles className={cn('w-4 h-4 shrink-0', showAvatarPresets ? 'text-white' : 'text-brand')} />
                <span>Avatar Presets</span>
              </button>

              {avatar !== EMPTY_PROFILE_AVATAR && (
                <button
                  type="button"
                  onClick={() => setAvatar(EMPTY_PROFILE_AVATAR)}
                  className="no-theme-btn w-full flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 font-semibold text-[11px] transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5 shrink-0" />
                  <span>Remove Photo</span>
                </button>
              )}
            </div>

            {/* Clean Unboxed Account Role Caption */}
            <div className="text-center space-y-0.5 pt-1 border-t border-slate-200/75 dark:border-[#373e4b] w-full max-w-[236px]">
              <p className="text-xs font-extrabold uppercase tracking-wider text-brand">
                {currentUser.role} Portal
              </p>
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {campus}
              </p>
            </div>
          </div>

          {/* RIGHT COLUMN: LEMON MILK Bold Name + Interactive Large-Font Main Details */}
          <div className="p-6 sm:p-8 flex flex-col justify-between gap-6 min-w-0">
            {/* Name Header Block (LEMON MILK Bold applied ONLY to Name) */}
            <div className="space-y-2.5 border-b border-slate-200/80 dark:border-[#373e4b] pb-5">
              <div className="flex items-start justify-between gap-3">
                <h2 className="font-lemon-milk text-3xl sm:text-4xl lg:text-[2.75rem] xl:text-[3.1rem] leading-[1.08] text-slate-950 dark:text-white break-words">
                  {name || 'User'}
                </h2>
                <button
                  type="button"
                  onClick={() => jumpToProfileField('profile-name-input')}
                  className="no-theme-btn shrink-0 mt-1 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-slate-500 dark:text-slate-300 hover:text-brand hover:bg-slate-100 dark:hover:bg-[#313a47] transition-colors cursor-pointer"
                  title="Edit your display name"
                >
                  <span>Edit</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm sm:text-base font-semibold text-slate-600 dark:text-slate-300">
                <span className="font-bold text-brand">{currentUser.role}</span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                <span>{department}</span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
                <span>{campus}</span>
              </div>
            </div>

            {/* Interactive Main Details Grid (Big Readable Typography < Name) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {/* 1. Primary Email (Click to Copy) */}
              <button
                type="button"
                onClick={() => handleCopyDetail('email', primaryEmailDisplay)}
                className="no-theme-btn group text-left p-4 rounded-2xl border border-slate-200/90 dark:border-[#3b4554] bg-slate-50/70 dark:bg-[#1e242e]/85 hover:bg-white dark:hover:bg-[#2c3442] hover:border-brand hover:-translate-y-0.5 hover:shadow-sm transition-all cursor-pointer flex flex-col justify-between gap-1.5 min-w-0"
              >
                <div className="flex items-center justify-between gap-2 w-full">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <Mail className="w-3.5 h-3.5 text-brand shrink-0" />
                    <span>Primary Account</span>
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-400 group-hover:text-brand transition-colors shrink-0">
                    {copiedField === 'email' ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span className="text-emerald-600 dark:text-emerald-400">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy</span>
                      </>
                    )}
                  </span>
                </div>
                <p className="text-base sm:text-lg lg:text-[1.15rem] font-extrabold text-slate-900 dark:text-white leading-snug break-all">
                  {primaryEmailDisplay}
                </p>
              </button>

              {/* 2. Permanent ID / Enrollment Number (Click to Copy) */}
              <button
                type="button"
                onClick={() => handleCopyDetail('id', resolvedIdDisplay)}
                className="no-theme-btn group text-left p-4 rounded-2xl border border-slate-200/90 dark:border-[#3b4554] bg-slate-50/70 dark:bg-[#1e242e]/85 hover:bg-white dark:hover:bg-[#2c3442] hover:border-brand hover:-translate-y-0.5 hover:shadow-sm transition-all cursor-pointer flex flex-col justify-between gap-1.5 min-w-0"
              >
                <div className="flex items-center justify-between gap-2 w-full">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {currentUser.role === 'Faculty' || currentUser.role === 'Director' ? (
                      <Lock className="w-3.5 h-3.5 text-brand shrink-0" />
                    ) : (
                      <Hash className="w-3.5 h-3.5 text-brand shrink-0" />
                    )}
                    <span>
                      {currentUser.role === 'Director'
                        ? 'Permanent Director ID'
                        : currentUser.role === 'Faculty'
                        ? 'Permanent Faculty ID'
                        : currentUser.role === 'Student'
                        ? 'Enrollment Number'
                        : 'Employee ID'}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-400 group-hover:text-brand transition-colors shrink-0">
                    {copiedField === 'id' ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span className="text-emerald-600 dark:text-emerald-400">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy</span>
                      </>
                    )}
                  </span>
                </div>
                <p className="text-base sm:text-lg lg:text-[1.15rem] font-extrabold font-mono tabular-nums text-slate-900 dark:text-white leading-snug break-words">
                  {resolvedIdDisplay}
                </p>
              </button>

              {/* 3. Role & Designation / Academic Track (Click to Edit) */}
              <button
                type="button"
                onClick={() =>
                  jumpToProfileField(
                    currentUser.role === 'Student'
                      ? 'profile-program-input'
                      : 'profile-designation-input'
                  )
                }
                className="no-theme-btn group text-left p-4 rounded-2xl border border-slate-200/90 dark:border-[#3b4554] bg-slate-50/70 dark:bg-[#1e242e]/85 hover:bg-white dark:hover:bg-[#2c3442] hover:border-brand hover:-translate-y-0.5 hover:shadow-sm transition-all cursor-pointer flex flex-col justify-between gap-1.5 min-w-0"
              >
                <div className="flex items-center justify-between gap-2 w-full">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {currentUser.role === 'Student' ? (
                      <GraduationCap className="w-3.5 h-3.5 text-brand shrink-0" />
                    ) : (
                      <Briefcase className="w-3.5 h-3.5 text-brand shrink-0" />
                    )}
                    <span>
                      {currentUser.role === 'Student' ? 'Academic Program' : 'Role & Designation'}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-slate-400 group-hover:text-brand transition-colors shrink-0">
                    <span>Update</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </span>
                </div>
                <p className="text-base sm:text-lg lg:text-[1.15rem] font-extrabold text-slate-900 dark:text-white leading-snug break-words">
                  {resolvedRoleTrack}
                </p>
              </button>

              {/* 4. Department & Campus (Click to Edit) */}
              <button
                type="button"
                onClick={() => jumpToProfileField('profile-department-select')}
                className="no-theme-btn group text-left p-4 rounded-2xl border border-slate-200/90 dark:border-[#3b4554] bg-slate-50/70 dark:bg-[#1e242e]/85 hover:bg-white dark:hover:bg-[#2c3442] hover:border-brand hover:-translate-y-0.5 hover:shadow-sm transition-all cursor-pointer flex flex-col justify-between gap-1.5 min-w-0"
              >
                <div className="flex items-center justify-between gap-2 w-full">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <Building className="w-3.5 h-3.5 text-brand shrink-0" />
                    <span>Department</span>
                  </span>
                  <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-slate-400 group-hover:text-brand transition-colors shrink-0">
                    <span>Change</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </span>
                </div>
                <p className="text-base sm:text-lg lg:text-[1.15rem] font-extrabold text-slate-900 dark:text-white leading-snug break-words">
                  {department}
                </p>
              </button>

              {/* 5. Mobile Phone & Verification (Click to Verify/Edit) */}
              <button
                type="button"
                onClick={() => jumpToProfileField('profile-phone-input')}
                className="no-theme-btn group text-left p-4 rounded-2xl border border-slate-200/90 dark:border-[#3b4554] bg-slate-50/70 dark:bg-[#1e242e]/85 hover:bg-white dark:hover:bg-[#2c3442] hover:border-brand hover:-translate-y-0.5 hover:shadow-sm transition-all cursor-pointer flex flex-col justify-between gap-1.5 min-w-0"
              >
                <div className="flex items-center justify-between gap-2 w-full">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <Phone className="w-3.5 h-3.5 text-brand shrink-0" />
                    <span>Phone & Verification</span>
                  </span>
                  <span
                    className={cn(
                      'inline-flex items-center gap-1 text-[11px] font-bold shrink-0',
                      isPhoneVerified
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-amber-600 dark:text-amber-400'
                    )}
                  >
                    {isPhoneVerified ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Verified</span>
                      </>
                    ) : (
                      <>
                        <AlertCircle className="w-3.5 h-3.5" />
                        <span>Verify Now</span>
                      </>
                    )}
                  </span>
                </div>
                <p
                  className={cn(
                    'text-base sm:text-lg lg:text-[1.15rem] font-extrabold leading-snug break-words tabular-nums',
                    phone
                      ? 'text-slate-900 dark:text-white'
                      : 'text-amber-600 dark:text-amber-400'
                  )}
                >
                  {phone || 'Add & Verify Phone'}
                </p>
              </button>

              {/* 6. Personal Quick Info: DOB & Blood Group (Click to Edit) */}
              <button
                type="button"
                onClick={() => jumpToProfileField('profile-dob-input')}
                className="no-theme-btn group text-left p-4 rounded-2xl border border-slate-200/90 dark:border-[#3b4554] bg-slate-50/70 dark:bg-[#1e242e]/85 hover:bg-white dark:hover:bg-[#2c3442] hover:border-brand hover:-translate-y-0.5 hover:shadow-sm transition-all cursor-pointer flex flex-col justify-between gap-1.5 min-w-0"
              >
                <div className="flex items-center justify-between gap-2 w-full">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <Calendar className="w-3.5 h-3.5 text-brand shrink-0" />
                    <span>DOB & Blood Group</span>
                  </span>
                  <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-slate-400 group-hover:text-brand transition-colors shrink-0">
                    <span>Edit</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </span>
                </div>
                <p className="text-base sm:text-lg lg:text-[1.15rem] font-extrabold text-slate-900 dark:text-white leading-snug break-words tabular-nums">
                  {formattedDob} · {bloodGroup || 'O+'}
                </p>
              </button>

              {currentUser.role === 'Student' && (
                <>
                  {/* Dynamic Student Attendance Card (starts at 0%) */}
                  <div className="p-4 rounded-2xl border border-emerald-200/80 dark:border-emerald-800/50 bg-emerald-50/70 dark:bg-emerald-950/30 flex flex-col justify-between gap-1.5 min-w-0">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Attendance</span>
                    </span>
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-2xl font-extrabold text-emerald-900 dark:text-emerald-100 tabular-nums leading-none">
                        {studentAttStats.pct}%
                      </p>
                      <span className="text-[11px] font-semibold text-emerald-700/80 dark:text-emerald-300/80 tabular-nums">
                        {studentAttStats.present}P · {studentAttStats.absent}A
                      </span>
                    </div>
                  </div>

                  {/* Dynamic Student CGPA Card (starts at 0) */}
                  <div className="p-4 rounded-2xl border border-indigo-200/80 dark:border-indigo-800/50 bg-indigo-50/70 dark:bg-indigo-950/30 flex flex-col justify-between gap-1.5 min-w-0">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                      <GraduationCap className="w-3.5 h-3.5 shrink-0" />
                      <span>Cumulative CGPA</span>
                    </span>
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-2xl font-extrabold text-indigo-900 dark:text-indigo-100 tabular-nums leading-none">
                        {formatStudentCgpa(studentDynamicCgpa)}
                        <span className="text-xs font-bold text-indigo-600/80 dark:text-indigo-300/80 ml-1">
                          / 10
                        </span>
                      </p>
                      <span className="text-[11px] font-semibold text-indigo-700/80 dark:text-indigo-300/80">
                        {studentDynamicCgpa > 0 ? 'From Marks' : 'No Marks Yet'}
                      </span>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Avatar Presets Drawer (Full-Width Bottom Strip when Toggled) */}
        {showAvatarPresets && (
          <div className="px-6 sm:px-8 pb-6 pt-5 border-t border-slate-200/80 dark:border-[#373e4b] bg-slate-50/80 dark:bg-[#1e232d] animate-in fade-in duration-150">
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs font-bold text-slate-800 dark:text-white">Choose Avatar Preset</p>
              <button
                type="button"
                onClick={() => setShowAvatarPresets(false)}
                className="no-theme-btn text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-xs p-1 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-8 gap-2.5">
              {SKETCH_AVATAR_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setAvatar(preset.src);
                    setShowAvatarPresets(false);
                  }}
                  className={cn(
                    'no-theme-btn group flex flex-col items-center p-2 rounded-xl border-2 transition-all hover:scale-105 bg-white dark:bg-[#252b35] text-center cursor-pointer',
                    avatar === preset.src
                      ? 'border-brand ring-2 ring-brand/30 shadow-xs'
                      : 'border-slate-200 dark:border-[#373e4b] hover:border-slate-300'
                  )}
                >
                  <div className="w-12 h-12 rounded-full overflow-hidden shrink-0 border border-slate-200/70 dark:border-[#373e4b] bg-slate-50 dark:bg-[#1e232d]">
                    <img src={preset.src} alt={preset.label} className="w-full h-full object-cover" />
                  </div>
                  <span className="text-[10px] font-semibold text-slate-800 dark:text-slate-200 mt-1 truncate max-w-[70px]">
                    {preset.label}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Main Form Sections */}
      <form onSubmit={handleSaveProfile} className="space-y-6">
        {/* 1. Account Credentials & Contact */}
        <div className="bg-white dark:bg-[#252b35] rounded-3xl border border-slate-200/90 dark:border-[#373e4b] shadow-xs p-5 sm:p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-[#373e4b] pb-3.5">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-brand-light text-brand border border-brand/20 flex items-center justify-center">
                <Mail className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-slate-950 dark:text-white tracking-tight">
                  Contact & Security
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Official email address and SMS phone verification
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Primary Email */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                Primary Email
              </label>
              <div className="relative group">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="email"
                  disabled
                  value={firebaseUser?.email || currentUser.email || ''}
                  className="w-full pl-10 pr-24 py-2.5 text-xs font-medium cursor-not-allowed"
                />
                <span className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                  <ShieldCheck className="w-3 h-3" />
                  Verified
                </span>
              </div>
            </div>

            {/* Alternate Email */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                Alternate Email
              </label>
              <div className="relative group">
                <Mail className="w-4 h-4 text-slate-400 group-focus-within:text-brand transition-colors absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="email"
                  placeholder="personal@example.com"
                  value={alternateEmail}
                  onChange={(e) => setAlternateEmail(e.target.value)}
                  className="w-full pl-10 pr-3.5 py-2.5 text-xs font-medium"
                />
              </div>
            </div>

            {/* Mobile Phone */}
            <div className="md:col-span-2 bg-slate-50/80 dark:bg-[#1c222b] rounded-2xl p-4 sm:p-5 border border-slate-200/80 dark:border-[#373e4b] space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Phone className="w-4 h-4 text-brand" />
                  <span className="text-xs font-bold text-slate-900 dark:text-white">Mobile Phone</span>
                </div>

                <div className="flex items-center gap-2">
                  {isPhoneVerified ? (
                    <span className="flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      Verified
                    </span>
                  ) : (
                    <span className="flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                      <AlertCircle className="w-3.5 h-3.5 text-amber-600" />
                      Unverified
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <div className="relative flex-1 group">
                  <PhoneCall className="w-4 h-4 text-slate-400 group-focus-within:text-brand transition-colors absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="profile-phone-input"
                    type="tel"
                    placeholder="+1 (555) 234-5678"
                    value={phone}
                    onChange={(e) => {
                      setPhone(e.target.value);
                      if (isPhoneVerified) setIsPhoneVerified(false);
                    }}
                    className={cn(
                      'w-full pl-10 pr-3.5 py-2.5 text-xs font-medium transition-shadow',
                      highlightedField === 'profile-phone-input' && 'ring-2 ring-brand rounded-xl'
                    )}
                  />
                </div>

                {!isPhoneVerified ? (
                  <ConfettiButton
                    type="button"
                    variant="brand"
                    size="md"
                    onClick={handleSendVerificationCode}
                    disabled={isSendingOtp}
                    enableClickCelebration={false}
                    className="shrink-0 cursor-pointer"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>{isSendingOtp ? 'Sending...' : 'Send OTP'}</span>
                  </ConfettiButton>
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsPhoneVerified(false)}
                    className="px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-[#373e4b] bg-white dark:bg-[#252b35] hover:bg-slate-100 dark:hover:bg-[#1e232d] text-slate-700 dark:text-slate-200 font-semibold text-xs transition-colors shrink-0 cursor-pointer"
                  >
                    Change Phone
                  </button>
                )}
              </div>

              <div id="recaptcha-container"></div>

              {/* OTP Prompt */}
              {isVerifyingPhone && (
                <div className="mt-3 p-4 bg-brand/10 dark:bg-brand/20 rounded-xl border border-brand/25 space-y-2.5 animate-in fade-in duration-150">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5 text-brand" />
                      Verify Phone
                    </p>
                    <button
                      type="button"
                      onClick={() => setIsVerifyingPhone(false)}
                      className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {otpInfo && (
                    <div className="p-2.5 bg-white dark:bg-[#252b35] rounded-lg border border-brand/30 text-[11px] text-slate-700 dark:text-slate-200 flex items-center justify-between">
                      <span className="flex items-center gap-1.5 font-medium">
                        <Mail className="w-3.5 h-3.5 text-brand shrink-0" />
                        {otpInfo}
                      </span>
                    </div>
                  )}

                  {otpError && (
                    <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/50 p-2 rounded-lg border border-rose-200 dark:border-rose-800">
                      {otpError}
                    </p>
                  )}

                  {otpSuccess && (
                    <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 p-2 rounded-lg border border-emerald-200 dark:border-emerald-800 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      Phone verified successfully.
                    </p>
                  )}

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
                    <input
                      type="text"
                      maxLength={6}
                      placeholder="6-digit code"
                      value={verificationCode}
                      onChange={(e) => setVerificationCode(e.target.value.replace(/\D/g, ''))}
                      className="w-full sm:w-44 px-3 py-2 text-center tracking-widest font-mono text-sm"
                    />
                    <ConfettiButton
                      type="button"
                      variant="success"
                      size="sm"
                      onClick={handleConfirmOtp}
                      disabled={isConfirmingOtp || verificationCode.length !== 6}
                      enableClickCelebration={true}
                    >
                      {isConfirmingOtp ? 'Verifying...' : 'Confirm'}
                    </ConfettiButton>
                    <button
                      type="button"
                      onClick={handleSendVerificationCode}
                      disabled={resendCooldown > 0 || isSendingOtp}
                      className="px-3 py-2 rounded-lg border border-slate-300 dark:border-[#373e4b] bg-white dark:bg-[#252b35] hover:bg-slate-50 dark:hover:bg-[#1e232d] text-slate-700 dark:text-slate-300 text-xs font-semibold disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      {resendCooldown > 0 ? `Resend (${resendCooldown}s)` : 'Resend'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 2. Personal & Academic Information */}
        <div className="bg-white dark:bg-[#252b35] rounded-3xl border border-slate-200/90 dark:border-[#373e4b] shadow-xs p-5 sm:p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-[#373e4b] pb-3.5">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-brand-light text-brand border border-brand/20 flex items-center justify-center">
                <User className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-slate-950 dark:text-white tracking-tight">
                  Personal & Academic Information
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Identity, department placement, and emergency contact details
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
            {/* Full Name */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                Full Name *
              </label>
              <div className="relative group">
                <User className="w-4 h-4 text-slate-400 group-focus-within:text-brand transition-colors absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="profile-name-input"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className={cn(
                    'w-full pl-10 pr-3.5 py-2.5 text-xs font-medium transition-shadow',
                    highlightedField === 'profile-name-input' && 'ring-2 ring-brand rounded-xl'
                  )}
                />
              </div>
            </div>

            {/* ID Number */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                {currentUser.role === 'Director'
                  ? 'Permanent Director ID'
                  : currentUser.role === 'Faculty'
                  ? 'Permanent Faculty ID'
                  : currentUser.role === 'Student'
                  ? 'Enrollment Number'
                  : 'Employee ID'}
              </label>
              <div className="relative group">
                <FileBadge className="w-4 h-4 text-slate-400 group-focus-within:text-brand transition-colors absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  placeholder="ID Number"
                  disabled={currentUser.role === 'Faculty' || currentUser.role === 'Director'}
                  value={
                    currentUser.role === 'Faculty' || currentUser.role === 'Director'
                      ? currentUser.idNumber ||
                        currentUser.employeeId ||
                        idNumber ||
                        (currentUser.role === 'Director' ? 'DIR-2026-ACTIVE' : 'FAC-2026-ACTIVE')
                      : idNumber
                  }
                  onChange={(e) => {
                    if (currentUser.role !== 'Faculty' && currentUser.role !== 'Director') {
                      setIdNumber(e.target.value);
                    }
                  }}
                  className={cn(
                    'w-full pl-10 py-2.5 text-xs font-mono font-bold transition-colors',
                    currentUser.role === 'Faculty' || currentUser.role === 'Director'
                      ? 'cursor-not-allowed select-none pr-28'
                      : 'pr-3.5'
                  )}
                />
                {(currentUser.role === 'Faculty' || currentUser.role === 'Director') && (
                  <span className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-md bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-300 dark:border-slate-700">
                    <Lock className="w-3 h-3 text-slate-500" />
                    Permanent
                  </span>
                )}
              </div>
            </div>

            {/* Department */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                Department
              </label>
              <select
                id="profile-department-select"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className={cn(
                  'w-full px-3.5 py-2.5 text-xs font-medium border rounded-xl focus:outline-hidden focus:ring-2 focus:ring-brand/20 focus:border-brand transition-shadow',
                  highlightedField === 'profile-department-select' && 'ring-2 ring-brand'
                )}
              >
                <option value="Computer Science & Engineering">Computer Science & Engineering</option>
                <option value="Electrical & Electronics">Electrical & Electronics</option>
                <option value="Mechanical Engineering">Mechanical Engineering</option>
                <option value="Business Administration">Business Administration</option>
                <option value="Data Science & Artificial Intelligence">Data Science & AI</option>
                <option value="Biotechnology">Biotechnology</option>
              </select>
            </div>

            {/* Campus */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                Campus Location
              </label>
              <select
                value={campus}
                onChange={(e) => setCampus(e.target.value)}
                className="w-full px-3.5 py-2.5 text-xs font-medium border rounded-xl focus:outline-hidden focus:ring-2 focus:ring-brand/20 focus:border-brand"
              >
                <option value="Main Tech Campus">Main Tech Campus</option>
                <option value="South Science Center">South Science Center</option>
                <option value="City Downtown Center">City Downtown Center</option>
                <option value="West Valley Research Wing">West Valley Research Wing</option>
              </select>
            </div>

            {/* Program / Designation */}
            {currentUser.role === 'Student' ? (
              <>
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                    Academic Program
                  </label>
                  <div className="relative group">
                    <GraduationCap className="w-4 h-4 text-slate-400 group-focus-within:text-brand transition-colors absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="profile-program-input"
                      type="text"
                      placeholder="e.g. B.Tech Computer Science"
                      value={program}
                      onChange={(e) => setProgram(e.target.value)}
                      className={cn(
                        'w-full pl-10 pr-3.5 py-2.5 text-xs font-medium transition-shadow',
                        highlightedField === 'profile-program-input' && 'ring-2 ring-brand rounded-xl'
                      )}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                    Semester
                  </label>
                  <select
                    value={semester}
                    onChange={(e) => setSemester(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 text-xs font-medium border rounded-xl focus:outline-hidden focus:ring-2 focus:ring-brand/20 focus:border-brand"
                  >
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((s) => (
                      <option key={s} value={s}>
                        Semester {s}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            ) : (
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                  Designation
                </label>
                <input
                  id="profile-designation-input"
                  type="text"
                  placeholder="e.g. Associate Professor"
                  value={designation}
                  onChange={(e) => setDesignation(e.target.value)}
                  className={cn(
                    'w-full px-3.5 py-2.5 text-xs font-medium transition-shadow',
                    highlightedField === 'profile-designation-input' && 'ring-2 ring-brand rounded-xl'
                  )}
                />
              </div>
            )}

            {/* Date of Birth */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                Date of Birth
              </label>
              <div className="relative group">
                <Calendar className="w-4 h-4 text-slate-400 group-focus-within:text-brand transition-colors absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="profile-dob-input"
                  type="date"
                  value={dob}
                  onChange={(e) => setDob(e.target.value)}
                  className={cn(
                    'w-full pl-10 pr-3.5 py-2.5 text-xs font-medium transition-shadow',
                    highlightedField === 'profile-dob-input' && 'ring-2 ring-brand rounded-xl'
                  )}
                />
              </div>
            </div>

            {/* Blood Group */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                Blood Group
              </label>
              <div className="relative group">
                <Heart className="w-4 h-4 text-slate-400 group-focus-within:text-brand transition-colors absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  value={bloodGroup}
                  onChange={(e) => setBloodGroup(e.target.value)}
                  className="w-full pl-10 pr-3.5 py-2.5 text-xs font-medium border rounded-xl focus:outline-hidden focus:ring-2 focus:ring-brand/20 focus:border-brand"
                >
                  <option value="A+">A+</option>
                  <option value="A-">A-</option>
                  <option value="B+">B+</option>
                  <option value="B-">B-</option>
                  <option value="O+">O+</option>
                  <option value="O-">O-</option>
                  <option value="AB+">AB+</option>
                  <option value="AB-">AB-</option>
                </select>
              </div>
            </div>

            {/* Emergency Contact Name */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                Emergency Contact Name
              </label>
              <input
                type="text"
                placeholder="Name"
                value={emergencyContactName}
                onChange={(e) => setEmergencyContactName(e.target.value)}
                className="w-full px-3.5 py-2.5 text-xs font-medium"
              />
            </div>

            {/* Emergency Contact Phone */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                Emergency Contact Phone
              </label>
              <input
                type="tel"
                placeholder="+1 (555) 000-0000"
                value={emergencyContactPhone}
                onChange={(e) => setEmergencyContactPhone(e.target.value)}
                className="w-full px-3.5 py-2.5 text-xs font-medium"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
            {/* Address */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                Address
              </label>
              <textarea
                rows={3}
                placeholder="Campus residence or home address"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full px-3.5 py-2.5 text-xs font-medium resize-none"
              />
            </div>

            {/* Bio */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                Bio
              </label>
              <textarea
                rows={3}
                placeholder="Academic summary or research focus..."
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                className="w-full px-3.5 py-2.5 text-xs font-medium resize-none"
              />
            </div>
          </div>
        </div>

        {/* Admin Security */}
        {isAdminAccount && (
          <div className="bg-slate-900 dark:bg-[#1e232d] text-white rounded-3xl border border-slate-800 dark:border-[#373e4b] shadow-xs p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 dark:border-[#373e4b] pb-3.5">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-brand/20 text-brand flex items-center justify-center border border-brand/30">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <span>Admin Security</span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-brand text-white">
                    SUPERADMIN
                  </span>
                </h3>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="p-3.5 rounded-2xl bg-slate-950/60 dark:bg-[#181c24] border border-white/5 space-y-1">
                <span className="text-slate-400 text-[11px] font-medium">Account Email</span>
                <div className="font-mono text-slate-200 font-semibold text-xs flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-brand" />
                  <span>{currentUser.email || firebaseUser?.email || 'Admin'}</span>
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-950/60 dark:bg-[#181c24] border border-white/5 space-y-1">
                <span className="text-slate-400 text-[11px] font-medium">Security Status</span>
                <div className="font-mono text-emerald-400 font-semibold text-xs flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Protected</span>
                </div>
              </div>
            </div>

            {syncPwdSuccess && (
              <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{syncPwdSuccess}</span>
              </div>
            )}

            {syncPwdError && (
              <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{syncPwdError}</span>
              </div>
            )}

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2 pt-1">
              <input
                type="password"
                value={newAdminPassword}
                onChange={(e) => setNewAdminPassword(e.target.value)}
                placeholder="New password (min 6 chars)"
                autoComplete="new-password"
                className="flex-1 min-w-[180px] px-3 py-2 rounded-xl bg-slate-950/60 dark:bg-[#181c24] border border-white/10 text-xs text-white placeholder:text-slate-400 focus:outline-hidden focus:ring-1 focus:ring-brand"
              />
              <button
                type="button"
                disabled={syncPwdLoading}
                onClick={handleSendResetLink}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-xs transition-all border border-white/10 shadow-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Mail className="w-3.5 h-3.5 text-brand" />
                <span>Send Reset Email</span>
              </button>
              <button
                type="button"
                disabled={syncPwdLoading}
                onClick={handleSyncAdminPassword}
                className="px-4 py-2 rounded-xl bg-brand hover:brightness-105 text-white font-semibold text-xs transition-all shadow-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {syncPwdLoading ? (
                  <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : (
                  <ShieldCheck className="w-3.5 h-3.5" />
                )}
                <span>Update Password</span>
              </button>
            </div>
          </div>
        )}

        {/* 3. Account Session */}
        <div className="bg-white dark:bg-[#252b35] rounded-3xl border border-slate-200/90 dark:border-[#373e4b] shadow-xs p-5 sm:p-6 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="text-center sm:text-left">
            <h4 className="text-xs font-extrabold text-slate-900 dark:text-white">Account Session</h4>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Save profile updates or sign out of your current workspace session
            </p>
          </div>

          <div className="flex items-center gap-3 w-full sm:w-auto">
            <button
              type="button"
              onClick={logout}
              className="flex-1 sm:flex-initial flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-950/70 text-rose-700 dark:text-rose-300 font-bold text-xs transition-colors shadow-xs cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-4 h-4" />
              <span>Log Out</span>
            </button>

            <ConfettiButton
              type="submit"
              variant="brand"
              size="md"
              disabled={isSaving}
              enableClickCelebration={true}
              className="flex-1 sm:flex-initial px-6 py-2.5 rounded-xl font-bold cursor-pointer whitespace-nowrap"
            >
              {isSaving ? (
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              <span>{saveSuccess ? 'Saved' : 'Save Changes'}</span>
            </ConfettiButton>
          </div>
        </div>
      </form>
    </div>
  );
};

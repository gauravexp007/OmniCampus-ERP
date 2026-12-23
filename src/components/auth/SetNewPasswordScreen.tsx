import React, { useState } from 'react';
import { motion } from 'motion/react';
import { updatePassword } from 'firebase/auth';
import { doc, setDoc } from 'firebase/firestore';
import { auth, db } from '../../lib/firebase';
import {
  confirmEmailLinkPasswordReset,
  dispatchFormalPasswordResetEmail,
  formatPasswordResetAuthError,
  performDirectPasswordReset,
} from '../../services/mailService';
import {
  isValidEmailAddress,
  validateDirectPasswordResetInput,
} from '../../utils/passwordResetHelpers';
import {
  Lock,
  Mail,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  KeyRound,
  ArrowRight,
  LogOut,
  Send,
} from 'lucide-react';

export interface StudentOnboardingSummary {
  name: string;
  email: string;
  enrollmentNo?: string;
  program?: string;
  phone?: string;
  city?: string;
  address?: string;
}

interface SetNewPasswordScreenProps {
  email?: string;
  oobCode?: string;
  token?: string;
  mode?: 'reset' | 'firstLogin';
  studentProfile?: StudentOnboardingSummary;
  onComplete: (updatedEmail?: string) => void | Promise<void>;
  onSignOut?: () => void;
}

export const SetNewPasswordScreen: React.FC<SetNewPasswordScreenProps> = ({
  email = '',
  oobCode = '',
  mode = 'reset',
  studentProfile,
  onComplete,
  onSignOut,
}) => {
  const isFirstLogin = mode === 'firstLogin';
  const hasSignedInMatchingUser = Boolean(
    auth.currentUser &&
      (!email || auth.currentUser.email?.toLowerCase() === email.trim().toLowerCase())
  );
  const canUpdateDirectlyWithoutCurrentPwd = isFirstLogin || Boolean(oobCode) || hasSignedInMatchingUser;

  const [resetTab, setResetTab] = useState<'direct' | 'email'>('direct');
  const [accountEmail, setAccountEmail] = useState(studentProfile?.email || email || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedEmail, setSavedEmail] = useState<string | null>(null);
  const [sentEmailLinkTo, setSentEmailLinkTo] = useState<string | null>(null);

  const handleDirectOrCodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (newPassword.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setIsLoading(true);
    try {
      if (isFirstLogin) {
        if (!auth.currentUser) {
          throw new Error('Session expired. Please sign in again.');
        }
        await updatePassword(auth.currentUser, newPassword);
        const nowIso = new Date().toISOString();
        await setDoc(
          doc(db, 'users', auth.currentUser.uid),
          {
            mustChangePassword: false,
            passwordChangedAt: nowIso,
            updatedAt: nowIso,
          },
          { merge: true }
        );
        setSavedEmail(auth.currentUser.email || accountEmail);
      } else if (oobCode) {
        const res = await confirmEmailLinkPasswordReset(oobCode, newPassword);
        setSavedEmail(res.email);
      } else if (hasSignedInMatchingUser && auth.currentUser) {
        await updatePassword(auth.currentUser, newPassword);
        setSavedEmail(auth.currentUser.email || accountEmail);
      } else {
        const validationErr = validateDirectPasswordResetInput({
          email: accountEmail,
          currentPassword,
          newPassword,
          confirmPassword,
        });
        if (validationErr) {
          setError(validationErr);
          setIsLoading(false);
          return;
        }
        const res = await performDirectPasswordReset({
          email: accountEmail,
          currentPassword,
          newPassword,
        });
        setSavedEmail(res.email);
      }
    } catch (err: unknown) {
      setError(
        formatPasswordResetAuthError(err, 'Could not save your new password. Please try again.')
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleSendResetEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!isValidEmailAddress(accountEmail)) {
      setError('Please enter a valid email address.');
      return;
    }

    setIsLoading(true);
    try {
      const res = await dispatchFormalPasswordResetEmail(accountEmail);
      setSentEmailLinkTo(res.recipientEmail);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to send reset link.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div
      data-overscroll-container="page"
      className="min-h-[100dvh] h-[100dvh] w-full bg-slate-100 flex items-center justify-center p-4 font-sans text-slate-900 antialiased overflow-y-auto overscroll-contain"
    >
      <motion.div
        data-overscroll-content="true"
        initial={{ opacity: 0, scale: 0.97, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="w-full max-w-md bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden"
      >
        {/* Simple Header */}
        <div className="px-6 py-5 border-b border-slate-100 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#132c4e] text-white flex items-center justify-center shrink-0">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {isFirstLogin ? 'Set New Password' : 'Reset Password'}
            </h2>
            {accountEmail && (
              <p className="text-xs text-slate-500 truncate max-w-[280px]">{accountEmail}</p>
            )}
          </div>
        </div>

        {/* Body */}
        <div className="p-6 space-y-4">
          {savedEmail ? (
            <div className="py-2 text-center space-y-4">
              <div className="w-11 h-11 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-slate-900">New Password Saved</h3>
                <p className="text-xs text-slate-600">
                  Your password for <strong className="text-slate-900">{savedEmail}</strong> has
                  been updated.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void onComplete(savedEmail)}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-[#132c4e] hover:bg-[#1c3e6b] text-white text-xs font-bold rounded-xl transition-colors cursor-pointer"
              >
                <span>{isFirstLogin ? 'Continue to Dashboard' : 'Sign In'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          ) : sentEmailLinkTo ? (
            <div className="py-2 text-center space-y-4">
              <div className="w-11 h-11 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-slate-900">Reset Link Sent</h3>
                <p className="text-xs text-slate-600">
                  Check <strong className="text-slate-900">{sentEmailLinkTo}</strong> and open the
                  link to set your new password.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void onComplete(sentEmailLinkTo)}
                className="w-full py-2.5 px-4 bg-[#132c4e] hover:bg-[#1c3e6b] text-white text-xs font-bold rounded-xl transition-colors cursor-pointer"
              >
                Back to Sign In
              </button>
            </div>
          ) : (
            <>
              {/* Two Clear Buttons when opened as standalone Reset Password */}
              {!canUpdateDirectlyWithoutCurrentPwd && (
                <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl">
                  <button
                    type="button"
                    onClick={() => {
                      setResetTab('email');
                      setError(null);
                    }}
                    className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      resetTab === 'email'
                        ? 'bg-white text-[#132c4e] shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>Reset via Email</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setResetTab('direct');
                      setError(null);
                    }}
                    className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      resetTab === 'direct'
                        ? 'bg-white text-[#132c4e] shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>Direct Reset</span>
                  </button>
                </div>
              )}

              {error && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {!canUpdateDirectlyWithoutCurrentPwd && resetTab === 'email' ? (
                <form onSubmit={handleSendResetEmail} className="space-y-4">
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-700">
                      Email Address
                    </label>
                    <div className="relative flex items-center">
                      <Mail className="w-4 h-4 absolute left-3.5 text-slate-400" />
                      <input
                        type="email"
                        required
                        value={accountEmail}
                        onChange={(e) => setAccountEmail(e.target.value)}
                        placeholder="name@university.edu"
                        className="w-full pl-10 pr-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-hidden focus:border-[#132c4e] focus:bg-white transition-all"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={isLoading}
                    className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-[#132c4e] hover:bg-[#1c3e6b] text-white text-xs font-bold rounded-xl transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {isLoading ? (
                      <>
                        <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        <span>Sending...</span>
                      </>
                    ) : (
                      <>
                        <Send className="w-3.5 h-3.5" />
                        <span>Send Reset Link</span>
                      </>
                    )}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleDirectOrCodeSubmit} className="space-y-3">
                  {!canUpdateDirectlyWithoutCurrentPwd && (
                    <>
                      <div className="space-y-1">
                        <label className="block text-xs font-semibold text-slate-700">
                          Email Address
                        </label>
                        <div className="relative flex items-center">
                          <Mail className="w-4 h-4 absolute left-3.5 text-slate-400" />
                          <input
                            type="email"
                            required
                            value={accountEmail}
                            onChange={(e) => setAccountEmail(e.target.value)}
                            placeholder="name@university.edu"
                            className="w-full pl-10 pr-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-hidden focus:border-[#132c4e] focus:bg-white transition-all"
                          />
                        </div>
                      </div>

                      <div className="space-y-1">
                        <label className="block text-xs font-semibold text-slate-700">
                          Current / Emailed Password
                        </label>
                        <div className="relative flex items-center">
                          <Lock className="w-4 h-4 absolute left-3.5 text-slate-400" />
                          <input
                            type={showPassword ? 'text' : 'password'}
                            required
                            value={currentPassword}
                            onChange={(e) => setCurrentPassword(e.target.value)}
                            placeholder="Enter current password"
                            className="w-full pl-10 pr-10 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-hidden focus:border-[#132c4e] focus:bg-white transition-all"
                          />
                        </div>
                      </div>
                    </>
                  )}

                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-700">
                      New Password
                    </label>
                    <div className="relative flex items-center">
                      <Lock className="w-4 h-4 absolute left-3.5 text-slate-400" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Minimum 6 characters"
                        className="w-full pl-10 pr-10 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-hidden focus:border-[#132c4e] focus:bg-white transition-all"
                      />
                      <button
                        type="button"
                        tabIndex={-1}
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="absolute right-3 text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-700">
                      Confirm New Password
                    </label>
                    <div className="relative flex items-center">
                      <Lock className="w-4 h-4 absolute left-3.5 text-slate-400" />
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Re-enter new password"
                        className="w-full pl-10 pr-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 focus:outline-hidden focus:border-[#132c4e] focus:bg-white transition-all"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={isLoading}
                    className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-[#132c4e] hover:bg-[#1c3e6b] text-white text-xs font-bold rounded-xl transition-colors cursor-pointer disabled:opacity-60 mt-1"
                  >
                    {isLoading ? (
                      <>
                        <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        <span>Saving...</span>
                      </>
                    ) : (
                      <span>Save New Password</span>
                    )}
                  </button>
                </form>
              )}

              <div className="text-center pt-1">
                {isFirstLogin && onSignOut ? (
                  <button
                    type="button"
                    onClick={onSignOut}
                    className="inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-800 hover:underline cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign Out</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void onComplete()}
                    className="text-xs text-slate-500 hover:text-slate-800 hover:underline cursor-pointer"
                  >
                    Back to Sign In
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </motion.div>
    </div>
  );
};

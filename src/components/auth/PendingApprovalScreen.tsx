import React from 'react';
import {
  ShieldAlert,
  Clock,
  Crown,
  UserCheck,
  GraduationCap,
  LogOut,
  Mail,
  Building2,
  XCircle,
  CheckCircle2,
  RefreshCw,
} from 'lucide-react';
import { RequestableUserRole, UserProfile } from '../../types';

interface PendingApprovalScreenProps {
  user: UserProfile;
  onSignOut: () => void;
  onReapply?: () => Promise<void>;
}

export const PendingApprovalScreen: React.FC<PendingApprovalScreenProps> = ({
  user,
  onSignOut,
  onReapply,
}) => {
  const [isReapplying, setIsReapplying] = React.useState(false);
  const [reapplySuccess, setReapplySuccess] = React.useState(false);
  const isRejected = user.approvalStatus === 'rejected';
  const requestedRole: RequestableUserRole =
    user.requestedRole ||
    (user.role === 'Director'
      ? 'Director'
      : user.role === 'Faculty'
      ? 'Faculty'
      : 'Student');
  const isDirector = requestedRole === 'Director';
  const isStudent = requestedRole === 'Student';

  const handleReapply = async () => {
    if (!onReapply) return;
    setIsReapplying(true);
    try {
      await onReapply();
      setReapplySuccess(true);
    } finally {
      setIsReapplying(false);
    }
  };

  return (
    <div
      data-overscroll-container="page"
      className="min-h-[100dvh] h-[100dvh] w-full overflow-y-auto overscroll-contain bg-gradient-to-br from-slate-100 via-slate-50 to-indigo-50/70 dark:from-[#111317] dark:via-[#1a1e25] dark:to-[#222834] flex items-center justify-center p-4 sm:p-6"
    >
      <div
        data-overscroll-content="true"
        className="w-full max-w-lg bg-white dark:bg-[#1e242e] rounded-2xl border border-slate-200 dark:border-slate-700/80 shadow-xl overflow-hidden"
      >
        {/* Top Accent Banner */}
        <div
          className={`px-6 py-5 border-b ${
            isRejected
              ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-200/80 dark:border-rose-800/50'
              : 'bg-amber-50 dark:bg-amber-950/25 border-amber-200/80 dark:border-amber-800/50'
          }`}
        >
          <div className="flex items-start gap-3.5">
            <div
              className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 border ${
                isRejected
                  ? 'bg-rose-100 dark:bg-rose-900/40 text-rose-600 dark:text-rose-300 border-rose-200 dark:border-rose-700/60'
                  : 'bg-amber-100 dark:bg-amber-900/40 text-amber-600 dark:text-amber-300 border-amber-200 dark:border-amber-700/60'
              }`}
            >
              {isRejected ? <XCircle className="w-6 h-6" /> : <Clock className="w-6 h-6" />}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider border ${
                    isRejected
                      ? 'bg-rose-100 dark:bg-rose-900/50 text-rose-700 dark:text-rose-200 border-rose-300/70 dark:border-rose-700'
                      : 'bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-200 border-amber-300/70 dark:border-amber-700'
                  }`}
                >
                  {isRejected ? 'Access Declined' : 'Pending Admin Approval'}
                </span>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold border ${
                    isDirector
                      ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-400/40'
                      : isStudent
                      ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-400/40'
                      : 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-400/40'
                  }`}
                >
                  {isDirector ? (
                    <Crown className="w-3 h-3" />
                  ) : isStudent ? (
                    <GraduationCap className="w-3 h-3" />
                  ) : (
                    <UserCheck className="w-3 h-3" />
                  )}
                  <span>{requestedRole} Portal</span>
                </span>
              </div>
              <h1 className="text-lg font-extrabold text-slate-900 dark:text-white mt-1.5">
                {isRejected
                  ? `${requestedRole} Access Request Not Approved`
                  : `Awaiting Administrator Verification`}
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                {isRejected
                  ? `The university administrator has declined your request to join as ${requestedRole}.`
                  : `To keep campus data secure, every ${requestedRole} account requires approval from the Administrator before portal access is granted.`}
              </p>
            </div>
          </div>
        </div>

        {/* Request Details */}
        <div className="p-6 space-y-4">
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/70 p-4 space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-500 dark:text-slate-400">Applicant Name</span>
              <span className="font-bold text-slate-900 dark:text-white text-right">{user.name}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                <Mail className="w-3.5 h-3.5" /> Email
              </span>
              <span className="font-semibold text-slate-800 dark:text-slate-200 text-right break-all">
                {user.email}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-500 dark:text-slate-400">Requested Role</span>
              <span className="font-bold text-indigo-700 dark:text-indigo-300">{requestedRole}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                <Building2 className="w-3.5 h-3.5" /> Department
              </span>
              <span className="font-semibold text-slate-800 dark:text-slate-200 text-right">
                {user.department || 'Computer Science & Engineering'}
              </span>
            </div>
            {user.idNumber && (
              <div className="flex items-center justify-between gap-3">
                <span className="text-slate-500 dark:text-slate-400">Assigned ID</span>
                <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                  {user.idNumber}
                </span>
              </div>
            )}
          </div>

          {isRejected && user.rejectedReason && (
            <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 flex items-start gap-2.5 text-xs text-rose-800 dark:text-rose-200">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
              <div>
                <p className="font-bold">Administrator Note</p>
                <p className="mt-0.5 leading-relaxed">{user.rejectedReason}</p>
              </div>
            </div>
          )}

          {!isRejected && (
            <div className="p-3.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-800/50 flex items-start gap-2.5 text-xs text-indigo-900 dark:text-indigo-200">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-indigo-600 dark:text-indigo-400" />
              <p className="leading-relaxed">
                Your request has been delivered to the Administrator&apos;s{' '}
                <strong>Notifications &rarr; All Requests</strong> queue. As soon as your account is
                approved, this screen will unlock your {requestedRole} portal automatically.
              </p>
            </div>
          )}

          {reapplySuccess && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200 font-medium">
              Your access request has been re-submitted to the Administrator for review.
            </div>
          )}

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-700/70">
            {isRejected && onReapply && (
              <button
                type="button"
                disabled={isReapplying}
                onClick={handleReapply}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white text-xs font-bold transition-colors cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isReapplying ? 'animate-spin' : ''}`} />
                <span>{isReapplying ? 'Submitting...' : 'Request Review Again'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-700 dark:hover:bg-slate-600 text-white text-xs font-bold transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Search,
  Bell,
  HelpCircle,
  Calendar,
  User,
  CheckCircle2,
  XCircle,
  Menu,
  ChevronRight,
  ChevronDown,
  Home,
  Palette,
  Crown,
  UserCheck,
  GraduationCap,
  BookOpen,
  Filter,
  Check,
  X,
  ExternalLink,
  Loader2,
  Trash2,
  Mail,
} from 'lucide-react';
import { UserProfile, ERPModuleId } from '../../types';
import { useERP } from '../../context/ERPContext';
import { cn } from '../../lib/utils';
import { ThemeToggleButton } from '../common/ThemeToggleButton';
import {
  getGoogleFormsAccessToken,
  signInGoogleForms,
} from '../../services/googleFormsService';
import {
  formatRealTimestamp,
  formatFullTooltipTimestamp,
  parseTimestampMs,
} from '../../utils/timeHelpers';

interface NavbarProps {
  user: UserProfile;
  onOpenSearch: () => void;
  onToggleAiDrawer: () => void;
  currentModule: ERPModuleId;
  onToggleSidebar?: () => void;
  onSelectModule?: (module: ERPModuleId) => void;
  isSidebarCollapsed?: boolean;
}

export const Navbar: React.FC<NavbarProps> = ({
  user,
  onOpenSearch,
  onToggleAiDrawer,
  currentModule,
  onToggleSidebar,
  onSelectModule,
  isSidebarCollapsed,
}) => {
  const [showNotificationMenu, setShowNotificationMenu] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const notificationMenuRef = useRef<HTMLDivElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const [selectedTerm, setSelectedTermState] = useState<string>(() => {
    try {
      return localStorage.getItem('omnicampus_selected_term') || 'Fall 2026';
    } catch {
      return 'Fall 2026';
    }
  });
  const setSelectedTerm = (term: string) => {
    setSelectedTermState(term);
    try {
      localStorage.setItem('omnicampus_selected_term', term);
      window.dispatchEvent(new CustomEvent('omnicampus:term-change', { detail: term }));
    } catch {
      // ignore storage errors
    }
  };
  useEffect(() => {
    const onTermChange = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      if (detail) setSelectedTermState(detail);
    };
    window.addEventListener('omnicampus:term-change', onTermChange);
    return () => window.removeEventListener('omnicampus:term-change', onTermChange);
  }, []);

  useEffect(() => {
    if (!showUserMenu && !showNotificationMenu) return;

    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (showUserMenu && userMenuRef.current && !userMenuRef.current.contains(target)) {
        setShowUserMenu(false);
      }
      if (
        showNotificationMenu &&
        notificationMenuRef.current &&
        !notificationMenuRef.current.contains(target)
      ) {
        setShowNotificationMenu(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowUserMenu(false);
        setShowNotificationMenu(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showUserMenu, showNotificationMenu]);
  const [notifTab, setNotifTab] = useState<'notifications' | 'requests'>('notifications');
  const [requestTypeFilter, setRequestTypeFilter] = useState<
    'all' | 'director' | 'faculty' | 'student_signup' | 'student_registration' | 'lecture_cover'
  >('all');
  const [requestStatusFilter, setRequestStatusFilter] = useState<
    'all' | 'pending' | 'approved' | 'rejected'
  >('pending');
  const [processingRequestId, setProcessingRequestId] = useState<string | null>(null);
  const [confirmDeleteItemId, setConfirmDeleteItemId] = useState<string | null>(null);
  const [confirmApproveItemId, setConfirmApproveItemId] = useState<string | null>(null);
  const [requestActionFeedback, setRequestActionFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const {
    notifications,
    clearNotifications,
    markNotificationAsRead,
    role,
    currentUser,
    roleRequests,
    approveRoleRequest,
    rejectRoleRequest,
    deleteRoleRequest,
    admissions,
    deleteAdmission,
    onboardAndEmailRegisteredStudent,
    lecturePlans,
  } = useERP();

  // Filter and sort notifications relevant to current user (newest first by real arrival timestamp)
  const userNotifications = React.useMemo(() => {
    const filtered = notifications.filter((n) => {
      if (!n.recipientRole || n.recipientRole === 'All') return true;
      if (role === 'Student') {
        if (n.recipientRole !== 'Student') return false;
        if (n.recipientId && currentUser.idNumber && n.recipientId !== currentUser.idNumber) {
          return false;
        }
        return true;
      }
      if (role === 'Faculty' || role === 'Director') {
        if (n.recipientRole !== 'Faculty' && n.recipientRole !== 'Director') return false;
        if (n.recipientId) {
          const target = n.recipientId.toLowerCase().trim();
          const myEmail = (currentUser.email || '').toLowerCase().trim();
          const myUid = (currentUser.uid || '').toLowerCase().trim();
          const myId = (currentUser.idNumber || '').toLowerCase().trim();
          if (target !== myEmail && target !== myUid && target !== myId) {
            return false;
          }
        }
        return true;
      }
      return n.recipientRole === role;
    });

    return [...filtered].sort((a, b) => {
      const ta = parseTimestampMs(a.timestamp || a.createdAt || a.metadata?.createdAt || a.time);
      const tb = parseTimestampMs(b.timestamp || b.createdAt || b.metadata?.createdAt || b.time);
      return tb - ta;
    });
  }, [notifications, role, currentUser.idNumber, currentUser.email, currentUser.uid]);

  // Build unified Admin "All Requests" feed across Director/Faculty/Student signups, Student QR Registrations, and Lecture Cover requests
  type UnifiedRequestItem = {
    id: string;
    category: 'director' | 'faculty' | 'student_signup' | 'student_registration' | 'lecture_cover';
    status: 'pending' | 'approved' | 'rejected';
    title: string;
    subtitle: string;
    meta: string;
    timestamp: string;
    email?: string;
    roleRequestId?: string;
    admissionId?: string;
    requestedRoleLabel?: string;
    targetModule?: ERPModuleId;
  };

  const allAdminRequests: UnifiedRequestItem[] = React.useMemo(() => {
    if (role !== 'Admin') return [];
    const items: UnifiedRequestItem[] = [];

    // 1. All Account Creation / Sign-Up Requests (Director, Faculty, Student)
    roleRequests.forEach((req) => {
      const category =
        req.requestedRole === 'Director'
          ? 'director'
          : req.requestedRole === 'Faculty'
          ? 'faculty'
          : 'student_signup';
      items.push({
        id: `role-${req.id}`,
        category,
        status: req.status,
        title: req.name,
        subtitle: `${req.email} · ${req.department || 'Campus'}`,
        meta: `${req.requestedRole} Account Request (${req.employeeId || 'New Account'})`,
        timestamp: req.createdAt || '',
        email: req.email,
        roleRequestId: req.id,
        requestedRoleLabel: req.requestedRole,
      });
    });

    // 2. Student Registration Requests (Google Form / QR intake & pending applications)
    admissions
      .filter((cand) => cand.source === 'Google Form' || cand.stage === 'Applied')
      .forEach((cand) => {
        const mappedStatus: 'pending' | 'approved' | 'rejected' =
          cand.stage === 'Rejected'
            ? 'rejected'
            : cand.registrationEmailStatus === 'Sent' || cand.stage === 'Enrolled'
            ? 'approved'
            : 'pending';
        items.push({
          id: `adm-${cand.id}`,
          category: 'student_registration',
          status: mappedStatus,
          title: cand.candidateName,
          subtitle: `${cand.email || 'No email'} · ${cand.programApplied}`,
          meta:
            cand.source === 'Google Form'
              ? `QR Form Registration · ${cand.stage}`
              : `Admission Application · ${cand.stage}`,
          timestamp: cand.submittedAt || cand.appliedDate || '',
          email: cand.email,
          admissionId: cand.id,
          targetModule: 'admissions',
        });
      });

    // 3. Faculty Lecture Cover / Substitute Requests
    lecturePlans
      .filter((lp) => lp.substituteStatus === 'requested' || lp.substituteStatus === 'accepted')
      .forEach((lp) => {
        items.push({
          id: `sub-${lp.id}`,
          category: 'lecture_cover',
          status: lp.substituteStatus === 'accepted' ? 'approved' : 'pending',
          title: `${lp.facultyName} — ${lp.topicName}`,
          subtitle: `${lp.courseCode || lp.courseTitle || 'Lecture'} · ${lp.date}${lp.timeSlot ? ` (${lp.timeSlot})` : ''}`,
          meta:
            lp.substituteStatus === 'accepted'
              ? `Covered by ${lp.substituteFacultyName || 'Faculty'}`
              : `Cover Requested${lp.substituteReason ? `: ${lp.substituteReason}` : ''}`,
          timestamp: lp.substituteRequestedAt || lp.updatedAt || lp.createdAt || '',
          targetModule: 'lectureplan',
        });
      });

    items.sort((a, b) => parseTimestampMs(b.timestamp) - parseTimestampMs(a.timestamp));
    return items;
  }, [role, roleRequests, admissions, lecturePlans]);

  const pendingRequestsCount = React.useMemo(
    () => allAdminRequests.filter((r) => r.status === 'pending').length,
    [allAdminRequests]
  );

  const pendingRoleRequestsCount = React.useMemo(
    () => roleRequests.filter((r) => r.status === 'pending').length,
    [roleRequests]
  );

  const filteredAdminRequests = React.useMemo(() => {
    return allAdminRequests.filter((item) => {
      const matchesType = requestTypeFilter === 'all' || item.category === requestTypeFilter;
      const matchesStatus = requestStatusFilter === 'all' || item.status === requestStatusFilter;
      return matchesType && matchesStatus;
    });
  }, [allAdminRequests, requestTypeFilter, requestStatusFilter]);

  const formatRequestActionError = (err: unknown, fallback: string): string => {
    if (err instanceof Error) {
      try {
        const parsed = JSON.parse(err.message);
        if (parsed && typeof parsed.error === 'string' && parsed.error.trim()) {
          return parsed.error;
        }
      } catch {
        // Plain error message
      }
      return err.message || fallback;
    }
    return fallback;
  };

  const handleApproveRequest = async (
    requestId: string,
    applicantName: string,
    requestedRole: string,
    sendMail = true
  ) => {
    setConfirmApproveItemId(null);
    setProcessingRequestId(requestId);
    setRequestActionFeedback(null);
    try {
      let gmailToken: string | undefined;
      if (sendMail) {
        gmailToken = getGoogleFormsAccessToken() || undefined;
        if (!gmailToken) {
          try {
            const authRes = await signInGoogleForms(currentUser?.email || undefined);
            gmailToken = authRes.accessToken;
          } catch {
            // Proceed with approval and Firebase password-reset link even if Gmail popup is dismissed
          }
        }
      }

      const result = await approveRoleRequest(requestId, {
        workspaceAccessToken: gmailToken,
        sendApprovalEmail: sendMail,
        sendPasswordResetLink: sendMail,
      });

      const mailSuffix = result?.emailSent
        ? ' Approval email & login/password link dispatched.'
        : result?.emailWarning
        ? ` (${result.emailWarning})`
        : '';

      setRequestActionFeedback({
        type: 'success',
        message: `Approved ${applicantName} as ${requestedRole}.${mailSuffix}`,
      });
      window.setTimeout(() => setRequestActionFeedback(null), 4500);
    } catch (err) {
      setRequestActionFeedback({
        type: 'error',
        message: `Approval failed: ${formatRequestActionError(
          err,
          'Could not approve this request. Please check your connection and try again.'
        )}`,
      });
    } finally {
      setProcessingRequestId(null);
    }
  };

  const handleApproveAdmissionRequest = async (admissionId: string, candidateName: string) => {
    const candidate = admissions.find((c) => c.id === admissionId);
    if (!candidate) return;
    setConfirmApproveItemId(null);
    setProcessingRequestId(admissionId);
    setRequestActionFeedback(null);
    try {
      let gmailToken = getGoogleFormsAccessToken() || undefined;
      if (!gmailToken) {
        const authRes = await signInGoogleForms(currentUser?.email || undefined);
        gmailToken = authRes.accessToken;
      }
      const res = await onboardAndEmailRegisteredStudent(candidate, gmailToken);
      if (res.ok && res.emailSent) {
        setRequestActionFeedback({
          type: 'success',
          message: `Approved ${candidateName} & emailed login password and Login Page URL.`,
        });
        window.setTimeout(() => setRequestActionFeedback(null), 4500);
      } else {
        setRequestActionFeedback({
          type: 'error',
          message: res.error || `Could not email login credentials to ${candidateName}.`,
        });
      }
    } catch (err) {
      setRequestActionFeedback({
        type: 'error',
        message: formatRequestActionError(
          err,
          `Could not approve and email ${candidateName}. Please try again.`
        ),
      });
    } finally {
      setProcessingRequestId(null);
    }
  };

  const handleRejectRequest = async (requestId: string, applicantName: string) => {
    setProcessingRequestId(requestId);
    setRequestActionFeedback(null);
    try {
      await rejectRoleRequest(requestId);
      setRequestActionFeedback({
        type: 'success',
        message: `Declined ${applicantName}'s access request.`,
      });
      window.setTimeout(() => setRequestActionFeedback(null), 3500);
    } catch (err) {
      setRequestActionFeedback({
        type: 'error',
        message: `Action failed: ${formatRequestActionError(
          err,
          'Could not decline this request. Please try again.'
        )}`,
      });
    } finally {
      setProcessingRequestId(null);
    }
  };

  const handleDeleteApprovalItem = async (req: UnifiedRequestItem) => {
    const targetId = req.roleRequestId || req.admissionId || req.id;
    setConfirmDeleteItemId(null);
    setProcessingRequestId(targetId);
    setRequestActionFeedback(null);
    try {
      if (req.roleRequestId) {
        await deleteRoleRequest(req.roleRequestId);
      } else if (req.admissionId) {
        await deleteAdmission(req.admissionId);
      }
      setRequestActionFeedback({
        type: 'success',
        message: `Permanently deleted ${req.title} from the database.`,
      });
      window.setTimeout(() => setRequestActionFeedback(null), 3500);
    } catch (err) {
      setRequestActionFeedback({
        type: 'error',
        message: `Delete failed: ${formatRequestActionError(
          err,
          'Could not delete this approval record. Please try again.'
        )}`,
      });
    } finally {
      setProcessingRequestId(null);
    }
  };

  const unreadCount = userNotifications.filter((n) => !n.read).length;
  const bellBadgeCount = role === 'Admin' ? unreadCount + pendingRoleRequestsCount : unreadCount;

  const moduleNames: Record<ERPModuleId, string> = {
    dashboard: 'Dashboard Overview',
    profile: 'User Profile & Account',
    students: 'Student Directory',
    faculty: 'Faculty Directory',
    admissions: 'Admissions Desk',
    academics: 'Academics & Syllabus',
    lectureplan: 'Lecture Plan',
    attendance: 'Attendance Register',
    timetable: 'Class Timetable',
    exams: 'Examinations',
    results: 'Results & Grades',
    notices: 'Notices & Circulars',
    performance: 'Performance Analytics',
    finance: 'Finance & Invoicing',
    library: 'Library Catalog',
    hostel: 'Hostel & Accommodations',
    hr: 'HR & Staffing',
    documents: 'Document Vault',
    userfiles: 'Cloud Storage',
    reports: 'Analytics Reports',
    settings: 'System Settings',
  };

  const getSectionName = (mod: ERPModuleId): string => {
    if (mod === 'dashboard') return 'Overview';
    if (['students', 'admissions', 'faculty'].includes(mod)) return 'Front Desk';
    if (['academics', 'lectureplan', 'timetable', 'attendance', 'exams', 'results', 'notices', 'performance'].includes(mod)) return 'Academics';
    if (['finance', 'library', 'hostel'].includes(mod)) return 'Services';
    return 'Admin';
  };

  return (
    <header
      id="top-navbar"
      className="pointer-events-auto relative h-12 sm:h-16 w-full rounded-2xl sm:rounded-3xl bg-transparent border border-white/65 dark:border-white/15 px-2 sm:px-4 md:px-5 flex items-center justify-between gap-1 sm:gap-2 shrink-0 transition-colors duration-200"
    >
      {/* Left section: Toggle Hamburger + Breadcrumbs / Current Module */}
      <div className="flex items-center gap-1 sm:gap-2 min-w-0 flex-1 md:flex-initial md:shrink-0 relative z-10">
        {/* Sidebar Collapse / Mobile Drawer Toggle Button */}
        {onToggleSidebar && (
          <button
            type="button"
            onClick={onToggleSidebar}
            id="navbar-toggle-sidebar"
            className="p-1.5 sm:p-2 rounded-xl text-slate-600 dark:text-[#a3f7bf] hover:text-slate-900 dark:hover:text-white hover:bg-white/60 dark:hover:bg-[#354146] transition-colors cursor-pointer shrink-0"
            title={isSidebarCollapsed ? 'Expand sidebar' : 'Toggle navigation menu'}
            aria-label="Toggle navigation menu"
          >
            <Menu className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
        )}

        {/* Desktop Breadcrumb Trail */}
        <div className="hidden lg:flex items-center gap-1 text-xs text-slate-400 dark:text-[#8ea1a5] min-w-0 max-w-[240px] xl:max-w-[360px]">
          <button
            onClick={() => onSelectModule && onSelectModule('dashboard')}
            className="flex items-center gap-1 text-slate-500 dark:text-[#a3f7bf] hover:text-brand dark:hover:text-white transition-colors cursor-pointer shrink-0"
          >
            <Home className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Home</span>
          </button>
          <ChevronRight className="w-3 h-3 text-slate-300 dark:text-[#55666d] shrink-0" />
          {currentModule === 'lectureplan' ? (
            <>
              <button
                onClick={() => onSelectModule && onSelectModule('timetable')}
                className="text-slate-500 dark:text-[#a3f7bf] hover:text-brand dark:hover:text-white transition-colors cursor-pointer shrink-0 truncate"
              >
                Class Timetable
              </button>
              <ChevronRight className="w-3 h-3 text-slate-300 dark:text-[#55666d] shrink-0" />
              <span className="font-bold text-slate-900 dark:text-white truncate">{moduleNames[currentModule]}</span>
            </>
          ) : (
            <span className="font-bold text-slate-900 dark:text-white truncate">{moduleNames[currentModule]}</span>
          )}
        </div>

        {/* Mobile & Tablet Current Module Chip */}
        <div className="lg:hidden flex items-center min-w-0 flex-1">
          <span className="px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-lg bg-white/70 dark:bg-[#354146] border border-slate-300/70 dark:border-[#55666d] text-slate-800 dark:text-white text-[11px] sm:text-xs font-bold truncate max-w-full sm:max-w-[220px] shadow-2xs">
            {moduleNames[currentModule]}
          </span>
        </div>
      </div>

      {/* Expanded Central Global Search Bar */}
      <div className="hidden md:flex flex-1 min-w-[100px] max-w-[200px] lg:max-w-xs xl:max-w-md mx-1 sm:mx-2 items-center relative z-10">
        <button
          id="global-search-trigger"
          onClick={onOpenSearch}
          className="w-full flex items-center justify-between gap-2 px-3 py-1.5 bg-white/80 dark:bg-[#354146] hover:bg-white dark:hover:bg-[#435055] text-slate-500 dark:text-[#a3f7bf] rounded-xl text-xs transition-all border border-slate-300/70 dark:border-[#55666d] cursor-pointer text-left shadow-2xs group"
        >
          <div className="flex items-center gap-2 min-w-0 truncate">
            <Search className="w-3.5 h-3.5 text-slate-400 dark:text-[#a3f7bf]/70 shrink-0 group-hover:text-slate-600 dark:group-hover:text-white transition-colors" />
            <span className="truncate font-normal text-slate-500 dark:text-slate-200">Search ERP...</span>
          </div>
          <kbd className="hidden lg:inline-block px-1.5 py-0.5 text-[9px] font-mono font-bold text-slate-500 dark:text-[#a3f7bf] bg-slate-100 dark:bg-[#435055] border border-slate-200 dark:border-[#55666d] rounded-md shrink-0">
            ⌘K
          </kbd>
        </button>
      </div>

      {/* Right section: Search (mobile), Term Selector, Theme Toggle, Campus Desk, Notifications, User Profile */}
      <div className="flex items-center gap-1 sm:gap-1.5 md:gap-2 shrink-0 relative z-10">
        {/* Mobile Search Button */}
        <button
          onClick={onOpenSearch}
          className="md:hidden p-1.5 sm:p-2 rounded-full text-slate-600 dark:text-[#a3f7bf] hover:text-slate-900 dark:hover:text-white hover:bg-white/80 dark:hover:bg-[#4e5c61] bg-white/60 dark:bg-[#354146] border border-slate-300/70 dark:border-[#55666d] transition-colors shrink-0 shadow-2xs"
          title="Search"
          aria-label="Search"
        >
          <Search className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
        </button>

        {/* Academic Term Selector (Large 2XL screens only) */}
        <div className="theme-dropdown-trigger hidden 2xl:flex items-center border rounded-full px-2.5 py-1 text-xs shadow-2xs shrink-0">
          <Calendar className="w-3 h-3 mr-1 text-brand" />
          <select
            id="term-selector"
            value={selectedTerm}
            onChange={(e) => setSelectedTerm(e.target.value)}
            aria-label="Academic Term"
            className="bg-transparent border-0 text-[11px] font-bold focus:outline-hidden cursor-pointer"
          >
            <option value="Fall 2026">Fall 2026</option>
            <option value="Spring 2027">Spring 2027</option>
          </select>
        </div>

        {/* Animated Day/Night Toggle Switch */}
        <div className="shrink-0 scale-[0.82] sm:scale-100 origin-center -mx-1 sm:mx-0">
          <ThemeToggleButton size="sm" />
        </div>

        {/* Campus Operations & Help Desk */}
        <button
          id="ai-assistant-toggle-button"
          onClick={onToggleAiDrawer}
          title="Campus Operations & Institutional Guide"
          className="flex items-center gap-1 p-1.5 sm:px-2.5 sm:py-1.5 rounded-full bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold transition-all shadow-xs cursor-pointer border border-slate-700 shrink-0"
        >
          <HelpCircle className="w-3.5 h-3.5 text-slate-200 shrink-0" />
          <span className="hidden lg:inline text-[11px]">Campus Desk</span>
        </button>

        {/* Notification Bell */}
        <div ref={notificationMenuRef} className="relative shrink-0">
          <button
            id="notifications-button"
            onClick={() => {
              const nextOpen = !showNotificationMenu;
              setShowNotificationMenu(nextOpen);
              if (nextOpen && role === 'Admin' && pendingRoleRequestsCount > 0) {
                setNotifTab('requests');
              }
              setShowUserMenu(false);
            }}
            aria-label="Notifications"
            className="p-1.5 sm:p-2 rounded-full text-slate-600 dark:text-[#a3f7bf] hover:text-slate-900 dark:hover:text-white hover:bg-white/80 dark:hover:bg-[#4e5c61] border border-slate-300/70 dark:border-[#55666d] bg-white/60 dark:bg-[#354146] transition-colors relative cursor-pointer shadow-2xs shrink-0"
          >
            <Bell className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            {bellBadgeCount > 0 ? (
              <span className="absolute -top-0.5 -right-0.5 flex h-3.5 min-w-3.5 sm:h-4 sm:min-w-4 px-1 items-center justify-center rounded-full bg-brand text-[8px] sm:text-[9px] font-bold text-white ring-2 ring-white dark:ring-[#435055]">
                {bellBadgeCount > 9 ? '9+' : bellBadgeCount}
              </span>
            ) : user.unreadNotifications > 0 ? (
              <span className="absolute top-1 right-1 flex h-2 w-2 rounded-full bg-brand ring-2 ring-white dark:ring-[#435055]" />
            ) : null}
          </button>

          {/* Notification Menu Dropdown */}
          <AnimatePresence>
            {showNotificationMenu && (
              <motion.div
                id="notifications-dropdown"
                initial={{ opacity: 0, scale: 0.95, y: -4 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: -4 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className={cn(
                  'theme-dropdown-panel fixed inset-x-2 top-[60px] sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 w-auto max-h-[calc(100dvh-5rem)] overflow-y-auto overscroll-contain rounded-2xl shadow-xl border py-2 z-50 origin-top-right',
                  role === 'Admin' ? 'sm:w-[29rem]' : 'sm:w-96'
                )}
              >
                {/* Header */}
                <div className="flex items-center justify-between px-3.5 pb-2 border-b border-slate-100 dark:border-white/15">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-xs text-slate-800 dark:text-white">
                      {role === 'Admin' && notifTab === 'requests'
                        ? 'All Requests'
                        : 'Notifications Center'}
                    </span>
                    {notifTab === 'notifications' && unreadCount > 0 && (
                      <span className="text-[10px] font-bold bg-rose-100 dark:bg-rose-500/25 text-rose-700 dark:text-rose-200 px-2 py-0.5 rounded-full">
                        {unreadCount} new
                      </span>
                    )}
                    {role === 'Admin' && notifTab === 'requests' && pendingRequestsCount > 0 && (
                      <span className="text-[10px] font-bold bg-amber-100 dark:bg-amber-500/25 text-amber-800 dark:text-amber-200 px-2 py-0.5 rounded-full">
                        {pendingRequestsCount} pending
                      </span>
                    )}
                  </div>
                  {notifTab === 'notifications' && userNotifications.length > 0 && (
                    <button
                      onClick={() => clearNotifications()}
                      className="text-[11px] text-slate-500 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-300 font-semibold cursor-pointer transition-colors"
                    >
                      Clear all
                    </button>
                  )}
                </div>

                {/* Admin Tabs: Notifications vs All Requests */}
                {role === 'Admin' && (
                  <div className="px-3.5 py-2 border-b border-slate-100 dark:border-white/10 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setNotifTab('notifications')}
                      className={cn(
                        'flex-1 py-1.5 px-2.5 rounded-lg text-[11px] font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer',
                        notifTab === 'notifications'
                          ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                          : 'bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-white/15'
                      )}
                    >
                      <span>Notifications</span>
                      {unreadCount > 0 && (
                        <span className="px-1.5 py-0.2 rounded-full text-[9px] bg-rose-500 text-white">
                          {unreadCount}
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setNotifTab('requests')}
                      className={cn(
                        'flex-1 py-1.5 px-2.5 rounded-lg text-[11px] font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer',
                        notifTab === 'requests'
                          ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                          : 'bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-white/15'
                      )}
                    >
                      <span>All Requests</span>
                      {pendingRequestsCount > 0 && (
                        <span className="px-1.5 py-0.2 rounded-full text-[9px] bg-amber-500 text-white">
                          {pendingRequestsCount}
                        </span>
                      )}
                    </button>
                  </div>
                )}

                {/* TAB 1: ADMIN ALL REQUESTS SECTION WITH FILTERS */}
                {role === 'Admin' && notifTab === 'requests' ? (
                  <div className="flex flex-col">
                    {/* Request Filters */}
                    <div className="px-3.5 py-2.5 bg-slate-50/80 dark:bg-white/5 border-b border-slate-100 dark:border-white/10 space-y-2">
                      <div className="flex items-center gap-2">
                        <Filter className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <select
                          aria-label="Filter requests by type"
                          value={requestTypeFilter}
                          onChange={(e) =>
                            setRequestTypeFilter(
                              e.target.value as
                                | 'all'
                                | 'director'
                                | 'faculty'
                                | 'student_signup'
                                | 'student_registration'
                                | 'lecture_cover'
                            )
                          }
                          className="flex-1 text-[11px] font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 rounded-lg px-2 py-1 text-slate-700 dark:text-slate-100 focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
                        >
                          <option value="all">All Request Types ({allAdminRequests.length})</option>
                          <option value="director">
                            Director Sign-Up Requests (
                            {allAdminRequests.filter((r) => r.category === 'director').length})
                          </option>
                          <option value="faculty">
                            Faculty Sign-Up Requests (
                            {allAdminRequests.filter((r) => r.category === 'faculty').length})
                          </option>
                          <option value="student_signup">
                            Student Sign-Up Requests (
                            {allAdminRequests.filter((r) => r.category === 'student_signup').length})
                          </option>
                          <option value="student_registration">
                            Student QR Registrations (
                            {allAdminRequests.filter((r) => r.category === 'student_registration').length}
                            )
                          </option>
                          <option value="lecture_cover">
                            Lecture Cover Requests (
                            {allAdminRequests.filter((r) => r.category === 'lecture_cover').length})
                          </option>
                        </select>
                      </div>

                      <div className="grid grid-cols-4 gap-1">
                        {(
                          [
                            { id: 'pending', label: 'Pending' },
                            { id: 'approved', label: 'Approved' },
                            { id: 'rejected', label: 'Rejected' },
                            { id: 'all', label: 'All' },
                          ] as const
                        ).map((st) => (
                          <button
                            key={st.id}
                            type="button"
                            onClick={() => setRequestStatusFilter(st.id)}
                            className={cn(
                              'py-1 px-1.5 rounded-md text-[10px] font-bold transition-colors cursor-pointer',
                              requestStatusFilter === st.id
                                ? 'bg-indigo-600 text-white shadow-2xs'
                                : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                            )}
                          >
                            {st.label}
                          </button>
                        ))}
                      </div>

                      {requestActionFeedback && (
                        <div
                          className={cn(
                            'px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5',
                            requestActionFeedback.type === 'error'
                              ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-200'
                              : 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-200'
                          )}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>{requestActionFeedback.message}</span>
                        </div>
                      )}
                    </div>

                    {/* Filtered Requests List */}
                    <div className="divide-y divide-slate-100 dark:divide-white/10 max-h-80 overflow-y-auto">
                      {filteredAdminRequests.length === 0 ? (
                        <div className="p-6 text-center">
                          <p className="text-xs font-semibold text-slate-600 dark:text-slate-200">
                            No matching requests
                          </p>
                          <p className="text-[11px] text-slate-400 dark:text-slate-300 mt-1">
                            Try switching the request type or status filter above.
                          </p>
                        </div>
                      ) : (
                        filteredAdminRequests.map((req) => {
                          const isRoleReq =
                            (req.category === 'director' ||
                              req.category === 'faculty' ||
                              req.category === 'student_signup') &&
                            Boolean(req.roleRequestId);
                          const isStudentRegReq =
                            req.category === 'student_registration' && Boolean(req.admissionId);
                          const hasValidStudentRegEmail = Boolean(
                            req.email &&
                              req.email.includes('@') &&
                              req.email.trim().toLowerCase() !== 'not-provided@email.com'
                          );
                          const canDelete = isRoleReq || isStudentRegReq;
                          const isBusy =
                            processingRequestId === req.roleRequestId ||
                            processingRequestId === req.admissionId;
                          const isConfirmingDelete = confirmDeleteItemId === req.id;
                          const isConfirmingApprove = confirmApproveItemId === req.id;
                          const roleLabel =
                            req.requestedRoleLabel ||
                            (req.category === 'director'
                              ? 'Director'
                              : req.category === 'faculty'
                              ? 'Faculty'
                              : 'Student');

                          return (
                            <div
                              key={req.id}
                              className="p-3 hover:bg-slate-50/80 dark:hover:bg-white/5 transition-colors space-y-2"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex items-start gap-2 min-w-0">
                                  <div
                                    className={cn(
                                      'w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 border',
                                      req.category === 'director'
                                        ? 'bg-amber-50 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-500/30'
                                        : req.category === 'faculty'
                                        ? 'bg-indigo-50 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-500/30'
                                        : req.category === 'student_signup'
                                        ? 'bg-cyan-50 dark:bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 border-cyan-200 dark:border-cyan-500/30'
                                        : req.category === 'student_registration'
                                        ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30'
                                        : 'bg-sky-50 dark:bg-sky-500/20 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-500/30'
                                    )}
                                  >
                                    {req.category === 'director' ? (
                                      <Crown className="w-3.5 h-3.5" />
                                    ) : req.category === 'faculty' ? (
                                      <UserCheck className="w-3.5 h-3.5" />
                                    ) : req.category === 'student_signup' ||
                                      req.category === 'student_registration' ? (
                                      <GraduationCap className="w-3.5 h-3.5" />
                                    ) : (
                                      <BookOpen className="w-3.5 h-3.5" />
                                    )}
                                  </div>
                                  <div className="min-w-0">
                                    <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                      {req.title}
                                    </p>
                                    <p className="text-[11px] text-slate-500 dark:text-slate-300 truncate">
                                      {req.subtitle}
                                    </p>
                                    <p className="text-[10px] font-medium text-slate-400 dark:text-slate-400 mt-0.5 truncate">
                                      {req.meta}
                                    </p>
                                  </div>
                                </div>

                                <div className="flex flex-col items-end gap-1 shrink-0">
                                  <span
                                    className={cn(
                                      'px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wide border',
                                      req.status === 'pending'
                                        ? 'bg-amber-50 dark:bg-amber-500/20 text-amber-800 dark:text-amber-200 border-amber-200 dark:border-amber-500/40'
                                        : req.status === 'approved'
                                        ? 'bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-200 border-emerald-200 dark:border-emerald-500/40'
                                        : 'bg-rose-50 dark:bg-rose-500/20 text-rose-700 dark:text-rose-200 border-rose-200 dark:border-rose-500/40'
                                    )}
                                  >
                                    {req.status}
                                  </span>
                                  {req.timestamp && (
                                    <span
                                      title={formatFullTooltipTimestamp(req.timestamp)}
                                      className="text-[10px] text-slate-400 dark:text-slate-300 whitespace-nowrap"
                                    >
                                      {formatRealTimestamp(req.timestamp)}
                                    </span>
                                  )}
                                </div>
                              </div>

                              {/* Inline Confirmation: Approve & Send Email */}
                              {isConfirmingApprove && (
                                <div className="ml-9 p-2 rounded-lg bg-emerald-50/90 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 space-y-1.5">
                                  <p className="text-[10px] font-semibold text-emerald-900 dark:text-emerald-200 leading-snug">
                                    Approve <strong>{req.title}</strong> and email Login Page URL +
                                    password / reset option to{' '}
                                    <span className="underline">{req.email || 'user'}</span>?
                                  </p>
                                  <div className="flex items-center justify-end gap-1.5">
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => setConfirmApproveItemId(null)}
                                      className="px-2 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 text-[10px] font-semibold text-slate-600 dark:text-slate-200 cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => {
                                        if (isRoleReq && req.roleRequestId) {
                                          void handleApproveRequest(
                                            req.roleRequestId,
                                            req.title,
                                            roleLabel,
                                            true
                                          );
                                        } else if (isStudentRegReq && req.admissionId) {
                                          void handleApproveAdmissionRequest(
                                            req.admissionId,
                                            req.title
                                          );
                                        }
                                      }}
                                      className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold cursor-pointer"
                                    >
                                      <Mail className="w-2.5 h-2.5" />
                                      <span>Confirm & Send Mail</span>
                                    </button>
                                  </div>
                                </div>
                              )}

                              {/* Inline Confirmation: Delete Approval */}
                              {isConfirmingDelete && (
                                <div className="ml-9 p-2 rounded-lg bg-rose-50/90 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 flex items-center justify-between gap-2">
                                  <span className="text-[10px] font-semibold text-rose-800 dark:text-rose-200">
                                    Delete this approval record?
                                  </span>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => setConfirmDeleteItemId(null)}
                                      className="px-2 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-600 text-[10px] font-semibold text-slate-600 dark:text-slate-200 cursor-pointer"
                                    >
                                      Cancel
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => void handleDeleteApprovalItem(req)}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-bold cursor-pointer"
                                    >
                                      <Trash2 className="w-2.5 h-2.5" />
                                      <span>Confirm Delete</span>
                                    </button>
                                  </div>
                                </div>
                              )}

                              {/* Inline Actions */}
                              <div className="flex flex-wrap items-center justify-end gap-1.5 pl-9">
                                {isRoleReq && req.status === 'pending' && req.roleRequestId && (
                                  <>
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => {
                                        setConfirmDeleteItemId(null);
                                        setConfirmApproveItemId(req.id);
                                      }}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-[10px] font-bold transition-colors cursor-pointer"
                                    >
                                      {isBusy ? (
                                        <Loader2 className="w-3 h-3 animate-spin" />
                                      ) : (
                                        <Check className="w-3 h-3" />
                                      )}
                                      <span>Approve & Mail</span>
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() =>
                                        handleRejectRequest(req.roleRequestId!, req.title)
                                      }
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-rose-50 dark:bg-rose-500/20 hover:bg-rose-100 dark:hover:bg-rose-500/30 disabled:opacity-50 text-rose-700 dark:text-rose-200 border border-rose-200 dark:border-rose-500/40 text-[10px] font-bold transition-colors cursor-pointer"
                                    >
                                      <X className="w-3 h-3" />
                                      <span>Reject</span>
                                    </button>
                                  </>
                                )}

                                {isRoleReq && req.status === 'rejected' && req.roleRequestId && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => {
                                      setConfirmDeleteItemId(null);
                                      setConfirmApproveItemId(req.id);
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-[10px] font-bold transition-colors cursor-pointer"
                                  >
                                    <Check className="w-3 h-3" />
                                    <span>Approve & Mail</span>
                                  </button>
                                )}

                                {isStudentRegReq &&
                                  req.status === 'pending' &&
                                  hasValidStudentRegEmail && (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => {
                                        setConfirmDeleteItemId(null);
                                        setConfirmApproveItemId(req.id);
                                      }}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-[10px] font-bold transition-colors cursor-pointer"
                                    >
                                      {isBusy ? (
                                        <Loader2 className="w-3 h-3 animate-spin" />
                                      ) : (
                                        <Mail className="w-3 h-3" />
                                      )}
                                      <span>Approve & Send Mail</span>
                                    </button>
                                  )}

                                {req.targetModule && onSelectModule && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onSelectModule(req.targetModule!);
                                      setShowNotificationMenu(false);
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/20 text-slate-700 dark:text-slate-100 text-[10px] font-bold transition-colors cursor-pointer"
                                  >
                                    <span>
                                      {req.targetModule === 'admissions'
                                        ? 'Review in Admissions'
                                        : 'Open Lecture Plan'}
                                    </span>
                                    <ExternalLink className="w-2.5 h-2.5" />
                                  </button>
                                )}

                                {canDelete && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => {
                                      setConfirmApproveItemId(null);
                                      setConfirmDeleteItemId(
                                        isConfirmingDelete ? null : req.id
                                      );
                                    }}
                                    title="Delete approval"
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-slate-500 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-500/20 border border-transparent hover:border-rose-200 dark:hover:border-rose-500/30 disabled:opacity-50 text-[10px] font-bold transition-colors cursor-pointer"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                    <span>Delete</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                ) : (
                  /* TAB 2: STANDARD NOTIFICATIONS LIST */
                  <div className="divide-y divide-slate-100 dark:divide-white/10 max-h-72 overflow-y-auto">
                    {userNotifications.length === 0 ? (
                      <div className="p-5 text-center">
                        <p className="text-xs text-slate-500 dark:text-slate-200 font-semibold">
                          No new notifications
                        </p>
                        <p className="text-[11px] text-slate-400 dark:text-slate-300 mt-0.5">
                          Attendance alerts and system notices will appear here.
                        </p>
                      </div>
                    ) : (
                      userNotifications.map((item) => (
                        <div
                          key={item.id}
                          onClick={() => {
                            markNotificationAsRead(item.id);
                            if (
                              role === 'Admin' &&
                              (item.type === 'role_request' || item.id.startsWith('role-req-'))
                            ) {
                              setNotifTab('requests');
                              setRequestTypeFilter('all');
                              setRequestStatusFilter('pending');
                            }
                          }}
                          className={`p-3 hover:bg-slate-50 dark:hover:bg-white/10 transition-colors cursor-pointer ${
                            !item.read ? 'bg-brand-light/60' : ''
                          }`}
                        >
                          <div className="flex items-start justify-between gap-1">
                            <div className="flex items-center gap-2 flex-1 min-w-0">
                              {item.metadata?.status === 'Present' || item.metadata?.status === 'Covered' ? (
                                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-300 shrink-0" />
                              ) : item.metadata?.status === 'Absent' || item.metadata?.status === 'Missed' ? (
                                <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-300 shrink-0" />
                              ) : (
                                <span className="w-2 h-2 rounded-full bg-brand shrink-0" />
                              )}
                              <p className="text-xs font-bold text-slate-800 dark:text-white truncate">
                                {item.title}
                              </p>
                            </div>
                            <span
                              title={formatFullTooltipTimestamp(
                                item.timestamp || item.createdAt || item.metadata?.createdAt || item.time
                              )}
                              className="text-[10px] text-slate-400 dark:text-slate-300 shrink-0 whitespace-nowrap"
                            >
                              {formatRealTimestamp(
                                item.timestamp || item.createdAt || item.metadata?.createdAt,
                                item.time
                              )}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-600 dark:text-slate-200 mt-1 line-clamp-2 leading-relaxed pl-6">
                            {item.desc}
                          </p>
                          {item.metadata?.status && (
                            <div className="mt-1.5 pl-6 flex items-center gap-1.5">
                              <span
                                className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                                  item.metadata.status === 'Present' || item.metadata.status === 'Covered'
                                    ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-200 border-emerald-300 dark:border-emerald-400/40'
                                    : item.metadata.status === 'Cover Requested'
                                    ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-200 border-amber-300 dark:border-amber-400/40'
                                    : 'bg-rose-100 dark:bg-rose-500/20 text-rose-800 dark:text-rose-200 border-rose-300 dark:border-rose-400/40'
                                }`}
                              >
                                {item.metadata.status}
                              </span>
                              {item.metadata.courseCode && (
                                <span className="text-[10px] text-slate-500 dark:text-slate-300 font-mono">
                                  {item.metadata.courseCode}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* User Account Menu with Settings & Profile */}
        <div ref={userMenuRef} className="relative shrink-0">
          <button
            id="navbar-profile-trigger"
            onClick={() => {
              setShowUserMenu(!showUserMenu);
              setShowNotificationMenu(false);
            }}
            className="flex items-center gap-1.5 sm:gap-2 p-1 sm:px-2 py-1 rounded-xl bg-white/60 dark:bg-[#354146] hover:bg-white dark:hover:bg-[#4e5c61] transition-all cursor-pointer border border-slate-300/60 dark:border-[#55666d] shadow-2xs shrink-0"
            title={`Account: ${currentUser.name}`}
          >
            <div className="relative shrink-0">
              <img
                src={currentUser.avatar}
                alt={currentUser.name}
                className="w-6 h-6 sm:w-8 sm:h-8 rounded-lg object-cover ring-1 ring-slate-200 dark:ring-[#55666d]"
              />
              <span className="absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full bg-[#29a19c] border border-white dark:border-[#435055]" />
            </div>
            <div className="hidden xl:flex flex-col text-left">
              <span className="text-xs font-bold text-slate-900 dark:text-white leading-none truncate max-w-[90px]">
                {currentUser.name}
              </span>
              <span className="text-[10px] font-medium text-slate-400 dark:text-[#a3f7bf] leading-none mt-1">
                {currentUser.role}
              </span>
            </div>
            <ChevronDown className="w-3 h-3 text-slate-400 dark:text-[#8ea1a5] hidden sm:block shrink-0" />
          </button>

          {/* User Dropdown Menu with Palette 27323a */}
          <AnimatePresence>
            {showUserMenu && (
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: -4 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: -4 }}
                transition={{ duration: 0.15 }}
                className="theme-dropdown-panel fixed inset-x-2.5 top-[60px] sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 w-auto sm:w-60 max-h-[calc(100dvh-5rem)] overflow-y-auto overscroll-contain rounded-2xl shadow-xl border py-1.5 z-50 origin-top-right"
              >
                <div className="px-3.5 py-2 border-b border-slate-100 dark:border-white/15">
                  <p className="text-xs font-bold text-slate-900 dark:text-white truncate">{currentUser.name}</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-300 truncate">{currentUser.email}</p>
                </div>

                {/* Compact Academic Term Selector on < 2XL viewports */}
                <div className="2xl:hidden px-3 py-2 border-b border-slate-100 dark:border-white/15 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    <Calendar className="w-3.5 h-3.5 text-brand shrink-0" />
                    Term
                  </span>
                  <select
                    value={selectedTerm}
                    onChange={(e) => setSelectedTerm(e.target.value)}
                    aria-label="Academic Term"
                    className="bg-slate-100 dark:bg-[#354146] border border-slate-200 dark:border-white/15 rounded-lg px-2 py-1 text-[11px] font-bold text-slate-800 dark:text-white focus:outline-hidden cursor-pointer"
                  >
                    <option value="Fall 2026">Fall 2026</option>
                    <option value="Spring 2027">Spring 2027</option>
                  </select>
                </div>

                <div className="p-1 space-y-0.5">
                  <button
                    onClick={() => {
                      onSelectModule && onSelectModule('profile');
                      setShowUserMenu(false);
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/10 rounded-xl transition-colors text-left cursor-pointer"
                  >
                    <User className="w-4 h-4 text-slate-500 dark:text-slate-300" />
                    <span>My Profile</span>
                  </button>

                  <button
                    onClick={() => {
                      onSelectModule && onSelectModule('settings');
                      setShowUserMenu(false);
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-white/10 rounded-xl transition-colors text-left cursor-pointer"
                  >
                    <div className="p-1 rounded-md bg-brand-light text-brand">
                      <Palette className="w-3.5 h-3.5" />
                    </div>
                    <div className="flex flex-col">
                      <span className="font-semibold text-slate-800 dark:text-white">Theme & Settings</span>
                      <span className="text-[10px] text-slate-500 dark:text-slate-300">Change theme color & options</span>
                    </div>
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </header>
  );
};

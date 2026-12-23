import React, { useState, useEffect, useRef, lazy, Suspense, useCallback } from 'react';
import { motion, AnimatePresence, useIsPresent, useReducedMotion } from 'motion/react';
import { ERPModuleId } from './types';
import { ERPProvider, useERP } from './context/ERPContext';
import { DashboardLayoutProvider } from './context/DashboardLayoutContext';
import { Sidebar, navItems } from './components/layout/Sidebar';
import { Navbar } from './components/layout/Navbar';
import { MobileBottomNav } from './components/layout/MobileBottomNav';
import { pageTransitionVariants } from './utils/motion';
import { CampusSkeletonPreview } from './components/common/CampusSkeletonPreview';
import { ModuleSkeletonLoader } from './components/common/ModuleSkeletonLoader';
import { OmniCampusLandingSplash } from './components/common/OmniCampusLandingSplash';
import { useNetworkStatus } from './hooks/useNetworkStatus';
import { useGlobalElasticOverscroll } from './hooks/useOverscrollBounce';
import { GradientGreyBackground } from './components/common/GradientGreyBackground';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { extractQRScanParamsFromLocation } from './utils/qrAttendanceHelpers';
import {
  extractPortalLoginParamsFromLocation,
  type ExtractedPortalLoginParams,
} from './utils/portalUrlHelpers';
import { signOut } from 'firebase/auth';
import { auth } from './lib/firebase';
import { safeStorageGet, safeStorageRemove, safeStorageSet } from './utils/authHelpers';
import { LazyModules, prefetchModule, prefetchRoleModulesInIdle } from './utils/moduleLoader';

const OverviewDashboard = lazy(() =>
  import('./components/dashboard/OverviewDashboard').then((m) => ({
    default: m.OverviewDashboard,
  }))
);

const PENDING_QR_STORAGE_KEY = 'omnicampus_pending_qr_attendance';

// Code-split overlays & auth gates (loaded on demand)
const CommandDialog = lazy(() =>
  import('./components/layout/CommandDialog').then((m) => ({ default: m.CommandDialog }))
);
const AICampusAssistant = lazy(() =>
  import('./components/ai/AICampusAssistant').then((m) => ({ default: m.AICampusAssistant }))
);
const AuthScreen = lazy(() =>
  import('./components/auth/AuthScreen').then((m) => ({ default: m.AuthScreen }))
);
const PendingApprovalScreen = lazy(() =>
  import('./components/auth/PendingApprovalScreen').then((m) => ({ default: m.PendingApprovalScreen }))
);
const SetNewPasswordScreen = lazy(() =>
  import('./components/auth/SetNewPasswordScreen').then((m) => ({ default: m.SetNewPasswordScreen }))
);
const QRStudentVerificationPage = lazy(() =>
  import('./components/modules/attendance/QRStudentVerificationPage').then((m) => ({
    default: m.QRStudentVerificationPage,
  }))
);

const {
  StudentsModule,
  FacultyModule,
  AdmissionsModule,
  AcademicsModule,
  LecturePlanModule,
  AttendanceModule,
  TimetableModule,
  ExamsModule,
  ResultsModule,
  NoticesModule,
  StudentPerformanceAnalyticsDashboard,
  FinanceModule,
  LibraryModule,
  HostelModule,
  HRModule,
  DocumentsModule,
  ReportsModule,
  SettingsModule,
  UserFilesModule,
  ProfileModule,
} = LazyModules;

const FullScreenChunkFallback: React.FC = () => (
  <CampusSkeletonPreview reason="loading" />
);

type TopLevelScreenKey =
  | 'resetPassword'
  | 'offline'
  | 'loading'
  | 'auth'
  | 'pending'
  | 'firstLogin'
  | 'qr'
  | 'erp';

const PAGE_MORPH_EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];

/**
 * Smooth full-screen transforming stage between landing splash, login window, and ERP pages.
 * Uses pure GPU-composited transform + opacity (no full-screen blur shader) for zero-lag 60fps flow,
 * and clears inline transform once settled so `position: fixed` overlays keep their viewport bounds.
 */
const PageTransformStage: React.FC<{
  screenKey: TopLevelScreenKey;
  fromSplash: boolean;
  readyToReveal: boolean;
  children: React.ReactNode;
}> = ({ screenKey, fromSplash, readyToReveal, children }) => {
  const prefersReducedMotion = useReducedMotion();
  const isPresent = useIsPresent();
  const [settled, setSettled] = useState(false);

  useEffect(() => {
    setSettled(false);
  }, [screenKey]);

  const initialVariant = prefersReducedMotion
    ? { opacity: 0 }
    : fromSplash
    ? screenKey === 'auth'
      ? { opacity: 0, scale: 0.968, y: 16 }
      : { opacity: 0, scale: 0.992, y: 0 }
    : { opacity: 0, scale: 1.014, y: 12 };

  const animateVariant = !readyToReveal
    ? initialVariant
    : prefersReducedMotion
    ? { opacity: 1 }
    : { opacity: 1, scale: 1, y: 0 };

  const exitVariant =
    fromSplash && !readyToReveal
      ? { opacity: 0, transition: { duration: 0 } }
      : prefersReducedMotion
      ? { opacity: 0, transition: { duration: 0.2, ease: 'easeOut' as const } }
      : {
          opacity: 0,
          scale: 0.985,
          y: -10,
          transition: { duration: 0.26, ease: [0.4, 0, 1, 1] as [number, number, number, number] },
        };

  const enterDuration = prefersReducedMotion ? 0.28 : fromSplash ? 0.56 : 0.44;

  return (
    <motion.div
      initial={initialVariant}
      animate={animateVariant}
      exit={exitVariant}
      transition={{ duration: enterDuration, ease: PAGE_MORPH_EASE }}
      onAnimationComplete={() => {
        if (readyToReveal && isPresent) setSettled(true);
      }}
      style={
        settled && readyToReveal && isPresent
          ? { transform: 'none' }
          : undefined
      }
      className="w-full min-h-[100dvh] h-[100dvh] transform-gpu"
    >
      {children}
    </motion.div>
  );
};

function ERPAppContent() {
  const {
    role,
    currentUser,
    firebaseUser,
    isAuthLoading,
    completeFirstLoginPasswordSetup,
    resubmitRoleRequest,
    logout,
  } = useERP();
  const network = useNetworkStatus();
  const [currentModule, setCurrentModule] = useState<ERPModuleId>('dashboard');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isCommandOpen, setIsCommandOpen] = useState(false);
  const [isAiDrawerOpen, setIsAiDrawerOpen] = useState(false);
  const prefersReducedMotionApp = useReducedMotion();
  const [showLandingSplash, setShowLandingSplash] = useState(true);
  const [splashExiting, setSplashExiting] = useState(false);
  const [chromeSettled, setChromeSettled] = useState(false);
  const [resetPasswordEmail, setResetPasswordEmail] = useState<string | null>(null);
  const [resetPasswordToken, setResetPasswordToken] = useState<string | null>(null);
  const [resetPasswordOobCode, setResetPasswordOobCode] = useState<string | null>(null);
  const handleSplashExitStart = useCallback(() => {
    setSplashExiting(true);
  }, []);
  const handleSplashComplete = useCallback(() => {
    setShowLandingSplash(false);
  }, []);
  const erpRevealReady = !showLandingSplash || splashExiting;

  // Preload only the likely destination screen during the landing splash so transition is instant
  // without downloading unused dashboard/chart chunks for logged-out visitors.
  useEffect(() => {
    if (isAuthLoading) return;
    if (firebaseUser) {
      void import('./components/dashboard/OverviewDashboard').catch(() => {});
    } else {
      void import('./components/auth/AuthScreen').catch(() => {});
    }
  }, [firebaseUser, isAuthLoading]);
  const [forcedLoginContext, setForcedLoginContext] = useState<ExtractedPortalLoginParams | null>(
    () => {
      if (typeof window === 'undefined') return null;
      return extractPortalLoginParamsFromLocation(window.location.search);
    }
  );
  const [isPreparingFreshLogin, setIsPreparingFreshLogin] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return Boolean(extractPortalLoginParamsFromLocation(window.location.search));
  });
  const [qrAttendanceParams, setQrAttendanceParams] = useState<{
    sessionId: string;
    token: string;
  } | null>(() => {
    if (typeof window === 'undefined') return null;
    const fromUrl = extractQRScanParamsFromLocation(
      window.location.search,
      window.location.pathname
    );
    if (fromUrl) {
      safeStorageSet(PENDING_QR_STORAGE_KEY, JSON.stringify(fromUrl), 'session');
      return fromUrl;
    }
    const saved = safeStorageGet(PENDING_QR_STORAGE_KEY, 'session');
    if (saved) {
      try {
        const parsed = JSON.parse(saved) as Partial<{ sessionId: string; token: string }>;
        if (parsed?.sessionId && parsed?.token) {
          return { sessionId: parsed.sessionId, token: parsed.token };
        }
      } catch {
        safeStorageRemove(PENDING_QR_STORAGE_KEY, 'session');
      }
    }
    return null;
  });
  const mainViewportRef = useRef<HTMLElement>(null);

  // When opened via an approval email link (?mode=portalLogin or ?mode=studentLogin),
  // ALWAYS sign out any previously logged-in account (Admin or another student) so the
  // recipient lands cleanly on the Login Page with their own email pre-filled.
  useEffect(() => {
    if (!isPreparingFreshLogin) return;
    let cancelled = false;

    const prepareCleanLoginPage = async () => {
      try {
        await signOut(auth);
      } catch {
        // Proceed to Login screen even if no active session existed
      } finally {
        if (typeof window !== 'undefined') {
          const cleanUrl = window.location.origin + window.location.pathname;
          window.history.replaceState({}, document.title, cleanUrl);
        }
        if (!cancelled) {
          setIsPreparingFreshLogin(false);
        }
      }
    };

    void prepareCleanLoginPage();
    return () => {
      cancelled = true;
    };
  }, [isPreparingFreshLogin]);

  // Clear forcedLoginContext once the recipient completes sign-in
  useEffect(() => {
    if (!isPreparingFreshLogin && firebaseUser && forcedLoginContext) {
      setForcedLoginContext(null);
    }
  }, [isPreparingFreshLogin, firebaseUser, forcedLoginContext]);

  // Check URL query parameters for password reset link
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const mode = params.get('mode');
      if (mode === 'resetPassword') {
        setResetPasswordEmail(params.get('email') || '');
        setResetPasswordToken(params.get('token') || '');
        setResetPasswordOobCode(params.get('oobCode') || '');
      }
    }
  }, []);

  // Quietly pre-warm role-allowed section chunks during browser idle windows so section jumps are instant
  useEffect(() => {
    if (!firebaseUser || isAuthLoading || isPreparingFreshLogin || qrAttendanceParams) return;
    return prefetchRoleModulesInIdle(role);
  }, [firebaseUser, isAuthLoading, isPreparingFreshLogin, role, qrAttendanceParams]);

  // Close mobile drawer automatically if viewport expands to desktop
  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth >= 768) {
        setIsMobileSidebarOpen(false);
      }
    };
    window.addEventListener('resize', handleResize, { passive: true });
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Stable instant navigation handler + scroll reset + close mobile drawer
  const handleSelectModule = React.useCallback((mod: ERPModuleId) => {
    prefetchModule(mod);
    setCurrentModule(mod);
    setIsMobileSidebarOpen(false);
    if (mainViewportRef.current) {
      mainViewportRef.current.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  // Responsive sidebar toggle: opens slide-over drawer on mobile, collapses rail on desktop
  const handleToggleSidebar = React.useCallback(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setIsMobileSidebarOpen((prev) => !prev);
    } else {
      setIsSidebarCollapsed((prev) => !prev);
    }
  }, []);

  const handleToggleSidebarCollapse = React.useCallback(() => {
    setIsSidebarCollapsed((prev) => !prev);
  }, []);

  const handleCloseMobileSidebar = React.useCallback(() => {
    setIsMobileSidebarOpen(false);
  }, []);

  const handleOpenSearch = React.useCallback(() => {
    setIsCommandOpen(true);
  }, []);

  const handleToggleAiDrawer = React.useCallback(() => {
    setIsAiDrawerOpen((prev) => !prev);
  }, []);

  const handleOpenAiCopilot = React.useCallback(() => {
    setIsAiDrawerOpen(true);
  }, []);

  const handleOpenAllModules = React.useCallback(() => {
    setIsMobileSidebarOpen((prev) => !prev);
  }, []);

  // Memoize active module JSX so toggling sidebar collapse/expand never triggers
  // a heavy module re-render — guarantees instant 0ms sidebar animation launch.
  const renderedModuleContent = React.useMemo(() => {
    const currentNavItem = navItems.find((item) => item.id === currentModule);
    if (currentNavItem && !currentNavItem.roles.includes(role)) {
      return (
        <OverviewDashboard
          onNavigate={handleSelectModule}
          onOpenAiCopilot={handleOpenAiCopilot}
          revealDashboard={erpRevealReady}
        />
      );
    }

    switch (currentModule) {
      case 'dashboard':
        return (
          <OverviewDashboard
            onNavigate={handleSelectModule}
            onOpenAiCopilot={handleOpenAiCopilot}
            revealDashboard={erpRevealReady}
          />
        );
      case 'profile':
        return <ProfileModule />;
      case 'students':
        return <StudentsModule />;
      case 'faculty':
        return <FacultyModule />;
      case 'admissions':
        return <AdmissionsModule />;
      case 'academics':
        return <AcademicsModule />;
      case 'lectureplan':
        return <LecturePlanModule onBackToTimetable={() => handleSelectModule('timetable')} />;
      case 'attendance':
        return <AttendanceModule />;
      case 'timetable':
        return <TimetableModule onOpenLecturePlan={() => handleSelectModule('lectureplan')} />;
      case 'exams':
        return <ExamsModule />;
      case 'results':
        return <ResultsModule />;
      case 'notices':
        return <NoticesModule />;
      case 'performance':
        return <StudentPerformanceAnalyticsDashboard onNavigate={handleSelectModule} />;
      case 'finance':
        return <FinanceModule />;
      case 'library':
        return <LibraryModule />;
      case 'hostel':
        return <HostelModule />;
      case 'hr':
        return <HRModule />;
      case 'documents':
        return <DocumentsModule />;
      case 'userfiles':
        return <UserFilesModule />;
      case 'reports':
        return <ReportsModule />;
      case 'settings':
        return <SettingsModule onNavigate={handleSelectModule} />;
      default:
        return (
          <OverviewDashboard
            onNavigate={handleSelectModule}
            onOpenAiCopilot={handleOpenAiCopilot}
          />
        );
    }
  }, [currentModule, role, handleSelectModule, handleOpenAiCopilot, erpRevealReady]);

  // Keyboard shortcut for Command Palette (Ctrl+K / Cmd+K)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setIsCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Determine active top-level screen once so transitions morph smoothly between pages
  let activeScreenKey: TopLevelScreenKey = 'erp';
  let activeScreenContent: React.ReactNode;

  if (resetPasswordEmail !== null) {
    // Legitimate Password Reset flow from email link
    activeScreenKey = 'resetPassword';
    activeScreenContent = (
      <Suspense fallback={<FullScreenChunkFallback />}>
        <SetNewPasswordScreen
          email={resetPasswordEmail}
          oobCode={resetPasswordOobCode || ''}
          token={resetPasswordToken || ''}
          onComplete={(updatedEmail) => {
            setResetPasswordEmail(null);
            setResetPasswordToken(null);
            setResetPasswordOobCode(null);
            if (updatedEmail) {
              setForcedLoginContext({ email: updatedEmail });
            }
            if (typeof window !== 'undefined') {
              const cleanUrl = window.location.origin + window.location.pathname;
              window.history.replaceState({}, document.title, cleanUrl);
            }
          }}
        />
      </Suspense>
    );
  } else if (!network.isOnline) {
    // Offline or Weak Network Detection Before Loading / Streaming Page
    activeScreenKey = 'offline';
    activeScreenContent = (
      <CampusSkeletonPreview
        reason="offline"
        onRetry={network.recheckConnection}
        onDismiss={() => network.setSimulatedWeakConnection(false)}
      />
    );
  } else if (isAuthLoading || isPreparingFreshLogin) {
    // Loading state while checking Firebase Auth or signing out a previous browser session for fresh email login
    activeScreenKey = 'loading';
    activeScreenContent = (
      <CampusSkeletonPreview
        reason="loading"
        onRetry={network.recheckConnection}
      />
    );
  } else if (!firebaseUser) {
    // Gate ERP & QR Attendance behind OmniCampus ERP sign-in first:
    // Returning users with an active Firebase session skip this automatically after the landing animation.
    activeScreenKey = 'auth';
    activeScreenContent = (
      <Suspense fallback={<FullScreenChunkFallback />}>
        <AuthScreen
          pendingAttendanceScan={Boolean(qrAttendanceParams)}
          initialEmail={forcedLoginContext?.email}
          initialRole={forcedLoginContext?.role}
          initialOpenResetModal={forcedLoginContext?.openReset}
          fromApprovalEmail={Boolean(forcedLoginContext)}
        />
      </Suspense>
    );
  } else if (
    role !== 'Admin' &&
    (currentUser.approvalStatus === 'pending' || currentUser.approvalStatus === 'rejected')
  ) {
    // Gate pending or rejected Director / Faculty accounts until Administrator approves
    activeScreenKey = 'pending';
    activeScreenContent = (
      <Suspense fallback={<FullScreenChunkFallback />}>
        <PendingApprovalScreen
          user={currentUser}
          onSignOut={() => {
            void logout();
          }}
          onReapply={resubmitRoleRequest}
        />
      </Suspense>
    );
  } else if (currentUser.mustChangePassword) {
    // First-time student login after Google Form registration: show auto-created profile & set personal password
    activeScreenKey = 'firstLogin';
    activeScreenContent = (
      <Suspense fallback={<FullScreenChunkFallback />}>
        <SetNewPasswordScreen
          mode="firstLogin"
          email={currentUser.email}
          studentProfile={{
            name: currentUser.name,
            email: currentUser.email,
            enrollmentNo: currentUser.idNumber,
            program: currentUser.program,
            phone: currentUser.phone,
            city: currentUser.city,
            address: currentUser.address,
          }}
          onComplete={async () => {
            await completeFirstLoginPasswordSetup();
          }}
          onSignOut={() => {
            void logout();
          }}
        />
      </Suspense>
    );
  } else if (qrAttendanceParams) {
    // After student logs in at the ERP login window, move them straight to the QR Attendance Mark Present section
    activeScreenKey = 'qr';
    activeScreenContent = (
      <Suspense fallback={<FullScreenChunkFallback />}>
        <QRStudentVerificationPage
          sessionId={qrAttendanceParams.sessionId}
          token={qrAttendanceParams.token}
          onExitToDashboard={() => {
            setQrAttendanceParams(null);
            safeStorageRemove(PENDING_QR_STORAGE_KEY, 'session');
            setCurrentModule('attendance');
            if (typeof window !== 'undefined') {
              window.history.replaceState({}, document.title, `${window.location.origin}/`);
            }
          }}
        />
      </Suspense>
    );
  } else {
    activeScreenKey = 'erp';
    activeScreenContent = (
      <div className="relative flex h-[100dvh] w-full overflow-hidden bg-slate-100 dark:bg-[#181b20] font-sans text-slate-900 dark:text-[#f8fafc] antialiased selection:bg-[#29a19c]/40 selection:text-white transition-colors duration-200">
        {/* Background Gradient Shade Effect: Dark Grey & Light Grey */}
        <GradientGreyBackground />

        {/* Sidebar Navigation (Desktop Rail glides fluently from left + Mobile Slide-Over Drawer) */}
        <motion.div
          className="relative z-30 flex shrink-0 h-full transform-gpu"
          initial={
            prefersReducedMotionApp ? { opacity: 0 } : { x: -72, opacity: 0 }
          }
          animate={
            erpRevealReady
              ? { x: 0, opacity: 1 }
              : prefersReducedMotionApp
              ? { opacity: 0 }
              : { x: -72, opacity: 0 }
          }
          transition={{
            duration: prefersReducedMotionApp ? 0.25 : 0.62,
            delay: prefersReducedMotionApp ? 0 : 0.04,
            ease: [0.16, 1, 0.3, 1],
          }}
          style={chromeSettled && erpRevealReady ? { transform: 'none' } : undefined}
        >
          <Sidebar
            currentModule={currentModule}
            onSelectModule={handleSelectModule}
            isCollapsed={isSidebarCollapsed}
            onToggleCollapse={handleToggleSidebarCollapse}
            isMobileOpen={isMobileSidebarOpen}
            onCloseMobile={handleCloseMobileSidebar}
            role={role}
          />
        </motion.div>

        {/* Main App Workspace */}
        <div className="relative z-10 flex flex-col flex-1 min-w-0 h-full overflow-hidden bg-transparent transition-colors duration-200">
          {/* Floating Curved Frosted Top Navbar (glides fluently down from top) */}
          <motion.div
            className="pointer-events-none absolute top-0 left-0 right-0 z-30 pt-2 sm:pt-3 px-2 sm:px-3 transform-gpu"
            initial={
              prefersReducedMotionApp ? { opacity: 0 } : { y: -48, opacity: 0 }
            }
            animate={
              erpRevealReady
                ? { y: 0, opacity: 1 }
                : prefersReducedMotionApp
                ? { opacity: 0 }
                : { y: -48, opacity: 0 }
            }
            transition={{
              duration: prefersReducedMotionApp ? 0.25 : 0.58,
              delay: prefersReducedMotionApp ? 0 : 0.08,
              ease: [0.16, 1, 0.3, 1],
            }}
            onAnimationComplete={() => {
              if (erpRevealReady) setChromeSettled(true);
            }}
            style={chromeSettled && erpRevealReady ? { transform: 'none' } : undefined}
          >
            <Navbar
              user={currentUser}
              onOpenSearch={handleOpenSearch}
              onToggleAiDrawer={handleToggleAiDrawer}
              currentModule={currentModule}
              onToggleSidebar={handleToggleSidebar}
              onSelectModule={handleSelectModule}
              isSidebarCollapsed={isSidebarCollapsed}
            />
          </motion.div>

          {/* Dynamic Module Canvas Area */}
          <main
            ref={mainViewportRef}
            id="main-module-viewport"
            data-overscroll-container="page"
            className="flex-1 h-full overflow-y-auto overflow-x-hidden overscroll-contain pt-[64px] sm:pt-[90px] md:pt-[96px] px-2 sm:px-4 md:px-6 pb-[calc(5.25rem+env(safe-area-inset-bottom))] md:pb-6 bg-transparent dark:bg-transparent transition-colors duration-200"
          >
            <div
              data-overscroll-content="true"
              className="max-w-[1440px] mx-auto space-y-3 sm:space-y-4 md:space-y-6"
            >
              <motion.div
                key={currentModule}
                variants={pageTransitionVariants}
                initial="initial"
                animate="animate"
                className="w-full min-w-0"
              >
                <Suspense fallback={<ModuleSkeletonLoader moduleId={currentModule} />}>
                  {renderedModuleContent}
                </Suspense>
              </motion.div>
            </div>
          </main>

          {/* Persistent Bottom Navigation Bar on Mobile View (rises fluently from bottom) */}
          <motion.div
            className="transform-gpu"
            initial={
              prefersReducedMotionApp ? { opacity: 0 } : { y: 44, opacity: 0 }
            }
            animate={
              erpRevealReady
                ? { y: 0, opacity: 1 }
                : prefersReducedMotionApp
                ? { opacity: 0 }
                : { y: 44, opacity: 0 }
            }
            transition={{
              duration: prefersReducedMotionApp ? 0.25 : 0.52,
              delay: prefersReducedMotionApp ? 0 : 0.1,
              ease: [0.16, 1, 0.3, 1],
            }}
            style={chromeSettled && erpRevealReady ? { transform: 'none' } : undefined}
          >
            <MobileBottomNav
              currentModule={currentModule}
              onSelectModule={handleSelectModule}
              onOpenAiCopilot={handleOpenAiCopilot}
              onOpenAllModules={handleOpenAllModules}
              isMobileSidebarOpen={isMobileSidebarOpen}
            />
          </motion.div>
        </div>

        {/* Global Command Palette Dialog (Cmd/Ctrl + K) — loaded on demand */}
        {isCommandOpen && (
          <Suspense fallback={null}>
            <CommandDialog
              isOpen={isCommandOpen}
              onClose={() => setIsCommandOpen(false)}
              onSelectModule={handleSelectModule}
            />
          </Suspense>
        )}

        {/* AI Campus Assistant Drawer — loaded on demand */}
        {isAiDrawerOpen && (
          <Suspense fallback={null}>
            <AICampusAssistant
              isOpen={isAiDrawerOpen}
              onClose={() => setIsAiDrawerOpen(false)}
            />
          </Suspense>
        )}
      </div>
    );
  }

  const readyToReveal = !showLandingSplash || splashExiting;

  return (
    <div className="relative w-full min-h-[100dvh] h-[100dvh] overflow-hidden bg-[#f5f0fd] dark:bg-[#0d0b16]">
      <AnimatePresence mode="wait" initial={true}>
        <PageTransformStage
          key={activeScreenKey}
          screenKey={activeScreenKey}
          fromSplash={showLandingSplash}
          readyToReveal={readyToReveal}
        >
          {activeScreenContent}
        </PageTransformStage>
      </AnimatePresence>

      {showLandingSplash && (
        <OmniCampusLandingSplash
          holdExit={isAuthLoading || isPreparingFreshLogin}
          onExitStart={handleSplashExitStart}
          onComplete={handleSplashComplete}
        />
      )}
    </div>
  );
}

export default function App() {
  useGlobalElasticOverscroll(true);

  return (
    <ErrorBoundary>
      <ERPProvider>
        <DashboardLayoutProvider>
          <ERPAppContent />
        </DashboardLayoutProvider>
      </ERPProvider>
    </ErrorBoundary>
  );
}

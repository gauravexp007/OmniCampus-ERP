import React, { useEffect, useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  LayoutDashboard,
  BookOpen,
  CalendarDays,
  CalendarCheck2,
  ClipboardList,
  FileSpreadsheet,
  Award,
  FileCheck2,
  HardDrive,
  Bell,
  TrendingUp,
  X,
  GraduationCap,
  Users,
  LayoutGrid,
  UserPlus,
  Settings,
  CreditCard,
  PanelLeftOpen,
} from 'lucide-react';
import { ERPModuleId } from '../../types';
import { useERP } from '../../context/ERPContext';
import { cn } from '../../lib/utils';
import { modalBackdropVariants, mobileSheetVariants } from '../../utils/motion';
import { prefetchModule } from '../../utils/moduleLoader';
import { resolveProfileAvatar } from '../../utils/sketchAvatars';

interface MobileBottomNavProps {
  currentModule: ERPModuleId;
  onSelectModule: (module: ERPModuleId) => void;
  onOpenAiCopilot: () => void;
  onOpenAllModules?: () => void;
  isMobileSidebarOpen?: boolean;
}

interface QuickTileItem {
  id: ERPModuleId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  tone: string;
  badge?: number;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = React.memo(({
  currentModule,
  onSelectModule,
  onOpenAllModules,
  isMobileSidebarOpen = false,
}) => {
  const { role, currentUser, courses, exams, results, admissions } = useERP();
  const [isQuickSheetOpen, setIsQuickSheetOpen] = useState(false);

  // Auto-close sheet when module changes, sidebar opens, or Escape is pressed
  useEffect(() => {
    setIsQuickSheetOpen(false);
  }, [currentModule, isMobileSidebarOpen]);

  useEffect(() => {
    if (!isQuickSheetOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsQuickSheetOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isQuickSheetOpen]);

  // Role-aware second primary frequent tab:
  // Admin frequently manages Admissions; Student/Faculty/Director check Timetable daily
  const secondPrimaryTab = useMemo(() => {
    if (role === 'Admin') {
      const pendingCount = admissions.filter(
        (a) => a.stage === 'Applied' && a.registrationEmailStatus !== 'Sent'
      ).length;
      return {
        id: 'admissions' as ERPModuleId,
        label: 'Admissions',
        icon: UserPlus,
        badge: pendingCount > 0 ? pendingCount : undefined,
      };
    }
    return {
      id: 'timetable' as ERPModuleId,
      label: 'Schedule',
      icon: CalendarDays,
      badge: undefined,
    };
  }, [role, admissions]);

  // Frequent secondary modules displayed inside the floating curved Quick Hub sheet
  const quickHubItems: QuickTileItem[] = useMemo(() => {
    const items: QuickTileItem[] = [];

    if (role === 'Admin') {
      items.push({
        id: 'timetable',
        label: 'Schedule',
        icon: CalendarDays,
        tone: 'bg-amber-100/90 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300',
      });
    }

    items.push(
      {
        id: 'lectureplan',
        label: 'Lecture Plan',
        icon: ClipboardList,
        tone: 'bg-teal-100/90 dark:bg-teal-500/20 text-teal-700 dark:text-teal-300',
      },
      {
        id: 'academics',
        label: 'Courses',
        icon: BookOpen,
        tone: 'bg-indigo-100/90 dark:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300',
        badge: courses.length > 0 ? courses.length : undefined,
      },
      {
        id: 'exams',
        label: 'Exams',
        icon: FileSpreadsheet,
        tone: 'bg-violet-100/90 dark:bg-violet-500/20 text-violet-700 dark:text-violet-300',
        badge: exams.length > 0 ? exams.length : undefined,
      },
      {
        id: 'results',
        label: 'Results',
        icon: Award,
        tone: 'bg-purple-100/90 dark:bg-purple-500/20 text-purple-700 dark:text-purple-300',
        badge: results.length > 0 ? results.length : undefined,
      },
      {
        id: 'notices',
        label: 'Notices',
        icon: Bell,
        tone: 'bg-rose-100/90 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300',
      },
      {
        id: 'documents',
        label: 'Documents',
        icon: FileCheck2,
        tone: 'bg-sky-100/90 dark:bg-sky-500/20 text-sky-700 dark:text-sky-300',
      },
      {
        id: 'userfiles',
        label: 'Cloud Files',
        icon: HardDrive,
        tone: 'bg-emerald-100/90 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300',
      }
    );

    if (role === 'Student') {
      items.push({
        id: 'performance',
        label: 'Analytics',
        icon: TrendingUp,
        tone: 'bg-cyan-100/90 dark:bg-cyan-500/20 text-cyan-700 dark:text-cyan-300',
      });
    } else {
      items.push({
        id: 'students',
        label: 'Students',
        icon: GraduationCap,
        tone: 'bg-blue-100/90 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300',
      });
    }

    if (role === 'Admin' || role === 'Director') {
      items.push({
        id: 'faculty',
        label: 'Faculty',
        icon: Users,
        tone: 'bg-fuchsia-100/90 dark:bg-fuchsia-500/20 text-fuchsia-700 dark:text-fuchsia-300',
      });
    } else {
      items.push({
        id: 'finance',
        label: 'Finance',
        icon: CreditCard,
        tone: 'bg-amber-100/90 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300',
      });
    }

    items.push({
      id: 'settings',
      label: 'Settings',
      icon: Settings,
      tone: 'bg-slate-200/90 dark:bg-slate-500/25 text-slate-700 dark:text-slate-200',
    });

    return items;
  }, [role, courses.length, exams.length, results.length]);

  const isDashboardActive = currentModule === 'dashboard';
  const isSecondTabActive = currentModule === secondPrimaryTab.id;
  const isAttendanceActive = currentModule === 'attendance';
  const isProfileActive = currentModule === 'profile';
  const isQuickModuleActive =
    !isDashboardActive && !isSecondTabActive && !isAttendanceActive && !isProfileActive;

  const avatarSrc = resolveProfileAvatar(currentUser.avatar);

  const navigateDirect = (mod: ERPModuleId) => {
    setIsQuickSheetOpen(false);
    onSelectModule(mod);
  };

  const handleToggleQuickSheet = () => {
    const next = !isQuickSheetOpen;
    setIsQuickSheetOpen(next);
    if (next) {
      prefetchModule('lectureplan');
      prefetchModule('academics');
      prefetchModule('exams');
      prefetchModule('notices');
    }
  };

  const SecondTabIcon = secondPrimaryTab.icon;

  return (
    <>
      {/* Backdrop for Floating Quick Hub Sheet */}
      <AnimatePresence>
        {isQuickSheetOpen && (
          <motion.div
            variants={modalBackdropVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            className="fixed inset-0 z-40 bg-slate-900/45 backdrop-blur-xs md:hidden"
            onClick={() => setIsQuickSheetOpen(false)}
            aria-hidden="true"
          />
        )}
      </AnimatePresence>

      {/* Floating Curved Quick Access Hub Sheet */}
      <AnimatePresence>
        {isQuickSheetOpen && (
          <motion.div
            variants={mobileSheetVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            className="fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] mx-auto max-w-md z-50 bg-white/95 dark:bg-[#232b30]/95 backdrop-blur-xl rounded-3xl border border-white/80 dark:border-white/15 shadow-2xl p-3 md:hidden max-h-[calc(100dvh-140px)] overflow-y-auto overscroll-contain text-slate-900 dark:text-white"
          >
            {/* Drag Handle Affordance */}
            <div className="w-9 h-1 rounded-full bg-slate-300/90 dark:bg-slate-600 mx-auto mb-2.5" />

            <div className="flex items-center justify-between pb-2 border-b border-slate-200/70 dark:border-white/10 mb-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <div className="p-1.5 rounded-xl bg-brand-light dark:bg-[#29a19c]/20 text-brand dark:text-[#a3f7bf] shrink-0">
                  <LayoutGrid className="w-3.5 h-3.5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white truncate">
                    Quick Access
                  </h3>
                  <p className="text-[10px] text-slate-500 dark:text-slate-300 truncate">
                    Frequent campus tools & modules
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsQuickSheetOpen(false)}
                className="no-theme-btn btn-press p-1.5 rounded-xl text-slate-400 dark:text-slate-300 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#354146] cursor-pointer"
                aria-label="Close quick access"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Compact 3-Column Frequent Module Grid */}
            <div className="grid grid-cols-3 gap-2">
              {quickHubItems.map((item) => {
                const Icon = item.icon;
                const active = currentModule === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateDirect(item.id)}
                    onTouchStart={() => prefetchModule(item.id)}
                    className={cn(
                      'no-theme-btn btn-press relative flex flex-col items-center justify-center gap-1.5 p-2.5 rounded-2xl border text-center transition-all cursor-pointer min-h-[74px]',
                      active
                        ? 'bg-brand-light dark:bg-[#29a19c]/25 border-brand/50 dark:border-[#a3f7bf]/50 text-brand-dark dark:text-white shadow-xs'
                        : 'bg-slate-50/90 dark:bg-[#2c353a]/90 border-slate-200/80 dark:border-white/10 hover:bg-slate-100 dark:hover:bg-[#354146] text-slate-700 dark:text-slate-100'
                    )}
                  >
                    <div className={cn('p-2 rounded-xl shrink-0 relative', item.tone)}>
                      <Icon className="w-4 h-4" />
                      {item.badge !== undefined && (
                        <span className="absolute -top-1.5 -right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-slate-900 dark:bg-[#29a19c] text-white text-[9px] font-bold flex items-center justify-center leading-none">
                          {item.badge > 99 ? '99+' : item.badge}
                        </span>
                      )}
                    </div>
                    <span className="text-[10.5px] font-bold leading-tight truncate max-w-full">
                      {item.label}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Full Sidebar Drawer Shortcut */}
            {onOpenAllModules && (
              <button
                type="button"
                onClick={() => {
                  setIsQuickSheetOpen(false);
                  onOpenAllModules();
                }}
                className="no-theme-btn btn-press mt-2.5 w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-2xl bg-slate-900 dark:bg-[#29a19c] text-white text-xs font-bold shadow-sm cursor-pointer"
              >
                <PanelLeftOpen className="w-3.5 h-3.5" />
                <span>Open Full Menu (All Modules)</span>
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating Curved Frosted Bottom Navigation Bar on Mobile */}
      <div className="fixed inset-x-0 bottom-0 z-40 px-3 pb-[calc(0.6rem+env(safe-area-inset-bottom))] pt-1 pointer-events-none md:hidden flex justify-center">
        <nav
          id="mobile-bottom-navigation"
          aria-label="Mobile Navigation"
          className="pointer-events-auto w-full max-w-md rounded-[1.75rem] px-1.5 py-1.5 grid grid-cols-5 items-center gap-0.5"
        >
          {/* 1. Home / Overview */}
          <button
            id="mobile-nav-dashboard"
            type="button"
            onClick={() => navigateDirect('dashboard')}
            onTouchStart={() => prefetchModule('dashboard')}
            className={cn(
              'no-theme-btn btn-press relative flex flex-col items-center justify-center min-h-[44px] py-1 px-1 rounded-2xl transition-colors min-w-0 cursor-pointer',
              isDashboardActive
                ? 'bg-brand/15 dark:bg-[#29a19c]/25 text-brand dark:text-[#a3f7bf] font-bold'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            )}
          >
            <LayoutDashboard className="w-[18px] h-[18px] shrink-0" />
            <span className="text-[9.5px] mt-0.5 tracking-tight truncate leading-none whitespace-nowrap">
              Home
            </span>
          </button>

          {/* 2. Frequent Core Module: Schedule (Student/Faculty/Director) or Admissions (Admin) */}
          <button
            id="mobile-nav-schedule"
            type="button"
            onClick={() => navigateDirect(secondPrimaryTab.id)}
            onTouchStart={() => prefetchModule(secondPrimaryTab.id)}
            className={cn(
              'no-theme-btn btn-press relative flex flex-col items-center justify-center min-h-[44px] py-1 px-1 rounded-2xl transition-colors min-w-0 cursor-pointer',
              isSecondTabActive
                ? 'bg-brand/15 dark:bg-[#29a19c]/25 text-brand dark:text-[#a3f7bf] font-bold'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            )}
          >
            <div className="relative">
              <SecondTabIcon className="w-[18px] h-[18px] shrink-0" />
              {secondPrimaryTab.badge !== undefined && (
                <span className="absolute -top-1 -right-2 min-w-[14px] h-3.5 px-1 rounded-full bg-rose-500 text-white text-[8px] font-bold flex items-center justify-center leading-none">
                  {secondPrimaryTab.badge > 9 ? '9+' : secondPrimaryTab.badge}
                </span>
              )}
            </div>
            <span className="text-[9.5px] mt-0.5 tracking-tight truncate leading-none whitespace-nowrap">
              {secondPrimaryTab.label}
            </span>
          </button>

          {/* 3. Attendance (Daily Core Action) */}
          <button
            id="mobile-nav-attendance"
            type="button"
            onClick={() => navigateDirect('attendance')}
            onTouchStart={() => prefetchModule('attendance')}
            className={cn(
              'no-theme-btn btn-press relative flex flex-col items-center justify-center min-h-[44px] py-1 px-1 rounded-2xl transition-colors min-w-0 cursor-pointer',
              isAttendanceActive
                ? 'bg-brand/15 dark:bg-[#29a19c]/25 text-brand dark:text-[#a3f7bf] font-bold'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            )}
          >
            <CalendarCheck2 className="w-[18px] h-[18px] shrink-0" />
            <span className="text-[9.5px] mt-0.5 tracking-tight truncate leading-none whitespace-nowrap">
              Attendance
            </span>
          </button>

          {/* 4. Quick Hub (Frequent Tools: Lecture Plan, Courses, Exams, Results, Notices, Settings, All Modules) */}
          <button
            id="mobile-nav-quick"
            type="button"
            onClick={handleToggleQuickSheet}
            aria-expanded={isQuickSheetOpen}
            className={cn(
              'no-theme-btn btn-press relative flex flex-col items-center justify-center min-h-[44px] py-1 px-1 rounded-2xl transition-colors min-w-0 cursor-pointer',
              isQuickSheetOpen || isQuickModuleActive || isMobileSidebarOpen
                ? 'bg-brand/15 dark:bg-[#29a19c]/25 text-brand dark:text-[#a3f7bf] font-bold'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            )}
          >
            <LayoutGrid className="w-[18px] h-[18px] shrink-0" />
            <span className="text-[9.5px] mt-0.5 tracking-tight truncate leading-none whitespace-nowrap">
              More
            </span>
          </button>

          {/* 5. Profile Option */}
          <button
            id="mobile-nav-profile"
            type="button"
            onClick={() => navigateDirect('profile')}
            onMouseEnter={() => prefetchModule('profile')}
            onTouchStart={() => prefetchModule('profile')}
            className={cn(
              'no-theme-btn btn-press relative flex flex-col items-center justify-center min-h-[44px] py-1 px-1 rounded-2xl transition-colors min-w-0 cursor-pointer',
              isProfileActive
                ? 'bg-brand/15 dark:bg-[#29a19c]/25 text-brand dark:text-[#a3f7bf] font-bold'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            )}
          >
            <div className="relative">
              <img
                src={avatarSrc}
                alt={currentUser.name || 'Profile'}
                referrerPolicy="no-referrer"
                className={cn(
                  'w-[19px] h-[19px] rounded-full object-cover border transition-all',
                  isProfileActive
                    ? 'border-brand dark:border-[#a3f7bf] ring-2 ring-brand/30 dark:ring-[#a3f7bf]/30 scale-105'
                    : 'border-slate-300 dark:border-slate-500'
                )}
              />
            </div>
            <span className="text-[9.5px] mt-0.5 tracking-tight truncate leading-none whitespace-nowrap">
              Profile
            </span>
          </button>
        </nav>
      </div>
    </>
  );
});

MobileBottomNav.displayName = 'MobileBottomNav';

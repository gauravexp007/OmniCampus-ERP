import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  LayoutDashboard,
  GraduationCap,
  Users,
  UserCheck,
  BookOpen,
  CalendarCheck2,
  CalendarDays,
  ClipboardList,
  FileSpreadsheet,
  Award,
  DollarSign,
  Library,
  Building2,
  Briefcase,
  FileCheck2,
  BarChart3,
  HardDrive,
  Settings,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  TrendingUp,
  Bell,
  Calendar,
  X,
} from 'lucide-react';
import { ERPModuleId, UserRole } from '../../types';
import { cn } from '../../lib/utils';
import { useERP } from '../../context/ERPContext';
import { prefetchModule } from '../../utils/moduleLoader';
import sidebarBackdropImg from '../../assets/images/sidebar_unsplash_backdrop.jpg';

interface SidebarProps {
  currentModule: ERPModuleId;
  onSelectModule: (module: ERPModuleId) => void;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
  isMobileOpen?: boolean;
  onCloseMobile?: () => void;
  role?: UserRole;
}

export interface NavItem {
  id: ERPModuleId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string | number;
  badgeVariant?: 'default' | 'accent' | 'warning';
  category: 'main' | 'frontdesk' | 'academic' | 'services' | 'management';
  roles: UserRole[];
}

export const navItems: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard Overview', icon: LayoutDashboard, category: 'main', roles: ['Admin', 'Director', 'Faculty', 'Student'] },
  
  { id: 'students', label: 'Students', icon: GraduationCap, category: 'frontdesk', roles: ['Admin', 'Director', 'Faculty'] },
  { id: 'admissions', label: 'Admissions Desk', icon: UserCheck, category: 'frontdesk', roles: ['Admin'] },
  { id: 'faculty', label: 'Faculty Directory', icon: Users, category: 'frontdesk', roles: ['Admin', 'Director'] },
  
  { id: 'academics', label: 'Academics & Syllabus', icon: BookOpen, category: 'academic', roles: ['Admin', 'Director', 'Faculty', 'Student'] },
  { id: 'timetable', label: 'Class Timetable', icon: CalendarDays, category: 'academic', roles: ['Admin', 'Director', 'Faculty', 'Student'] },
  { id: 'attendance', label: 'Attendance Register', icon: CalendarCheck2, category: 'academic', roles: ['Admin', 'Director', 'Faculty', 'Student'] },
  { id: 'exams', label: 'Examinations', icon: FileSpreadsheet, category: 'academic', roles: ['Admin', 'Director', 'Faculty', 'Student'] },
  { id: 'results', label: 'Results & Grades', icon: Award, category: 'academic', roles: ['Admin', 'Director', 'Faculty', 'Student'] },
  { id: 'notices', label: 'Notices & Circulars', icon: Bell, category: 'academic', roles: ['Admin', 'Director', 'Faculty', 'Student'] },
  { id: 'performance', label: 'Performance Analytics', icon: TrendingUp, category: 'academic', roles: ['Admin', 'Director', 'Faculty', 'Student'] },

  { id: 'finance', label: 'Finance & Invoicing', icon: DollarSign, category: 'services', roles: ['Admin'] },
  { id: 'library', label: 'Library Catalog', icon: Library, category: 'services', roles: ['Admin', 'Director', 'Faculty'] },
  { id: 'hostel', label: 'Hostel & Rooms', icon: Building2, category: 'services', roles: ['Admin'] },
  
  { id: 'hr', label: 'HR & Staffing', icon: Briefcase, category: 'management', roles: ['Admin'] },
  { id: 'documents', label: 'Document Vault', icon: FileCheck2, category: 'management', roles: ['Admin', 'Director', 'Faculty', 'Student'] },
  { id: 'userfiles', label: 'Cloud Storage', icon: HardDrive, category: 'management', roles: ['Admin', 'Director', 'Faculty', 'Student'] },
  { id: 'reports', label: 'Analytics Reports', icon: BarChart3, category: 'management', roles: ['Admin'] },
  { id: 'settings', label: 'System Settings', icon: Settings, category: 'management', roles: ['Admin', 'Director', 'Faculty', 'Student'] },
];

export const OmniCampusLogoIcon: React.FC<{
  className?: string;
  isHovered?: boolean;
}> = ({ className = 'w-6 h-6', isHovered = false }) => (
  <svg
    viewBox="0 0 24 24"
    fill="currentColor"
    className={cn(className, 'overflow-visible')}
    aria-hidden="true"
  >
    {/* Mortarboard cap tips & pops playfully on hover */}
    <motion.g
      style={{ transformOrigin: '12px 12px' }}
      animate={
        isHovered
          ? {
              rotate: [0, -14, 10, -4, 0],
              y: [0, -2.4, 0.5, -0.6, 0],
              scale: [1, 1.08, 0.97, 1.02, 1],
            }
          : { rotate: 0, y: 0, scale: 1 }
      }
      transition={
        isHovered
          ? { duration: 0.65, ease: [0.22, 1, 0.36, 1] }
          : { type: 'spring', stiffness: 360, damping: 20 }
      }
    >
      <path d="M12 3L1.5 8.5L12 14L22.5 8.5L12 3Z" />
      <path d="M5.5 12.2V16.5C5.5 18.8 8.4 20.5 12 20.5C15.6 20.5 18.5 18.8 18.5 16.5V12.2L12 15.6L5.5 12.2Z" />
    </motion.g>
    {/* Academic tassel swings like a pendulum right behind the cap */}
    <motion.g
      style={{ transformOrigin: '21.2px 9.2px' }}
      animate={
        isHovered
          ? { rotate: [0, 30, -24, 15, -7, 0] }
          : { rotate: 0 }
      }
      transition={
        isHovered
          ? { duration: 0.78, ease: 'easeInOut' }
          : { type: 'spring', stiffness: 320, damping: 18 }
      }
    >
      <path
        d="M21.2 9.2V15.4"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        fill="none"
      />
      <circle cx="21.2" cy="17.1" r="1.35" />
    </motion.g>
  </svg>
);

// Zero-delay buttery flow spring with a distinct extra-bouncy elastic settle (~12.2% overshoot)
// at the end of both shrinking (250 -> 74, dipping smoothly to ~53px) and expanding (74 -> 250, peaking at ~272px).
const SIDEBAR_BOUNCY_SPRING = {
  type: 'spring' as const,
  stiffness: 310,
  damping: 17.5,
  mass: 0.8,
  restDelta: 0.15,
};

const SIDEBAR_LABEL_TRANSITION = {
  type: 'spring' as const,
  stiffness: 340,
  damping: 19,
  mass: 0.72,
};

export const Sidebar: React.FC<SidebarProps> = React.memo(({
  currentModule,
  onSelectModule,
  isCollapsed,
  onToggleCollapse,
  isMobileOpen = false,
  onCloseMobile,
  role = 'Admin' as UserRole,
}) => {
  const { currentUser } = useERP();
  const [isLogoHovered, setIsLogoHovered] = useState(false);
  const [isMobileLogoHovered, setIsMobileLogoHovered] = useState(false);

  const [selectedTerm, setSelectedTermState] = React.useState<string>(() => {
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
  const categories = [
    { key: 'main', label: 'Main Menu' },
    { key: 'frontdesk', label: 'Front Desk & Members' },
    { key: 'academic', label: 'Academic & Schedules' },
    { key: 'services', label: 'Facility & Services' },
    { key: 'management', label: 'Administration' },
  ];

  const currentRole: UserRole = role || 'Admin';
  const filteredItems = navItems.filter((item) => item.id !== 'settings' && item.roles.includes(currentRole));

  // Close mobile drawer on Escape key
  useEffect(() => {
    if (!isMobileOpen || !onCloseMobile) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseMobile();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isMobileOpen, onCloseMobile]);

  const handleMobileNavigate = (mod: ERPModuleId) => {
    onSelectModule(mod);
    onCloseMobile?.();
  };

  return (
    <>
    <motion.aside
      id="sidebar-navigation"
      initial={false}
      animate={{ width: isCollapsed ? 74 : 250 }}
      transition={SIDEBAR_BOUNCY_SPRING}
      className="relative hidden md:flex flex-col my-3 ml-3 h-[calc(100%-1.5rem)] rounded-3xl bg-gray-200 dark:bg-slate-900 border border-gray-300 dark:border-white/15 text-black dark:text-white select-none z-30 shrink-0 shadow-xs overflow-hidden will-change-[width]"
    >
      {/* Background Layer: Super-light theme grey in Light Mode, Full-bleed Pattern in Dark Mode */}
      <div aria-hidden="true" className="sidebar-backdrop-layer">
        <img
          src={sidebarBackdropImg}
          alt=""
          referrerPolicy="no-referrer"
          className="sidebar-backdrop-img"
          onError={(e) => {
            e.currentTarget.style.display = 'none';
          }}
        />
        <div className="sidebar-backdrop-scrim" />
      </div>

      {/* Brand Header */}
      <div
        className={cn(
          'h-16 flex items-center border-b border-gray-300/90 dark:border-white/15 overflow-visible shrink-0 relative z-10 transition-[padding] duration-300 ease-out',
          isCollapsed ? 'justify-center px-2' : 'justify-between px-4'
        )}
      >
        <div
          className="flex items-center gap-2.5 overflow-visible min-w-0 cursor-pointer group/brand"
          onMouseEnter={() => setIsLogoHovered(true)}
          onMouseLeave={() => setIsLogoHovered(false)}
          onClick={() => onSelectModule('dashboard')}
          title="OmniCampus Home"
        >
          <motion.div
            key={isCollapsed ? 'brand-logo-collapsed' : 'brand-logo-expanded'}
            initial={{ scale: 0.88 }}
            animate={
              isLogoHovered
                ? { scale: 1.12, y: -2, rotate: -5 }
                : { scale: 1, y: 0, rotate: 0 }
            }
            whileTap={{ scale: 0.92, rotate: 0 }}
            transition={{ type: 'spring', stiffness: 420, damping: 13, mass: 0.68 }}
            className="flex items-center justify-center w-9 h-9 rounded-xl bg-gray-300/90 dark:bg-white/15 border border-gray-400/60 dark:border-white/20 text-black dark:text-white shadow-xs shrink-0 font-bold"
          >
            <OmniCampusLogoIcon
              className="w-5 h-5 text-black dark:text-white"
              isHovered={isLogoHovered}
            />
          </motion.div>
          <AnimatePresence initial={false}>
            {!isCollapsed && (
              <motion.div
                key="sidebar-brand-title"
                initial={{ opacity: 0, x: -10, width: 0 }}
                animate={{ opacity: 1, x: isLogoHovered ? 2 : 0, width: 'auto' }}
                exit={{ opacity: 0, x: -8, width: 0, transition: { duration: 0.12, ease: 'easeIn' } }}
                transition={SIDEBAR_LABEL_TRANSITION}
                className="flex flex-col min-w-0 overflow-hidden whitespace-nowrap"
              >
                <span className="font-extrabold text-black dark:text-white text-base tracking-tight truncate">
                  OmniCampus
                </span>
                <span className="text-[10px] font-semibold text-black/75 dark:text-slate-200 uppercase tracking-wider">
                  {role} Campus
                </span>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Collapse toggle button */}
        <AnimatePresence initial={false}>
          {!isCollapsed && (
            <motion.button
              key="sidebar-collapse-btn"
              id="sidebar-toggle-button"
              type="button"
              onClick={onToggleCollapse}
              initial={{ opacity: 0, scale: 0.7 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.7, transition: { duration: 0.1 } }}
              whileHover={{ scale: 1.08 }}
              whileTap={{ scale: 0.84 }}
              transition={{ type: 'spring', stiffness: 420, damping: 18 }}
              className="no-theme-btn p-1.5 rounded-lg text-black/80 dark:text-white/80 hover:text-black dark:hover:text-white hover:bg-black/10 dark:hover:bg-white/15 transition-colors cursor-pointer shrink-0"
              title="Collapse sidebar"
            >
              <ChevronLeft className="w-4 h-4" />
            </motion.button>
          )}
        </AnimatePresence>
      </div>

      {/* When collapsed: small centered toggle button right under brand */}
      <AnimatePresence initial={false}>
        {isCollapsed && (
          <motion.div
            key="sidebar-expand-row"
            initial={{ opacity: 0, height: 0, scale: 0.75 }}
            animate={{ opacity: 1, height: 'auto', scale: 1 }}
            exit={{ opacity: 0, height: 0, scale: 0.75, transition: { duration: 0.12, ease: 'easeIn' } }}
            transition={{ type: 'spring', stiffness: 360, damping: 17, mass: 0.75 }}
            className="flex justify-center overflow-hidden shrink-0 relative z-10"
          >
            <div className="pt-2 pb-1">
              <motion.button
                id="sidebar-toggle-button-collapsed"
                type="button"
                onClick={onToggleCollapse}
                whileHover={{ scale: 1.1 }}
                whileTap={{ scale: 0.84 }}
                className="no-theme-btn p-1 rounded-lg text-black/80 dark:text-white/80 hover:text-black dark:hover:text-white hover:bg-black/10 dark:hover:bg-white/15 transition-colors cursor-pointer"
                title="Expand sidebar"
              >
                <ChevronRight className="w-4 h-4" />
              </motion.button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* User Profile Card */}
      <div
        className={cn(
          'py-3 shrink-0 overflow-visible relative z-10 transition-[padding] duration-300 ease-out',
          isCollapsed ? 'px-2' : 'px-3.5'
        )}
      >
        <motion.button
          id="nav-item-profile-top"
          type="button"
          onClick={() => onSelectModule('profile')}
          onMouseEnter={() => prefetchModule('profile')}
          onFocus={() => prefetchModule('profile')}
          onTouchStart={() => prefetchModule('profile')}
          whileTap={{ scale: 0.96 }}
          className={cn(
            'no-theme-btn group relative flex items-center w-full rounded-2xl text-left cursor-pointer border overflow-hidden transition-colors duration-200',
            currentModule === 'profile'
              ? 'bg-gray-300/95 dark:bg-white/20 text-black dark:text-white border-gray-400/80 dark:border-white/35 shadow-sm font-bold backdrop-blur-md'
              : 'border-gray-300/90 dark:border-white/20 bg-white/55 dark:bg-white/[0.08] hover:bg-gray-300/60 dark:hover:bg-white/[0.15] hover:border-gray-400/80 dark:hover:border-white/35 text-black dark:text-white backdrop-blur-md shadow-xs',
            isCollapsed ? 'justify-center p-1.5 w-11 h-11 mx-auto' : 'p-2.5 gap-3'
          )}
          title={isCollapsed ? `Profile: ${currentUser.name}` : undefined}
        >
          <div className="relative shrink-0 flex items-center justify-center">
            <img
              src={currentUser.avatar}
              alt={currentUser.name}
              className={cn(
                'w-9 h-9 rounded-xl object-cover shrink-0 transition-transform duration-200 group-hover:scale-105',
                currentModule === 'profile'
                  ? 'ring-2 ring-black/40 dark:ring-white/75'
                  : 'ring-2 ring-gray-400/70 dark:ring-white/50'
              )}
            />
            <span
              className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 bg-emerald-400 border-white dark:border-slate-900"
              title="Online"
            />
          </div>
          <AnimatePresence initial={false}>
            {!isCollapsed && (
              <motion.div
                key="sidebar-profile-text"
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -6, transition: { duration: 0.1 } }}
                transition={SIDEBAR_LABEL_TRANSITION}
                className="min-w-0 flex-1 overflow-hidden whitespace-nowrap text-left"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <p className="text-xs truncate font-extrabold tracking-tight text-black dark:text-white">
                    {currentUser.name}
                  </p>
                  <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-md shrink-0 bg-gray-300/80 dark:bg-white/15 text-black dark:text-white/95">
                    {currentUser.role}
                  </span>
                </div>
                <p className="text-[10px] truncate mt-0.5 text-black/75 dark:text-slate-200/85">
                  {currentUser.email}
                </p>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.button>
      </div>

      {/* Navigation List Organized in Clean Structure */}
      <div
        data-overscroll-container="panel"
        className={cn(
          'flex-1 overflow-y-auto overflow-x-hidden overscroll-contain py-2.5 scrollbar-thin relative z-10 transition-[padding] duration-300 ease-out',
          isCollapsed ? 'px-2' : 'px-3.5'
        )}
      >
        <div data-overscroll-content="true" className="space-y-3.5">
        {categories.map((cat) => {
          const items = filteredItems.filter((i) => i.category === cat.key);
          if (items.length === 0) return null;

          return (
            <div key={cat.key} className="space-y-1.5 overflow-visible">
              <AnimatePresence initial={false}>
                {!isCollapsed && (
                  <motion.p
                    key={`cat-label-${cat.key}`}
                    initial={{ opacity: 0, height: 0, x: -6 }}
                    animate={{ opacity: 1, height: 'auto', x: 0 }}
                    exit={{ opacity: 0, height: 0, x: -6, transition: { duration: 0.12 } }}
                    transition={SIDEBAR_LABEL_TRANSITION}
                    className="px-3 text-[10px] font-bold tracking-wider uppercase text-black/70 dark:text-slate-200/80 mb-1 overflow-hidden whitespace-nowrap"
                  >
                    {cat.label}
                  </motion.p>
                )}
              </AnimatePresence>

              <div className="space-y-1.5 overflow-visible">
                {items.map((item) => {
                  const Icon = item.icon;
                  const isActive =
                    currentModule === item.id ||
                    (item.id === 'timetable' && currentModule === 'lectureplan');

                  return (
                    <motion.button
                      key={item.id}
                      id={`nav-item-${item.id}`}
                      onClick={() => onSelectModule(item.id)}
                      onMouseEnter={() => prefetchModule(item.id)}
                      onFocus={() => prefetchModule(item.id)}
                      onTouchStart={() => prefetchModule(item.id)}
                      whileTap={{ scale: 0.96 }}
                      className={cn(
                        'no-theme-btn group relative flex items-center rounded-2xl text-xs font-semibold transition-all duration-200 cursor-pointer select-none',
                        isActive
                          ? 'text-black dark:text-white font-extrabold'
                          : 'text-black dark:text-white/90 hover:bg-black/[0.06] dark:hover:bg-white/10 hover:text-black dark:hover:text-white',
                        isCollapsed
                          ? 'w-11 h-11 mx-auto justify-center p-0 shrink-0'
                          : 'w-full px-3.5 py-2.5 justify-between'
                      )}
                    >
                      {/* Gliding Pill Indicator (Neutral Grey in Light Mode, Frosted Glass in Dark Mode) */}
                      {isActive && (
                        <motion.div
                          layoutId="activeSidebarIndicator"
                          transition={{
                            type: 'spring',
                            stiffness: 380,
                            damping: 22,
                          }}
                          className="absolute inset-0 bg-gray-300/95 dark:bg-white/20 rounded-2xl shadow-xs dark:shadow-md border border-gray-400/75 dark:border-white/30 dark:backdrop-blur-md z-0"
                        />
                      )}

                      {isCollapsed ? (
                        /* When shrinked: show ONLY logo icon, zero text, zero overflow */
                        <div className="relative z-10 flex items-center justify-center w-full h-full">
                          <Icon
                            className={cn(
                              'w-5 h-5 shrink-0 transition-transform duration-200 group-hover:scale-110',
                              isActive
                                ? 'text-black dark:text-white'
                                : 'text-black/80 dark:text-slate-200 group-hover:text-black dark:group-hover:text-white'
                            )}
                          />
                        </div>
                      ) : (
                        /* When extended: show logo and label name */
                        <>
                          <div className="relative z-10 flex items-center gap-2.5 min-w-0">
                            <Icon
                              className={cn(
                                'w-4 h-4 shrink-0 transition-transform duration-200 group-hover:scale-110',
                                isActive
                                  ? 'text-black dark:text-white'
                                  : 'text-black/80 dark:text-slate-200 group-hover:text-black dark:group-hover:text-white'
                              )}
                            />
                            <motion.span
                              initial={{ opacity: 0, x: -6 }}
                              animate={{ opacity: 1, x: 0 }}
                              transition={SIDEBAR_LABEL_TRANSITION}
                              className="truncate whitespace-nowrap overflow-hidden font-semibold text-black dark:text-white"
                            >
                              {item.label}
                            </motion.span>
                          </div>

                          {item.badge && (
                            <span
                              className={cn(
                                'relative z-10 px-1.5 py-0.2 rounded-md text-[10px] font-bold shrink-0 shadow-2xs whitespace-nowrap',
                                isActive
                                  ? 'bg-black/15 dark:bg-white/25 text-black dark:text-white'
                                  : 'bg-gray-300/80 dark:bg-white/20 text-black dark:text-white border border-gray-400/60 dark:border-white/20'
                              )}
                            >
                              {item.badge}
                            </span>
                          )}
                        </>
                      )}

                      {/* Clean Floating Tooltip when collapsed */}
                      {isCollapsed && (
                        <div className="fixed left-[90px] px-2.5 py-1.5 bg-slate-900/95 backdrop-blur-md text-white text-xs font-semibold rounded-xl shadow-xl opacity-0 pointer-events-none group-hover:opacity-100 transition-all duration-150 z-50 whitespace-nowrap border border-white/10">
                          {item.label}
                        </div>
                      )}
                    </motion.button>
                  );
                })}
              </div>
            </div>
          );
        })}
        </div>
      </div>

      {/* Sidebar Footer with Settings Icon Button */}
      <div
        className={cn(
          'p-2.5 border-t border-gray-300/90 dark:border-white/15 bg-gray-200/45 dark:bg-black/25 flex items-center shrink-0 transition-all duration-200 overflow-visible relative z-10 backdrop-blur-xs',
          isCollapsed ? 'justify-center px-2' : 'justify-start px-3.5'
        )}
      >
        <motion.button
          id="nav-item-settings"
          type="button"
          onClick={() => onSelectModule('settings')}
          onMouseEnter={() => prefetchModule('settings')}
          onFocus={() => prefetchModule('settings')}
          onTouchStart={() => prefetchModule('settings')}
          whileTap={{ scale: 0.96 }}
          aria-label="System Settings"
          title="System Settings"
          className={cn(
            'no-theme-btn group relative flex items-center rounded-2xl text-xs font-semibold transition-all duration-200 cursor-pointer select-none',
            currentModule === 'settings'
              ? 'text-black dark:text-white font-extrabold'
              : 'text-black dark:text-white/90 hover:bg-black/[0.06] dark:hover:bg-white/10 hover:text-black dark:hover:text-white',
            isCollapsed
              ? 'w-11 h-11 mx-auto justify-center p-0 shrink-0'
              : 'w-full px-3.5 py-2.5 gap-2.5 justify-start'
          )}
        >
          {currentModule === 'settings' && (
            <motion.div
              layoutId="activeSidebarIndicator"
              transition={{
                type: 'spring',
                stiffness: 450,
                damping: 34,
              }}
              className="absolute inset-0 bg-gray-300/95 dark:bg-white/20 rounded-2xl shadow-xs dark:shadow-md border border-gray-400/75 dark:border-white/30 dark:backdrop-blur-md z-0"
            />
          )}

          <div className="relative z-10 flex items-center justify-center">
            <Settings
              className={cn(
                isCollapsed ? 'w-5 h-5' : 'w-4 h-4',
                'shrink-0 transition-transform duration-300 group-hover:rotate-45',
                currentModule === 'settings'
                  ? 'text-black dark:text-white'
                  : 'text-black/80 dark:text-slate-200 group-hover:text-black dark:group-hover:text-white'
              )}
            />
          </div>

          {!isCollapsed && (
            <motion.span
              initial={{ opacity: 0, x: -6 }}
              animate={{ opacity: 1, x: 0 }}
              transition={SIDEBAR_LABEL_TRANSITION}
              className="relative z-10 truncate whitespace-nowrap overflow-hidden font-semibold text-black dark:text-white"
            >
              Settings
            </motion.span>
          )}

          {isCollapsed && (
            <div className="fixed left-[90px] px-2.5 py-1.5 bg-slate-900/95 backdrop-blur-md text-white text-xs font-semibold rounded-xl shadow-xl opacity-0 pointer-events-none group-hover:opacity-100 transition-all duration-150 z-50 whitespace-nowrap border border-white/10">
              Settings
            </div>
          )}
        </motion.button>
      </div>
    </motion.aside>

    {/* Mobile Slide-Over Curved Sidebar Drawer (Full Desktop Feature Parity on < 768px) */}
    <AnimatePresence>
      {isMobileOpen && (
        <div
          id="mobile-sidebar-overlay"
          className="fixed inset-0 z-50 flex md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile Navigation Menu"
        >
          {/* Dimmed Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onCloseMobile}
            className="fixed inset-0 bg-slate-950/55 backdrop-blur-[2px]"
            aria-hidden="true"
          />

          {/* Curved Floating Drawer Panel */}
          <motion.aside
            id="mobile-sidebar-drawer"
            initial={{ x: '-100%', opacity: 0.9 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: '-100%', opacity: 0.9 }}
            transition={{ type: 'spring', stiffness: 300, damping: 18, mass: 0.85 }}
            className="relative z-10 flex flex-col my-2 ml-2 h-[calc(100dvh-1rem)] w-[min(256px,80vw)] rounded-2xl bg-gray-200 dark:bg-slate-900 border border-gray-300 dark:border-white/15 text-black dark:text-white select-none shadow-2xl overflow-hidden"
          >
            {/* Matching Backdrop Layer */}
            <div aria-hidden="true" className="sidebar-backdrop-layer">
              <img
                src={sidebarBackdropImg}
                alt=""
                referrerPolicy="no-referrer"
                className="sidebar-backdrop-img"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
              />
              <div className="sidebar-backdrop-scrim" />
            </div>

            {/* Mobile Drawer Brand Header + Close Button */}
            <div className="h-12 flex items-center justify-between px-3 border-b border-gray-300/90 dark:border-white/15 shrink-0 relative z-10">
              <div
                className="flex items-center gap-2 min-w-0 cursor-pointer"
                onMouseEnter={() => setIsMobileLogoHovered(true)}
                onMouseLeave={() => setIsMobileLogoHovered(false)}
                onClick={() => handleMobileNavigate('dashboard')}
              >
                <motion.div
                  animate={
                    isMobileLogoHovered
                      ? { scale: 1.12, y: -1.5, rotate: -5 }
                      : { scale: 1, y: 0, rotate: 0 }
                  }
                  whileTap={{ scale: 0.9 }}
                  transition={{ type: 'spring', stiffness: 420, damping: 13 }}
                  className="flex items-center justify-center w-7 h-7 rounded-lg bg-gray-300/90 dark:bg-white/15 border border-gray-400/60 dark:border-white/20 text-black dark:text-white shadow-xs shrink-0 font-bold"
                >
                  <OmniCampusLogoIcon
                    className="w-4 h-4 text-black dark:text-white"
                    isHovered={isMobileLogoHovered}
                  />
                </motion.div>
                <div className="flex flex-col min-w-0">
                  <span className="font-extrabold text-black dark:text-white text-sm tracking-tight truncate leading-none">
                    OmniCampus
                  </span>
                  <span className="text-[9px] font-semibold text-black/75 dark:text-slate-200 uppercase tracking-wider truncate mt-0.5">
                    {role} Campus
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close navigation menu"
                className="no-theme-btn p-1.5 rounded-lg text-black/80 dark:text-white/80 hover:text-black dark:hover:text-white hover:bg-black/10 dark:hover:bg-white/15 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Profile Card + Academic Term Switcher */}
            <div className="px-2.5 pt-2 pb-1.5 space-y-1.5 shrink-0 relative z-10">
              <button
                type="button"
                onClick={() => handleMobileNavigate('profile')}
                className={cn(
                  'no-theme-btn flex items-center w-full p-2 gap-2.5 rounded-xl transition-all text-left cursor-pointer border',
                  currentModule === 'profile'
                    ? 'bg-gray-300/95 dark:bg-white/20 text-black dark:text-white border-gray-400/80 dark:border-white/35 shadow-sm font-bold'
                    : 'border-gray-300/90 dark:border-white/20 bg-white/60 dark:bg-white/[0.08] text-black dark:text-white shadow-xs'
                )}
              >
                <div className="relative shrink-0">
                  <img
                    src={currentUser.avatar}
                    alt={currentUser.name}
                    className="w-8 h-8 rounded-lg object-cover ring-1 ring-gray-400/70 dark:ring-white/50"
                  />
                  <span className="absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full border-2 bg-emerald-400 border-white dark:border-slate-900" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <p className="text-[11px] truncate font-extrabold text-black dark:text-white">
                      {currentUser.name}
                    </p>
                    <span className="text-[8.5px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded shrink-0 bg-gray-300/80 dark:bg-white/15 text-black dark:text-white/95">
                      {currentUser.role}
                    </span>
                  </div>
                  <p className="text-[9.5px] truncate mt-0.5 text-black/75 dark:text-slate-200/85">
                    {currentUser.email}
                  </p>
                </div>
              </button>

              {/* Academic Term Selector (Desktop Parity) */}
              <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-white/55 dark:bg-white/[0.08] border border-gray-300/90 dark:border-white/15">
                <div className="flex items-center gap-1.5 text-[10.5px] font-bold text-black/80 dark:text-slate-200">
                  <Calendar className="w-3 h-3 text-brand shrink-0" />
                  <span>Term</span>
                </div>
                <select
                  value={selectedTerm}
                  onChange={(e) => setSelectedTerm(e.target.value)}
                  aria-label="Academic Term"
                  className="bg-transparent border-0 text-[11px] font-extrabold text-black dark:text-white focus:outline-hidden cursor-pointer"
                >
                  <option value="Fall 2026" className="text-slate-900">Fall 2026</option>
                  <option value="Spring 2027" className="text-slate-900">Spring 2027</option>
                </select>
              </div>
            </div>

            {/* Scrollable Full Module List */}
            <div
              data-overscroll-container="panel"
              className="flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-2.5 py-1.5 relative z-10"
            >
              <div data-overscroll-content="true" className="space-y-2.5">
              {categories.map((cat) => {
                const items = filteredItems.filter((i) => i.category === cat.key);
                if (items.length === 0) return null;

                return (
                  <div key={cat.key} className="space-y-0.5">
                    <p className="px-2.5 text-[9px] font-bold tracking-wider uppercase text-black/70 dark:text-slate-200/80 mb-0.5">
                      {cat.label}
                    </p>

                    <div className="space-y-0.5">
                      {items.map((item) => {
                        const Icon = item.icon;
                        const isActive = currentModule === item.id;

                        return (
                          <React.Fragment key={item.id}>
                            <button
                              type="button"
                              onClick={() => handleMobileNavigate(item.id)}
                              onTouchStart={() => prefetchModule(item.id)}
                              className={cn(
                                'no-theme-btn w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-[11.5px] transition-colors cursor-pointer text-left',
                                isActive
                                  ? 'bg-gray-300/95 dark:bg-white/20 text-black dark:text-white font-extrabold border border-gray-400/75 dark:border-white/30 shadow-xs'
                                  : 'text-black dark:text-white/90 hover:bg-black/[0.06] dark:hover:bg-white/10 font-semibold border border-transparent'
                              )}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <Icon className="w-3.5 h-3.5 shrink-0 text-black/80 dark:text-slate-200" />
                                <span className="truncate">{item.label}</span>
                              </div>
                            </button>

                            {/* Direct Lecture Plan Shortcut right beneath Class Timetable */}
                            {item.id === 'timetable' && (
                              <button
                                type="button"
                                onClick={() => handleMobileNavigate('lectureplan')}
                                onTouchStart={() => prefetchModule('lectureplan')}
                                className={cn(
                                  'no-theme-btn w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-[11.5px] transition-colors cursor-pointer text-left',
                                  currentModule === 'lectureplan'
                                    ? 'bg-gray-300/95 dark:bg-white/20 text-black dark:text-white font-extrabold border border-gray-400/75 dark:border-white/30 shadow-xs'
                                    : 'text-black dark:text-white/90 hover:bg-black/[0.06] dark:hover:bg-white/10 font-semibold border border-transparent'
                                )}
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <ClipboardList className="w-3.5 h-3.5 shrink-0 text-black/80 dark:text-slate-200" />
                                  <span className="truncate">Lecture Plan</span>
                                </div>
                              </button>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
              </div>
            </div>

            {/* Mobile Drawer Settings Footer */}
            <div className="p-2 px-2.5 pb-[calc(0.5rem+env(safe-area-inset-bottom))] border-t border-gray-300/90 dark:border-white/15 bg-gray-200/55 dark:bg-black/25 shrink-0 relative z-10">
              <button
                type="button"
                onClick={() => handleMobileNavigate('settings')}
                onTouchStart={() => prefetchModule('settings')}
                className={cn(
                  'no-theme-btn w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-[11.5px] transition-colors cursor-pointer',
                  currentModule === 'settings'
                    ? 'bg-gray-300/95 dark:bg-white/20 text-black dark:text-white font-extrabold border border-gray-400/75 dark:border-white/30 shadow-xs'
                    : 'text-black dark:text-white/90 hover:bg-black/[0.06] dark:hover:bg-white/10 font-semibold border border-transparent'
                )}
              >
                <Settings className="w-3.5 h-3.5 shrink-0 text-black/80 dark:text-slate-200" />
                <span>System Settings</span>
              </button>
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
    </>
  );
});

Sidebar.displayName = 'Sidebar';

import { lazy, type ComponentType } from 'react';
import { ERPModuleId, UserRole } from '../types';

type ModuleImportFn<P = Record<string, unknown>> = () => Promise<{ default: ComponentType<P> }>;

const loadedModules = new Set<ERPModuleId>(['dashboard']);
const inflightModules = new Map<ERPModuleId, Promise<unknown>>();

export function isChunkLoadError(err: unknown): boolean {
  const message =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : String(err ?? '');
  return (
    /failed to fetch dynamically imported module/i.test(message) ||
    /importing a module script failed/i.test(message) ||
    /loading chunk [\w-]+ failed/i.test(message) ||
    /error loading dynamically imported module/i.test(message) ||
    /ChunkLoadError/i.test(message)
  );
}

function createTrackedImporter<P = Record<string, unknown>>(
  id: ERPModuleId,
  importer: ModuleImportFn<P>
): ModuleImportFn<P> {
  return () => {
    const existing = inflightModules.get(id) as Promise<{ default: ComponentType<P> }> | undefined;
    if (existing) return existing;

    const runWithRetry = async (attempt = 0): Promise<{ default: ComponentType<P> }> => {
      try {
        return await importer();
      } catch (err) {
        if (attempt < 1 && isChunkLoadError(err)) {
          await new Promise((resolve) => setTimeout(resolve, 350));
          return runWithRetry(attempt + 1);
        }
        throw err;
      }
    };

    const promise = runWithRetry()
      .then((mod) => {
        loadedModules.add(id);
        return mod;
      })
      .catch((err) => {
        inflightModules.delete(id);
        throw err;
      });

    inflightModules.set(id, promise);
    return promise;
  };
}

export const moduleImporters = {
  profile: createTrackedImporter('profile', () =>
    import('../components/modules/ProfileModule').then((m) => ({
      default: m.ProfileModule,
    }))
  ),
  students: createTrackedImporter('students', () =>
    import('../components/modules/StudentsModule').then((m) => ({
      default: m.StudentsModule,
    }))
  ),
  faculty: createTrackedImporter('faculty', () =>
    import('../components/modules/FacultyModule').then((m) => ({
      default: m.FacultyModule,
    }))
  ),
  admissions: createTrackedImporter('admissions', () =>
    import('../components/modules/AdmissionsModule').then((m) => ({
      default: m.AdmissionsModule,
    }))
  ),
  academics: createTrackedImporter('academics', () =>
    import('../components/modules/AcademicsModule').then((m) => ({
      default: m.AcademicsModule,
    }))
  ),
  lectureplan: createTrackedImporter('lectureplan', () =>
    import('../components/modules/LecturePlanModule').then((m) => ({
      default: m.LecturePlanModule,
    }))
  ),
  attendance: createTrackedImporter('attendance', () =>
    import('../components/modules/AttendanceModule').then((m) => ({
      default: m.AttendanceModule,
    }))
  ),
  timetable: createTrackedImporter('timetable', () =>
    import('../components/modules/TimetableModule').then((m) => ({
      default: m.TimetableModule,
    }))
  ),
  exams: createTrackedImporter('exams', () =>
    import('../components/modules/ExamsModule').then((m) => ({
      default: m.ExamsModule,
    }))
  ),
  results: createTrackedImporter('results', () =>
    import('../components/modules/ResultsModule').then((m) => ({
      default: m.ResultsModule,
    }))
  ),
  notices: createTrackedImporter('notices', () =>
    import('../components/modules/NoticesModule').then((m) => ({
      default: m.NoticesModule,
    }))
  ),
  performance: createTrackedImporter('performance', () =>
    import('../components/modules/performance/StudentPerformanceAnalyticsDashboard').then((m) => ({
      default: m.StudentPerformanceAnalyticsDashboard,
    }))
  ),
  finance: createTrackedImporter('finance', () =>
    import('../components/modules/FinanceModule').then((m) => ({
      default: m.FinanceModule,
    }))
  ),
  library: createTrackedImporter('library', () =>
    import('../components/modules/LibraryModule').then((m) => ({
      default: m.LibraryModule,
    }))
  ),
  hostel: createTrackedImporter('hostel', () =>
    import('../components/modules/HostelModule').then((m) => ({
      default: m.HostelModule,
    }))
  ),
  hr: createTrackedImporter('hr', () =>
    import('../components/modules/HRModule').then((m) => ({
      default: m.HRModule,
    }))
  ),
  documents: createTrackedImporter('documents', () =>
    import('../components/modules/DocumentsModule').then((m) => ({
      default: m.DocumentsModule,
    }))
  ),
  userfiles: createTrackedImporter('userfiles', () =>
    import('../components/modules/UserFilesModule').then((m) => ({
      default: m.UserFilesModule,
    }))
  ),
  reports: createTrackedImporter('reports', () =>
    import('../components/modules/ReportsModule').then((m) => ({
      default: m.ReportsModule,
    }))
  ),
  settings: createTrackedImporter('settings', () =>
    import('../components/modules/SettingsModule').then((m) => ({
      default: m.SettingsModule,
    }))
  ),
} as const;

export const LazyModules = {
  ProfileModule: lazy(moduleImporters.profile),
  StudentsModule: lazy(moduleImporters.students),
  FacultyModule: lazy(moduleImporters.faculty),
  AdmissionsModule: lazy(moduleImporters.admissions),
  AcademicsModule: lazy(moduleImporters.academics),
  LecturePlanModule: lazy(moduleImporters.lectureplan),
  AttendanceModule: lazy(moduleImporters.attendance),
  TimetableModule: lazy(moduleImporters.timetable),
  ExamsModule: lazy(moduleImporters.exams),
  ResultsModule: lazy(moduleImporters.results),
  NoticesModule: lazy(moduleImporters.notices),
  StudentPerformanceAnalyticsDashboard: lazy(moduleImporters.performance),
  FinanceModule: lazy(moduleImporters.finance),
  LibraryModule: lazy(moduleImporters.library),
  HostelModule: lazy(moduleImporters.hostel),
  HRModule: lazy(moduleImporters.hr),
  DocumentsModule: lazy(moduleImporters.documents),
  UserFilesModule: lazy(moduleImporters.userfiles),
  ReportsModule: lazy(moduleImporters.reports),
  SettingsModule: lazy(moduleImporters.settings),
};

export function isModuleLoaded(id: ERPModuleId): boolean {
  return loadedModules.has(id);
}

/**
 * Prefetches a section's JS chunk ahead of click (on hover, focus, or touch start)
 * so navigating to that section happens instantaneously with zero network stall.
 */
export function prefetchModule(id: ERPModuleId): void {
  if (id === 'dashboard' || loadedModules.has(id) || inflightModules.has(id)) return;
  const importer = moduleImporters[id];
  if (!importer) return;
  void importer().catch(() => {
    // Ignore transient network errors during speculative prefetch; Suspense will retry on click
  });
}

const ROLE_PRIORITY_MODULES: Record<UserRole, ERPModuleId[]> = {
  Admin: [
    'attendance',
    'timetable',
    'students',
    'admissions',
    'faculty',
    'academics',
    'exams',
    'results',
    'notices',
    'performance',
    'finance',
    'library',
    'hostel',
    'hr',
    'documents',
    'userfiles',
    'reports',
    'settings',
    'profile',
    'lectureplan',
  ],
  Director: [
    'attendance',
    'timetable',
    'faculty',
    'students',
    'academics',
    'exams',
    'results',
    'notices',
    'performance',
    'library',
    'documents',
    'userfiles',
    'settings',
    'profile',
    'lectureplan',
  ],
  Faculty: [
    'attendance',
    'timetable',
    'lectureplan',
    'students',
    'academics',
    'exams',
    'results',
    'notices',
    'performance',
    'library',
    'documents',
    'userfiles',
    'settings',
    'profile',
  ],
  Student: [
    'attendance',
    'timetable',
    'academics',
    'exams',
    'results',
    'notices',
    'performance',
    'documents',
    'userfiles',
    'settings',
    'profile',
  ],
};

/**
 * Quietly warms role-relevant ERP section chunks during browser idle windows
 * in small staggered batches so switching sections never waits on cold downloads.
 * Respects Save-Data / slow cellular connections.
 */
export function prefetchRoleModulesInIdle(role: UserRole): () => void {
  if (typeof window === 'undefined') return () => {};

  const nav = navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string };
  };
  if (nav.connection?.saveData || nav.connection?.effectiveType === '2g' || nav.connection?.effectiveType === 'slow-2g') {
    return () => {};
  }

  const queue = [...(ROLE_PRIORITY_MODULES[role] || ROLE_PRIORITY_MODULES.Student)].slice(0, 6);
  let cancelled = false;
  let timerId: number | null = null;
  let idleId: number | null = null;

  const scheduleNext = () => {
    if (cancelled || queue.length === 0) return;

    const runBatch = () => {
      if (cancelled) return;
      // Prefetch 1 module per idle slice so main thread & network stay uncontended
      const nextMod = queue.shift();
      if (nextMod) prefetchModule(nextMod);
      if (queue.length > 0 && !cancelled) {
        timerId = window.setTimeout(scheduleNext, 800);
      }
    };

    if (typeof window.requestIdleCallback === 'function') {
      idleId = window.requestIdleCallback(runBatch, { timeout: 2000 });
    } else {
      timerId = window.setTimeout(runBatch, 500);
    }
  };

  // Start warming 2.5s after workspace paint so initial render & Firestore sync stay uncontended
  timerId = window.setTimeout(scheduleNext, 2500);

  return () => {
    cancelled = true;
    if (timerId !== null) window.clearTimeout(timerId);
    if (idleId !== null && typeof window.cancelIdleCallback === 'function') {
      window.cancelIdleCallback(idleId);
    }
  };
}

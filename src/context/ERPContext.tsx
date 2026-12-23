import React, { createContext, useContext, useState, useEffect, useRef, useMemo } from 'react';
import {
  Student,
  FacultyMember,
  AdmissionCandidate,
  AcademicCourse,
  AttendanceRecord,
  FacultyAttendanceRecord,
  StudentAttendanceRecord,
  AppNotification,
  TimetableSlot,
  ExamRecord,
  ResultRecord,
  FinancialTransaction,
  LibraryItem,
  HostelOccupancy,
  HREmployee,
  DocumentRecord,
  AnnouncementItem,
  UserRole,
  UserProfile,
  ApprovalStatus,
  RequestableUserRole,
  RoleApprovalRequest,
  ERPModuleId,
  ColorThemeId,
  ColorThemeOption,
  UserUploadedFile,
  LecturePlanItem,
  AdmissionFormConfig,
  QRAttendanceSession,
  QRAttendanceRecord,
  QRAttendanceAuditLog,
} from '../types';
import {
  sendStudentRegistrationEmail,
  sendRoleApprovalEmail,
  fetchGoogleFormResponses,
  getGoogleFormsAccessToken,
  findLatestRegistrationFormInDrive,
  type ParsedFormSubmission,
} from '../services/googleFormsService';
import { formatRealTimestamp, parseTimestampMs } from '../utils/timeHelpers';
import { buildPortalLoginUrl } from '../utils/portalUrlHelpers';
import {
  buildDeletedAdmissionMatcher,
  buildDeletedAdmissionTombstoneId,
  extractResponseIdFromAdmissionId,
  isCandidateDeleted,
  isSubmissionDeleted,
  isWithinAdmissionFetchWindow,
  normalizeAdmissionCandidate,
  normalizeAdmissionEmail,
  normalizeAdmissionList,
  selectNewUnapprovedAdmissions,
  shouldImportResubmissionForEmail,
  type DeletedAdmissionTombstone,
} from '../utils/admissionHelpers';
import { capitalizeTopicFirstLetter } from '../utils/syllabusScheduler';
import {
  LECTURE_PLAN_COMPAT_TIERS,
  buildLecturePlanFirestorePayload,
  isFirestorePermissionDeniedError,
  mergeLecturePlanMetaOverlay,
  removeLecturePlanMetaOverlay,
  saveLecturePlanMetaOverlay,
  type LecturePlanCompatTier,
} from '../utils/lecturePlanCompat';
import { dispatchFormalPasswordResetEmail } from '../services/mailService';
import {
  provisionStudentAccountFromRegistration,
  deriveDepartmentFromCourse,
  generateStudentEnrollmentNo,
} from '../services/studentOnboardingService';
import { loginProfiles } from '../data/mockData';
import { auth, db, ensureFreshFirebaseToken } from '../lib/firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreErrors';
import { safeStorageGet, safeStorageRemove, safeStorageSet } from '../utils/authHelpers';
import {
  mergeRoleApprovalRequest,
  resolveEffectiveApprovalState,
  type RoleDecisionMetadata,
} from '../utils/approvalHelpers';
import {
  computeStudentAttendancePct,
  computeStudentCgpa,
  isAttendanceRecordForStudent,
  isQRAttendanceRecordForStudent,
  isResultForStudent,
} from '../utils/studentStats';
import { onAuthStateChanged, signOut, User as FirebaseUser } from 'firebase/auth';
import {
  isLoginRoleCheckInFlight,
  subscribeLoginRoleCheckSettled,
} from '../utils/authHelpers';
import {
  getSketchAvatar,
  isEmptyOrLegacyDefaultAvatar,
  resolveProfileAvatar,
} from '../utils/sketchAvatars';
import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
  query,
  where,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
} from 'firebase/firestore';

import {
  ADMIN_EMAIL,
  ADMIN_EMAILS,
  isDesignatedAdminEmail,
} from '../lib/adminConfig';

export { ADMIN_EMAIL, ADMIN_EMAILS, isDesignatedAdminEmail };

// Kept as safe no-op exports for compatibility — never delete or hide real saved Firestore records
export const ALL_DEMO_IDS = new Set<string>();
export const isDemoRecord = (_id?: string | null, _data?: unknown): boolean => false;

// Recursively remove undefined values so Cloud Firestore setDoc/updateDoc never rejects valid payloads
function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object' && !(value instanceof Date)) {
    const cleaned: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (val !== undefined) {
        cleaned[key] = stripUndefinedDeep(val);
      }
    }
    return cleaned as T;
  }
  return value;
}

export const COLOR_THEMES: ColorThemeOption[] = [
  {
    id: 'starline',
    name: 'Steel Slate',
    subtitle: 'Modern Clean Slate & Cool Charcoal Tone',
    primaryColor: '#6C7D8A',
    accentColor: '#4F606C',
    previewBg: 'from-[#6C7D8A] to-[#4F606C]',
  },
  {
    id: 'pink',
    name: 'Light Pink',
    subtitle: 'Soft Blush Pink & Pastel Rose',
    primaryColor: '#ec6ca3',
    accentColor: '#f9a8d4',
    previewBg: 'from-pink-300 to-pink-500',
  },
  {
    id: 'indigo',
    name: 'Royal Indigo',
    subtitle: 'Deep Indigo & Clean Slate',
    primaryColor: '#4f46e5',
    accentColor: '#6366f1',
    previewBg: 'from-indigo-600 to-indigo-700',
  },
  {
    id: 'emerald',
    name: 'Emerald Forest',
    subtitle: 'Botanical Emerald & Mint Green',
    primaryColor: '#059669',
    accentColor: '#10b981',
    previewBg: 'from-emerald-600 to-teal-700',
  },
  {
    id: 'sapphire',
    name: 'Ocean Sapphire',
    subtitle: 'Corporate Blue & Tech Cyan',
    primaryColor: '#2563eb',
    accentColor: '#3b82f6',
    previewBg: 'from-blue-600 to-indigo-600',
  },
  {
    id: 'rose',
    name: 'Crimson Rose',
    subtitle: 'Academic Wine & Vibrant Rose',
    primaryColor: '#e11d48',
    accentColor: '#f43f5e',
    previewBg: 'from-rose-600 to-pink-700',
  },
  {
    id: 'amber',
    name: 'Warm Amber',
    subtitle: 'Golden Ochre & Sunset Copper',
    primaryColor: '#d97706',
    accentColor: '#f59e0b',
    previewBg: 'from-amber-600 to-orange-600',
  },
  {
    id: 'violet',
    name: 'Royal Violet',
    subtitle: 'Deep Purple & Soft Lavender',
    primaryColor: '#7c3aed',
    accentColor: '#8b5cf6',
    previewBg: 'from-purple-600 to-violet-700',
  },
  {
    id: 'slate',
    name: 'Monochrome Slate',
    subtitle: 'Architectural Charcoal & Neutral Zinc',
    primaryColor: '#334155',
    accentColor: '#475569',
    previewBg: 'from-slate-700 to-slate-900',
  },
];

interface ERPContextType {
  // Theme & Appearance
  theme: ColorThemeId;
  setTheme: (theme: ColorThemeId) => void;
  availableThemes: ColorThemeOption[];
  isDarkMode: boolean;
  toggleDarkMode: () => void;
  setDarkMode: (dark: boolean) => void;

  // Role & Auth
  role: UserRole;
  setRole: (role: UserRole) => void;
  currentUser: UserProfile;
  firebaseUser: FirebaseUser | null;
  isAuthLoading: boolean;
  logout: () => Promise<void>;
  updateUserProfile: (updates: Partial<UserProfile>) => Promise<void>;

  // Active Module
  currentModule: ERPModuleId;
  setCurrentModule: (module: ERPModuleId) => void;

  // Collections (All starting empty for newly added data)
  userFiles: UserUploadedFile[];
  students: Student[];
  faculty: FacultyMember[];
  admissions: AdmissionCandidate[];
  admissionFormConfig: AdmissionFormConfig | null;
  courses: AcademicCourse[];
  attendanceRecords: AttendanceRecord[];
  facultyAttendanceRecords: FacultyAttendanceRecord[];
  studentAttendanceRecords: StudentAttendanceRecord[];
  notifications: AppNotification[];
  timetableSlots: TimetableSlot[];
  exams: ExamRecord[];
  results: ResultRecord[];
  transactions: FinancialTransaction[];
  libraryItems: LibraryItem[];
  hostelRooms: HostelOccupancy[];
  employees: HREmployee[];
  documents: DocumentRecord[];
  announcements: AnnouncementItem[];
  lecturePlans: LecturePlanItem[];
  roleRequests: RoleApprovalRequest[];
  qrAttendanceSessions: QRAttendanceSession[];
  qrAttendanceRecords: QRAttendanceRecord[];
  qrAttendanceAuditLogs: QRAttendanceAuditLog[];

  // Role Approval Actions (Admin)
  approveRoleRequest: (
    requestId: string,
    options?: {
      workspaceAccessToken?: string;
      sendApprovalEmail?: boolean;
      sendPasswordResetLink?: boolean;
    }
  ) => Promise<{ emailSent: boolean; emailWarning?: string }>;
  rejectRoleRequest: (requestId: string, reason?: string) => Promise<void>;
  deleteRoleRequest: (requestId: string) => Promise<void>;
  resubmitRoleRequest: () => Promise<void>;

  // Mutations
  addStudent: (student: Omit<Student, 'id'> & { id?: string }) => void;
  deleteStudent: (id: string) => void;
  updateStudent: (student: Student) => void;

  addFaculty: (faculty: Omit<FacultyMember, 'id'> & { id?: string }) => void;
  deleteFaculty: (id: string) => void;
  updateFaculty: (faculty: FacultyMember) => void;

  addAdmission: (candidate: Omit<AdmissionCandidate, 'id'> & { id?: string }) => void;
  updateAdmissionStage: (id: string, stage: AdmissionCandidate['stage']) => void;
  deleteAdmission: (id: string) => Promise<void> | void;
  saveAdmissionFormConfig: (config: AdmissionFormConfig) => Promise<void>;
  clearAdmissionFormConfig: () => Promise<void>;
  importGoogleFormSubmissions: (
    submissions: ParsedFormSubmission[],
    overrideTombstones?: DeletedAdmissionTombstone[]
  ) => Promise<{ importedCount: number; newlyImported: AdmissionCandidate[] }>;
  fetchGoogleFormRegisteredStudents: (workspaceAccessToken?: string) => Promise<{
    adminEmail: string;
    totalCount: number;
    newlyFetchedCount: number;
    liveFormsCount: number;
    totalRawFormsCount?: number;
    googleFormsWarning?: string;
    formConfig: AdmissionFormConfig | null;
    registeredStudents: AdmissionCandidate[];
    newStudents: AdmissionCandidate[];
    newlyImportedIds: string[];
    syncedAt: string;
  }>;
  onboardAndEmailRegisteredStudent: (
    candidate: AdmissionCandidate,
    workspaceAccessToken?: string
  ) => Promise<{ ok: boolean; alreadyExisted: boolean; emailSent: boolean; error?: string }>;
  completeFirstLoginPasswordSetup: () => Promise<void>;

  addCourse: (course: Omit<AcademicCourse, 'id'> & { id?: string }) => void;
  deleteCourse: (id: string) => void;

  addAttendanceRecord: (record: Omit<AttendanceRecord, 'id'> & { id?: string }) => void;
  deleteAttendanceRecord: (id: string) => void;

  addFacultyAttendanceRecord: (record: Omit<FacultyAttendanceRecord, 'id'> & { id?: string }) => void;
  deleteFacultyAttendanceRecord: (id: string) => void;

  addStudentAttendanceRecord: (record: Omit<StudentAttendanceRecord, 'id'> & { id?: string }) => void;
  deleteStudentAttendanceRecord: (id: string) => void;

  markStudentAttendanceSingle: (params: {
    student: Student;
    courseCode: string;
    courseTitle: string;
    department: string;
    date: string;
    timeSlot?: string;
    status: 'Present' | 'Absent';
    facultyName: string;
    facultyId?: string;
    venue?: string;
  }) => void;

  // Smart QR Attendance (Permanent, Immutable Records & Append-Only Audit Logs)
  saveQRAttendanceSession: (session: QRAttendanceSession) => Promise<void>;
  commitImmutableQRAttendanceRecord: (record: QRAttendanceRecord) => Promise<void>;
  finalizeQRAttendanceAbsents: (params: {
    session: QRAttendanceSession;
    absentRecords: QRAttendanceRecord[];
    nextStatus: 'submission_closed' | 'closed';
    closedAtMs?: number;
  }) => Promise<void>;
  appendQRAuditLog: (
    log: Omit<QRAttendanceAuditLog, 'id' | 'actorUid' | 'actorRole' | 'actorName' | 'actorEmail' | 'createdAt'> & {
      id?: string;
      actorUid?: string;
      actorRole?: UserRole;
      actorName?: string;
      actorEmail?: string;
    }
  ) => Promise<void>;

  addNotification: (notification: Omit<AppNotification, 'id' | 'timestamp'> & { id?: string; timestamp?: number }) => void;
  markNotificationAsRead: (id: string) => void;
  clearNotifications: () => void;

  addTimetableSlot: (slot: Omit<TimetableSlot, 'id'> & { id?: string }) => void;
  updateTimetableSlot: (id: string, updates: Partial<TimetableSlot>) => void;
  deleteTimetableSlot: (id: string) => void;
  clearFacultyTimetable: (target: {
    facultyId?: string;
    employeeId?: string;
    email?: string;
    name?: string;
  }) => Promise<TimetableSlot[]>;
  batchSetTimetableSlots: (slots: TimetableSlot[]) => void;

  addExam: (exam: Omit<ExamRecord, 'id'> & { id?: string }) => void;
  toggleExamHallTicket: (id: string) => void;
  deleteExam: (id: string) => void;

  addResult: (result: Omit<ResultRecord, 'id'> & { id?: string }) => void;
  deleteResult: (id: string) => void;

  addTransaction: (transaction: Omit<FinancialTransaction, 'id'> & { id?: string }) => void;
  deleteTransaction: (id: string) => void;

  addLibraryItem: (item: Omit<LibraryItem, 'id'> & { id?: string }) => void;
  deleteLibraryItem: (id: string) => void;

  addHostelRoom: (room: HostelOccupancy) => void;
  deleteHostelRoom: (block: string, roomNo: string) => void;

  addEmployee: (employee: Omit<HREmployee, 'id'> & { id?: string }) => void;
  deleteEmployee: (id: string) => void;

  addDocument: (document: Omit<DocumentRecord, 'id'> & { id?: string }) => Promise<void>;
  deleteDocument: (id: string) => Promise<void>;

  addAnnouncement: (announcement: Omit<AnnouncementItem, 'id'> & { id?: string }) => void;
  deleteAnnouncement: (id: string) => void;

  addLecturePlan: (item: Omit<LecturePlanItem, 'id' | 'createdAt'> & { id?: string; createdAt?: string }) => Promise<LecturePlanItem | null>;
  addLecturePlansBatch: (items: Array<Omit<LecturePlanItem, 'id' | 'createdAt'> & { id?: string; createdAt?: string }>) => Promise<LecturePlanItem[]>;
  updateLecturePlan: (id: string, updates: Partial<LecturePlanItem>) => Promise<void>;
  deleteLecturePlan: (id: string) => Promise<void>;

  // Database Sync & Persistence Status
  isDatabaseSynced: boolean;
  lastSyncTime: string;
  syncDatabaseNow: () => Promise<void>;

  // File Uploads & Cloud Storage
  uploadUserFile: (fileData: {
    name: string;
    title?: string;
    fileType: string;
    sizeBytes: number;
    dataUrl: string;
    category: string;
  }) => Promise<void>;
  deleteUserFile: (fileId: string) => Promise<void>;

  // Clear data
  clearAllData: () => void;
}

const ERPContext = createContext<ERPContextType | undefined>(undefined);

const STORAGE_KEYS = {
  ROLE: 'erp_user_role',
  THEME: 'erp_color_theme',
  STUDENTS: 'erp_students',
  FACULTY: 'erp_faculty',
  ADMISSIONS: 'erp_admissions',
  COURSES: 'erp_courses',
  ATTENDANCE: 'erp_attendance',
  FACULTY_ATTENDANCE: 'erp_faculty_attendance',
  STUDENT_ATTENDANCE: 'erp_student_attendance',
  NOTIFICATIONS: 'erp_notifications',
  TIMETABLE: 'erp_timetable',
  EXAMS: 'erp_exams',
  RESULTS: 'erp_results',
  TRANSACTIONS: 'erp_transactions',
  LIBRARY: 'erp_library',
  HOSTEL: 'erp_hostel',
  EMPLOYEES: 'erp_employees',
  DOCUMENTS: 'erp_documents',
  ANNOUNCEMENTS: 'erp_announcements',
  LECTURE_PLANS: 'erp_lecture_plans',
  ADMISSION_FORM_CONFIG: 'erp_admission_form_config',
  DELETED_ADMISSIONS: 'erp_deleted_admissions',
  QR_SESSIONS: 'erp_qr_attendance_sessions',
  QR_RECORDS: 'erp_qr_attendance_records',
  QR_AUDIT_LOGS: 'erp_qr_attendance_audit_logs',
};

// Safe localStorage loader starting EMPTY by default
function loadStorage<T>(key: string, defaultValue: T): T {
  try {
    const saved = localStorage.getItem(key);
    if (saved) {
      return JSON.parse(saved);
    }
  } catch (err) {
    console.error(`Failed to parse stored ERP data for ${key}`, err);
  }
  return defaultValue;
}

// Allowed modules per role
export const ROLE_ALLOWED_MODULES: Record<UserRole, ERPModuleId[]> = {
  Student: ['dashboard', 'profile', 'academics', 'lectureplan', 'timetable', 'exams', 'results', 'attendance', 'notices', 'performance', 'documents', 'userfiles', 'settings'],
  Faculty: ['dashboard', 'profile', 'students', 'academics', 'lectureplan', 'attendance', 'timetable', 'exams', 'results', 'notices', 'performance', 'library', 'documents', 'userfiles', 'settings'],
  Director: ['dashboard', 'profile', 'students', 'faculty', 'academics', 'lectureplan', 'attendance', 'timetable', 'exams', 'results', 'notices', 'performance', 'library', 'documents', 'userfiles', 'settings'],
  Admin: [
    'dashboard',
    'profile',
    'students',
    'faculty',
    'admissions',
    'academics',
    'lectureplan',
    'attendance',
    'timetable',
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
  ],
};

export const ERPProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setThemeState] = useState<ColorThemeId>(() => {
    const savedTheme = safeStorageGet(STORAGE_KEYS.THEME) as ColorThemeId | null;
    return savedTheme && COLOR_THEMES.some((t) => t.id === savedTheme) ? savedTheme : 'starline';
  });

  const [isDarkMode, setIsDarkModeState] = useState<boolean>(() => {
    const saved = safeStorageGet('erp_dark_mode');
    if (saved !== null) {
      return saved === 'true';
    }
    if (typeof window !== 'undefined' && window.matchMedia) {
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
    return false;
  });

  const [role, setRoleState] = useState<UserRole>(() => {
    const savedRole = safeStorageGet(STORAGE_KEYS.ROLE) as UserRole | null;
    return savedRole && loginProfiles[savedRole] ? savedRole : 'Admin';
  });

  const [currentModule, setCurrentModuleState] = useState<ERPModuleId>('dashboard');

  // Firebase Auth and Profile state
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [customProfile, setCustomProfile] = useState<UserProfile | null>(null);

  // User uploaded files collection
  const [userFiles, setUserFiles] = useState<UserUploadedFile[]>([]);

  // Listen to Firebase Auth state (with cross-browser safety timeout in case storage stalls)
  useEffect(() => {
    let authResolved = false;
    const authSafetyTimer = window.setTimeout(() => {
      if (!authResolved) {
        setIsAuthLoading(false);
      }
    }, 8000);

    const handleAuthUser = async (user: FirebaseUser | null) => {
        if (user && isLoginRoleCheckInFlight()) {
          // Wait until AuthScreen finishes checking selected login role against account role
          return;
        }
        authResolved = true;
        window.clearTimeout(authSafetyTimer);
        setFirebaseUser(user);
      if (user) {
        try {
          const userEmail = (user.email || '').trim().toLowerCase();
          const isDesignatedAdmin = isDesignatedAdminEmail(userEmail);

          const userDocRef = doc(db, 'users', user.uid);
          const snap = await getDoc(userDocRef);
          if (snap.exists()) {
            const data = snap.data();
            // Strictly enforce: only designated Admin emails are allowed as Admin
            let userRole: UserRole = 'Student';
            if (isDesignatedAdmin) {
              userRole = 'Admin';
            } else if (data.role === 'Director') {
              userRole = 'Director';
            } else if (data.role === 'Faculty') {
              userRole = 'Faculty';
            } else {
              userRole = 'Student';
            }

            let decisionMeta: RoleDecisionMetadata | null = null;
            let approvedDirRecord: {
              role?: UserRole;
              approvedBy?: string;
              approvedAt?: string;
              idNumber?: string;
            } | null = null;

            if (!isDesignatedAdmin && (data.approvalStatus === 'pending' || data.approvalStatus === 'rejected')) {
              try {
                const reqNotifSnap = await getDoc(doc(db, 'notifications', `role-req-${user.uid}`));
                if (reqNotifSnap.exists()) {
                  decisionMeta = (reqNotifSnap.data()?.metadata || null) as RoleDecisionMetadata | null;
                }
              } catch {
                // Non-blocking fallback
              }

              if (!decisionMeta || decisionMeta.requestStatus === 'pending') {
                try {
                  const targetDirColl =
                    data.role === 'Faculty' || data.role === 'Director' ? 'faculty' : 'students';
                  const dirSnap = await getDoc(doc(db, targetDirColl, user.uid));
                  if (dirSnap.exists()) {
                    const dirData = dirSnap.data() as Record<string, unknown>;
                    if (dirData.approvalStatus === 'approved' && typeof dirData.approvedBy === 'string') {
                      approvedDirRecord = {
                        role:
                          dirData.role === 'Director' || dirData.role === 'Faculty' || dirData.role === 'Student'
                            ? (dirData.role as UserRole)
                            : undefined,
                        approvedBy: dirData.approvedBy,
                        approvedAt: typeof dirData.approvedAt === 'string' ? dirData.approvedAt : undefined,
                        idNumber:
                          typeof dirData.employeeId === 'string'
                            ? dirData.employeeId
                            : typeof dirData.enrollmentNo === 'string'
                            ? dirData.enrollmentNo
                            : undefined,
                      };
                    }
                  }
                } catch {
                  // Non-blocking fallback
                }
              }
            }

            const effectiveApproval = resolveEffectiveApprovalState({
              isDesignatedAdmin,
              userDocRole: userRole,
              userDocStatus: data.approvalStatus,
              userDocSignupRequestAt: data.signupRequestAt || data.createdAt,
              userDocApprovedBy: data.approvedBy,
              userDocApprovedAt: data.approvedAt,
              userDocRejectedReason: data.rejectedReason,
              userDocIdNumber: data.idNumber || data.employeeId || data.facultyId,
              decisionMeta,
              approvedDirectoryRecord: approvedDirRecord,
            });

            userRole = effectiveApproval.role;
            const resolvedApprovalStatus: ApprovalStatus = effectiveApproval.approvalStatus;
            const isApprovedStaff =
              (userRole === 'Faculty' || userRole === 'Director') &&
              resolvedApprovalStatus === 'approved';

            // Self-sync verified Admin decision back into own /users/{uid} document when needed
            if (effectiveApproval.needsUserDocSelfSync) {
              setDoc(
                userDocRef,
                {
                  role: userRole,
                  approvalStatus: resolvedApprovalStatus,
                  approvedBy: effectiveApproval.approvedBy,
                  approvedAt: effectiveApproval.approvedAt,
                  rejectedReason: effectiveApproval.rejectedReason,
                  ...(effectiveApproval.employeeId ? { idNumber: effectiveApproval.employeeId } : {}),
                  updatedAt: new Date().toISOString(),
                },
                { merge: true }
              ).catch(() => {});
            }

            // Replace empty, stock unsplash, or legacy cartoon default photos with Instagram-style empty silhouette
            const isDemoAvatar = isEmptyOrLegacyDefaultAvatar(data.avatar);
            const cleanAvatar = isDemoAvatar ? getSketchAvatar(userRole) : data.avatar;

            // Silently synchronize Firestore if avatar needed normalization (never elevate role/approval)
            if (isDemoAvatar) {
              setDoc(userDocRef, { avatar: cleanAvatar }, { merge: true }).catch((err) => {
                console.warn('Silent avatar update notice:', err);
              });
            }

            let resolvedIdNumber = data.idNumber || data.employeeId || data.facultyId || '';
            if (isApprovedStaff) {
              if (!resolvedIdNumber) {
                const prefix = userRole === 'Director' ? 'DIR' : 'FAC';
                resolvedIdNumber = `${prefix}-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
                setDoc(
                  userDocRef,
                  { idNumber: resolvedIdNumber, employeeId: resolvedIdNumber, facultyId: resolvedIdNumber },
                  { merge: true }
                ).catch(() => {});
              }

              // Persist ONLY approved Faculty/Director to faculty collection
              const facRecord: FacultyMember = {
                id: user.uid,
                employeeId: resolvedIdNumber,
                name: data.name || user.displayName || (userRole === 'Director' ? 'Director' : 'Faculty Member'),
                email: data.email || user.email || '',
                avatar: cleanAvatar,
                department: data.department || 'Computer Science & AI',
                designation:
                  userRole === 'Director'
                    ? 'Director'
                    : (data.designation || 'Assistant Professor'),
                specialization:
                  data.specialization ||
                  (userRole === 'Director' ? 'Academic Leadership & Governance' : 'Core Academics'),
                coursesAssigned: data.coursesAssigned || [],
                weeklyHours: 14,
                publicationsCount: 0,
                rating: 4.8,
                status: 'Active',
                phone: data.phone || '',
                officeRoom: data.officeRoom || (userRole === 'Director' ? 'Directorate Wing' : 'Room 302, Academic Block'),
                joinedYear: data.joinedYear || new Date().getFullYear(),
              };
              setDoc(doc(db, 'faculty', user.uid), facRecord, { merge: true }).catch(() => {});
              setFaculty((prev) => {
                const filtered = prev.filter((f) => f.id !== user.uid && f.employeeId !== resolvedIdNumber);
                return [facRecord, ...filtered];
              });
            }

            if (userRole === 'Admin' || (userRole === 'Director' && resolvedApprovalStatus === 'approved')) {
              // Admin & approved Director login: discover approved faculties from users collection
              getDocs(collection(db, 'users')).then((usersSnap) => {
                const facList: FacultyMember[] = [];
                usersSnap.forEach((uDoc) => {
                  const uData = uDoc.data();
                  const uApproved =
                    !uData.approvalStatus || uData.approvalStatus === 'approved';
                  if ((uData.role === 'Faculty' || uData.role === 'Director') && uApproved) {
                    const prefix = uData.role === 'Director' ? 'DIR' : 'FAC';
                    const facId =
                      uData.idNumber ||
                      uData.employeeId ||
                      uData.facultyId ||
                      `${prefix}-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
                    if (!uData.idNumber && userRole === 'Admin') {
                      setDoc(doc(db, 'users', uDoc.id), { idNumber: facId, employeeId: facId, facultyId: facId }, { merge: true }).catch(() => {});
                    }
                    const facMember: FacultyMember = {
                      id: uDoc.id,
                      employeeId: facId,
                      name: uData.name || (uData.role === 'Director' ? 'Director' : 'Faculty Member'),
                      email: uData.email || '',
                      avatar: resolveProfileAvatar(uData.avatar),
                      department: uData.department || 'Computer Science & AI',
                      designation:
                        uData.role === 'Director'
                          ? 'Director'
                          : (uData.designation || 'Assistant Professor'),
                      specialization:
                        uData.specialization ||
                        (uData.role === 'Director' ? 'Academic Leadership & Governance' : 'Core Academics'),
                      coursesAssigned: uData.coursesAssigned || [],
                      weeklyHours: 14,
                      publicationsCount: 0,
                      rating: 4.8,
                      status: 'Active',
                      phone: uData.phone || '',
                      officeRoom: uData.officeRoom || (uData.role === 'Director' ? 'Directorate Wing' : 'Room 302, Academic Block'),
                      joinedYear: uData.joinedYear || new Date().getFullYear(),
                    };
                    setDoc(doc(db, 'faculty', uDoc.id), facMember, { merge: true }).catch(() => {});
                    facList.push(facMember);
                  }
                });
                if (facList.length > 0) {
                  setFaculty((prev) => {
                    const existingMap = new Map(prev.map((f) => [f.id, f]));
                    facList.forEach((f) => existingMap.set(f.id, f));
                    return Array.from(existingMap.values());
                  });
                }
              }).catch((syncErr) => console.warn('Faculty sync error:', syncErr));
            }

            // Restore saved theme / dark mode preferences from Firestore if present
            if (data.theme && COLOR_THEMES.some((t) => t.id === data.theme)) {
              setThemeState(data.theme as ColorThemeId);
            }
            if (typeof data.isDarkMode === 'boolean') {
              setIsDarkModeState(data.isDarkMode);
            }

            setRoleState(userRole);
            setCustomProfile({
              uid: user.uid,
              name: data.name || user.displayName || 'Campus Member',
              role: userRole,
              approvalStatus: resolvedApprovalStatus,
              requestedRole: data.requestedRole,
              rejectedReason: effectiveApproval.rejectedReason || data.rejectedReason || '',
              approvedBy: effectiveApproval.approvedBy || data.approvedBy || '',
              approvedAt: effectiveApproval.approvedAt || data.approvedAt || '',
              email: data.email || user.email || '',
              avatar: cleanAvatar,
              department: data.department || 'Computer Science & Engineering',
              campus: data.campus || 'Main Tech Campus',
              unreadNotifications: data.unreadNotifications ?? 3,
              idNumber: effectiveApproval.employeeId || resolvedIdNumber,
              phone: data.phone || '',
              isPhoneVerified: Boolean(data.isPhoneVerified),
              alternateEmail: data.alternateEmail || '',
              designation: data.designation || '',
              program: data.program || '',
              semester: data.semester,
              bloodGroup: data.bloodGroup || '',
              dob: data.dob || '',
              address: data.address || '',
              city: data.city || '',
              emergencyContactName: data.emergencyContactName || '',
              emergencyContactPhone: data.emergencyContactPhone || '',
              bio: data.bio || '',
              mustChangePassword: Boolean(data.mustChangePassword),
              registrationSource: data.registrationSource,
              admissionId: data.admissionId,
              passwordChangedAt: data.passwordChangedAt,
            });
          } else {
            // Default profile from auth user
            const userRole: UserRole = isDesignatedAdmin ? 'Admin' : 'Student';
            const cleanAvatar = getSketchAvatar(userRole);
            setRoleState(userRole);
            setCustomProfile({
              uid: user.uid,
              name: user.displayName || 'Campus Member',
              role: userRole,
              email: user.email || '',
              avatar: cleanAvatar,
              department: 'Computer Science & Engineering',
              campus: 'Main Tech Campus',
              unreadNotifications: 2,
              idNumber: '',
              phone: '',
              isPhoneVerified: false,
              alternateEmail: '',
              designation: '',
              program: '',
              bloodGroup: '',
              dob: '',
              address: '',
              emergencyContactName: '',
              emergencyContactPhone: '',
              bio: '',
            });
          }
        } catch (err) {
          console.warn('Notice fetching user profile from Firestore, using auth fallback profile:', err);
          const userEmail = (user.email || '').trim().toLowerCase();
          const isDesignatedAdmin = isDesignatedAdminEmail(userEmail);
          const userRole: UserRole = isDesignatedAdmin ? 'Admin' : 'Student';
          setRoleState(userRole);
          setCustomProfile({
            uid: user.uid,
            name: user.displayName || user.email?.split('@')[0] || 'Campus Member',
            role: userRole,
            email: user.email || '',
            avatar: getSketchAvatar(userRole),
            department: 'Computer Science & Engineering',
            campus: 'Main Tech Campus',
            unreadNotifications: 2,
            idNumber: '',
            phone: '',
            isPhoneVerified: false,
            alternateEmail: '',
            designation: '',
            program: '',
            bloodGroup: '',
            dob: '',
            address: '',
            emergencyContactName: '',
            emergencyContactPhone: '',
            bio: '',
          });
        }
      } else {
        setCustomProfile(null);
      }
      setIsAuthLoading(false);
    };

    const unsubscribe = onAuthStateChanged(
      auth,
      (user) => {
        void handleAuthUser(user);
      },
      (authErr) => {
        authResolved = true;
        window.clearTimeout(authSafetyTimer);
        console.warn('Auth state listener notice:', authErr);
        setFirebaseUser(null);
        setCustomProfile(null);
        setIsAuthLoading(false);
      }
    );

    const unsubscribeGate = subscribeLoginRoleCheckSettled(() => {
      if (!isLoginRoleCheckInFlight()) {
        void handleAuthUser(auth.currentUser);
      }
    });

    return () => {
      window.clearTimeout(authSafetyTimer);
      unsubscribe();
      unsubscribeGate();
    };
  }, []);

  // Live listener on current user's profile doc AND Admin approval decision doc
  // so Admin approval unlocks Student/Faculty/Director portals immediately in real time
  useEffect(() => {
    if (!firebaseUser) return;
    const userEmail = (firebaseUser.email || '').trim().toLowerCase();
    const isDesignatedAdmin = isDesignatedAdminEmail(userEmail);
    const userDocRef = doc(db, 'users', firebaseUser.uid);
    const decisionDocRef = doc(db, 'notifications', `role-req-${firebaseUser.uid}`);

    let latestUserDoc: Record<string, any> | null = null;
    let latestDecisionMeta: RoleDecisionMetadata | null = null;
    let decisionDocChecked = isDesignatedAdmin;
    let decisionDocExists = false;

    const applyMergedProfile = () => {
      if (!latestUserDoc) return;
      const data = latestUserDoc;
      const baseRole: UserRole = isDesignatedAdmin
        ? 'Admin'
        : data.role === 'Director'
        ? 'Director'
        : data.role === 'Faculty'
        ? 'Faculty'
        : 'Student';

      const effective = resolveEffectiveApprovalState({
        isDesignatedAdmin,
        userDocRole: baseRole,
        userDocStatus: data.approvalStatus,
        userDocSignupRequestAt: data.signupRequestAt || data.createdAt,
        userDocApprovedBy: data.approvedBy,
        userDocApprovedAt: data.approvedAt,
        userDocRejectedReason: data.rejectedReason,
        userDocIdNumber: data.idNumber || data.employeeId || data.facultyId,
        decisionMeta: latestDecisionMeta,
      });

      const userRole = effective.role;
      const resolvedApprovalStatus = effective.approvalStatus;
      const cleanAvatar = isEmptyOrLegacyDefaultAvatar(data.avatar)
        ? getSketchAvatar(userRole)
        : data.avatar;

      setRoleState(userRole);
      setCustomProfile((prev) => ({
        ...(prev || {
          uid: firebaseUser.uid,
          name: firebaseUser.displayName || 'Campus Member',
          role: userRole,
          email: firebaseUser.email || '',
          avatar: cleanAvatar,
          department: 'Computer Science & Engineering',
          campus: 'Main Tech Campus',
          unreadNotifications: 0,
        }),
        uid: firebaseUser.uid,
        name: data.name || prev?.name || firebaseUser.displayName || 'Campus Member',
        role: userRole,
        approvalStatus: resolvedApprovalStatus,
        requestedRole: data.requestedRole,
        rejectedReason: effective.rejectedReason || '',
        approvedBy: effective.approvedBy || '',
        approvedAt: effective.approvedAt || '',
        email: data.email || firebaseUser.email || '',
        avatar: cleanAvatar,
        department: data.department || prev?.department || 'Computer Science & Engineering',
        campus: data.campus || prev?.campus || 'Main Tech Campus',
        idNumber: effective.employeeId || data.idNumber || data.employeeId || data.facultyId || prev?.idNumber || '',
        designation: data.designation || prev?.designation || '',
        phone: data.phone || prev?.phone || '',
        program: data.program || prev?.program || '',
        semester: data.semester ?? prev?.semester,
        address: data.address || prev?.address || '',
        city: data.city || prev?.city || '',
        mustChangePassword: Boolean(data.mustChangePassword),
        registrationSource: data.registrationSource,
        admissionId: data.admissionId,
        passwordChangedAt: data.passwordChangedAt,
      }));

      // Self-sync own /users/{uid} when Admin approved via decision record
      if (!isDesignatedAdmin && effective.needsUserDocSelfSync) {
        setDoc(
          userDocRef,
          {
            role: userRole,
            approvalStatus: resolvedApprovalStatus,
            approvedBy: effective.approvedBy,
            approvedAt: effective.approvedAt,
            rejectedReason: effective.rejectedReason,
            ...(effective.employeeId ? { idNumber: effective.employeeId } : {}),
            updatedAt: new Date().toISOString(),
          },
          { merge: true }
        ).catch(() => {});
      }

      // Self-healing safety net: ONLY create role-req notification if it does not already exist
      // (never overwrite an existing Admin approved/rejected decision back to pending!)
      if (
        !isDesignatedAdmin &&
        resolvedApprovalStatus === 'pending' &&
        decisionDocChecked &&
        !decisionDocExists &&
        syncedPendingNotifUidRef.current !== firebaseUser.uid
      ) {
        syncedPendingNotifUidRef.current = firebaseUser.uid;
        const reqRole: RequestableUserRole =
          data.requestedRole === 'Director' || userRole === 'Director'
            ? 'Director'
            : data.requestedRole === 'Faculty' || userRole === 'Faculty'
            ? 'Faculty'
            : 'Student';
        const reqName = data.name || firebaseUser.displayName || reqRole;
        const reqEmail = data.email || firebaseUser.email || '';
        const reqDept = data.department || 'Computer Science & Engineering';
        const reqId = data.idNumber || data.employeeId || data.facultyId || '';
        const reqCreated = data.signupRequestAt || data.createdAt || new Date().toISOString();
        const reqCreatedMs = parseTimestampMs(reqCreated) || Date.now();

        setDoc(
          decisionDocRef,
          {
            id: `role-req-${firebaseUser.uid}`,
            recipientRole: 'Admin',
            title: `New ${reqRole} Account Request`,
            desc: `${reqName} (${reqEmail}) requested ${reqRole} access in ${reqDept}.`,
            time: formatRealTimestamp(reqCreatedMs),
            timestamp: reqCreatedMs,
            createdAt: reqCreated,
            read: false,
            type: 'role_request',
            createdByUid: firebaseUser.uid,
            metadata: {
              requestUid: firebaseUser.uid,
              requestedRole: reqRole,
              applicantName: reqName,
              applicantEmail: reqEmail,
              department: reqDept,
              designation:
                data.designation ||
                (reqRole === 'Director' ? 'Director' : reqRole === 'Faculty' ? 'Assistant Professor' : 'Student'),
              employeeId: reqId,
              requestStatus: 'pending',
              authProvider: data.authProvider === 'google' ? 'google' : 'password',
              createdAt: reqCreated,
            },
          },
          { merge: true }
        ).catch(() => {});
      }
    };

    let hadUserDoc = false;
    const unsubUserDoc = onSnapshot(
      userDocRef,
      (snap) => {
        if (!snap.exists()) {
          // If an Admin permanently deleted this non-Admin user's database record, sign them out immediately
          if (!isDesignatedAdmin && hadUserDoc) {
            void signOut(auth).catch(() => {});
          }
          return;
        }
        hadUserDoc = true;
        latestUserDoc = snap.data();
        applyMergedProfile();
      },
      (err) => {
        console.warn('User profile live sync notice:', err?.message || err);
      }
    );

    const unsubDecisionDoc = isDesignatedAdmin
      ? () => {}
      : onSnapshot(
          decisionDocRef,
          (snap) => {
            decisionDocChecked = true;
            decisionDocExists = snap.exists();
            latestDecisionMeta = snap.exists()
              ? ((snap.data()?.metadata || null) as RoleDecisionMetadata | null)
              : null;
            applyMergedProfile();
          },
          () => {
            decisionDocChecked = true;
          }
        );

    return () => {
      unsubUserDoc();
      unsubDecisionDoc();
    };
  }, [firebaseUser]);

  // Listen to User Files in Firestore
  useEffect(() => {
    if (!firebaseUser) {
      setUserFiles([]);
      return;
    }

    try {
      const filesQuery = query(
        collection(db, 'user_files'),
        where('uploadedByUid', '==', firebaseUser.uid)
      );
      const unsubscribeFiles = onSnapshot(
        filesQuery,
        (snapshot) => {
          const loaded: UserUploadedFile[] = [];
          snapshot.forEach((d) => {
            loaded.push({ id: d.id, ...(d.data() as Omit<UserUploadedFile, 'id'>) });
          });
          loaded.sort((a, b) => (b.uploadedAt || '').localeCompare(a.uploadedAt || ''));
          setUserFiles(loaded);
        },
        (error) => {
          try {
            handleFirestoreError(error, OperationType.LIST, 'user_files');
          } catch {
            // Structured FirestoreErrorInfo already logged
          }
        }
      );

      return () => unsubscribeFiles();
    } catch (err) {
      console.warn('Error subscribing to user_files:', err);
    }
  }, [firebaseUser]);

  // Log out function
  const logout = async () => {
    await signOut(auth);
    setFirebaseUser(null);
    setCustomProfile(null);
  };

  // Update user profile in Firestore
  const updateUserProfile = async (updates: Partial<UserProfile>) => {
    if (!firebaseUser) return;
    const userEmail = (firebaseUser.email || '').trim().toLowerCase();
    const isDesignatedAdmin = isDesignatedAdminEmail(userEmail);

    // Prevent non-admin accounts from elevating their role to Admin
    if (updates.role === 'Admin' && !isDesignatedAdmin) {
      delete updates.role;
    }

    // Faculty & Director ID is permanent and immutable. Cannot be modified by anyone.
    if (currentUser?.role === 'Faculty' || currentUser?.role === 'Director') {
      delete updates.idNumber;
      delete (updates as any).employeeId;
      delete (updates as any).facultyId;
    }

    try {
      const userDocRef = doc(db, 'users', firebaseUser.uid);
      await setDoc(
        userDocRef,
        stripUndefinedDeep({ ...updates, updatedAt: new Date().toISOString() }),
        { merge: true }
      );

      // Synchronize faculty collection if user is Faculty or Director
      if (currentUser?.role === 'Faculty' || currentUser?.role === 'Director') {
        const facId = currentUser.idNumber || (currentUser as any).employeeId;
        const facRef = doc(db, 'faculty', firebaseUser.uid);
        setDoc(
          facRef,
          {
            name: updates.name || currentUser.name,
            department: updates.department || currentUser.department,
            avatar: updates.avatar || currentUser.avatar,
            phone: updates.phone || currentUser.phone,
          },
          { merge: true }
        ).catch(() => {});
        setFaculty((prev) =>
          prev.map((f) =>
            f.id === firebaseUser.uid || f.employeeId === facId
              ? {
                  ...f,
                  name: updates.name || f.name,
                  department: updates.department || f.department,
                  avatar: updates.avatar || f.avatar,
                  phone: updates.phone || f.phone,
                }
              : f
          )
        );
      }
      setCustomProfile((prev) => {
        if (!prev) {
          const defaultRole: UserRole = isDesignatedAdmin ? 'Admin' : 'Student';
          return {
            uid: firebaseUser.uid,
            name: updates.name || firebaseUser.displayName || 'Campus Member',
            role: updates.role || defaultRole,
            email: updates.email || firebaseUser.email || '',
            avatar: updates.avatar || getSketchAvatar(updates.role || defaultRole),
            department: updates.department || 'Computer Science & Engineering',
            campus: updates.campus || 'Main Tech Campus',
            unreadNotifications: 2,
            ...updates,
          };
        }
        return { ...prev, ...updates };
      });
      if (updates.role) {
        setRoleState(updates.role);
      }
    } catch (err) {
      console.error('Error updating user profile in Firestore:', err);
      throw err;
    }
  };

  // Upload personal user file to Firestore
  const uploadUserFile = async (fileData: {
    name: string;
    title?: string;
    fileType: string;
    sizeBytes: number;
    dataUrl: string;
    category: string;
  }) => {
    if (!firebaseUser) throw new Error('Must be signed in to upload files');

    const fileId = `file-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const rawFileDoc: Record<string, unknown> = {
      name: fileData.name,
      title: fileData.title?.trim() || undefined,
      fileType: fileData.fileType,
      sizeBytes: fileData.sizeBytes,
      dataUrl: fileData.dataUrl,
      category: fileData.category,
      uploadedByUid: firebaseUser.uid,
      uploaderName: currentUser.name,
      uploaderEmail: currentUser.email,
      uploaderRole: currentUser.role,
      uploadedAt: new Date().toISOString(),
    };
    const newFileDoc = Object.fromEntries(
      Object.entries(rawFileDoc).filter(([, value]) => value !== undefined)
    );

    try {
      await setDoc(doc(db, 'user_files', fileId), newFileDoc);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `user_files/${fileId}`);
    }
  };

  const deleteUserFile = async (fileId: string) => {
    try {
      await deleteDoc(doc(db, 'user_files', fileId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `user_files/${fileId}`);
    }
  };

  // Apply theme to DOM document element
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    safeStorageSet(STORAGE_KEYS.THEME, theme);
  }, [theme]);

  const setTheme = (newTheme: ColorThemeId) => {
    setThemeState(newTheme);
    if (firebaseUser) {
      setDoc(doc(db, 'users', firebaseUser.uid), { theme: newTheme }, { merge: true }).catch(() => {});
    }
  };

  // Synchronize dark mode class on root document and localStorage
  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
      document.documentElement.setAttribute('data-color-scheme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      document.documentElement.setAttribute('data-color-scheme', 'light');
    }
    safeStorageSet('erp_dark_mode', String(isDarkMode));
  }, [isDarkMode]);

  const toggleDarkMode = () => {
    setIsDarkModeState((prev) => {
      const next = !prev;
      if (firebaseUser) {
        setDoc(doc(db, 'users', firebaseUser.uid), { isDarkMode: next }, { merge: true }).catch(() => {});
      }
      return next;
    });
  };

  const setDarkMode = (dark: boolean) => {
    setIsDarkModeState(dark);
    if (firebaseUser) {
      setDoc(doc(db, 'users', firebaseUser.uid), { isDarkMode: dark }, { merge: true }).catch(() => {});
    }
  };

  // Database sync state
  const [isDatabaseSynced, setIsDatabaseSynced] = useState<boolean>(true);
  const [lastSyncTime, setLastSyncTime] = useState<string>(() => new Date().toLocaleTimeString());

  // Core collections — hydrated from cache immediately and continuously synced live with Cloud Firestore
  const [students, setStudents] = useState<Student[]>(() => loadStorage<Student[]>(STORAGE_KEYS.STUDENTS, []));
  const [faculty, setFaculty] = useState<FacultyMember[]>(() => loadStorage<FacultyMember[]>(STORAGE_KEYS.FACULTY, []));
  const [admissions, setAdmissions] = useState<AdmissionCandidate[]>(() =>
    normalizeAdmissionList(loadStorage<AdmissionCandidate[]>(STORAGE_KEYS.ADMISSIONS, []))
  );
  const [courses, setCourses] = useState<AcademicCourse[]>(() => loadStorage<AcademicCourse[]>(STORAGE_KEYS.COURSES, []));
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>(() => loadStorage<AttendanceRecord[]>(STORAGE_KEYS.ATTENDANCE, []));
  const [facultyAttendanceRecords, setFacultyAttendanceRecords] = useState<FacultyAttendanceRecord[]>(() => loadStorage<FacultyAttendanceRecord[]>(STORAGE_KEYS.FACULTY_ATTENDANCE, []));
  const [studentAttendanceRecords, setStudentAttendanceRecords] = useState<StudentAttendanceRecord[]>(() => loadStorage<StudentAttendanceRecord[]>(STORAGE_KEYS.STUDENT_ATTENDANCE, []));
  const [notifications, setNotifications] = useState<AppNotification[]>(() => loadStorage<AppNotification[]>(STORAGE_KEYS.NOTIFICATIONS, []));
  const [timetableSlots, setTimetableSlots] = useState<TimetableSlot[]>(() => loadStorage<TimetableSlot[]>(STORAGE_KEYS.TIMETABLE, []));
  const [exams, setExams] = useState<ExamRecord[]>(() => loadStorage<ExamRecord[]>(STORAGE_KEYS.EXAMS, []));
  const [results, setResults] = useState<ResultRecord[]>(() => loadStorage<ResultRecord[]>(STORAGE_KEYS.RESULTS, []));
  const [transactions, setTransactions] = useState<FinancialTransaction[]>(() => loadStorage<FinancialTransaction[]>(STORAGE_KEYS.TRANSACTIONS, []));
  const [libraryItems, setLibraryItems] = useState<LibraryItem[]>(() => loadStorage<LibraryItem[]>(STORAGE_KEYS.LIBRARY, []));
  const [hostelRooms, setHostelRooms] = useState<HostelOccupancy[]>(() => loadStorage<HostelOccupancy[]>(STORAGE_KEYS.HOSTEL, []));
  const [employees, setEmployees] = useState<HREmployee[]>(() => loadStorage<HREmployee[]>(STORAGE_KEYS.EMPLOYEES, []));
  const [documents, setDocuments] = useState<DocumentRecord[]>(() => loadStorage<DocumentRecord[]>(STORAGE_KEYS.DOCUMENTS, []));
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>(() => loadStorage<AnnouncementItem[]>(STORAGE_KEYS.ANNOUNCEMENTS, []));
  const [lecturePlans, setLecturePlans] = useState<LecturePlanItem[]>(() => loadStorage<LecturePlanItem[]>(STORAGE_KEYS.LECTURE_PLANS, []));
  const [userDerivedRoleRequests, setUserDerivedRoleRequests] = useState<RoleApprovalRequest[]>([]);
  const [collectionRoleRequests, setCollectionRoleRequests] = useState<RoleApprovalRequest[]>([]);
  const [optimisticRoleRequests, setOptimisticRoleRequests] = useState<Record<string, RoleApprovalRequest>>({});
  const [admissionFormConfig, setAdmissionFormConfig] = useState<AdmissionFormConfig | null>(() =>
    loadStorage<AdmissionFormConfig | null>(STORAGE_KEYS.ADMISSION_FORM_CONFIG, null)
  );
  const [deletedAdmissions, setDeletedAdmissions] = useState<DeletedAdmissionTombstone[]>(() =>
    loadStorage<DeletedAdmissionTombstone[]>(STORAGE_KEYS.DELETED_ADMISSIONS, [])
  );
  const [qrAttendanceSessions, setQrAttendanceSessions] = useState<QRAttendanceSession[]>(() =>
    loadStorage<QRAttendanceSession[]>(STORAGE_KEYS.QR_SESSIONS, [])
  );
  const [qrAttendanceRecords, setQrAttendanceRecords] = useState<QRAttendanceRecord[]>(() =>
    loadStorage<QRAttendanceRecord[]>(STORAGE_KEYS.QR_RECORDS, [])
  );
  const [qrAttendanceAuditLogs, setQrAttendanceAuditLogs] = useState<QRAttendanceAuditLog[]>(() =>
    loadStorage<QRAttendanceAuditLog[]>(STORAGE_KEYS.QR_AUDIT_LOGS, [])
  );

  // Refs to prevent stale closures during periodic Google Form syncs & deletions
  const admissionsRef = useRef<AdmissionCandidate[]>(admissions);
  admissionsRef.current = admissions;
  const admissionFormConfigRef = useRef<AdmissionFormConfig | null>(admissionFormConfig);
  admissionFormConfigRef.current = admissionFormConfig;
  const googleServerOffsetMsRef = useRef<number>(0);
  const deletedAdmissionsRef = useRef<DeletedAdmissionTombstone[]>(deletedAdmissions);
  deletedAdmissionsRef.current = deletedAdmissions;
  const studentsRef = useRef<Student[]>(students);
  studentsRef.current = students;
  const facultyRef = useRef<FacultyMember[]>(faculty);
  facultyRef.current = faculty;
  const syncedPendingNotifUidRef = useRef<string | null>(null);

  const [deletedRoleRequestIds, setDeletedRoleRequestIds] = useState<string[]>([]);

  // Unified live account sign-up / role approval requests merged from /users (authoritative), /role_requests, and Admin role_request notifications
  const roleRequests: RoleApprovalRequest[] = useMemo(() => {
    if (role !== 'Admin') return [];
    const deletedSet = new Set(deletedRoleRequestIds);
    const byUid = new Map<string, RoleApprovalRequest>();

    // 1. Role request notification decision docs (persisted across all rulesets & stores Admin review decisions)
    notifications.forEach((n) => {
      const meta = n.metadata;
      const isRoleNotif = n.type === 'role_request' || n.id.startsWith('role-req-');
      if (!isRoleNotif || !meta?.requestUid) return;
      const uid = meta.requestUid;
      if (deletedSet.has(uid)) return;
      const reqRole: RequestableUserRole =
        meta.requestedRole === 'Director'
          ? 'Director'
          : meta.requestedRole === 'Faculty'
          ? 'Faculty'
          : 'Student';
      const status: ApprovalStatus =
        meta.requestStatus === 'approved' || meta.requestStatus === 'rejected'
          ? meta.requestStatus
          : 'pending';
      byUid.set(
        uid,
        mergeRoleApprovalRequest(byUid.get(uid), {
          id: uid,
          uid,
          name: meta.applicantName || n.title || 'New Applicant',
          email: meta.applicantEmail || '',
          requestedRole: reqRole,
          department: meta.department || 'Campus',
          designation:
            meta.designation ||
            (reqRole === 'Director' ? 'Director' : reqRole === 'Faculty' ? 'Assistant Professor' : 'Student'),
          employeeId: meta.employeeId || '',
          status,
          reviewedBy: meta.reviewedBy,
          reviewedAt: meta.reviewedAt,
          rejectedReason: meta.rejectedReason,
          authProvider: meta.authProvider,
          createdAt: meta.createdAt || new Date(n.timestamp || Date.now()).toISOString(),
        })
      );
    });

    // 2. Dedicated /role_requests collection
    collectionRoleRequests.forEach((req) => {
      const key = req.uid || req.id;
      if (!key || deletedSet.has(key)) return;
      byUid.set(key, mergeRoleApprovalRequest(byUid.get(key), { ...req, id: key, uid: key }));
    });

    // 3. /users collection (preserves Admin-reviewed decisions if /users doc hasn't been self-synced by requester yet)
    userDerivedRoleRequests.forEach((req) => {
      const key = req.uid || req.id;
      if (!key || deletedSet.has(key)) return;
      byUid.set(key, mergeRoleApprovalRequest(byUid.get(key), { ...req, id: key, uid: key }));
    });

    // 4. Optimistic Admin updates while Firestore write settles
    (Object.values(optimisticRoleRequests) as RoleApprovalRequest[]).forEach((req) => {
      if (deletedSet.has(req.uid)) return;
      byUid.set(req.uid, req);
    });

    return Array.from(byUid.values()).sort((a, b) =>
      (b.createdAt || '').localeCompare(a.createdAt || '')
    );
  }, [
    role,
    notifications,
    collectionRoleRequests,
    userDerivedRoleRequests,
    optimisticRoleRequests,
    deletedRoleRequestIds,
  ]);

  // Real-time Firestore Database Synchronization:
  // Streams ALL saved documents from Firebase Firestore and always displays them across reloads & devices.
  useEffect(() => {
    if (!firebaseUser) return;

    setIsDatabaseSynced(false);
    let syncedOnce = false;
    let lastSyncUpdateMs = 0;
    const unsubs: (() => void)[] = [];
    const timers: number[] = [];

    const markSynced = () => {
      if (!syncedOnce) {
        syncedOnce = true;
        setIsDatabaseSynced(true);
      }
      const now = Date.now();
      if (now - lastSyncUpdateMs >= 1500) {
        lastSyncUpdateMs = now;
        setLastSyncTime(new Date(now).toLocaleTimeString());
      }
    };

    const setupSync = <T extends object>(
      collectionName: string,
      setState: React.Dispatch<React.SetStateAction<T[]>>
    ) => {
      try {
        const collRef = collection(db, collectionName);
        const unsub = onSnapshot(
          collRef,
          (snapshot) => {
            const loaded: T[] = [];
            const normalizeAvatars =
              collectionName === 'students' ||
              collectionName === 'faculty' ||
              collectionName === 'faculty_attendance' ||
              collectionName === 'student_attendance';
            if (collectionName === 'attendance') {
              const regularAttendance: AttendanceRecord[] = [];
              const loadedSessions: QRAttendanceSession[] = [];
              const loadedAudits: QRAttendanceAuditLog[] = [];
              snapshot.forEach((d) => {
                const raw = d.data() as Record<string, unknown>;
                const kind = raw.recordKind;
                if (kind === 'QR_SESSION' || d.id.startsWith('qrsess__')) {
                  const logicalId =
                    typeof raw.id === 'string' && raw.id
                      ? raw.id
                      : d.id.startsWith('qrsess__')
                      ? d.id.slice(8)
                      : d.id;
                  loadedSessions.push({ ...raw, id: logicalId } as unknown as QRAttendanceSession);
                } else if (kind === 'QR_AUDIT_LOG' || d.id.startsWith('qraudit__')) {
                  const logicalId =
                    typeof raw.id === 'string' && raw.id
                      ? raw.id
                      : d.id.startsWith('qraudit__')
                      ? d.id.slice(9)
                      : d.id;
                  loadedAudits.push({ ...raw, id: logicalId } as unknown as QRAttendanceAuditLog);
                } else {
                  regularAttendance.push({ id: d.id, ...raw } as AttendanceRecord);
                }
              });
              setAttendanceRecords(regularAttendance);
              setQrAttendanceSessions(loadedSessions);
              setQrAttendanceAuditLogs(loadedAudits);
            } else if (collectionName === 'student_attendance') {
              const allStudentRecords: StudentAttendanceRecord[] = [];
              const loadedQrRecords: QRAttendanceRecord[] = [];
              snapshot.forEach((d) => {
                const raw = d.data() as Record<string, unknown>;
                if (typeof raw.avatar === 'string') {
                  raw.avatar = resolveProfileAvatar(raw.avatar);
                }
                const isQrRec = raw.recordKind === 'QR_RECORD' || d.id.startsWith('qrrec__');
                if (isQrRec) {
                  const logicalId =
                    typeof raw.id === 'string' && raw.id
                      ? raw.id
                      : d.id.startsWith('qrrec__')
                      ? d.id.slice(7)
                      : d.id;
                  const qrRec = { ...raw, id: logicalId, immutable: true } as unknown as QRAttendanceRecord;
                  loadedQrRecords.push(qrRec);
                  allStudentRecords.push({
                    id: d.id,
                    studentId: qrRec.studentId,
                    studentName: qrRec.studentName,
                    enrollmentNo: qrRec.enrollmentNo,
                    department: qrRec.department,
                    semester: qrRec.semester,
                    courseCode: qrRec.courseCode,
                    courseTitle: qrRec.courseTitle,
                    date: qrRec.date,
                    timeSlot: qrRec.timeSlot,
                    status: qrRec.status,
                    markedBy: qrRec.markedMethod === 'QR_SCAN' ? 'Student' : 'Faculty',
                    facultyName: qrRec.facultyName,
                    facultyId: qrRec.facultyId,
                    remarks:
                      typeof raw.remarks === 'string'
                        ? raw.remarks
                        : qrRec.markedMethod === 'QR_SCAN'
                        ? `Verified via Dynamic QR (${qrRec.sessionId})`
                        : `Auto-marked Absent after 5-min QR window (${qrRec.sessionId})`,
                    timestamp: qrRec.serverTimestampMs,
                    source: 'QR',
                    qrSessionId: qrRec.sessionId,
                    immutable: true,
                  });
                } else {
                  allStudentRecords.push({ id: d.id, ...raw } as StudentAttendanceRecord);
                }
              });
              setStudentAttendanceRecords(allStudentRecords);
              setQrAttendanceRecords(loadedQrRecords);
            } else {
              snapshot.forEach((d) => {
                const raw = d.data() as Record<string, unknown>;
                if (collectionName === 'admissions') {
                  const normalized = normalizeAdmissionCandidate(raw, d.id);
                  if (normalized) {
                    const delMatcher = buildDeletedAdmissionMatcher(deletedAdmissionsRef.current);
                    if (!isCandidateDeleted(normalized, delMatcher)) {
                      loaded.push(normalized as unknown as T);
                    }
                  }
                  return;
                }
                if (normalizeAvatars && typeof raw.avatar === 'string') {
                  raw.avatar = resolveProfileAvatar(raw.avatar);
                } else if (
                  normalizeAvatars &&
                  !raw.avatar &&
                  (collectionName === 'students' ||
                    collectionName === 'faculty' ||
                    collectionName === 'faculty_attendance')
                ) {
                  raw.avatar = getSketchAvatar();
                }
                loaded.push({ id: d.id, ...raw } as T);
              });
              if (collectionName === 'lecture_plans') {
                setState(
                  mergeLecturePlanMetaOverlay(
                    loaded as unknown as LecturePlanItem[]
                  ) as unknown as T[]
                );
              } else {
                setState(loaded);
              }
            }
            markSynced();
          },
          (err) => {
            markSynced();
            try {
              handleFirestoreError(err, OperationType.LIST, collectionName);
            } catch {
              // Error already logged with full FirestoreErrorInfo context
            }
          }
        );
        unsubs.push(unsub);
      } catch (err) {
        console.error(`Failed to set up Firestore sync for ${collectionName}:`, err);
      }
    };

    // Tier 1 (Immediate): most critical workspace collections
    setupSync('students', setStudents);
    setupSync('faculty', setFaculty);
    setupSync('timetable', setTimetableSlots);
    setupSync('admissions', setAdmissions);

    // Tier 2 (250ms): courses, notifications, attendance, exams, results & announcements
    timers.push(
      window.setTimeout(() => {
        setupSync('courses', setCourses);
        setupSync('notifications', setNotifications);
        setupSync('student_attendance', setStudentAttendanceRecords);
        setupSync('faculty_attendance', setFacultyAttendanceRecords);
        setupSync('attendance', setAttendanceRecords);
        setupSync('exams', setExams);
        setupSync('results', setResults);
        setupSync('announcements', setAnnouncements);
        setupSync('lecture_plans', setLecturePlans);
      }, 250)
    );

    // Tier 3 (600ms): secondary back-office modules
    timers.push(
      window.setTimeout(() => {
        setupSync('documents', setDocuments);
        setupSync('transactions', setTransactions);
        setupSync('library', setLibraryItems);
        setupSync('hostel', setHostelRooms);
        setupSync('employees', setEmployees);
      }, 600)
    );

    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      unsubs.forEach((u) => u());
    };
  }, [firebaseUser]);

  // Sync active Google Registration Form config & Account Sign-Up Approval Requests ONLY for Admin users
  useEffect(() => {
    if (!firebaseUser || role !== 'Admin') {
      setUserDerivedRoleRequests([]);
      setCollectionRoleRequests([]);
      setOptimisticRoleRequests({});
      return;
    }

    const unsubs: (() => void)[] = [];

    try {
      const formDocRef = doc(db, 'admission_forms', 'student_registration_form');
      const unsubFormConfig = onSnapshot(
        formDocRef,
        (snap) => {
          if (snap.exists()) {
            const loadedConfig = { id: snap.id, ...(snap.data() as Record<string, unknown>) } as AdmissionFormConfig;
            setAdmissionFormConfig(loadedConfig);
          } else {
            setAdmissionFormConfig(null);
          }
        },
        (err) => {
          console.warn('Admission form config sync notice:', err?.message || err);
        }
      );
      unsubs.push(unsubFormConfig);
    } catch (err) {
      console.error('Failed to sync admission_forms config:', err);
    }

    // Live sync of Admin-deleted admission tombstones so deleted entries never reappear on Fetch
    try {
      const deletedAdmColl = collection(db, 'deleted_admissions');
      const unsubDeletedAdm = onSnapshot(
        deletedAdmColl,
        (snapshot) => {
          const remoteTombstones: DeletedAdmissionTombstone[] = [];
          snapshot.forEach((d) => {
            const raw = d.data() as Record<string, unknown>;
            remoteTombstones.push({
              id: d.id,
              admissionId: typeof raw.admissionId === 'string' ? raw.admissionId : undefined,
              googleFormResponseId:
                typeof raw.googleFormResponseId === 'string' ? raw.googleFormResponseId : undefined,
              email: typeof raw.email === 'string' ? raw.email : undefined,
              candidateName: typeof raw.candidateName === 'string' ? raw.candidateName : undefined,
              deletedBy: typeof raw.deletedBy === 'string' ? raw.deletedBy : undefined,
              deletedAt: (() => {
                const parsedMs = parseTimestampMs(raw.deletedAt as string | number | Date | { seconds?: number; nanoseconds?: number; toMillis?: () => number } | null | undefined);
                return parsedMs > 0 ? new Date(parsedMs).toISOString() : '';
              })(),
            });
          });
          // Merge remote tombstones with any local tombstones not yet flushed
          const byId = new Map<string, DeletedAdmissionTombstone>();
          deletedAdmissionsRef.current.forEach((t) => byId.set(t.id, t));
          remoteTombstones.forEach((t) => byId.set(t.id, t));
          const merged = Array.from(byId.values());
          deletedAdmissionsRef.current = merged;
          setDeletedAdmissions(merged);
        },
        (err) => {
          console.warn('Deleted admissions tombstone sync notice:', err?.message || err);
        }
      );
      unsubs.push(unsubDeletedAdm);
    } catch (err) {
      console.error('Failed to sync deleted_admissions:', err);
    }

    // Authoritative live sync of pending, rejected, and reviewed sign-up accounts directly from /users
    try {
      const usersColl = collection(db, 'users');
      const unsubUsersRequests = onSnapshot(
        usersColl,
        (snapshot) => {
          const loaded: RoleApprovalRequest[] = [];
          snapshot.forEach((d) => {
            const u = d.data() as Record<string, unknown>;
            const emailStr = typeof u.email === 'string' ? u.email.trim() : '';
            if (isDesignatedAdminEmail(emailStr) || u.role === 'Admin') {
              return;
            }
            if (u.approvalRequestDismissed === true) {
              return;
            }
            const statusRaw = u.approvalStatus as string | undefined;
            const hasApprovalHistory =
              statusRaw === 'pending' ||
              statusRaw === 'rejected' ||
              (statusRaw === 'approved' &&
                Boolean(u.requestedRole || u.approvedBy || u.approvedAt || u.signupRequestAt));
            if (!hasApprovalHistory) return;

            const roleRaw = (u.requestedRole || u.role) as string | undefined;
            const resolvedReqRole: RequestableUserRole =
              roleRaw === 'Director'
                ? 'Director'
                : roleRaw === 'Faculty'
                ? 'Faculty'
                : 'Student';
            const status: ApprovalStatus =
              statusRaw === 'rejected'
                ? 'rejected'
                : statusRaw === 'approved'
                ? 'approved'
                : 'pending';

            loaded.push({
              id: d.id,
              uid: d.id,
              name: (typeof u.name === 'string' && u.name.trim()) ? u.name : resolvedReqRole,
              email: emailStr,
              requestedRole: resolvedReqRole,
              department:
                typeof u.department === 'string' && u.department.trim()
                  ? u.department
                  : 'Computer Science & Engineering',
              designation:
                typeof u.designation === 'string' && u.designation.trim()
                  ? u.designation
                  : resolvedReqRole === 'Director'
                  ? 'Director'
                  : resolvedReqRole === 'Faculty'
                  ? 'Assistant Professor'
                  : 'Student',
              employeeId:
                (typeof u.idNumber === 'string' && u.idNumber) ||
                (typeof u.employeeId === 'string' && u.employeeId) ||
                (typeof u.facultyId === 'string' && u.facultyId) ||
                '',
              status,
              authProvider: u.authProvider === 'google' ? 'google' : 'password',
              createdAt:
                (typeof u.signupRequestAt === 'string' && u.signupRequestAt) ||
                (typeof u.createdAt === 'string' && u.createdAt) ||
                (typeof u.updatedAt === 'string' && u.updatedAt) ||
                new Date().toISOString(),
              updatedAt: typeof u.updatedAt === 'string' ? u.updatedAt : undefined,
              reviewedAt: typeof u.approvedAt === 'string' ? u.approvedAt : undefined,
              reviewedBy: typeof u.approvedBy === 'string' ? u.approvedBy : undefined,
              rejectedReason: typeof u.rejectedReason === 'string' ? u.rejectedReason : undefined,
            });
          });
          setUserDerivedRoleRequests(loaded);
          // Clear optimistic entries once Firestore reflects them
          setOptimisticRoleRequests((prev) => {
            if (Object.keys(prev).length === 0) return prev;
            const next = { ...prev };
            loaded.forEach((item) => {
              if (next[item.uid] && next[item.uid].status === item.status) {
                delete next[item.uid];
              }
            });
            return next;
          });
        },
        (err) => {
          console.warn('Users approval requests sync notice:', err?.message || err);
        }
      );
      unsubs.push(unsubUsersRequests);
    } catch (err) {
      console.error('Failed to sync users approval requests:', err);
    }

    // Secondary sync from /role_requests collection (merged cleanly when rules allow it)
    try {
      const reqColl = collection(db, 'role_requests');
      const unsubRoleRequests = onSnapshot(
        reqColl,
        (snapshot) => {
          const loaded: RoleApprovalRequest[] = [];
          snapshot.forEach((d) => {
            loaded.push({ id: d.id, ...(d.data() as Omit<RoleApprovalRequest, 'id'>) });
          });
          setCollectionRoleRequests(loaded);
        },
        (err) => {
          console.warn('Role requests sync notice:', err?.message || err);
        }
      );
      unsubs.push(unsubRoleRequests);
    } catch (err) {
      console.error('Failed to sync role_requests:', err);
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [firebaseUser, role]);

  // Manual one-click Database Sync directly from Firebase Firestore
  const syncDatabaseNow = async () => {
    if (!firebaseUser) return;
    setIsDatabaseSynced(false);
    try {
      const collNames = [
        'students',
        'faculty',
        'courses',
        'student_attendance',
        'faculty_attendance',
        'attendance',
        'timetable',
        'exams',
        'results',
        'admissions',
        'documents',
        'announcements',
        'transactions',
        'library',
        'hostel',
        'employees',
        'notifications',
        'lecture_plans',
      ];
      await Promise.all(
        collNames.map(async (cName) => {
          const snap = await getDocs(collection(db, cName));
          const docs: any[] = [];
          snap.forEach((d) => {
            docs.push({ id: d.id, ...d.data() });
          });
          if (cName === 'students') setStudents(docs);
          else if (cName === 'faculty') setFaculty(docs);
          else if (cName === 'courses') setCourses(docs);
          else if (cName === 'student_attendance') {
            const qrRecs: QRAttendanceRecord[] = [];
            const stuRecs: StudentAttendanceRecord[] = [];
            docs.forEach((d) => {
              if (d.recordKind === 'QR_RECORD' || String(d.id).startsWith('qrrec__')) {
                const logicalId = String(d.id).startsWith('qrrec__') ? String(d.id).slice(7) : String(d.id);
                qrRecs.push({ ...d, id: logicalId, immutable: true });
                stuRecs.push({ ...d, source: 'QR', immutable: true });
              } else {
                stuRecs.push(d);
              }
            });
            setStudentAttendanceRecords(stuRecs);
            setQrAttendanceRecords(qrRecs);
          } else if (cName === 'faculty_attendance') setFacultyAttendanceRecords(docs);
          else if (cName === 'attendance') {
            const regAtt: AttendanceRecord[] = [];
            const qrSess: QRAttendanceSession[] = [];
            const qrAud: QRAttendanceAuditLog[] = [];
            docs.forEach((d) => {
              if (d.recordKind === 'QR_SESSION' || String(d.id).startsWith('qrsess__')) {
                const logicalId = String(d.id).startsWith('qrsess__') ? String(d.id).slice(8) : String(d.id);
                qrSess.push({ ...d, id: logicalId });
              } else if (d.recordKind === 'QR_AUDIT_LOG' || String(d.id).startsWith('qraudit__')) {
                const logicalId = String(d.id).startsWith('qraudit__') ? String(d.id).slice(9) : String(d.id);
                qrAud.push({ ...d, id: logicalId });
              } else {
                regAtt.push(d);
              }
            });
            setAttendanceRecords(regAtt);
            setQrAttendanceSessions(qrSess);
            setQrAttendanceAuditLogs(qrAud);
          } else if (cName === 'timetable') setTimetableSlots(docs);
          else if (cName === 'exams') setExams(docs);
          else if (cName === 'results') setResults(docs);
          else if (cName === 'admissions') setAdmissions(normalizeAdmissionList(docs));
          else if (cName === 'documents') setDocuments(docs);
          else if (cName === 'announcements') setAnnouncements(docs);
          else if (cName === 'transactions') setTransactions(docs);
          else if (cName === 'library') setLibraryItems(docs);
          else if (cName === 'hostel') setHostelRooms(docs);
          else if (cName === 'employees') setEmployees(docs);
          else if (cName === 'notifications') setNotifications(docs);
          else if (cName === 'lecture_plans')
            setLecturePlans(mergeLecturePlanMetaOverlay(docs as LecturePlanItem[]));
        })
      );
      setLastSyncTime(new Date().toLocaleTimeString());
      setIsDatabaseSynced(true);
    } catch (err) {
      setIsDatabaseSynced(true);
      handleFirestoreError(err, OperationType.GET, 'database_sync');
    }
  };

  // Non-blocking idle-scheduled localStorage cache sync (prevents main-thread stalls during Firestore hydration)
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.ROLE, role);
    } catch {
      // Ignore storage quota restrictions
    }
  }, [role]);

  useEffect(() => {
    const flushCache = () => {
      const entries: Array<[string, unknown]> = [
        [STORAGE_KEYS.STUDENTS, students],
        [STORAGE_KEYS.FACULTY, faculty],
        [STORAGE_KEYS.ADMISSIONS, admissions],
        [STORAGE_KEYS.COURSES, courses],
        [STORAGE_KEYS.ATTENDANCE, attendanceRecords],
        [STORAGE_KEYS.FACULTY_ATTENDANCE, facultyAttendanceRecords],
        [STORAGE_KEYS.STUDENT_ATTENDANCE, studentAttendanceRecords],
        [STORAGE_KEYS.NOTIFICATIONS, notifications],
        [STORAGE_KEYS.TIMETABLE, timetableSlots],
        [STORAGE_KEYS.EXAMS, exams],
        [STORAGE_KEYS.RESULTS, results],
        [STORAGE_KEYS.TRANSACTIONS, transactions],
        [STORAGE_KEYS.LIBRARY, libraryItems],
        [STORAGE_KEYS.HOSTEL, hostelRooms],
        [STORAGE_KEYS.EMPLOYEES, employees],
        [STORAGE_KEYS.DOCUMENTS, documents],
        [STORAGE_KEYS.ANNOUNCEMENTS, announcements],
        [STORAGE_KEYS.LECTURE_PLANS, lecturePlans],
        [STORAGE_KEYS.DELETED_ADMISSIONS, deletedAdmissions],
        [STORAGE_KEYS.QR_SESSIONS, qrAttendanceSessions],
        [STORAGE_KEYS.QR_RECORDS, qrAttendanceRecords],
        [STORAGE_KEYS.QR_AUDIT_LOGS, qrAttendanceAuditLogs],
      ];
      try {
        for (const [key, value] of entries) {
          localStorage.setItem(key, JSON.stringify(value));
        }
        if (admissionFormConfig) {
          localStorage.setItem(STORAGE_KEYS.ADMISSION_FORM_CONFIG, JSON.stringify(admissionFormConfig));
        } else {
          localStorage.removeItem(STORAGE_KEYS.ADMISSION_FORM_CONFIG);
        }
      } catch {
        // Ignore storage quota errors gracefully
      }
    };

    const timer = window.setTimeout(() => {
      if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
        (window as unknown as { requestIdleCallback: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback(
          flushCache,
          { timeout: 1500 }
        );
      } else {
        flushCache();
      }
    }, 300);

    return () => window.clearTimeout(timer);
  }, [
    students,
    faculty,
    admissions,
    admissionFormConfig,
    deletedAdmissions,
    courses,
    attendanceRecords,
    facultyAttendanceRecords,
    studentAttendanceRecords,
    notifications,
    timetableSlots,
    exams,
    results,
    transactions,
    libraryItems,
    hostelRooms,
    employees,
    documents,
    announcements,
    lecturePlans,
    qrAttendanceSessions,
    qrAttendanceRecords,
    qrAttendanceAuditLogs,
  ]);

  // Set role and enforce module permissions
  const setRole = (newRole: UserRole) => {
    const userEmail = (firebaseUser?.email || currentUser.email || '').trim().toLowerCase();
    const isDesignatedAdmin = isDesignatedAdminEmail(userEmail);
    let validatedRole: UserRole = newRole;
    if (newRole === 'Admin' && !isDesignatedAdmin) {
      validatedRole = 'Student';
    }

    setRoleState(validatedRole);
    const allowed = ROLE_ALLOWED_MODULES[validatedRole];
    if (!allowed.includes(currentModule)) {
      setCurrentModuleState('dashboard');
    }
  };

  const setCurrentModule = (module: ERPModuleId) => {
    const allowed = ROLE_ALLOWED_MODULES[role];
    if (allowed.includes(module)) {
      setCurrentModuleState(module);
    } else {
      setCurrentModuleState('dashboard');
    }
  };

  // Profile
  const currentUser = customProfile || loginProfiles[role] || loginProfiles.Admin;

  // Helper for sanitized Firestore persistence with automatic Firebase ID token refresh retry
  const isRetryableFirebaseAuthError = (err: unknown): boolean => {
    const code = String((err as { code?: string })?.code || '').toLowerCase();
    const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
    return (
      code.includes('permission-denied') ||
      code.includes('unauthenticated') ||
      code.includes('unavailable') ||
      code.includes('aborted') ||
      msg.includes('permission') ||
      msg.includes('unauthenticated') ||
      msg.includes('token')
    );
  };

  const persistDoc = async (collectionName: string, docId: string, payload: Record<string, unknown>, merge = false) => {
    const clean = stripUndefinedDeep(payload);
    const write = () => setDoc(doc(db, collectionName, docId), clean, merge ? { merge: true } : {});
    try {
      await write();
      setLastSyncTime(new Date().toLocaleTimeString());
    } catch (err) {
      if (auth.currentUser && isRetryableFirebaseAuthError(err)) {
        try {
          await ensureFreshFirebaseToken(true);
          await write();
          setLastSyncTime(new Date().toLocaleTimeString());
          return;
        } catch (retryErr) {
          handleFirestoreError(
            retryErr,
            merge ? OperationType.UPDATE : OperationType.WRITE,
            `${collectionName}/${docId}`
          );
        }
      }
      handleFirestoreError(err, merge ? OperationType.UPDATE : OperationType.WRITE, `${collectionName}/${docId}`);
    }
  };

  const removeDoc = async (collectionName: string, docId: string) => {
    try {
      await deleteDoc(doc(db, collectionName, docId));
      setLastSyncTime(new Date().toLocaleTimeString());
    } catch (err) {
      if (auth.currentUser && isRetryableFirebaseAuthError(err)) {
        try {
          await ensureFreshFirebaseToken(true);
          await deleteDoc(doc(db, collectionName, docId));
          setLastSyncTime(new Date().toLocaleTimeString());
          return;
        } catch (retryErr) {
          handleFirestoreError(retryErr, OperationType.DELETE, `${collectionName}/${docId}`);
        }
      }
      handleFirestoreError(err, OperationType.DELETE, `${collectionName}/${docId}`);
    }
  };

  // Persist a tombstone in /deleted_admissions + localStorage so Admin-deleted students never reappear on Google Form Fetch
  const recordDeletedAdmissionTombstone = async (input: {
    admissionId?: string;
    googleFormResponseId?: string;
    email?: string;
    candidateName?: string;
  }): Promise<DeletedAdmissionTombstone | null> => {
    const cleanEmail = normalizeAdmissionEmail(input.email);
    const cleanAdmId = String(input.admissionId || '').trim().slice(0, 128);
    const cleanRespId = (
      String(input.googleFormResponseId || '').trim() ||
      extractResponseIdFromAdmissionId(cleanAdmId)
    ).slice(0, 200);

    if (!cleanAdmId && !cleanRespId && !cleanEmail) return null;

    const tombstoneId = buildDeletedAdmissionTombstoneId({
      admissionId: cleanAdmId || undefined,
      googleFormResponseId: cleanRespId || undefined,
      email: cleanEmail || undefined,
    });

    const adminEmail = String(
      auth.currentUser?.email || firebaseUser?.email || currentUser?.email || ''
    )
      .trim()
      .toLowerCase()
      .slice(0, 160);

    const tombstone: DeletedAdmissionTombstone = stripUndefinedDeep({
      id: tombstoneId,
      admissionId: cleanAdmId || undefined,
      googleFormResponseId: cleanRespId || undefined,
      email: cleanEmail || undefined,
      candidateName: input.candidateName
        ? String(input.candidateName).trim().slice(0, 150)
        : undefined,
      deletedBy: adminEmail || undefined,
      deletedAt: new Date(Date.now() + googleServerOffsetMsRef.current).toISOString(),
    });

    const merged = [
      tombstone,
      ...deletedAdmissionsRef.current.filter((t) => t.id !== tombstone.id),
    ];
    deletedAdmissionsRef.current = merged;
    setDeletedAdmissions(merged);
    try {
      localStorage.setItem(STORAGE_KEYS.DELETED_ADMISSIONS, JSON.stringify(merged));
    } catch {
      // Ignore storage quota issues
    }

    if (role === 'Admin' || isDesignatedAdminEmail(adminEmail)) {
      try {
        await setDoc(doc(db, 'deleted_admissions', tombstone.id), tombstone, { merge: true });
      } catch (err) {
        if (auth.currentUser && isRetryableFirebaseAuthError(err)) {
          try {
            await ensureFreshFirebaseToken(true);
            await setDoc(doc(db, 'deleted_admissions', tombstone.id), tombstone, { merge: true });
          } catch (retryErr) {
            console.warn('Could not persist deleted_admissions tombstone:', retryErr);
          }
        } else {
          console.warn('Could not persist deleted_admissions tombstone:', err);
        }
      }
    }

    return tombstone;
  };

  // Comprehensive database purge when Admin deletes a Student, Faculty, or Director
  const purgeUserRecordsFromDatabase = async (target: {
    roleType: 'Student' | 'Faculty' | 'Director';
    uid?: string;
    studentRecordId?: string;
    facultyRecordId?: string;
    admissionId?: string;
    googleFormResponseId?: string;
    email?: string;
    name?: string;
    idNumber?: string;
  }) => {
    const cleanEmail = normalizeAdmissionEmail(target.email);
    const cleanName = String(target.name || '').trim().toLowerCase();
    const cleanIdNumber = String(target.idNumber || '').trim().toLowerCase();

    // Never allow deleting a designated Admin account
    if (cleanEmail && isDesignatedAdminEmail(cleanEmail)) {
      return;
    }

    const adminEmail = String(
      auth.currentUser?.email || firebaseUser?.email || currentUser?.email || ''
    )
      .trim()
      .toLowerCase();
    const isAdminActor = role === 'Admin' || isDesignatedAdminEmail(adminEmail);

    if (auth.currentUser) {
      await ensureFreshFirebaseToken(false).catch(() => {});
    }

    const safeDeleteDoc = async (collectionName: string, docId: string) => {
      if (!docId) return;
      try {
        await deleteDoc(doc(db, collectionName, docId));
      } catch {
        // Ignore missing doc or permission-bounded immutable docs
      }
    };

    const matchedUids = new Set<string>();
    const pushIfNotAdminUid = (candidateUid?: string) => {
      const uidStr = String(candidateUid || '').trim();
      if (!uidStr) return;
      if (firebaseUser?.uid && uidStr === firebaseUser.uid && isAdminActor) return;
      matchedUids.add(uidStr);
    };

    pushIfNotAdminUid(target.uid);

    // 1. Discover matching /users documents by UID and by Email (Admin only)
    if (isAdminActor) {
      try {
        const directUids = [target.uid, target.studentRecordId, target.facultyRecordId]
          .map((u) => String(u || '').trim())
          .filter(Boolean);
        for (const uId of directUids) {
          try {
            const uSnap = await getDoc(doc(db, 'users', uId));
            if (uSnap.exists()) {
              const uData = uSnap.data() as Record<string, unknown>;
              const uEmail = String(uData.email || '').trim().toLowerCase();
              if (uData.role !== 'Admin' && !isDesignatedAdminEmail(uEmail)) {
                pushIfNotAdminUid(uSnap.id);
              }
            }
          } catch {
            // ignore single lookup miss
          }
        }

        if (cleanEmail) {
          const emailUsersSnap = await getDocs(
            query(collection(db, 'users'), where('email', '==', cleanEmail))
          ).catch(() => null);
          emailUsersSnap?.forEach((uSnap) => {
            const uData = uSnap.data() as Record<string, unknown>;
            const uEmail = String(uData.email || '').trim().toLowerCase();
            if (uData.role !== 'Admin' && !isDesignatedAdminEmail(uEmail)) {
              pushIfNotAdminUid(uSnap.id);
            }
          });
        }
      } catch {
        // Proceed with remaining collection purges
      }
    }

    // 2. Delete /users/{uid}, /role_requests/{uid}, /notifications/role-req-{uid}, and /user_files
    for (const uId of matchedUids) {
      if (isAdminActor) {
        await safeDeleteDoc('users', uId);
        await safeDeleteDoc('role_requests', uId);
        try {
          const filesSnap = await getDocs(
            query(collection(db, 'user_files'), where('uploadedByUid', '==', uId))
          ).catch(() => null);
          if (filesSnap) {
            for (const fDoc of filesSnap.docs) {
              await safeDeleteDoc('user_files', fDoc.id);
            }
          }
        } catch {
          // ignore
        }
      }
      await safeDeleteDoc('notifications', `role-req-${uId}`);
    }

    // Also delete any /role_requests doc matching email when Admin
    if (isAdminActor && cleanEmail) {
      try {
        const reqByEmailSnap = await getDocs(
          query(collection(db, 'role_requests'), where('email', '==', cleanEmail))
        ).catch(() => null);
        if (reqByEmailSnap) {
          for (const rDoc of reqByEmailSnap.docs) {
            pushIfNotAdminUid(rDoc.id);
            await safeDeleteDoc('role_requests', rDoc.id);
            await safeDeleteDoc('notifications', `role-req-${rDoc.id}`);
          }
        }
      } catch {
        // ignore
      }
    }

    // Remove from local role-request state immediately
    if (matchedUids.size > 0) {
      const uidArr = Array.from(matchedUids);
      setDeletedRoleRequestIds((prev) => Array.from(new Set([...prev, ...uidArr])));
      setCollectionRoleRequests((prev) =>
        prev.filter((r) => !matchedUids.has(r.uid) && !matchedUids.has(r.id))
      );
      setUserDerivedRoleRequests((prev) =>
        prev.filter((r) => !matchedUids.has(r.uid) && !matchedUids.has(r.id))
      );
      setOptimisticRoleRequests((prev) => {
        const next = { ...prev };
        uidArr.forEach((u) => delete next[u]);
        return next;
      });
    }

    // 3. Role-specific database purges
    if (target.roleType === 'Student') {
      const studentIdsToRemove = new Set<string>();
      if (target.studentRecordId) studentIdsToRemove.add(target.studentRecordId);
      matchedUids.forEach((u) => studentIdsToRemove.add(u));

      const matchedStudents = studentsRef.current.filter(
        (s) =>
          studentIdsToRemove.has(s.id) ||
          (cleanEmail && normalizeAdmissionEmail(s.email) === cleanEmail) ||
          (cleanIdNumber && String(s.enrollmentNo || '').trim().toLowerCase() === cleanIdNumber) ||
          (target.admissionId && s.admissionId === target.admissionId)
      );
      matchedStudents.forEach((s) => studentIdsToRemove.add(s.id));

      const matchedEnrollmentNos = new Set<string>();
      if (cleanIdNumber) matchedEnrollmentNos.add(cleanIdNumber);
      matchedStudents.forEach((s) => {
        const enr = String(s.enrollmentNo || '').trim().toLowerCase();
        if (enr) matchedEnrollmentNos.add(enr);
      });

      // Remove matching /students docs
      if (studentIdsToRemove.size > 0) {
        setStudents((prev) => prev.filter((s) => !studentIdsToRemove.has(s.id)));
        for (const sId of studentIdsToRemove) {
          await safeDeleteDoc('students', sId);
        }
      }

      // Remove matching /admissions docs AND persist tombstones so Fetch never brings them back
      const matchedAdmissions = admissionsRef.current.filter(
        (c) =>
          (target.admissionId && c.id === target.admissionId) ||
          (c.studentUid && studentIdsToRemove.has(c.studentUid)) ||
          (cleanEmail && normalizeAdmissionEmail(c.email) === cleanEmail) ||
          (c.enrollmentNo && matchedEnrollmentNos.has(c.enrollmentNo.trim().toLowerCase()))
      );
      for (const adm of matchedAdmissions) {
        await recordDeletedAdmissionTombstone({
          admissionId: adm.id,
          googleFormResponseId: adm.googleFormResponseId,
          email: adm.email || cleanEmail,
          candidateName: adm.candidateName || target.name,
        });
        await safeDeleteDoc('admissions', adm.id);
      }
      if (matchedAdmissions.length > 0) {
        const admIds = new Set(matchedAdmissions.map((a) => a.id));
        setAdmissions((prev) => prev.filter((c) => !admIds.has(c.id)));
      } else if (cleanEmail || target.admissionId || target.googleFormResponseId) {
        // Still record tombstone by email/admissionId so Google Form Fetch suppresses any match
        await recordDeletedAdmissionTombstone({
          admissionId: target.admissionId,
          googleFormResponseId: target.googleFormResponseId,
          email: cleanEmail,
          candidateName: target.name,
        });
      }

      // Remove non-immutable /student_attendance records for this student
      const attToRemove = studentAttendanceRecords.filter(
        (r) =>
          !r.immutable &&
          !String(r.id || '').startsWith('qrrec__') &&
          (studentIdsToRemove.has(r.studentId) ||
            (r.enrollmentNo && matchedEnrollmentNos.has(r.enrollmentNo.trim().toLowerCase())))
      );
      if (attToRemove.length > 0) {
        const attIds = new Set(attToRemove.map((r) => r.id));
        setStudentAttendanceRecords((prev) => prev.filter((r) => !attIds.has(r.id)));
        for (const r of attToRemove) {
          await safeDeleteDoc('student_attendance', r.id);
        }
      }

      // Remove matching /results records
      const resToRemove = results.filter(
        (r) =>
          studentIdsToRemove.has(r.studentId) ||
          (r.enrollmentNo && matchedEnrollmentNos.has(r.enrollmentNo.trim().toLowerCase()))
      );
      if (resToRemove.length > 0) {
        const resIds = new Set(resToRemove.map((r) => r.id));
        setResults((prev) => prev.filter((r) => !resIds.has(r.id)));
        for (const r of resToRemove) {
          await safeDeleteDoc('results', r.id);
        }
      }

      // Remove matching /transactions records
      const txToRemove = transactions.filter(
        (t) =>
          (t.studentId && studentIdsToRemove.has(t.studentId)) ||
          (t.enrollmentNo && matchedEnrollmentNos.has(t.enrollmentNo.trim().toLowerCase()))
      );
      if (txToRemove.length > 0) {
        const txIds = new Set(txToRemove.map((t) => t.id));
        setTransactions((prev) => prev.filter((t) => !txIds.has(t.id)));
        for (const t of txToRemove) {
          await safeDeleteDoc('transactions', t.id);
        }
      }

      // Remove matching student-specific /documents records
      const docsToRemove = documents.filter(
        (d) =>
          (d.uploadedByUid && matchedUids.has(d.uploadedByUid)) ||
          (d.targetRecipientUid && matchedUids.has(d.targetRecipientUid)) ||
          (cleanEmail &&
            d.targetRecipientEmail &&
            d.targetRecipientEmail.trim().toLowerCase() === cleanEmail)
      );
      if (docsToRemove.length > 0) {
        const docIds = new Set(docsToRemove.map((d) => d.id));
        setDocuments((prev) => prev.filter((d) => !docIds.has(d.id)));
        for (const d of docsToRemove) {
          await safeDeleteDoc('documents', d.id);
        }
      }

      // Remove matching /notifications
      const notifsToRemove = notifications.filter((n) => {
        const recId = String(n.recipientId || '').trim().toLowerCase();
        const reqUid = String(n.metadata?.requestUid || '').trim();
        return (
          (reqUid && matchedUids.has(reqUid)) ||
          (recId &&
            (matchedUids.has(n.recipientId || '') ||
              (cleanEmail && recId === cleanEmail) ||
              matchedEnrollmentNos.has(recId)))
        );
      });
      if (notifsToRemove.length > 0) {
        const nIds = new Set(notifsToRemove.map((n) => n.id));
        setNotifications((prev) => prev.filter((n) => !nIds.has(n.id)));
        for (const n of notifsToRemove) {
          await safeDeleteDoc('notifications', n.id);
        }
      }
    } else {
      // Faculty or Director complete database purge
      const facultyIdsToRemove = new Set<string>();
      if (target.facultyRecordId) facultyIdsToRemove.add(target.facultyRecordId);
      matchedUids.forEach((u) => facultyIdsToRemove.add(u));

      const matchedFaculty = facultyRef.current.filter(
        (f) =>
          facultyIdsToRemove.has(f.id) ||
          (cleanEmail && normalizeAdmissionEmail(f.email) === cleanEmail) ||
          (cleanIdNumber && String(f.employeeId || '').trim().toLowerCase() === cleanIdNumber)
      );
      matchedFaculty.forEach((f) => facultyIdsToRemove.add(f.id));

      const matchedEmpIds = new Set<string>();
      if (cleanIdNumber) matchedEmpIds.add(cleanIdNumber);
      matchedFaculty.forEach((f) => {
        const eid = String(f.employeeId || '').trim().toLowerCase();
        if (eid) matchedEmpIds.add(eid);
      });

      const matchedNames = new Set<string>();
      if (cleanName) matchedNames.add(cleanName);
      matchedFaculty.forEach((f) => {
        const nm = String(f.name || '').trim().toLowerCase();
        if (nm) matchedNames.add(nm);
      });

      // Remove matching /faculty docs
      if (facultyIdsToRemove.size > 0) {
        setFaculty((prev) => prev.filter((f) => !facultyIdsToRemove.has(f.id)));
        for (const fId of facultyIdsToRemove) {
          await safeDeleteDoc('faculty', fId);
        }
      }

      // Remove matching /employees docs
      const empsToRemove = employees.filter(
        (e) =>
          facultyIdsToRemove.has(e.id) ||
          (cleanEmail && normalizeAdmissionEmail(e.email) === cleanEmail) ||
          (e.employeeCode && matchedEmpIds.has(e.employeeCode.trim().toLowerCase()))
      );
      if (empsToRemove.length > 0) {
        const eIds = new Set(empsToRemove.map((e) => e.id));
        setEmployees((prev) => prev.filter((e) => !eIds.has(e.id)));
        for (const e of empsToRemove) {
          await safeDeleteDoc('employees', e.id);
        }
      }

      // Remove matching /faculty_attendance records
      const facAttToRemove = facultyAttendanceRecords.filter(
        (r) =>
          facultyIdsToRemove.has(r.facultyId) ||
          (r.employeeId && matchedEmpIds.has(r.employeeId.trim().toLowerCase()))
      );
      if (facAttToRemove.length > 0) {
        const faIds = new Set(facAttToRemove.map((r) => r.id));
        setFacultyAttendanceRecords((prev) => prev.filter((r) => !faIds.has(r.id)));
        for (const r of facAttToRemove) {
          await safeDeleteDoc('faculty_attendance', r.id);
        }
      }

      // Remove matching /lecture_plans records
      const plansToRemove = lecturePlans.filter(
        (lp) =>
          (lp.facultyUid && facultyIdsToRemove.has(lp.facultyUid)) ||
          (cleanEmail && lp.facultyEmail && lp.facultyEmail.trim().toLowerCase() === cleanEmail) ||
          (matchedNames.size > 0 &&
            lp.facultyName &&
            matchedNames.has(lp.facultyName.trim().toLowerCase()) &&
            !lp.facultyEmail)
      );
      if (plansToRemove.length > 0) {
        const lpIds = new Set(plansToRemove.map((lp) => lp.id));
        setLecturePlans((prev) => prev.filter((lp) => !lpIds.has(lp.id)));
        for (const lp of plansToRemove) {
          await safeDeleteDoc('lecture_plans', lp.id);
        }
      }

      // Remove matching /timetable slots assigned to this Faculty/Director
      const slotsToRemove = timetableSlots.filter(
        (slot) =>
          (slot.facultyId && facultyIdsToRemove.has(slot.facultyId)) ||
          (slot.facultyId && matchedEmpIds.has(slot.facultyId.trim().toLowerCase())) ||
          (cleanEmail && slot.facultyEmail && slot.facultyEmail.trim().toLowerCase() === cleanEmail) ||
          (matchedNames.size > 0 &&
            slot.faculty &&
            matchedNames.has(slot.faculty.trim().toLowerCase()))
      );
      if (slotsToRemove.length > 0) {
        const slotIds = new Set(slotsToRemove.map((s) => s.id));
        setTimetableSlots((prev) => prev.filter((s) => !slotIds.has(s.id)));
        for (const s of slotsToRemove) {
          await safeDeleteDoc('timetable', s.id);
        }
      }

      // Remove matching /notifications
      const notifsToRemove = notifications.filter((n) => {
        const recId = String(n.recipientId || '').trim().toLowerCase();
        const reqUid = String(n.metadata?.requestUid || '').trim();
        return (
          (reqUid && matchedUids.has(reqUid)) ||
          (recId &&
            (matchedUids.has(n.recipientId || '') ||
              (cleanEmail && recId === cleanEmail) ||
              matchedEmpIds.has(recId)))
        );
      });
      if (notifsToRemove.length > 0) {
        const nIds = new Set(notifsToRemove.map((n) => n.id));
        setNotifications((prev) => prev.filter((n) => !nIds.has(n.id)));
        for (const n of notifsToRemove) {
          await safeDeleteDoc('notifications', n.id);
        }
      }
    }

    setLastSyncTime(new Date().toLocaleTimeString());
  };

  // Student Actions (Saved to Cloud Firestore and shown in ERP UI across logins)
  const addStudent = async (studentData: Omit<Student, 'id'> & { id?: string }) => {
    const newStudent: Student = stripUndefinedDeep({
      ...studentData,
      id: studentData.id || `manual-std-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    });
    setStudents((prev) => [newStudent, ...prev.filter((s) => s.id !== newStudent.id)]);
    await persistDoc('students', newStudent.id, {
      ...newStudent,
      createdByUid: firebaseUser?.uid || 'user',
      createdAt: new Date().toISOString(),
    });
  };

  const deleteStudent = async (id: string) => {
    const target = studentsRef.current.find((s) => s.id === id);
    setStudents((prev) => prev.filter((s) => s.id !== id));
    await removeDoc('students', id);
    await purgeUserRecordsFromDatabase({
      roleType: 'Student',
      studentRecordId: id,
      uid: id,
      email: target?.email,
      name: target?.name,
      idNumber: target?.enrollmentNo,
      admissionId: target?.admissionId,
    });
  };

  const updateStudent = async (updated: Student) => {
    const clean = stripUndefinedDeep(updated);
    setStudents((prev) => prev.map((s) => (s.id === clean.id ? clean : s)));
    await persistDoc('students', clean.id, clean as unknown as Record<string, unknown>, true);
  };

  // Faculty & Director Actions (Saved to Cloud Firestore)
  const addFaculty = async (facultyData: Omit<FacultyMember, 'id'> & { id?: string }) => {
    const facultyYear = new Date().getFullYear();
    const uniqueId =
      facultyData.employeeId && facultyData.employeeId.trim()
        ? facultyData.employeeId.trim()
        : `FAC-${facultyYear}-${Math.floor(1000 + Math.random() * 9000)}`;

    const newFaculty: FacultyMember = stripUndefinedDeep({
      ...facultyData,
      id: facultyData.id || `manual-fac-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      employeeId: uniqueId,
    });
    setFaculty((prev) => [newFaculty, ...prev.filter((f) => f.id !== newFaculty.id)]);
    await persistDoc('faculty', newFaculty.id, {
      ...newFaculty,
      createdByUid: firebaseUser?.uid || 'user',
      createdAt: new Date().toISOString(),
    });
  };

  const deleteFaculty = async (id: string) => {
    const target = facultyRef.current.find((f) => f.id === id);
    const isDirectorRecord =
      String(target?.designation || '').trim().toLowerCase() === 'director' ||
      String(target?.employeeId || '').toUpperCase().startsWith('DIR-');
    setFaculty((prev) => prev.filter((f) => f.id !== id));
    await removeDoc('faculty', id);
    await purgeUserRecordsFromDatabase({
      roleType: isDirectorRecord ? 'Director' : 'Faculty',
      facultyRecordId: id,
      uid: id,
      email: target?.email,
      name: target?.name,
      idNumber: target?.employeeId,
    });
  };

  const updateFaculty = async (updated: FacultyMember) => {
    const clean = stripUndefinedDeep(updated);
    setFaculty((prev) => prev.map((f) => (f.id === clean.id ? clean : f)));
    await persistDoc('faculty', clean.id, clean as unknown as Record<string, unknown>, true);
  };

  // Admissions Actions (Saved to Cloud Firestore)
  const addAdmission = async (candidateData: Omit<AdmissionCandidate, 'id'> & { id?: string }) => {
    const newCandidate: AdmissionCandidate = stripUndefinedDeep({
      ...candidateData,
      id: candidateData.id || `manual-adm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    });
    setAdmissions((prev) => [newCandidate, ...prev.filter((c) => c.id !== newCandidate.id)]);
    await persistDoc('admissions', newCandidate.id, {
      ...newCandidate,
      createdByUid: firebaseUser?.uid || 'user',
    });
  };

  const updateAdmissionStage = async (id: string, stage: AdmissionCandidate['stage']) => {
    setAdmissions((prev) => prev.map((c) => (c.id === id ? { ...c, stage } : c)));
    await persistDoc('admissions', id, { stage }, true);
  };

  const deleteAdmission = async (id: string) => {
    const target = admissionsRef.current.find((c) => c.id === id);
    setAdmissions((prev) => prev.filter((c) => c.id !== id));
    admissionsRef.current = admissionsRef.current.filter((c) => c.id !== id);

    // 1. Always record permanent tombstone so deleted student never reappears after Google Form Fetch
    await recordDeletedAdmissionTombstone({
      admissionId: id,
      googleFormResponseId: target?.googleFormResponseId || extractResponseIdFromAdmissionId(id),
      email: target?.email,
      candidateName: target?.candidateName,
    });

    // 2. Remove admission document from Firestore
    await removeDoc('admissions', id);

    // 3. If this admission was already linked to a student/user record, purge that student's database records too
    const cleanTargetEmail = normalizeAdmissionEmail(target?.email);
    const hasLinkedStudent = Boolean(
      target?.studentUid ||
        studentsRef.current.some(
          (s) =>
            s.admissionId === id ||
            (cleanTargetEmail && normalizeAdmissionEmail(s.email) === cleanTargetEmail)
        )
    );
    if (hasLinkedStudent || (role === 'Admin' && cleanTargetEmail)) {
      await purgeUserRecordsFromDatabase({
        roleType: 'Student',
        uid: target?.studentUid,
        studentRecordId: target?.studentUid,
        admissionId: id,
        googleFormResponseId: target?.googleFormResponseId,
        email: target?.email,
        name: target?.candidateName,
        idNumber: target?.enrollmentNo,
      });
    }
  };

  const saveAdmissionFormConfig = async (config: AdmissionFormConfig) => {
    await ensureFreshFirebaseToken(false);
    const now = new Date().toISOString();
    const safeFormId = String(config.formId || '').trim().slice(0, 200);
    const safeTitle = String(config.title || 'Student Admission Registration Form').trim().slice(0, 200);
    const safeResponderUri = String(
      config.responderUri || `https://docs.google.com/forms/d/${safeFormId}/viewform`
    )
      .trim()
      .slice(0, 1000);
    const safeEditUri = String(
      config.editUri || `https://docs.google.com/forms/d/${safeFormId}/edit`
    )
      .trim()
      .slice(0, 1000);

    // Strictly build only schema-allowed keys matching firestore.rules isValidAdmissionFormConfig
    const payload: Record<string, unknown> = stripUndefinedDeep({
      id: 'student_registration_form',
      formId: safeFormId,
      title: safeTitle || 'Student Admission Registration Form',
      responderUri: safeResponderUri,
      editUri: safeEditUri,
      createdAt: String(config.createdAt || now).slice(0, 64),
      updatedAt: now,
      createdByEmail: config.createdByEmail
        ? String(config.createdByEmail).trim().slice(0, 160)
        : undefined,
      createdByUid: String(auth.currentUser?.uid || firebaseUser?.uid || 'admin').slice(0, 128),
      lastSyncedAt: config.lastSyncedAt ? String(config.lastSyncedAt).slice(0, 64) : undefined,
      totalSyncedResponses:
        typeof config.totalSyncedResponses === 'number' && config.totalSyncedResponses >= 0
          ? config.totalSyncedResponses
          : 0,
      fieldQuestionIds:
        config.fieldQuestionIds && typeof config.fieldQuestionIds === 'object'
          ? config.fieldQuestionIds
          : {},
    });

    const cleanConfig = payload as unknown as AdmissionFormConfig;
    setAdmissionFormConfig(cleanConfig);
    admissionFormConfigRef.current = cleanConfig;
    await persistDoc('admission_forms', 'student_registration_form', payload);
  };

  const clearAdmissionFormConfig = async () => {
    setAdmissionFormConfig(null);
    admissionFormConfigRef.current = null;
    await removeDoc('admission_forms', 'student_registration_form');
  };

  const importGoogleFormSubmissions = async (
    submissions: ParsedFormSubmission[],
    overrideTombstones?: DeletedAdmissionTombstone[],
    options?: { serverNowMs?: number }
  ): Promise<{ importedCount: number; newlyImported: AdmissionCandidate[]; writeError?: string }> => {
    const activeConfig = admissionFormConfigRef.current;

    if (!Array.isArray(submissions) || submissions.length === 0) {
      if (activeConfig) {
        const currentGFormCount = admissionsRef.current.filter(
          (c) =>
            c.source === 'Google Form' ||
            Boolean(c.googleFormResponseId) ||
            String(c.id || '').startsWith('gform-')
        ).length;
        await saveAdmissionFormConfig({
          ...activeConfig,
          lastSyncedAt: new Date().toISOString(),
          totalSyncedResponses: currentGFormCount,
        });
      }
      return { importedCount: 0, newlyImported: [] };
    }

    const currentAdmissions = admissionsRef.current;
    const deletedMatcher = buildDeletedAdmissionMatcher(
      overrideTombstones || deletedAdmissionsRef.current
    );

    const existingResponseIds = new Set(
      currentAdmissions
        .map((c) => c.googleFormResponseId)
        .filter((id): id is string => Boolean(id))
    );
    const existingDocIds = new Set(currentAdmissions.map((c) => c.id));
    const existingByEmail = new Map<string, AdmissionCandidate[]>();
    for (const c of currentAdmissions) {
      const em = normalizeAdmissionEmail(c.email);
      if (!em) continue;
      const list = existingByEmail.get(em) || [];
      list.push(c);
      existingByEmail.set(em, list);
    }

    const fetchWindowNowMs = options?.serverNowMs ?? Date.now();
    const newSubmissions = submissions.filter((sub) => {
      if (!sub.responseId) return false;
      // Ignore registrations older than 7 days (1 week) using Google's clock when available
      if (!isWithinAdmissionFetchWindow(sub.submittedAt, fetchWindowNowMs)) return false;
      // Never re-import any student previously deleted by Admin (unless freshly re-registered after deletion)
      if (isSubmissionDeleted(sub, deletedMatcher)) return false;

      const candidateDocId = `gform-${sub.responseId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80)}`;
      if (existingResponseIds.has(sub.responseId) || existingDocIds.has(candidateDocId)) {
        return false;
      }

      const subEmail = normalizeAdmissionEmail(sub.email);
      if (subEmail) {
        const matches = existingByEmail.get(subEmail);
        if (matches && !shouldImportResubmissionForEmail(sub.submittedAt, matches)) {
          return false;
        }
      }
      return true;
    });

    const newlyImported: AdmissionCandidate[] = [];
    let firstWriteError: string | undefined;

    for (const sub of newSubmissions) {
      const cleanedRespId = String(sub.responseId || '').replace(/[^a-zA-Z0-9_-]/g, '');
      const safeDocId = `gform-${(cleanedRespId || String(Date.now())).slice(0, 80)}`;
      const parsedDate = sub.submittedAt ? new Date(sub.submittedAt) : new Date();
      const validSubmittedIso = Number.isNaN(parsedDate.getTime())
        ? new Date().toISOString()
        : parsedDate.toISOString();
      const dateStr = validSubmittedIso.split('T')[0];

      const enrollmentNo = generateStudentEnrollmentNo(sub.responseId);
      const safeCourse = String(sub.coursePreferred || 'General Admission').trim().slice(0, 200);
      const derivedDept = deriveDepartmentFromCourse(safeCourse);
      const cleanEmail = normalizeAdmissionEmail(sub.email).slice(0, 160);
      const safeName = String(sub.candidateName || 'Unnamed Applicant').trim().slice(0, 150);

      const newCandidate: AdmissionCandidate = stripUndefinedDeep({
        id: safeDocId,
        applicationNo: `GF-${new Date().getFullYear()}-${(cleanedRespId || safeDocId).slice(-5).toUpperCase()}`,
        enrollmentNo,
        candidateName: safeName,
        email: cleanEmail,
        phone: String(sub.phone || 'Not provided').trim().slice(0, 40),
        address: String(sub.address || 'Not provided').trim().slice(0, 400),
        city: String(sub.city || 'Not provided').trim().slice(0, 120),
        programApplied: safeCourse,
        department: derivedDept,
        appliedDate: dateStr,
        submittedAt: validSubmittedIso,
        stage: 'Applied',
        entranceScore: 0,
        maxScore: 100,
        category: 'General',
        documentsVerified: false,
        assignedCounselor: 'Google Form Intake',
        source: 'Google Form',
        googleFormResponseId: sub.responseId,
        studentAccountProvisioned: false,
        registrationEmailStatus: cleanEmail ? 'Pending' : 'Failed',
        registrationEmailError: cleanEmail ? undefined : 'No valid email address was submitted on the form.',
      });

      newlyImported.push(newCandidate);
      existingResponseIds.add(sub.responseId);
      existingDocIds.add(safeDocId);
      if (cleanEmail) {
        const list = existingByEmail.get(cleanEmail) || [];
        list.push(newCandidate);
        existingByEmail.set(cleanEmail, list);
      }

      const updatedAdmissions = [
        newCandidate,
        ...admissionsRef.current.filter((c) => c.id !== newCandidate.id),
      ];
      admissionsRef.current = updatedAdmissions;
      setAdmissions(updatedAdmissions);
      try {
        await persistDoc(
          'admissions',
          newCandidate.id,
          {
            ...newCandidate,
            createdByUid: firebaseUser?.uid || 'admin',
          },
          true
        );
      } catch (writeErr) {
        if (!firstWriteError) {
          firstWriteError =
            writeErr instanceof Error
              ? writeErr.message
              : 'Could not persist one or more fetched registrations to the database.';
        }
      }

      // Purge ALL stale tombstones for this email or re-submitted responseId/admissionId
      // whose deletedAt <= this fresh submission time so the re-registered student stays
      // permanently visible on future fetches and onSnapshot updates.
      const subMs = parseTimestampMs(validSubmittedIso);
      const staleTombstones = deletedAdmissionsRef.current.filter((t) => {
        const tEmail = normalizeAdmissionEmail(t.email);
        const tRespId = String(t.googleFormResponseId || '').trim();
        const tAdmId = String(t.admissionId || '').trim();
        const matchesEmail = Boolean(cleanEmail && tEmail === cleanEmail);
        const matchesResp =
          Boolean(sub.responseId && tRespId === sub.responseId) ||
          Boolean(cleanedRespId && tRespId === cleanedRespId) ||
          Boolean(safeDocId && tAdmId === safeDocId);
        if (!matchesEmail && !matchesResp) return false;
        if (!t.googleFormResponseId && !t.admissionId && matchesEmail) return true;
        const deletedMs = parseTimestampMs(t.deletedAt);
        return deletedMs <= 0 || (subMs > 0 && subMs > deletedMs);
      });
      if (staleTombstones.length > 0) {
        const removedIds = new Set(staleTombstones.map((t) => t.id));
        const remaining = deletedAdmissionsRef.current.filter((t) => !removedIds.has(t.id));
        deletedAdmissionsRef.current = remaining;
        setDeletedAdmissions(remaining);
        try {
          localStorage.setItem(STORAGE_KEYS.DELETED_ADMISSIONS, JSON.stringify(remaining));
        } catch {
          // Ignore storage quota issues
        }
        for (const stale of staleTombstones) {
          try {
            await deleteDoc(doc(db, 'deleted_admissions', stale.id));
          } catch {
            // Ignore if tombstone was already removed or cannot be deleted
          }
        }
      }
    }

    if (activeConfig) {
      try {
        await saveAdmissionFormConfig({
          ...activeConfig,
          lastSyncedAt: new Date().toISOString(),
          totalSyncedResponses: submissions.length,
        });
      } catch {
        // Non-fatal metadata update
      }
    }

    if (newlyImported.length > 0) {
      const notifNowMs = Date.now();
      addNotification({
        recipientRole: 'Admin',
        title: `${newlyImported.length} New Google Form ${newlyImported.length === 1 ? 'Registration' : 'Registrations'}`,
        desc:
          newlyImported.length === 1
            ? `${newlyImported[0].candidateName} applied for ${newlyImported[0].programApplied} via QR Registration Form.`
            : `${newlyImported.length} new student registrations received via QR Google Form.`,
        time: formatRealTimestamp(notifNowMs),
        timestamp: notifNowMs,
        createdAt: new Date(notifNowMs).toISOString(),
        read: false,
        type: 'general',
      });
    }

    return { importedCount: newlyImported.length, newlyImported, writeError: firstWriteError };
  };

  const fetchGoogleFormRegisteredStudents = async (workspaceAccessToken?: string): Promise<{
    adminEmail: string;
    totalCount: number;
    newlyFetchedCount: number;
    liveFormsCount: number;
    totalRawFormsCount?: number;
    googleFormsWarning?: string;
    formConfig: AdmissionFormConfig | null;
    registeredStudents: AdmissionCandidate[];
    newStudents: AdmissionCandidate[];
    newlyImportedIds: string[];
    syncedAt: string;
  }> => {
    const adminEmail = (
      firebaseUser?.email ||
      auth.currentUser?.email ||
      currentUser?.email ||
      ''
    )
      .trim()
      .toLowerCase();

    if (role !== 'Admin' && !isDesignatedAdminEmail(adminEmail)) {
      throw new Error('Only a registered Admin account can fetch Google Form student registrations.');
    }

    if (!adminEmail) {
      throw new Error('No registered Admin email found on the active session.');
    }

    // Refresh the active Admin Firebase session token
    await ensureFreshFirebaseToken(true);

    const syncedAt = new Date().toISOString();
    const prevGoogleFormIds = new Set(
      admissionsRef.current
        .filter(
          (c) =>
            c.source === 'Google Form' ||
            Boolean(c.googleFormResponseId) ||
            String(c.id || '').startsWith('gform-')
        )
        .map((c) => c.id)
    );
    const justImportedIdSet = new Set<string>();

    // 0. Pull authoritative deleted_admissions tombstones from Firestore so previously deleted students NEVER reappear
    let activeTombstones: DeletedAdmissionTombstone[] = [...deletedAdmissionsRef.current];
    try {
      const deletedColl = collection(db, 'deleted_admissions');
      const deletedSnap = await getDocsFromServer(deletedColl).catch(() => getDocs(deletedColl));
      const byId = new Map<string, DeletedAdmissionTombstone>();
      activeTombstones.forEach((t) => byId.set(t.id, t));
      deletedSnap.forEach((docSnap) => {
        const raw = docSnap.data() as Record<string, unknown>;
        byId.set(docSnap.id, {
          id: docSnap.id,
          admissionId: typeof raw.admissionId === 'string' ? raw.admissionId : undefined,
          googleFormResponseId:
            typeof raw.googleFormResponseId === 'string' ? raw.googleFormResponseId : undefined,
          email: typeof raw.email === 'string' ? raw.email : undefined,
          candidateName: typeof raw.candidateName === 'string' ? raw.candidateName : undefined,
          deletedBy: typeof raw.deletedBy === 'string' ? raw.deletedBy : undefined,
          deletedAt: (() => {
            const parsedMs = parseTimestampMs(raw.deletedAt as string | number | Date | { seconds?: number; nanoseconds?: number; toMillis?: () => number } | null | undefined);
            return parsedMs > 0 ? new Date(parsedMs).toISOString() : '';
          })(),
        });
      });
      activeTombstones = Array.from(byId.values());
      deletedAdmissionsRef.current = activeTombstones;
      setDeletedAdmissions(activeTombstones);
    } catch {
      // Fall back cleanly to locally cached tombstones
    }
    let deletedMatcher = buildDeletedAdmissionMatcher(activeTombstones);

    // 1. Fetch latest admission_forms config directly from Firestore using Admin auth
    const formDocRef = doc(db, 'admission_forms', 'student_registration_form');
    let latestFormConfig: AdmissionFormConfig | null = admissionFormConfigRef.current;
    try {
      const formSnap = await getDocFromServer(formDocRef).catch(() => getDoc(formDocRef));
      if (formSnap.exists()) {
        latestFormConfig = {
          id: formSnap.id,
          ...(formSnap.data() as Record<string, unknown>),
        } as AdmissionFormConfig;
        setAdmissionFormConfig(latestFormConfig);
        admissionFormConfigRef.current = latestFormConfig;
      }
    } catch {
      // Proceed with cached form config if transient read issue
    }

    // 2. Pull live student submissions directly from Google Forms API using the Admin's Workspace OAuth token
    const formsToken = workspaceAccessToken || getGoogleFormsAccessToken();
    let liveFormsCount = 0;
    let totalRawFormsCount = 0;
    let serverNowMs: number | undefined;
    let googleFormsWarning: string | undefined;

    let justImportedCandidates: AdmissionCandidate[] = [];
    if (formsToken) {
      try {
        if (!latestFormConfig?.formId) {
          const discovered = await findLatestRegistrationFormInDrive(formsToken, adminEmail);
          if (discovered) {
            latestFormConfig = discovered;
            await saveAdmissionFormConfig(discovered);
          }
        }

        if (latestFormConfig?.formId) {
          const {
            submissions,
            totalRawCount,
            updatedFieldQuestionIds,
            resolvedFormId,
            resolvedResponderUri,
            resolvedEditUri,
            serverNowMs: formsServerNowMs,
          } = await fetchGoogleFormResponses(formsToken, latestFormConfig);

          liveFormsCount = submissions.length;
          totalRawFormsCount = totalRawCount;
          serverNowMs = formsServerNowMs;
          if (typeof formsServerNowMs === 'number' && Number.isFinite(formsServerNowMs) && formsServerNowMs > 0) {
            googleServerOffsetMsRef.current = formsServerNowMs - Date.now();
          }

          const configNeedsUpdate =
            Boolean(resolvedFormId) ||
            JSON.stringify(updatedFieldQuestionIds) !==
              JSON.stringify(latestFormConfig.fieldQuestionIds || {});

          if (configNeedsUpdate) {
            latestFormConfig = {
              ...latestFormConfig,
              formId: resolvedFormId || latestFormConfig.formId,
              responderUri: resolvedResponderUri || latestFormConfig.responderUri,
              editUri: resolvedEditUri || latestFormConfig.editUri,
              fieldQuestionIds: updatedFieldQuestionIds,
              updatedAt: syncedAt,
            };
            await saveAdmissionFormConfig(latestFormConfig);
          }

          if (submissions.length > 0) {
            const importRes = await importGoogleFormSubmissions(submissions, activeTombstones, {
              serverNowMs,
            });
            activeTombstones = [...deletedAdmissionsRef.current];
            deletedMatcher = buildDeletedAdmissionMatcher(activeTombstones);
            justImportedCandidates = importRes.newlyImported;
            for (const item of importRes.newlyImported) {
              justImportedIdSet.add(item.id);
            }
            if (importRes.writeError) {
              googleFormsWarning = `Fetched new registrations into this window, but database save reported an issue: ${importRes.writeError}`;
            }
          }
        }
      } catch (formsErr) {
        googleFormsWarning =
          formsErr instanceof Error
            ? formsErr.message
            : 'Could not pull live Google Form responses; showing saved database registrations.';
      }
    } else if (latestFormConfig?.formId) {
      googleFormsWarning =
        'Live Google Forms sync was skipped because Google authorization was not granted. Showing saved database registrations.';
    }

    // 3. Fetch authoritative admissions & Google Form registered students directly from Firestore
    const admissionsColl = collection(db, 'admissions');
    const admissionsSnap = await getDocsFromServer(admissionsColl).catch(() =>
      getDocs(admissionsColl)
    );

    const allFetchedAdmissions: AdmissionCandidate[] = [];
    const fetchedAdmissionIds = new Set<string>();
    admissionsSnap.forEach((docSnap) => {
      const normalized = normalizeAdmissionCandidate(
        docSnap.data() as Record<string, unknown>,
        docSnap.id
      );
      if (normalized && !isCandidateDeleted(normalized, deletedMatcher)) {
        allFetchedAdmissions.push(normalized);
        fetchedAdmissionIds.add(normalized.id);
      }
    });

    // Guarantee just-imported Google Form submissions stay present even if server read lagged
    for (const imported of justImportedCandidates) {
      if (!fetchedAdmissionIds.has(imported.id) && !isCandidateDeleted(imported, deletedMatcher)) {
        allFetchedAdmissions.push(imported);
        fetchedAdmissionIds.add(imported.id);
      }
    }

    // Also inspect students collection for any Google Form registered student records not yet in admissions
    const studentsColl = collection(db, 'students');
    const studentsSnap = await getDocsFromServer(studentsColl)
      .catch(() => getDocs(studentsColl))
      .catch(() => null);

    const existingEmailsInAdmissions = new Set(
      allFetchedAdmissions
        .map((c) => (c.email || '').trim().toLowerCase())
        .filter(Boolean)
    );
    const existingStudentIdsInAdmissions = new Set(
      allFetchedAdmissions
        .map((c) => c.studentUid || '')
        .filter(Boolean)
    );

    if (studentsSnap) {
      const refreshedStudents: Student[] = [];
      studentsSnap.forEach((docSnap) => {
        const raw = docSnap.data() as Record<string, unknown>;
        if (typeof raw.avatar === 'string') {
          raw.avatar = resolveProfileAvatar(raw.avatar);
        } else if (!raw.avatar) {
          raw.avatar = getSketchAvatar('Student');
        }
        const stu = { id: docSnap.id, ...raw } as Student;
        refreshedStudents.push(stu);

        const stuEmail = (stu.email || '').trim().toLowerCase();
        const synthesizedId = stu.admissionId || `gform-stu-${stu.id}`;
        if (
          stu.registrationSource === 'Google Form' &&
          !existingStudentIdsInAdmissions.has(stu.id) &&
          (!stuEmail || !existingEmailsInAdmissions.has(stuEmail)) &&
          !isCandidateDeleted(
            {
              id: synthesizedId,
              email: stuEmail,
              submittedAt: typeof raw.createdAt === 'string' ? raw.createdAt : undefined,
            },
            deletedMatcher
          )
        ) {
          allFetchedAdmissions.push({
            id: synthesizedId,
            applicationNo: stu.enrollmentNo || `GF-${new Date().getFullYear()}-${stu.id.slice(-4).toUpperCase()}`,
            enrollmentNo: stu.enrollmentNo,
            candidateName: stu.name,
            email: stuEmail,
            phone: stu.phone || 'Not provided',
            address: stu.address || 'Not provided',
            city: stu.city || 'Not provided',
            programApplied: stu.program || stu.department || 'General Admission',
            department: stu.department,
            appliedDate: syncedAt.split('T')[0],
            submittedAt: (raw.createdAt as string) || syncedAt,
            stage: 'Enrolled',
            entranceScore: 0,
            documentsVerified: true,
            assignedCounselor: 'Google Form Intake',
            source: 'Google Form',
            studentUid: stu.id,
            studentAccountProvisioned: true,
            registrationEmailStatus: 'Sent',
          });
          if (stuEmail) existingEmailsInAdmissions.add(stuEmail);
          existingStudentIdsInAdmissions.add(stu.id);
        }
      });

      if (refreshedStudents.length > 0) {
        setStudents(refreshedStudents);
        studentsRef.current = refreshedStudents;
      }
    }

    // Sort newest first by real submission timestamp
    allFetchedAdmissions.sort((a, b) => {
      const ta = parseTimestampMs(a.submittedAt || a.appliedDate);
      const tb = parseTimestampMs(b.submittedAt || b.appliedDate);
      return tb - ta;
    });

    setAdmissions(allFetchedAdmissions);
    admissionsRef.current = allFetchedAdmissions;
    setIsDatabaseSynced(true);
    setLastSyncTime(new Date().toLocaleTimeString());

    const registeredStudents = allFetchedAdmissions.filter(
      (c) =>
        (c.source === 'Google Form' ||
          Boolean(c.googleFormResponseId) ||
          String(c.id || '').startsWith('gform-')) &&
        !isCandidateDeleted(c, deletedMatcher)
    );

    for (const c of registeredStudents) {
      if (!prevGoogleFormIds.has(c.id)) {
        justImportedIdSet.add(c.id);
      }
    }

    const newStudents = selectNewUnapprovedAdmissions(
      registeredStudents,
      justImportedIdSet,
      activeTombstones,
      serverNowMs ? { nowMs: serverNowMs } : undefined
    );
    const newlyFetchedCount = Array.from(justImportedIdSet).filter((id) =>
      newStudents.some((s) => s.id === id)
    ).length;

    // 4. Persist updated sync count & admin email attribution to admission_forms config
    if (latestFormConfig) {
      const updatedConfig: AdmissionFormConfig = {
        ...latestFormConfig,
        createdByEmail: latestFormConfig.createdByEmail || adminEmail,
        lastSyncedAt: syncedAt,
        totalSyncedResponses: Math.max(registeredStudents.length, liveFormsCount, totalRawFormsCount),
      };
      try {
        await saveAdmissionFormConfig(updatedConfig);
        latestFormConfig = updatedConfig;
      } catch {
        setAdmissionFormConfig(updatedConfig);
        admissionFormConfigRef.current = updatedConfig;
        latestFormConfig = updatedConfig;
      }
    }

    return {
      adminEmail,
      totalCount: registeredStudents.length,
      newlyFetchedCount,
      liveFormsCount,
      totalRawFormsCount,
      googleFormsWarning,
      formConfig: latestFormConfig,
      registeredStudents,
      newStudents,
      newlyImportedIds: Array.from(justImportedIdSet),
      syncedAt,
    };
  };

  const onboardAndEmailRegisteredStudent = async (
    candidate: AdmissionCandidate,
    workspaceAccessToken?: string
  ): Promise<{ ok: boolean; alreadyExisted: boolean; emailSent: boolean; error?: string }> => {
    const cleanEmail = (candidate.email || '').trim().toLowerCase();
    if (
      !cleanEmail ||
      cleanEmail === 'not-provided@email.com' ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)
    ) {
      const errMsg = 'Student did not provide a valid email address.';
      setAdmissions((prev) =>
        prev.map((c) =>
          c.id === candidate.id
            ? { ...c, registrationEmailStatus: 'Failed', registrationEmailError: errMsg }
            : c
        )
      );
      await persistDoc(
        'admissions',
        candidate.id,
        { registrationEmailStatus: 'Failed', registrationEmailError: errMsg },
        true
      );
      return { ok: false, alreadyExisted: false, emailSent: false, error: errMsg };
    }

    try {
      // 1. Provision unique Firebase Auth login for the registered email (without signing out Admin)
      const provision = await provisionStudentAccountFromRegistration({
        email: cleanEmail,
        candidateName: candidate.candidateName,
        coursePreferred: candidate.programApplied,
        existingEnrollmentNo: candidate.enrollmentNo,
        responseId: candidate.googleFormResponseId || candidate.id,
      });

      const now = new Date().toISOString();
      let resolvedStudentUid = provision.uid || candidate.studentUid || null;
      const fullAddress = [candidate.address, candidate.city]
        .filter((part) => part && part !== 'Not provided')
        .join(', ');

      // 2. Automatically create & immediately activate the student's User Profile so they
      //    can take the emailed password and sign straight into their Student Dashboard.
      if (provision.uid) {
        const studentUserProfile = stripUndefinedDeep({
          uid: provision.uid,
          name: candidate.candidateName,
          email: cleanEmail,
          role: 'Student',
          category: 'Student',
          approvalStatus: 'approved',
          department: provision.department,
          program: candidate.programApplied,
          semester: 1,
          idNumber: provision.enrollmentNo,
          phone: candidate.phone || '',
          address: fullAddress || candidate.address || '',
          city: candidate.city || '',
          avatar: getSketchAvatar('Student'),
          campus: 'Main Tech Campus',
          mustChangePassword: false,
          registrationSource: 'Google Form',
          admissionId: candidate.id,
          createdAt: now,
          updatedAt: now,
        });
        await persistDoc('users', provision.uid, studentUserProfile, true);
      } else if (provision.alreadyExisted) {
        // Account already existed in Firebase Auth: find existing /users profile by email and activate immediately
        try {
          const existingUsersSnap = await getDocs(
            query(collection(db, 'users'), where('email', '==', cleanEmail))
          );
          if (!existingUsersSnap.empty) {
            const matchedUserDoc = existingUsersSnap.docs[0];
            resolvedStudentUid = matchedUserDoc.id;
            await persistDoc(
              'users',
              matchedUserDoc.id,
              stripUndefinedDeep({
                role: 'Student',
                category: 'Student',
                approvalStatus: 'approved',
                mustChangePassword: false,
                department: provision.department,
                program: candidate.programApplied,
                idNumber: provision.enrollmentNo,
                phone: candidate.phone || undefined,
                address: fullAddress || candidate.address || undefined,
                city: candidate.city || undefined,
                registrationSource: 'Google Form',
                admissionId: candidate.id,
                updatedAt: now,
              }),
              true
            );
          }
        } catch (existingUserErr) {
          console.warn('Existing student profile sync notice:', existingUserErr);
        }
      }

      const studentDocId = resolvedStudentUid || `stu-${candidate.id}`;

      // 3. Create / update the Student master profile in the Students directory
      //    (always read from studentsRef.current so batch approvals never use stale state)
      const existingStudent = studentsRef.current.find(
        (s) =>
          s.id === studentDocId ||
          (cleanEmail && String(s.email || '').trim().toLowerCase() === cleanEmail) ||
          s.admissionId === candidate.id
      );

      const studentRecord: Student = stripUndefinedDeep({
        ...(existingStudent || {}),
        id: existingStudent?.id || studentDocId,
        enrollmentNo: provision.enrollmentNo || existingStudent?.enrollmentNo || generateStudentEnrollmentNo(candidate.id),
        name: candidate.candidateName || existingStudent?.name || 'Unnamed Student',
        email: cleanEmail,
        avatar: existingStudent?.avatar || getSketchAvatar('Student'),
        department: provision.department || existingStudent?.department || 'Computer Science & Engineering',
        program: candidate.programApplied || existingStudent?.program || 'General Admission',
        semester: existingStudent?.semester || 1,
        section: existingStudent?.section || 'A',
        cgpa: typeof existingStudent?.cgpa === 'number' ? existingStudent.cgpa : 0,
        attendancePct: typeof existingStudent?.attendancePct === 'number' ? existingStudent.attendancePct : 0,
        feeStatus: existingStudent?.feeStatus || 'Partial',
        status: 'Active',
        mentor: existingStudent?.mentor || 'Admissions Office',
        phone: candidate.phone || existingStudent?.phone || '',
        address: candidate.address || existingStudent?.address || '',
        city: candidate.city || existingStudent?.city || '',
        admissionYear: existingStudent?.admissionYear || new Date().getFullYear(),
        creditsEarned: typeof existingStudent?.creditsEarned === 'number' ? existingStudent.creditsEarned : 0,
        registrationSource: 'Google Form',
        admissionId: candidate.id,
      });

      const nextStudentsList = [
        studentRecord,
        ...studentsRef.current.filter((s) => s.id !== studentRecord.id),
      ];
      studentsRef.current = nextStudentsList;
      setStudents(nextStudentsList);
      await persistDoc(
        'students',
        studentRecord.id,
        {
          ...studentRecord,
          createdByUid: firebaseUser?.uid || 'admin',
          createdAt: (existingStudent as (Student & { createdAt?: string }) | undefined)?.createdAt || now,
          updatedAt: now,
        },
        true
      );

      // Persist provisioned student link immediately BEFORE email dispatch so account link is never lost if email fails
      const preEmailUpdates: Partial<AdmissionCandidate> = stripUndefinedDeep({
        enrollmentNo: provision.enrollmentNo,
        studentUid: resolvedStudentUid || undefined,
        studentAccountProvisioned: true,
      });
      setAdmissions((prev) =>
        prev.map((c) => (c.id === candidate.id ? { ...c, ...preEmailUpdates } : c))
      );
      await persistDoc('admissions', candidate.id, preEmailUpdates as Record<string, unknown>, true);

      // 4. Send the student approval email with forced Login Page URL + password / Generate New Password link
      const portalUrl = buildPortalLoginUrl({
        email: cleanEmail,
        role: 'Student',
      });
      const resetPasswordUrl = buildPortalLoginUrl({
        email: cleanEmail,
        role: 'Student',
        action: 'resetPassword',
      });

      let resetEmailAlsoDispatched = false;
      if (provision.alreadyExisted) {
        try {
          await dispatchFormalPasswordResetEmail(cleanEmail);
          resetEmailAlsoDispatched = true;
        } catch {
          // Non-blocking: the Gmail email also includes a direct Generate New Password button
        }
      }

      if (workspaceAccessToken) {
        await sendStudentRegistrationEmail(workspaceAccessToken, {
          toEmail: cleanEmail,
          studentName: candidate.candidateName,
          enrollmentNo: provision.enrollmentNo,
          coursePreferred: candidate.programApplied,
          phone: candidate.phone,
          address: candidate.address,
          city: candidate.city,
          tempPassword: provision.alreadyExisted ? undefined : provision.tempPassword,
          accountAlreadyExisted: provision.alreadyExisted,
          resetEmailAlsoDispatched,
          portalUrl,
          resetPasswordUrl,
        });
      } else if (!resetEmailAlsoDispatched) {
        await dispatchFormalPasswordResetEmail(cleanEmail);
      }

      // 5. Update the Admissions record status (mark Approved/Enrolled; NEVER store plaintext password in Firestore)
      const admissionUpdates: Partial<AdmissionCandidate> = stripUndefinedDeep({
        enrollmentNo: provision.enrollmentNo,
        studentUid: resolvedStudentUid || undefined,
        studentAccountProvisioned: true,
        stage: 'Enrolled',
        documentsVerified: true,
        registrationEmailStatus: 'Sent',
        registrationEmailSentAt: now,
        registrationEmailError: '',
      });

      setAdmissions((prev) =>
        prev.map((c) => (c.id === candidate.id ? { ...c, ...admissionUpdates } : c))
      );
      await persistDoc('admissions', candidate.id, admissionUpdates as Record<string, unknown>, true);

      return { ok: true, alreadyExisted: provision.alreadyExisted, emailSent: true };
    } catch (err) {
      let errMsg = 'Failed to provision student or send email.';
      if (err instanceof Error) {
        try {
          const parsed = JSON.parse(err.message);
          errMsg = parsed?.error || err.message;
        } catch {
          errMsg = err.message;
        }
      }
      setAdmissions((prev) =>
        prev.map((c) =>
          c.id === candidate.id
            ? { ...c, registrationEmailStatus: 'Failed', registrationEmailError: errMsg }
            : c
        )
      );
      try {
        await persistDoc(
          'admissions',
          candidate.id,
          { registrationEmailStatus: 'Failed', registrationEmailError: errMsg },
          true
        );
      } catch {
        // Non-blocking fallback
      }
      return { ok: false, alreadyExisted: false, emailSent: false, error: errMsg };
    }
  };

  // Admin Account Approval Handlers for Director, Faculty, and Student Sign-Ups
  const approveRoleRequest = async (
    requestId: string,
    options?: {
      workspaceAccessToken?: string;
      sendApprovalEmail?: boolean;
      sendPasswordResetLink?: boolean;
    }
  ): Promise<{ emailSent: boolean; emailWarning?: string }> => {
    if (role !== 'Admin' || !firebaseUser) {
      return { emailSent: false };
    }
    const reqItem = roleRequests.find((r) => r.id === requestId || r.uid === requestId);
    if (!reqItem) {
      return { emailSent: false };
    }

    await ensureFreshFirebaseToken(true);

    const now = new Date().toISOString();
    const reviewerEmail = (firebaseUser.email || currentUser.email || ADMIN_EMAIL).trim().toLowerCase();
    const year = new Date().getFullYear();
    const fallbackId =
      reqItem.employeeId ||
      (reqItem.requestedRole === 'Director'
        ? `DIR-${year}-${Math.floor(1000 + Math.random() * 9000)}`
        : reqItem.requestedRole === 'Faculty'
        ? `FAC-${year}-${Math.floor(1000 + Math.random() * 9000)}`
        : `STU-${year}-${Math.floor(1000 + Math.random() * 9000)}`);

    const resolvedDesignation =
      reqItem.requestedRole === 'Director'
        ? 'Director'
        : reqItem.requestedRole === 'Faculty'
        ? reqItem.designation || 'Assistant Professor'
        : 'Student';

    const updatedReq: RoleApprovalRequest = stripUndefinedDeep({
      ...reqItem,
      employeeId: fallbackId,
      designation: resolvedDesignation,
      status: 'approved',
      reviewedBy: reviewerEmail,
      reviewedAt: now,
      updatedAt: now,
      rejectedReason: '',
    });

    setOptimisticRoleRequests((prev) => ({ ...prev, [reqItem.uid]: updatedReq }));

    let anyAuthoritativeWriteSucceeded = false;
    let lastWriteError: unknown = null;

    // 1. Best-effort direct update on /users/{uid} (succeeds when Admin write rules are deployed;
    //    falls back gracefully without crashing when /users/{uid} is owner-scoped on live rules)
    try {
      await setDoc(
        doc(db, 'users', reqItem.uid),
        stripUndefinedDeep({
          uid: reqItem.uid,
          name: reqItem.name,
          email: reqItem.email,
          department: reqItem.department || 'Computer Science & Engineering',
          role: reqItem.requestedRole,
          category: reqItem.requestedRole,
          requestedRole: reqItem.requestedRole,
          approvalStatus: 'approved',
          approvedBy: reviewerEmail,
          approvedAt: now,
          rejectedReason: '',
          idNumber: fallbackId,
          ...(reqItem.requestedRole === 'Faculty' || reqItem.requestedRole === 'Director'
            ? {
                employeeId: fallbackId,
                facultyId: fallbackId,
                designation: resolvedDesignation,
              }
            : {
                designation: 'Student',
              }),
          updatedAt: now,
        }),
        { merge: true }
      );
      anyAuthoritativeWriteSucceeded = true;
    } catch (userDocErr) {
      lastWriteError = userDocErr;
    }

    // 2. Save approved account into the directory database collection (students or faculty)
    if (reqItem.requestedRole === 'Faculty' || reqItem.requestedRole === 'Director') {
      const facRecord: FacultyMember = {
        id: reqItem.uid,
        employeeId: fallbackId,
        name: reqItem.name,
        email: reqItem.email,
        avatar: getSketchAvatar(reqItem.requestedRole),
        department: reqItem.department || 'Computer Science & Engineering',
        designation:
          reqItem.requestedRole === 'Director'
            ? 'Director'
            : ((reqItem.designation as FacultyMember['designation']) || 'Assistant Professor'),
        specialization:
          reqItem.requestedRole === 'Director'
            ? 'Academic Leadership & Governance'
            : 'Core Academics',
        coursesAssigned: [],
        weeklyHours: 14,
        publicationsCount: 0,
        rating: 4.9,
        status: 'Active',
        phone: '',
        officeRoom: reqItem.requestedRole === 'Director' ? 'Directorate Wing' : 'Faculty Wing',
        joinedYear: year,
      };
      try {
        await setDoc(
          doc(db, 'faculty', facRecord.id),
          stripUndefinedDeep({
            ...facRecord,
            role: reqItem.requestedRole,
            approvalStatus: 'approved',
            approvedBy: reviewerEmail,
            approvedAt: now,
            updatedAt: now,
          }),
          { merge: true }
        );
        setFaculty((prev) => [facRecord, ...prev.filter((f) => f.id !== facRecord.id)]);
        anyAuthoritativeWriteSucceeded = true;
      } catch (facErr) {
        lastWriteError = facErr;
      }
    } else if (reqItem.requestedRole === 'Student') {
      const stuRecord: Student = {
        id: reqItem.uid,
        enrollmentNo: fallbackId,
        name: reqItem.name,
        email: reqItem.email,
        avatar: getSketchAvatar('Student'),
        department: reqItem.department || 'Computer Science & Engineering',
        program: 'B.Tech',
        semester: 1,
        section: 'A',
        cgpa: 0,
        attendancePct: 0,
        feeStatus: 'Partial',
        status: 'Active',
        mentor: 'Admissions Office',
        phone: '',
        admissionYear: year,
        creditsEarned: 0,
        registrationSource: 'Manual',
      };
      try {
        await setDoc(
          doc(db, 'students', stuRecord.id),
          stripUndefinedDeep({
            ...stuRecord,
            role: 'Student',
            approvalStatus: 'approved',
            approvedBy: reviewerEmail,
            approvedAt: now,
            updatedAt: now,
          }),
          { merge: true }
        );
        const nextStudents = [stuRecord, ...studentsRef.current.filter((s) => s.id !== stuRecord.id)];
        studentsRef.current = nextStudents;
        setStudents(nextStudents);
        anyAuthoritativeWriteSucceeded = true;
      } catch (stuErr) {
        lastWriteError = stuErr;
      }
    }

    // 3. Persist the authoritative Admin approval decision record in /notifications/role-req-{uid}
    //    (immediately read by the requester's live listener to unlock their portal & self-sync /users/{uid})
    try {
      await setDoc(
        doc(db, 'notifications', `role-req-${reqItem.uid}`),
        stripUndefinedDeep({
          id: `role-req-${reqItem.uid}`,
          recipientRole: 'Admin',
          title: `${reqItem.requestedRole} Account Approved`,
          desc: `${reqItem.name} (${reqItem.email}) approved as ${reqItem.requestedRole}.`,
          time: formatRealTimestamp(Date.now()),
          timestamp: Date.now(),
          createdAt: now,
          read: true,
          type: 'role_request',
          metadata: {
            requestUid: reqItem.uid,
            requestedRole: reqItem.requestedRole,
            applicantName: reqItem.name,
            applicantEmail: reqItem.email,
            department: reqItem.department || 'Computer Science & Engineering',
            designation: resolvedDesignation,
            employeeId: fallbackId,
            requestStatus: 'approved',
            reviewedBy: reviewerEmail,
            reviewedAt: now,
            rejectedReason: '',
            authProvider: reqItem.authProvider || 'password',
            createdAt: reqItem.createdAt || now,
          },
        }),
        { merge: true }
      );
      anyAuthoritativeWriteSucceeded = true;
    } catch (notifErr) {
      lastWriteError = notifErr;
    }

    // 4. Mirror into /role_requests (independent, non-blocking if project rules differ)
    try {
      await setDoc(
        doc(db, 'role_requests', reqItem.uid),
        updatedReq as unknown as Record<string, unknown>,
        { merge: true }
      );
      anyAuthoritativeWriteSucceeded = true;
    } catch {
      // Non-blocking
    }

    if (!anyAuthoritativeWriteSucceeded) {
      setOptimisticRoleRequests((prev) => {
        const next = { ...prev };
        delete next[reqItem.uid];
        return next;
      });
      throw lastWriteError instanceof Error
        ? lastWriteError
        : new Error('Unable to save approval to the database. Please try again.');
    }

    setLastSyncTime(new Date().toLocaleTimeString());

    addNotification({
      recipientRole: reqItem.requestedRole,
      recipientId: reqItem.uid,
      title: `${reqItem.requestedRole} Account Approved`,
      desc: `Your ${reqItem.requestedRole} portal access has been approved by the Administrator. Welcome to OmniCampus!`,
      time: formatRealTimestamp(Date.now()),
      read: false,
      type: 'general',
    });

    // 5. Optional Approval Email & Password Reset Link dispatch (when confirmed by Admin)
    let emailSent = false;
    let emailWarning: string | undefined;
    const cleanTargetEmail = (reqItem.email || '').trim().toLowerCase();
    const shouldEmail =
      Boolean(cleanTargetEmail && cleanTargetEmail.includes('@')) &&
      (options?.sendApprovalEmail || Boolean(options?.workspaceAccessToken));

    if (shouldEmail) {
      const portalUrl = buildPortalLoginUrl({
        email: cleanTargetEmail,
        role: reqItem.requestedRole,
      });
      const resetPasswordUrl = buildPortalLoginUrl({
        email: cleanTargetEmail,
        role: reqItem.requestedRole,
        action: 'resetPassword',
      });

      let resetEmailAlsoDispatched = false;
      if (options?.sendPasswordResetLink !== false) {
        try {
          await dispatchFormalPasswordResetEmail(cleanTargetEmail);
          resetEmailAlsoDispatched = true;
        } catch {
          // Non-blocking: Gmail email still provides Generate New Password button
        }
      }

      const gmailToken = options?.workspaceAccessToken || getGoogleFormsAccessToken() || undefined;
      if (gmailToken) {
        try {
          await sendRoleApprovalEmail(gmailToken, {
            toEmail: cleanTargetEmail,
            recipientName: reqItem.name,
            approvedRole: reqItem.requestedRole,
            department: reqItem.department || 'Campus',
            idNumber: fallbackId,
            portalUrl,
            resetPasswordUrl,
            resetEmailAlsoDispatched,
          });
          emailSent = true;
        } catch (mailErr) {
          emailWarning =
            mailErr instanceof Error
              ? mailErr.message
              : 'Account was approved, but Gmail notification failed to send.';
        }
      } else if (resetEmailAlsoDispatched) {
        emailSent = true;
      }
    }

    return { emailSent, emailWarning };
  };

  const rejectRoleRequest = async (requestId: string, reason = '') => {
    if (role !== 'Admin' || !firebaseUser) return;
    const reqItem = roleRequests.find((r) => r.id === requestId || r.uid === requestId);
    if (!reqItem) return;

    await ensureFreshFirebaseToken(true);

    const now = new Date().toISOString();
    const reviewerEmail = (firebaseUser.email || currentUser.email || ADMIN_EMAIL).trim().toLowerCase();
    const cleanReason =
      reason.trim().slice(0, 500) ||
      `Your ${reqItem.requestedRole} account request was not approved by the Administrator.`;

    const updatedReq: RoleApprovalRequest = stripUndefinedDeep({
      ...reqItem,
      status: 'rejected',
      reviewedBy: reviewerEmail,
      reviewedAt: now,
      updatedAt: now,
      rejectedReason: cleanReason,
    });

    setOptimisticRoleRequests((prev) => ({ ...prev, [reqItem.uid]: updatedReq }));

    let anyAuthoritativeWriteSucceeded = false;
    let lastWriteError: unknown = null;

    // 1. Best-effort direct update on /users/{uid}
    try {
      await setDoc(
        doc(db, 'users', reqItem.uid),
        stripUndefinedDeep({
          uid: reqItem.uid,
          name: reqItem.name,
          email: reqItem.email,
          approvalStatus: 'rejected',
          rejectedReason: cleanReason,
          approvedBy: reviewerEmail,
          approvedAt: now,
          updatedAt: now,
        }),
        { merge: true }
      );
      anyAuthoritativeWriteSucceeded = true;
    } catch (userDocErr) {
      lastWriteError = userDocErr;
    }

    // 2. Persist Admin rejection decision record in /notifications/role-req-{uid}
    try {
      await setDoc(
        doc(db, 'notifications', `role-req-${reqItem.uid}`),
        stripUndefinedDeep({
          id: `role-req-${reqItem.uid}`,
          recipientRole: 'Admin',
          title: `${reqItem.requestedRole} Account Declined`,
          desc: `${reqItem.name} (${reqItem.email}) request was declined.`,
          time: formatRealTimestamp(Date.now()),
          timestamp: Date.now(),
          createdAt: now,
          read: true,
          type: 'role_request',
          metadata: {
            requestUid: reqItem.uid,
            requestedRole: reqItem.requestedRole,
            applicantName: reqItem.name,
            applicantEmail: reqItem.email,
            department: reqItem.department || 'Computer Science & Engineering',
            designation: reqItem.designation || '',
            employeeId: reqItem.employeeId || '',
            requestStatus: 'rejected',
            reviewedBy: reviewerEmail,
            reviewedAt: now,
            rejectedReason: cleanReason,
            authProvider: reqItem.authProvider || 'password',
            createdAt: reqItem.createdAt || now,
          },
        }),
        { merge: true }
      );
      anyAuthoritativeWriteSucceeded = true;
    } catch (notifErr) {
      lastWriteError = notifErr;
    }

    // 3. Mirror into /role_requests (independent, non-blocking)
    try {
      await setDoc(
        doc(db, 'role_requests', reqItem.uid),
        updatedReq as unknown as Record<string, unknown>,
        { merge: true }
      );
      anyAuthoritativeWriteSucceeded = true;
    } catch {
      // Non-blocking
    }

    if (!anyAuthoritativeWriteSucceeded) {
      setOptimisticRoleRequests((prev) => {
        const next = { ...prev };
        delete next[reqItem.uid];
        return next;
      });
      throw lastWriteError instanceof Error
        ? lastWriteError
        : new Error('Unable to save rejection to the database. Please try again.');
    }

    setLastSyncTime(new Date().toLocaleTimeString());
  };

  const deleteRoleRequest = async (requestId: string) => {
    if (role !== 'Admin' || !firebaseUser) return;
    const reqItem = roleRequests.find((r) => r.id === requestId || r.uid === requestId);
    const targetUid = reqItem?.uid || requestId;
    if (!targetUid) return;

    await ensureFreshFirebaseToken(true);

    // Immediately hide from local UI state
    setDeletedRoleRequestIds((prev) => (prev.includes(targetUid) ? prev : [...prev, targetUid]));
    setOptimisticRoleRequests((prev) => {
      if (!prev[targetUid]) return prev;
      const next = { ...prev };
      delete next[targetUid];
      return next;
    });
    setCollectionRoleRequests((prev) => prev.filter((r) => r.uid !== targetUid && r.id !== targetUid));
    setUserDerivedRoleRequests((prev) => prev.filter((r) => r.uid !== targetUid && r.id !== targetUid));
    setNotifications((prev) =>
      prev.filter(
        (n) =>
          n.id !== `role-req-${targetUid}` &&
          !(n.type === 'role_request' && n.metadata?.requestUid === targetUid)
      )
    );

    let anyDeleteWriteSucceeded = false;
    let lastDeleteError: unknown = null;

    // 1. Delete /notifications/role-req-{uid}
    try {
      await deleteDoc(doc(db, 'notifications', `role-req-${targetUid}`));
      anyDeleteWriteSucceeded = true;
    } catch (err) {
      lastDeleteError = err;
    }

    // 2. Delete /role_requests/{uid}
    try {
      await deleteDoc(doc(db, 'role_requests', targetUid));
      anyDeleteWriteSucceeded = true;
    } catch (err) {
      lastDeleteError = err;
    }

    // 3. Permanently remove /users/{uid} and ALL associated Student / Faculty / Director records from the database
    const targetRoleType: 'Student' | 'Faculty' | 'Director' =
      reqItem?.requestedRole === 'Director'
        ? 'Director'
        : reqItem?.requestedRole === 'Faculty'
        ? 'Faculty'
        : 'Student';

    try {
      await deleteDoc(doc(db, 'users', targetUid));
      anyDeleteWriteSucceeded = true;
    } catch (err) {
      lastDeleteError = err;
    }

    try {
      await purgeUserRecordsFromDatabase({
        roleType: targetRoleType,
        uid: targetUid,
        studentRecordId: targetRoleType === 'Student' ? targetUid : undefined,
        facultyRecordId: targetRoleType !== 'Student' ? targetUid : undefined,
        email: reqItem?.email,
        name: reqItem?.name,
        idNumber: reqItem?.employeeId,
      });
      anyDeleteWriteSucceeded = true;
    } catch (err) {
      lastDeleteError = err;
    }

    if (!anyDeleteWriteSucceeded && lastDeleteError) {
      setDeletedRoleRequestIds((prev) => prev.filter((id) => id !== targetUid));
      throw lastDeleteError instanceof Error
        ? lastDeleteError
        : new Error('Unable to delete this approval record from the database.');
    }

    setLastSyncTime(new Date().toLocaleTimeString());
  };

  const resubmitRoleRequest = async () => {
    if (!firebaseUser) return;
    const targetRole: RequestableUserRole =
      currentUser.requestedRole === 'Director' || currentUser.role === 'Director'
        ? 'Director'
        : currentUser.requestedRole === 'Faculty' || currentUser.role === 'Faculty'
        ? 'Faculty'
        : 'Student';
    const now = new Date().toISOString();
    const prefix = targetRole === 'Director' ? 'DIR' : targetRole === 'Faculty' ? 'FAC' : 'STU';
    const staffId =
      currentUser.idNumber ||
      `${prefix}-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
    const resolvedDesignation =
      targetRole === 'Director'
        ? 'Director'
        : targetRole === 'Faculty'
        ? currentUser.designation || 'Assistant Professor'
        : 'Student';
    const applicantName = currentUser.name || firebaseUser.displayName || targetRole;
    const applicantEmail = currentUser.email || firebaseUser.email || '';
    const applicantDept = currentUser.department || 'Computer Science & Engineering';

    // 1. Update /users/{uid} FIRST
    await persistDoc(
      'users',
      firebaseUser.uid,
      {
        role: targetRole,
        requestedRole: targetRole,
        approvalStatus: 'pending',
        approvalRequestDismissed: false,
        signupRequestAt: now,
        rejectedReason: '',
        updatedAt: now,
      },
      true
    );

    // 2. Write Admin notification with structured metadata (clears prior rejection metadata)
    try {
      await setDoc(
        doc(db, 'notifications', `role-req-${firebaseUser.uid}`),
        {
          id: `role-req-${firebaseUser.uid}`,
          recipientRole: 'Admin',
          title: `${targetRole} Access Re-Requested`,
          desc: `${applicantName} (${applicantEmail}) re-submitted a ${targetRole} portal access request.`,
          time: formatRealTimestamp(Date.now()),
          timestamp: Date.now(),
          createdAt: now,
          read: false,
          type: 'role_request',
          createdByUid: firebaseUser.uid,
          metadata: {
            requestUid: firebaseUser.uid,
            requestedRole: targetRole,
            applicantName,
            applicantEmail,
            department: applicantDept,
            designation: resolvedDesignation,
            employeeId: staffId,
            requestStatus: 'pending',
            reviewedBy: '',
            reviewedAt: '',
            rejectedReason: '',
            createdAt: now,
          },
        },
        { merge: true }
      );
    } catch {
      // Non-blocking
    }

    // 3. Mirror into /role_requests (non-blocking)
    try {
      await setDoc(
        doc(db, 'role_requests', firebaseUser.uid),
        {
          id: firebaseUser.uid,
          uid: firebaseUser.uid,
          name: applicantName,
          email: applicantEmail,
          requestedRole: targetRole,
          department: applicantDept,
          designation: resolvedDesignation,
          employeeId: staffId,
          status: 'pending',
          createdAt: now,
          updatedAt: now,
        },
        { merge: true }
      );
    } catch {
      // Non-blocking
    }
  };

  const completeFirstLoginPasswordSetup = async () => {
    const now = new Date().toISOString();
    setCustomProfile((prev) =>
      prev
        ? {
            ...prev,
            mustChangePassword: false,
            passwordChangedAt: now,
          }
        : prev
    );
    if (firebaseUser) {
      await persistDoc(
        'users',
        firebaseUser.uid,
        {
          mustChangePassword: false,
          passwordChangedAt: now,
          updatedAt: now,
        },
        true
      );
    }
  };

  // Course Actions (Saved to Cloud Firestore)
  const addCourse = async (courseData: Omit<AcademicCourse, 'id'> & { id?: string }) => {
    const newCourse: AcademicCourse = stripUndefinedDeep({
      ...courseData,
      id: courseData.id || `manual-crs-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    });
    setCourses((prev) => [newCourse, ...prev.filter((c) => c.id !== newCourse.id)]);
    await persistDoc('courses', newCourse.id, {
      ...newCourse,
      createdByUid: firebaseUser?.uid || 'user',
    });
  };

  const deleteCourse = async (id: string) => {
    setCourses((prev) => prev.filter((c) => c.id !== id));
    await removeDoc('courses', id);
  };

  // Attendance Actions (Saved to Cloud Firestore)
  const addAttendanceRecord = async (recordData: Omit<AttendanceRecord, 'id'> & { id?: string }) => {
    const newRecord: AttendanceRecord = stripUndefinedDeep({
      ...recordData,
      id: recordData.id || `manual-att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    });
    setAttendanceRecords((prev) => [newRecord, ...prev.filter((r) => r.id !== newRecord.id)]);
    await persistDoc('attendance', newRecord.id, newRecord as unknown as Record<string, unknown>);
  };

  const deleteAttendanceRecord = async (id: string) => {
    if (id.startsWith('qrsess__') || id.startsWith('qraudit__')) return;
    setAttendanceRecords((prev) => prev.filter((r) => r.id !== id));
    await removeDoc('attendance', id);
  };

  const addFacultyAttendanceRecord = async (recordData: Omit<FacultyAttendanceRecord, 'id'> & { id?: string }) => {
    const newRecord: FacultyAttendanceRecord = stripUndefinedDeep({
      ...recordData,
      id: recordData.id || `manual-fac-att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    });
    setFacultyAttendanceRecords((prev) => [newRecord, ...prev.filter((r) => r.id !== newRecord.id)]);
    await persistDoc('faculty_attendance', newRecord.id, newRecord as unknown as Record<string, unknown>);
  };

  const deleteFacultyAttendanceRecord = async (id: string) => {
    setFacultyAttendanceRecords((prev) => prev.filter((r) => r.id !== id));
    await removeDoc('faculty_attendance', id);
  };

  const syncStudentAttendancePct = async (
    nextManual: StudentAttendanceRecord[],
    nextQr: QRAttendanceRecord[],
    targetMatcher: (s: Student) => boolean
  ) => {
    const affected = studentsRef.current.filter(targetMatcher);
    if (affected.length === 0) return;

    const updates = new Map<string, number>();
    for (const stu of affected) {
      updates.set(stu.id, computeStudentAttendancePct(stu, nextManual, nextQr));
    }

    setStudents((prev) =>
      prev.map((st) => (updates.has(st.id) ? { ...st, attendancePct: updates.get(st.id)! } : st))
    );
    studentsRef.current = studentsRef.current.map((st) =>
      updates.has(st.id) ? { ...st, attendancePct: updates.get(st.id)! } : st
    );

    for (const [stuId, pct] of updates.entries()) {
      try {
        await persistDoc('students', stuId, { attendancePct: pct }, true);
      } catch {
        // Non-fatal mirror sync failure (UI already reflects live computed percentage)
      }
    }
  };

  const addStudentAttendanceRecord = async (recordData: Omit<StudentAttendanceRecord, 'id'> & { id?: string }) => {
    const newRecord: StudentAttendanceRecord = stripUndefinedDeep({
      ...recordData,
      id: recordData.id || `manual-stu-att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    });
    const nextRecords = [newRecord, ...studentAttendanceRecords.filter((r) => r.id !== newRecord.id)];
    setStudentAttendanceRecords(nextRecords);
    await persistDoc('student_attendance', newRecord.id, newRecord as unknown as Record<string, unknown>);
    await syncStudentAttendancePct(nextRecords, qrAttendanceRecords, (stu) =>
      isAttendanceRecordForStudent(newRecord, stu)
    );
  };

  const deleteStudentAttendanceRecord = async (id: string) => {
    const existing = studentAttendanceRecords.find((r) => r.id === id);
    if (existing?.immutable || id.startsWith('qrrec__') || id.startsWith('qr-')) return;
    const nextRecords = studentAttendanceRecords.filter((r) => r.id !== id);
    setStudentAttendanceRecords(nextRecords);
    await removeDoc('student_attendance', id);
    if (existing) {
      await syncStudentAttendancePct(nextRecords, qrAttendanceRecords, (stu) =>
        isAttendanceRecordForStudent(existing, stu)
      );
    }
  };

  const addNotification = async (notifData: Omit<AppNotification, 'id' | 'timestamp'> & { id?: string; timestamp?: number }) => {
    const arrivalMs = notifData.timestamp || Date.now();
    const rawTime = (notifData.time || '').trim();
    const formattedTime =
      !rawTime || rawTime.toLowerCase() === 'just now'
        ? formatRealTimestamp(arrivalMs)
        : rawTime;
    const newNotif: AppNotification = stripUndefinedDeep({
      ...notifData,
      id: notifData.id || `manual-notif-${arrivalMs}-${Math.random().toString(36).slice(2, 6)}`,
      time: formattedTime,
      timestamp: arrivalMs,
      createdAt: notifData.createdAt || new Date(arrivalMs).toISOString(),
      read: notifData.read ?? false,
    });
    setNotifications((prev) => [newNotif, ...prev.filter((n) => n.id !== newNotif.id)]);
    await persistDoc('notifications', newNotif.id, newNotif as unknown as Record<string, unknown>);
  };

  const markNotificationAsRead = async (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    await persistDoc('notifications', id, { read: true }, true);
  };

  const clearNotifications = async () => {
    const toDelete = [...notifications];
    setNotifications([]);
    await Promise.all(toDelete.map((n) => removeDoc('notifications', n.id).catch(() => {})));
  };

  const markStudentAttendanceSingle = async (params: {
    student: Student;
    courseCode: string;
    courseTitle: string;
    department: string;
    date: string;
    timeSlot?: string;
    status: 'Present' | 'Absent';
    facultyName: string;
    facultyId?: string;
    venue?: string;
  }) => {
    const { student, courseCode, courseTitle, department, date, timeSlot, status, facultyName, facultyId, venue } = params;

    const existingIdx = studentAttendanceRecords.findIndex(
      (r) =>
        (r.studentId === student.id || r.enrollmentNo === student.enrollmentNo) &&
        r.courseCode.toLowerCase() === courseCode.toLowerCase() &&
        r.date === date
    );

    // Protect permanent, immutable QR attendance records from manual overwrites
    if (existingIdx >= 0 && studentAttendanceRecords[existingIdx].immutable) {
      return;
    }

    const recordId =
      existingIdx >= 0 ? studentAttendanceRecords[existingIdx].id : `manual-stu-att-${Date.now()}-${student.id}`;

    const record: StudentAttendanceRecord = stripUndefinedDeep({
      id: recordId,
      studentId: student.id,
      studentName: student.name,
      enrollmentNo: student.enrollmentNo,
      avatar: student.avatar,
      department: department || student.department,
      semester: student.semester,
      courseCode,
      courseTitle,
      date,
      timeSlot: timeSlot || '09:00 AM - 10:30 AM',
      status,
      markedBy: 'Faculty',
      facultyName,
      facultyId: facultyId || '',
      remarks: `Marked ${status} by ${facultyName}${venue ? ` at ${venue}` : ''}`,
      timestamp: Date.now(),
    });

    setStudentAttendanceRecords((prev) => {
      const idx = prev.findIndex((r) => r.id === recordId);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = record;
        return copy;
      }
      return [record, ...prev];
    });

    await persistDoc('student_attendance', recordId, record as unknown as Record<string, unknown>);

    // Automatically send notification to the student!
    addNotification({
      recipientRole: 'Student',
      recipientId: student.enrollmentNo,
      title: `Attendance Marked: ${courseCode}`,
      desc: `You were marked ${status} in ${courseTitle} by ${facultyName} on ${date}.`,
      time: formatRealTimestamp(Date.now()),
      read: false,
      type: 'attendance',
      metadata: {
        courseCode,
        courseTitle,
        date,
        status,
        markedBy: facultyName,
        studentName: student.name,
      },
    });
  };

  // Timetable Actions (Saved to Cloud Firestore)
  const addTimetableSlot = async (slotData: Omit<TimetableSlot, 'id'> & { id?: string }) => {
    const newSlot: TimetableSlot = stripUndefinedDeep({
      ...slotData,
      id: slotData.id || `manual-tt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    });
    setTimetableSlots((prev) => [newSlot, ...prev.filter((s) => s.id !== newSlot.id)]);
    await persistDoc('timetable', newSlot.id, newSlot as unknown as Record<string, unknown>);
  };

  const deleteTimetableSlot = async (id: string) => {
    setTimetableSlots((prev) => prev.filter((s) => s.id !== id));
    await removeDoc('timetable', id);
  };

  const clearFacultyTimetable = async (target: {
    facultyId?: string;
    employeeId?: string;
    email?: string;
    name?: string;
  }): Promise<TimetableSlot[]> => {
    const cleanFacId = (target.facultyId || '').trim().toLowerCase();
    const cleanEmpId = (target.employeeId || '').trim().toLowerCase();
    const cleanEmail = (target.email || '').trim().toLowerCase();
    const cleanName = (target.name || '').trim().toLowerCase();

    const matchesTarget = (slot: TimetableSlot) => {
      const sFacId = (slot.facultyId || '').trim().toLowerCase();
      const sEmail = (slot.facultyEmail || '').trim().toLowerCase();
      const sInst = (slot.instructor || '').trim().toLowerCase();
      return (
        (Boolean(cleanEmpId) && sFacId === cleanEmpId) ||
        (Boolean(cleanFacId) && sFacId === cleanFacId) ||
        (Boolean(cleanEmail) && sEmail === cleanEmail) ||
        (Boolean(cleanName) && sInst === cleanName)
      );
    };

    const removed = timetableSlots.filter(matchesTarget);
    if (removed.length === 0) return [];

    const removedIds = new Set(removed.map((s) => s.id));
    setTimetableSlots((prev) => prev.filter((s) => !removedIds.has(s.id)));
    await Promise.all(removed.map((slot) => removeDoc('timetable', slot.id)));
    return removed;
  };

  const updateTimetableSlot = async (id: string, updates: Partial<TimetableSlot>) => {
    const clean = stripUndefinedDeep(updates);
    setTimetableSlots((prev) =>
      prev.map((s) => (s.id === id ? { ...s, ...clean } : s))
    );
    await persistDoc('timetable', id, clean as unknown as Record<string, unknown>, true);
  };

  const batchSetTimetableSlots = async (slots: TimetableSlot[]) => {
    const cleaned = slots.map((s) => stripUndefinedDeep(s));
    setTimetableSlots(cleaned);
    for (const slot of cleaned) {
      await persistDoc('timetable', slot.id, slot as unknown as Record<string, unknown>);
    }
  };

  // Exam Actions (Saved to Cloud Firestore)
  const addExam = async (examData: Omit<ExamRecord, 'id'> & { id?: string }) => {
    const newExam: ExamRecord = stripUndefinedDeep({
      ...examData,
      id: examData.id || `manual-exam-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    });
    setExams((prev) => [newExam, ...prev.filter((e) => e.id !== newExam.id)]);
    await persistDoc('exams', newExam.id, newExam as unknown as Record<string, unknown>);
  };

  const toggleExamHallTicket = async (id: string) => {
    let nextStatus: ExamRecord['hallTicketStatus'] = 'Released';
    setExams((prev) =>
      prev.map((e) => {
        if (e.id === id) {
          nextStatus = e.hallTicketStatus === 'Released' ? 'Pending Approval' : 'Released';
          return { ...e, hallTicketStatus: nextStatus };
        }
        return e;
      })
    );
    await persistDoc('exams', id, { hallTicketStatus: nextStatus }, true);
  };

  const deleteExam = async (id: string) => {
    setExams((prev) => prev.filter((e) => e.id !== id));
    await removeDoc('exams', id);
  };

  // Result Actions (Saved to Cloud Firestore)
  const syncStudentCgpaFromResults = async (
    nextResults: ResultRecord[],
    targetMatcher: (s: Student) => boolean
  ) => {
    const affected = studentsRef.current.filter(targetMatcher);
    if (affected.length === 0) return;

    const updates = new Map<string, number>();
    for (const stu of affected) {
      updates.set(stu.id, computeStudentCgpa(stu, nextResults));
    }

    setStudents((prev) =>
      prev.map((st) => (updates.has(st.id) ? { ...st, cgpa: updates.get(st.id)! } : st))
    );
    studentsRef.current = studentsRef.current.map((st) =>
      updates.has(st.id) ? { ...st, cgpa: updates.get(st.id)! } : st
    );

    for (const [stuId, nextCgpa] of updates.entries()) {
      try {
        await persistDoc('students', stuId, { cgpa: nextCgpa }, true);
      } catch {
        // Non-fatal mirror sync failure
      }
    }
  };

  const addResult = async (resultData: Omit<ResultRecord, 'id'> & { id?: string }) => {
    const newResult: ResultRecord = stripUndefinedDeep({
      ...resultData,
      id: resultData.id || `manual-res-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    });
    const nextResults = [newResult, ...results.filter((r) => r.id !== newResult.id)];
    setResults(nextResults);
    await persistDoc('results', newResult.id, newResult as unknown as Record<string, unknown>);
    await syncStudentCgpaFromResults(nextResults, (stu) => isResultForStudent(newResult, stu));
  };

  const deleteResult = async (id: string) => {
    const removed = results.find((r) => r.id === id);
    const nextResults = results.filter((s) => s.id !== id);
    setResults(nextResults);
    await removeDoc('results', id);
    if (removed) {
      await syncStudentCgpaFromResults(nextResults, (stu) => isResultForStudent(removed, stu));
    }
  };

  // Finance Actions (Saved to Cloud Firestore)
  const addTransaction = async (txnData: Omit<FinancialTransaction, 'id'> & { id?: string }) => {
    const newTxn: FinancialTransaction = stripUndefinedDeep({
      ...txnData,
      id: txnData.id || `manual-tx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    });
    setTransactions((prev) => [newTxn, ...prev.filter((t) => t.id !== newTxn.id)]);
    await persistDoc('transactions', newTxn.id, newTxn as unknown as Record<string, unknown>);
  };

  const deleteTransaction = async (id: string) => {
    setTransactions((prev) => prev.filter((t) => t.id !== id));
    await removeDoc('transactions', id);
  };

  // Library Actions (Saved to Cloud Firestore)
  const addLibraryItem = async (itemData: Omit<LibraryItem, 'id'> & { id?: string }) => {
    const newItem: LibraryItem = stripUndefinedDeep({
      ...itemData,
      id: itemData.id || `manual-lib-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    });
    setLibraryItems((prev) => [newItem, ...prev.filter((i) => i.id !== newItem.id)]);
    await persistDoc('library', newItem.id, newItem as unknown as Record<string, unknown>);
  };

  const deleteLibraryItem = async (id: string) => {
    setLibraryItems((prev) => prev.filter((i) => i.id !== id));
    await removeDoc('library', id);
  };

  // Hostel Actions (Saved to Cloud Firestore)
  const addHostelRoom = async (room: HostelOccupancy) => {
    const docId = `manual-hostel-${room.block}_${room.roomNo}`.replace(/[\/\s]/g, '_');
    const cleanRoom = stripUndefinedDeep(room);
    setHostelRooms((prev) => [
      cleanRoom,
      ...prev.filter((r) => !(r.block === cleanRoom.block && r.roomNo === cleanRoom.roomNo)),
    ]);
    await persistDoc('hostel', docId, cleanRoom as unknown as Record<string, unknown>);
  };

  const deleteHostelRoom = async (block: string, roomNo: string) => {
    const existing = hostelRooms.find((r) => r.block === block && r.roomNo === roomNo) as (HostelOccupancy & { id?: string }) | undefined;
    const docId = existing?.id || `manual-hostel-${block}_${roomNo}`.replace(/[\/\s]/g, '_');
    setHostelRooms((prev) => prev.filter((r) => !(r.block === block && r.roomNo === roomNo)));
    await removeDoc('hostel', docId);
  };

  // HR Actions (Saved to Cloud Firestore)
  const addEmployee = async (empData: Omit<HREmployee, 'id'> & { id?: string }) => {
    const newEmp: HREmployee = stripUndefinedDeep({
      ...empData,
      id: empData.id || `manual-emp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    });
    setEmployees((prev) => [newEmp, ...prev.filter((e) => e.id !== newEmp.id)]);
    await persistDoc('employees', newEmp.id, newEmp as unknown as Record<string, unknown>);
  };

  const deleteEmployee = async (id: string) => {
    setEmployees((prev) => prev.filter((e) => e.id !== id));
    await removeDoc('employees', id);
  };

  // Document Actions (Saved to Cloud Firestore)
  const addDocument = async (docData: Omit<DocumentRecord, 'id'> & { id?: string }) => {
    const newDoc: DocumentRecord = stripUndefinedDeep({
      ...docData,
      id: docData.id || `manual-doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      uploadedByUid: firebaseUser?.uid || 'user',
      issuedByRole: docData.issuedByRole || currentUser.role,
      issuedByName: docData.issuedByName || currentUser.name,
    });
    setDocuments((prev) => [newDoc, ...prev.filter((d) => d.id !== newDoc.id)]);
    await persistDoc('documents', newDoc.id, newDoc as unknown as Record<string, unknown>);
  };

  const deleteDocument = async (id: string) => {
    setDocuments((prev) => prev.filter((d) => d.id !== id));
    await removeDoc('documents', id);
  };

  // Announcement Actions (Saved to Cloud Firestore)
  const addAnnouncement = async (annData: Omit<AnnouncementItem, 'id'> & { id?: string }) => {
    const newAnn: AnnouncementItem = stripUndefinedDeep({
      ...annData,
      id: annData.id || `manual-ann-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    });
    setAnnouncements((prev) => [newAnn, ...prev.filter((a) => a.id !== newAnn.id)]);
    await persistDoc('announcements', newAnn.id, newAnn as unknown as Record<string, unknown>);
  };

  const deleteAnnouncement = async (id: string) => {
    setAnnouncements((prev) => prev.filter((a) => a.id !== id));
    await removeDoc('announcements', id);
  };

  // Lecture Plan Actions (Faculty-only create/edit/delete; persisted to Firestore)
  const sanitizeFirestoreDoc = (obj: Record<string, unknown>) => stripUndefinedDeep(obj);

  const getLocalTodayIso = (): string => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  };

  const isPastLectureDate = (isoDate?: string): boolean => {
    if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate.trim())) return false;
    return isoDate.trim() < getLocalTodayIso();
  };

  const sanitizeLecturePlanForFirestore = (item: LecturePlanItem): LecturePlanItem => {
    const clampStr = (val: unknown, maxLen: number): string | undefined => {
      if (typeof val !== 'string') return undefined;
      const trimmed = val.trim();
      return trimmed ? trimmed.slice(0, maxLen) : undefined;
    };

    const parsedSemester = item.semester != null ? Number(item.semester) : NaN;
    const validSemester =
      Number.isInteger(parsedSemester) && parsedSemester >= 1 && parsedSemester <= 12
        ? parsedSemester
        : undefined;

    const validStatus: LecturePlanItem['status'] =
      item.status === 'completed' || item.status === 'missed' ? item.status : 'pending';
    const validSubStatus: LecturePlanItem['substituteStatus'] =
      item.substituteStatus === 'requested' || item.substituteStatus === 'accepted'
        ? item.substituteStatus
        : 'none';

    const bounded: LecturePlanItem = {
      ...item,
      id: (clampStr(item.id, 128) || `lp-${Date.now()}`).slice(0, 128),
      serialNo: typeof item.serialNo === 'number' && Number.isFinite(item.serialNo) ? item.serialNo : undefined,
      date: clampStr(item.date, 32) || new Date().toISOString().split('T')[0],
      timeSlot: clampStr(item.timeSlot, 100),
      topicName: capitalizeTopicFirstLetter(clampStr(item.topicName, 500) || 'Scheduled Lecture'),
      unit: clampStr(item.unit, 200),
      program: clampStr(item.program, 150),
      courseCode: clampStr(item.courseCode, 64),
      courseTitle: clampStr(item.courseTitle, 300),
      semester: validSemester,
      department: clampStr(item.department, 150),
      status: validStatus,
      missedReason: clampStr(item.missedReason, 1000),
      missedReportedAt: clampStr(item.missedReportedAt, 64),
      completedAt: clampStr(item.completedAt, 64),
      facultyUid: clampStr(item.facultyUid, 128),
      facultyName: clampStr(item.facultyName, 150) || 'Faculty Member',
      facultyEmail: clampStr(item.facultyEmail, 160),
      substituteStatus: validSubStatus,
      substituteRequestedAt: clampStr(item.substituteRequestedAt, 64),
      substituteReason: clampStr(item.substituteReason, 1000),
      substituteFacultyUid: clampStr(item.substituteFacultyUid, 128),
      substituteFacultyId: clampStr(item.substituteFacultyId, 64),
      substituteFacultyName: clampStr(item.substituteFacultyName, 150),
      substituteFacultyEmail: clampStr(item.substituteFacultyEmail, 160),
      substituteAcceptedAt: clampStr(item.substituteAcceptedAt, 64),
      substituteAcknowledged:
        typeof item.substituteAcknowledged === 'boolean' ? item.substituteAcknowledged : undefined,
      substituteAcknowledgedAt: clampStr(item.substituteAcknowledgedAt, 64),
      takenByFacultyUid: clampStr(item.takenByFacultyUid, 128),
      takenByFacultyName: clampStr(item.takenByFacultyName, 150),
      takenByFacultyEmail: clampStr(item.takenByFacultyEmail, 160),
      createdAt: clampStr(item.createdAt, 64) || new Date().toISOString(),
      updatedAt: clampStr(item.updatedAt, 64) || new Date().toISOString(),
    };

    return sanitizeFirestoreDoc(bounded as unknown as Record<string, unknown>) as unknown as LecturePlanItem;
  };

  // Cache the highest Firestore schema compatibility tier accepted by the active Firebase project
  // (e.g. 'full' when live rules allow `unit`, or 'no-unit' against older external project rules).
  const lecturePlanCompatTierRef = useRef<LecturePlanCompatTier | null>(null);

  const writeLecturePlanWithRetry = async (
    cleanPayload: LecturePlanItem,
    operationType: OperationType = OperationType.WRITE
  ): Promise<LecturePlanCompatTier> => {
    const startTier = lecturePlanCompatTierRef.current || 'full';
    const startIdx = Math.max(0, LECTURE_PLAN_COMPAT_TIERS.indexOf(startTier));
    const candidateTiers = LECTURE_PLAN_COMPAT_TIERS.slice(startIdx);

    let tokenRefreshed = false;
    let lastErr: unknown = null;

    for (let i = 0; i < candidateTiers.length; i++) {
      const tier = candidateTiers[i];
      const firestorePayload = buildLecturePlanFirestorePayload(cleanPayload, tier);

      try {
        await setDoc(doc(db, 'lecture_plans', cleanPayload.id), firestorePayload);
        lecturePlanCompatTierRef.current = tier;
        if (tier !== 'full') {
          saveLecturePlanMetaOverlay(cleanPayload);
        }
        setLastSyncTime(new Date().toLocaleTimeString());
        return tier;
      } catch (err) {
        lastErr = err;

        // Retry once with a freshly minted Firebase ID token on the first attempted tier
        if (i === 0 && !tokenRefreshed && auth.currentUser && isRetryableFirebaseAuthError(err)) {
          tokenRefreshed = true;
          try {
            await ensureFreshFirebaseToken(true);
            await setDoc(doc(db, 'lecture_plans', cleanPayload.id), firestorePayload);
            lecturePlanCompatTierRef.current = tier;
            if (tier !== 'full') {
              saveLecturePlanMetaOverlay(cleanPayload);
            }
            setLastSyncTime(new Date().toLocaleTimeString());
            return tier;
          } catch (retryErr) {
            lastErr = retryErr;
            if (!isFirestorePermissionDeniedError(retryErr)) {
              handleFirestoreError(retryErr, operationType, `lecture_plans/${cleanPayload.id}`);
            }
            continue;
          }
        }

        // Only step down to stricter legacy schema tiers when Firestore denies permission
        if (!isFirestorePermissionDeniedError(err)) {
          handleFirestoreError(err, operationType, `lecture_plans/${cleanPayload.id}`);
        }
      }
    }

    // All schema tiers returned permission-denied: attempt one-time self-sync if own /users/{uid} was stale
    if (auth.currentUser) {
      const uid = auth.currentUser.uid;
      try {
        const [userSnap, notifSnap] = await Promise.all([
          getDoc(doc(db, 'users', uid)).catch(() => null),
          getDoc(doc(db, 'notifications', `role-req-${uid}`)).catch(() => null),
        ]);
        const uData = userSnap?.exists() ? (userSnap.data() as Record<string, unknown>) : null;
        const notifMeta = notifSnap?.exists()
          ? ((notifSnap.data()?.metadata || null) as RoleDecisionMetadata | null)
          : null;

        if (
          uData &&
          uData.approvalStatus === 'pending' &&
          notifMeta?.requestStatus === 'approved' &&
          typeof notifMeta.reviewedBy === 'string' &&
          isDesignatedAdminEmail(notifMeta.reviewedBy)
        ) {
          await setDoc(
            doc(db, 'users', uid),
            {
              role: notifMeta.requestedRole || uData.role || 'Faculty',
              approvalStatus: 'approved',
              approvedBy: notifMeta.reviewedBy,
              approvedAt: notifMeta.reviewedAt || new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
            { merge: true }
          ).catch(() => {});

          await ensureFreshFirebaseToken(true);
          for (const tier of LECTURE_PLAN_COMPAT_TIERS) {
            try {
              const retryPayload = buildLecturePlanFirestorePayload(cleanPayload, tier);
              await setDoc(doc(db, 'lecture_plans', cleanPayload.id), retryPayload);
              lecturePlanCompatTierRef.current = tier;
              if (tier !== 'full') {
                saveLecturePlanMetaOverlay(cleanPayload);
              }
              setLastSyncTime(new Date().toLocaleTimeString());
              return tier;
            } catch (syncRetryErr) {
              lastErr = syncRetryErr;
              if (!isFirestorePermissionDeniedError(syncRetryErr)) break;
            }
          }
        }
      } catch {
        // Proceed to standard Firestore error reporting
      }
    }

    handleFirestoreError(lastErr, operationType, `lecture_plans/${cleanPayload.id}`);
    return 'full';
  };

  const addLecturePlan = async (
    itemData: Omit<LecturePlanItem, 'id' | 'createdAt'> & { id?: string; createdAt?: string }
  ): Promise<LecturePlanItem | null> => {
    if (role !== 'Faculty' && role !== 'Director') return null;
    if (isPastLectureDate(itemData.date)) return null;

    const nowIso = new Date().toISOString();
    const id = itemData.id || `lp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const activeAuthUid = auth.currentUser?.uid || firebaseUser?.uid;
    const newItem: LecturePlanItem = {
      id,
      serialNo: itemData.serialNo ?? lecturePlans.length + 1,
      date: itemData.date,
      timeSlot: itemData.timeSlot?.trim() || undefined,
      topicName: itemData.topicName.trim(),
      unit: itemData.unit?.trim() || undefined,
      program: itemData.program?.trim() || undefined,
      courseCode: itemData.courseCode?.trim() || undefined,
      courseTitle: itemData.courseTitle?.trim() || undefined,
      semester: itemData.semester,
      department: itemData.department?.trim() || currentUser.department || undefined,
      status: itemData.status || 'pending',
      missedReason: itemData.missedReason?.trim() || undefined,
      missedReportedAt: itemData.missedReportedAt || undefined,
      completedAt: itemData.completedAt || undefined,
      facultyUid: activeAuthUid || itemData.facultyUid || undefined,
      facultyName: itemData.facultyName?.trim() || currentUser.name || 'Faculty Member',
      facultyEmail: itemData.facultyEmail?.trim() || auth.currentUser?.email || currentUser.email || undefined,
      substituteStatus: itemData.substituteStatus || 'none',
      substituteRequestedAt: itemData.substituteRequestedAt || undefined,
      substituteReason: itemData.substituteReason?.trim() || undefined,
      substituteFacultyUid: itemData.substituteFacultyUid || undefined,
      substituteFacultyId: itemData.substituteFacultyId || undefined,
      substituteFacultyName: itemData.substituteFacultyName?.trim() || undefined,
      substituteFacultyEmail: itemData.substituteFacultyEmail?.trim() || undefined,
      substituteAcceptedAt: itemData.substituteAcceptedAt || undefined,
      substituteAcknowledged: itemData.substituteAcknowledged,
      substituteAcknowledgedAt: itemData.substituteAcknowledgedAt || undefined,
      takenByFacultyUid: itemData.takenByFacultyUid || undefined,
      takenByFacultyName: itemData.takenByFacultyName?.trim() || undefined,
      takenByFacultyEmail: itemData.takenByFacultyEmail?.trim() || undefined,
      createdAt: itemData.createdAt || nowIso,
      updatedAt: nowIso,
    };

    const cleanPayload = sanitizeLecturePlanForFirestore(newItem);
    setLecturePlans((prev) => [...prev.filter((p) => p.id !== cleanPayload.id), cleanPayload]);

    try {
      await writeLecturePlanWithRetry(cleanPayload);
      return cleanPayload;
    } catch (err) {
      setLecturePlans((prev) => prev.filter((p) => p.id !== cleanPayload.id));
      throw err;
    }
  };

  const addLecturePlansBatch = async (
    itemsData: Array<Omit<LecturePlanItem, 'id' | 'createdAt'> & { id?: string; createdAt?: string }>
  ): Promise<LecturePlanItem[]> => {
    if ((role !== 'Faculty' && role !== 'Director') || itemsData.length === 0) return [];
    const nowIso = new Date().toISOString();
    const baseSerial = lecturePlans.length;
    const activeAuthUid = auth.currentUser?.uid || firebaseUser?.uid;
    const payloads: LecturePlanItem[] = [];

    itemsData.forEach((itemData, index) => {
      if (isPastLectureDate(itemData.date)) return;
      const id =
        itemData.id || `lp-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`;
      const newItem: LecturePlanItem = {
        id,
        serialNo: itemData.serialNo ?? baseSerial + index + 1,
        date: itemData.date,
        timeSlot: itemData.timeSlot?.trim() || undefined,
        topicName: itemData.topicName.trim(),
        unit: itemData.unit?.trim() || undefined,
        program: itemData.program?.trim() || undefined,
        courseCode: itemData.courseCode?.trim() || undefined,
        courseTitle: itemData.courseTitle?.trim() || undefined,
        semester: itemData.semester,
        department: itemData.department?.trim() || currentUser.department || undefined,
        status: itemData.status || 'pending',
        facultyUid: activeAuthUid || itemData.facultyUid || undefined,
        facultyName: itemData.facultyName?.trim() || currentUser.name || 'Faculty Member',
        facultyEmail: itemData.facultyEmail?.trim() || auth.currentUser?.email || currentUser.email || undefined,
        substituteStatus: itemData.substituteStatus || 'none',
        createdAt: itemData.createdAt || nowIso,
        updatedAt: nowIso,
      };
      payloads.push(sanitizeLecturePlanForFirestore(newItem));
    });

    if (payloads.length === 0) return [];

    const newIds = new Set(payloads.map((p) => p.id));
    setLecturePlans((prev) => [...prev.filter((p) => !newIds.has(p.id)), ...payloads]);

    const failedIds = new Set<string>();
    let firstError: unknown = null;

    // Probe the first item sequentially so the compatible Firestore schema tier is discovered
    // once, then persist all remaining items in parallel with zero wasted retries.
    const [firstPayload, ...restPayloads] = payloads;
    try {
      await writeLecturePlanWithRetry(firstPayload, OperationType.WRITE);
    } catch (err) {
      failedIds.add(firstPayload.id);
      firstError = err;
    }

    if (restPayloads.length > 0 && failedIds.size === 0) {
      await Promise.all(
        restPayloads.map(async (cleanPayload) => {
          try {
            await writeLecturePlanWithRetry(cleanPayload, OperationType.WRITE);
          } catch (err) {
            failedIds.add(cleanPayload.id);
            if (!firstError) firstError = err;
          }
        })
      );
    } else if (restPayloads.length > 0 && failedIds.size > 0) {
      restPayloads.forEach((p) => failedIds.add(p.id));
    }

    if (failedIds.size > 0) {
      setLecturePlans((prev) => prev.filter((p) => !failedIds.has(p.id)));
      if (failedIds.size === payloads.length && firstError) {
        throw firstError;
      }
    }

    return payloads.filter((p) => !failedIds.has(p.id));
  };

  const isLectureOwner = (item: LecturePlanItem): boolean => {
    const myUid = (firebaseUser?.uid || currentUser.uid || '').trim();
    const myEmail = (firebaseUser?.email || currentUser.email || '').trim().toLowerCase();
    const myName = (currentUser.name || '').trim().toLowerCase();
    if (item.facultyUid && myUid && item.facultyUid === myUid) return true;
    if (item.facultyEmail && myEmail && item.facultyEmail.trim().toLowerCase() === myEmail) return true;
    if (!item.facultyUid && item.facultyName && myName && item.facultyName.trim().toLowerCase() === myName) return true;
    return false;
  };

  const isLectureSubstitute = (item: LecturePlanItem): boolean => {
    if (item.substituteStatus !== 'accepted') return false;
    const myUid = (firebaseUser?.uid || currentUser.uid || '').trim();
    const myEmail = (firebaseUser?.email || currentUser.email || '').trim().toLowerCase();
    const myName = (currentUser.name || '').trim().toLowerCase();
    if (item.substituteFacultyUid && myUid && item.substituteFacultyUid === myUid) return true;
    if (item.substituteFacultyEmail && myEmail && item.substituteFacultyEmail.trim().toLowerCase() === myEmail) return true;
    if (!item.substituteFacultyUid && item.substituteFacultyName && myName && item.substituteFacultyName.trim().toLowerCase() === myName) return true;
    return false;
  };

  const updateLecturePlan = async (id: string, updates: Partial<LecturePlanItem>): Promise<void> => {
    if (role !== 'Faculty' && role !== 'Director') return;

    const existing = lecturePlans.find((p) => p.id === id);
    if (!existing) return;

    // Past-dated lectures are strictly immutable; also block moving a lecture to a past date
    if (isPastLectureDate(existing.date) || (updates.date && isPastLectureDate(updates.date))) {
      return;
    }

    const ownerAccess = isLectureOwner(existing);
    const acceptingOpenRequest =
      existing.substituteStatus === 'requested' && updates.substituteStatus === 'accepted';
    const substituteUpdating = isLectureSubstitute(existing);

    // Strictly prevent one faculty from modifying another faculty's lecture plan
    // except when accepting an open replacement request or updating a replacement they accepted.
    if (!ownerAccess && !acceptingOpenRequest && !substituteUpdating) {
      return;
    }

    const merged: LecturePlanItem = {
      ...existing,
      ...updates,
      id: existing.id,
      createdAt: existing.createdAt || new Date().toISOString(),
      facultyName: ownerAccess
        ? updates.facultyName || existing.facultyName || currentUser.name || 'Faculty Member'
        : existing.facultyName,
      facultyUid: existing.facultyUid || (ownerAccess ? firebaseUser?.uid || currentUser.uid || undefined : undefined),
      facultyEmail: existing.facultyEmail || (ownerAccess ? currentUser.email || undefined : undefined),
      updatedAt: new Date().toISOString(),
    };

    // Strip optional empty/undefined fields so Firestore rules remain valid
    if (merged.status !== 'missed') {
      delete merged.missedReason;
      delete merged.missedReportedAt;
    }
    if (merged.status !== 'completed') {
      delete merged.completedAt;
    }
    if (!merged.timeSlot) delete merged.timeSlot;
    if (!merged.courseCode) delete merged.courseCode;
    if (!merged.courseTitle) delete merged.courseTitle;
    if (!merged.department) delete merged.department;
    if (!merged.facultyEmail) delete merged.facultyEmail;
    if (!merged.facultyUid) delete merged.facultyUid;
    if (!merged.substituteStatus) delete merged.substituteStatus;
    if (merged.substituteStatus === 'none') {
      delete merged.substituteRequestedAt;
      delete merged.substituteReason;
      delete merged.substituteFacultyUid;
      delete merged.substituteFacultyId;
      delete merged.substituteFacultyName;
      delete merged.substituteFacultyEmail;
      delete merged.substituteAcceptedAt;
      delete merged.substituteAcknowledged;
      delete merged.substituteAcknowledgedAt;
    } else {
      if (!merged.substituteRequestedAt) delete merged.substituteRequestedAt;
      if (!merged.substituteReason) delete merged.substituteReason;
      if (!merged.substituteFacultyUid) delete merged.substituteFacultyUid;
      if (!merged.substituteFacultyId) delete merged.substituteFacultyId;
      if (!merged.substituteFacultyName) delete merged.substituteFacultyName;
      if (!merged.substituteFacultyEmail) delete merged.substituteFacultyEmail;
      if (!merged.substituteAcceptedAt) delete merged.substituteAcceptedAt;
      if (!merged.substituteAcknowledgedAt) delete merged.substituteAcknowledgedAt;
    }
    if (!merged.takenByFacultyUid) delete merged.takenByFacultyUid;
    if (!merged.takenByFacultyName) delete merged.takenByFacultyName;
    if (!merged.takenByFacultyEmail) delete merged.takenByFacultyEmail;

    const cleanPayload = sanitizeLecturePlanForFirestore(merged);
    setLecturePlans((prev) => prev.map((p) => (p.id === id ? cleanPayload : p)));

    await writeLecturePlanWithRetry(cleanPayload, OperationType.UPDATE);
  };

  const deleteLecturePlan = async (id: string): Promise<void> => {
    if (role !== 'Faculty' && role !== 'Director') return;

    const existing = lecturePlans.find((p) => p.id === id);
    if (existing && (!isLectureOwner(existing) || isPastLectureDate(existing.date))) return;

    setLecturePlans((prev) => prev.filter((p) => p.id !== id));
    removeLecturePlanMetaOverlay(id);
    await removeDoc('lecture_plans', id);
  };

  // Smart QR Attendance Persistence (Permanent, Immutable Records & Append-Only Audit Trail)
  const appendQRAuditLog = async (
    logInput: Omit<QRAttendanceAuditLog, 'id' | 'actorUid' | 'actorRole' | 'actorName' | 'actorEmail' | 'createdAt'> & {
      id?: string;
      actorUid?: string;
      actorRole?: UserRole;
      actorName?: string;
      actorEmail?: string;
    }
  ): Promise<void> => {
    if (!firebaseUser) return;
    const nowIso = new Date(logInput.serverTimestampMs || Date.now()).toISOString();
    const logId =
      logInput.id || `QRAUD-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
    const entry: QRAttendanceAuditLog = stripUndefinedDeep({
      ...logInput,
      id: logId,
      actorUid: firebaseUser.uid,
      actorRole: logInput.actorRole || role,
      actorName: (logInput.actorName || currentUser.name || firebaseUser.email || 'User').slice(0, 150),
      actorEmail: logInput.actorEmail || currentUser.email || firebaseUser.email || undefined,
      courseCode: (logInput.courseCode || 'N/A').slice(0, 64),
      courseTitle: (logInput.courseTitle || 'Lecture').slice(0, 200),
      department: (logInput.department || 'General').slice(0, 120),
      date: (logInput.date || new Date().toISOString().split('T')[0]).slice(0, 32),
      details: (logInput.details || 'QR attendance event recorded.').slice(0, 600),
      serverTimestampMs: logInput.serverTimestampMs || Date.now(),
      createdAt: nowIso,
    });

    setQrAttendanceAuditLogs((prev) => [entry, ...prev.filter((l) => l.id !== entry.id)]);
    try {
      await setDoc(
        doc(db, 'attendance', `qraudit__${entry.id}`),
        stripUndefinedDeep({ ...entry, recordKind: 'QR_AUDIT_LOG' })
      );
    } catch (err) {
      console.warn('QR audit log write notice:', err);
    }
  };

  const saveQRAttendanceSession = async (session: QRAttendanceSession): Promise<void> => {
    const cleanSession: QRAttendanceSession = stripUndefinedDeep({
      ...session,
      updatedAt: new Date().toISOString(),
    });
    setQrAttendanceSessions((prev) => [cleanSession, ...prev.filter((s) => s.id !== cleanSession.id)]);
    await persistDoc(
      'attendance',
      `qrsess__${cleanSession.id}`,
      { ...(cleanSession as unknown as Record<string, unknown>), recordKind: 'QR_SESSION' },
      false
    );
  };

  const commitImmutableQRAttendanceRecord = async (record: QRAttendanceRecord): Promise<void> => {
    const cleanRecord: QRAttendanceRecord = stripUndefinedDeep({
      ...record,
      id: record.id || `${record.sessionId}__${record.studentId}`,
      immutable: true,
    });
    const firestoreDocId = `qrrec__${cleanRecord.id}`;

    // Strict write-once immutability check: never overwrite an existing QR attendance record
    try {
      const existingSnap = await getDoc(doc(db, 'student_attendance', firestoreDocId));
      if (existingSnap.exists()) {
        return;
      }
    } catch {
      // Proceed to write attempt if read check is transiently unavailable
    }

    const remarksText =
      cleanRecord.markedMethod === 'QR_SCAN'
        ? `Verified via Dynamic QR (${cleanRecord.sessionId})`
        : `Auto-marked Absent after 5-min QR window (${cleanRecord.sessionId})`;

    const mirrorRecord: StudentAttendanceRecord = stripUndefinedDeep({
      id: firestoreDocId,
      studentId: cleanRecord.studentId,
      studentName: cleanRecord.studentName,
      enrollmentNo: cleanRecord.enrollmentNo,
      department: cleanRecord.department,
      semester: cleanRecord.semester,
      courseCode: cleanRecord.courseCode,
      courseTitle: cleanRecord.courseTitle,
      date: cleanRecord.date,
      timeSlot: cleanRecord.timeSlot,
      status: cleanRecord.status,
      markedBy: cleanRecord.markedMethod === 'QR_SCAN' ? 'Student' : 'Faculty',
      facultyName: cleanRecord.facultyName,
      facultyId: cleanRecord.facultyId,
      remarks: remarksText,
      timestamp: cleanRecord.serverTimestampMs,
      source: 'QR',
      qrSessionId: cleanRecord.sessionId,
      immutable: true,
    });

    setQrAttendanceRecords((prev) => {
      if (prev.some((r) => r.id === cleanRecord.id)) return prev;
      return [cleanRecord, ...prev];
    });
    setStudentAttendanceRecords((prev) => {
      if (prev.some((r) => r.id === firestoreDocId)) return prev;
      return [mirrorRecord, ...prev];
    });

    // Write single permanent, immutable unified document into authorized student_attendance collection
    await persistDoc(
      'student_attendance',
      firestoreDocId,
      {
        ...(cleanRecord as unknown as Record<string, unknown>),
        recordKind: 'QR_RECORD',
        markedBy: mirrorRecord.markedBy,
        remarks: remarksText,
        timestamp: cleanRecord.serverTimestampMs,
        source: 'QR',
        qrSessionId: cleanRecord.sessionId,
        immutable: true,
      },
      false
    );

    const nextQrList = [
      cleanRecord,
      ...qrAttendanceRecords.filter((r) => r.id !== cleanRecord.id),
    ];
    const nextManualList = [
      mirrorRecord,
      ...studentAttendanceRecords.filter((r) => r.id !== firestoreDocId),
    ];
    await syncStudentAttendancePct(nextManualList, nextQrList, (stu) =>
      isQRAttendanceRecordForStudent(cleanRecord, stu)
    );
  };

  const finalizeQRAttendanceAbsents = async (params: {
    session: QRAttendanceSession;
    absentRecords: QRAttendanceRecord[];
    nextStatus: 'submission_closed' | 'closed';
    closedAtMs?: number;
  }): Promise<void> => {
    const { session, absentRecords, nextStatus, closedAtMs } = params;

    // 1. Commit each auto-absent immutable record (skip any already existing doc safely)
    for (const rec of absentRecords) {
      try {
        await commitImmutableQRAttendanceRecord(rec);
        await appendQRAuditLog({
          sessionId: session.id,
          action: 'STUDENT_AUTO_MARKED_ABSENT',
          targetStudentId: rec.studentId,
          targetEnrollmentNo: rec.enrollmentNo,
          courseCode: session.courseCode,
          courseTitle: session.courseTitle,
          department: session.department,
          date: session.date,
          details: `${rec.studentName} (${rec.enrollmentNo}) auto-marked ABSENT after the 5-minute QR window expired.`,
          serverTimestampMs: rec.serverTimestampMs,
        });
      } catch (err) {
        // If student scanned in the final millisecond and doc already exists, immutability protects it
        console.warn(`Skipped auto-absent for ${rec.enrollmentNo} (already recorded):`, err);
      }
    }

    // 2. Update session summary & status
    const presentTotal = qrAttendanceRecords.filter(
      (r) => r.sessionId === session.id && r.status === 'Present'
    ).length;
    const absentTotal =
      qrAttendanceRecords.filter((r) => r.sessionId === session.id && r.status === 'Absent').length +
      absentRecords.length;

    const updatedSession: QRAttendanceSession = stripUndefinedDeep({
      ...session,
      status: nextStatus,
      autoAbsentsFinalized: true,
      closedAtMs: closedAtMs ?? session.closedAtMs,
      presentCount: Math.max(session.presentCount, presentTotal),
      absentCount: Math.max(session.absentCount, absentTotal),
      updatedAt: new Date().toISOString(),
    });

    await saveQRAttendanceSession(updatedSession);

    if (nextStatus === 'closed') {
      await appendQRAuditLog({
        sessionId: session.id,
        action: 'SESSION_CLOSED',
        courseCode: session.courseCode,
        courseTitle: session.courseTitle,
        department: session.department,
        date: session.date,
        details: `QR attendance session closed (${updatedSession.presentCount} Present, ${updatedSession.absentCount} Absent).`,
        serverTimestampMs: closedAtMs || Date.now(),
      });
    }
  };

  // Clear all data
  const clearAllData = () => {
    setStudents([]);
    setFaculty([]);
    setAdmissions([]);
    setCourses([]);
    setAttendanceRecords([]);
    setTimetableSlots([]);
    setExams([]);
    setResults([]);
    setTransactions([]);
    setLibraryItems([]);
    setHostelRooms([]);
    setEmployees([]);
    setDocuments([]);
    setAnnouncements([]);
    setLecturePlans([]);
    Object.values(STORAGE_KEYS).forEach((key) => {
      if (key !== STORAGE_KEYS.ROLE) {
        safeStorageRemove(key);
      }
    });
  };

  return (
    <ERPContext.Provider
      value={{
        theme,
        setTheme,
        availableThemes: COLOR_THEMES,
        isDarkMode,
        toggleDarkMode,
        setDarkMode,
        role,
        setRole,
        currentUser,
        firebaseUser,
        isAuthLoading,
        logout,
        updateUserProfile,
        currentModule,
        setCurrentModule,
        isDatabaseSynced,
        lastSyncTime,
        syncDatabaseNow,
        userFiles,
        uploadUserFile,
        deleteUserFile,
        students,
        faculty,
        admissions,
        admissionFormConfig,
        courses,
        attendanceRecords,
        facultyAttendanceRecords,
        studentAttendanceRecords,
        notifications,
        timetableSlots,
        exams,
        results,
        transactions,
        libraryItems,
        hostelRooms,
        employees,
        documents,
        announcements,
        lecturePlans,
        roleRequests,
        qrAttendanceSessions,
        qrAttendanceRecords,
        qrAttendanceAuditLogs,
        approveRoleRequest,
        rejectRoleRequest,
        deleteRoleRequest,
        resubmitRoleRequest,
        addStudent,
        deleteStudent,
        updateStudent,
        addFaculty,
        deleteFaculty,
        updateFaculty,
        addAdmission,
        updateAdmissionStage,
        deleteAdmission,
        saveAdmissionFormConfig,
        clearAdmissionFormConfig,
        importGoogleFormSubmissions,
        fetchGoogleFormRegisteredStudents,
        onboardAndEmailRegisteredStudent,
        completeFirstLoginPasswordSetup,
        addCourse,
        deleteCourse,
        addAttendanceRecord,
        deleteAttendanceRecord,
        addFacultyAttendanceRecord,
        deleteFacultyAttendanceRecord,
        addStudentAttendanceRecord,
        deleteStudentAttendanceRecord,
        markStudentAttendanceSingle,
        saveQRAttendanceSession,
        commitImmutableQRAttendanceRecord,
        finalizeQRAttendanceAbsents,
        appendQRAuditLog,
        addNotification,
        markNotificationAsRead,
        clearNotifications,
        addTimetableSlot,
        updateTimetableSlot,
        deleteTimetableSlot,
        clearFacultyTimetable,
        batchSetTimetableSlots,
        addExam,
        toggleExamHallTicket,
        deleteExam,
        addResult,
        deleteResult,
        addTransaction,
        deleteTransaction,
        addLibraryItem,
        deleteLibraryItem,
        addHostelRoom,
        deleteHostelRoom,
        addEmployee,
        deleteEmployee,
        addDocument,
        deleteDocument,
        addAnnouncement,
        deleteAnnouncement,
        addLecturePlan,
        addLecturePlansBatch,
        updateLecturePlan,
        deleteLecturePlan,
        clearAllData,
      }}
    >
      {children}
    </ERPContext.Provider>
  );
};

export const useERP = () => {
  const context = useContext(ERPContext);
  if (!context) {
    throw new Error('useERP must be used within an ERPProvider');
  }
  return context;
};

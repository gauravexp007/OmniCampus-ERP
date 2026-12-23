import React, { useState, useRef, useEffect } from 'react';
import { motion } from 'motion/react';
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import { doc, setDoc, getDoc, collection, query, where, getDocs } from 'firebase/firestore';
import {
  auth,
  googleProvider,
  db,
  browserPopupRedirectResolver,
} from '../../lib/firebase';
import {
  safeStorageGet,
  safeStorageSet,
  safeStorageRemove,
  getFirebaseAuthErrorCode,
  isDismissedPopupError,
  isTransientFirestoreAuthSyncError,
  formatCrossBrowserAuthError,
  validateLoginPortalRole,
  setLoginRoleCheckInFlight,
  notifyLoginRoleCheckSettled,
  setPendingAuthMismatchError,
  consumePendingAuthMismatchError,
} from '../../utils/authHelpers';
import {
  ADMIN_EMAIL,
  ADMIN_EMAILS,
  isDesignatedAdminEmail,
  getAdminDisplayName,
} from '../../lib/adminConfig';
import { isVerifiedAdminDecision, type RoleDecisionMetadata } from '../../utils/approvalHelpers';
import { formatRealTimestamp } from '../../utils/timeHelpers';
import { RequestableUserRole, UserRole } from '../../types';
import { useERP } from '../../context/ERPContext';
import { getSketchAvatar } from '../../utils/sketchAvatars';
import {
  deriveDepartmentFromCourse,
  generateStudentEnrollmentNo,
} from '../../services/studentOnboardingService';
import { RobotAuthScene, AnimationScene } from './RobotAuthScene';
import { FormalPasswordResetModal } from './FormalPasswordResetModal';
import { SetNewPasswordScreen } from './SetNewPasswordScreen';
import {
  Lock,
  User,
  ArrowRight,
  AlertCircle,
  Eye,
  EyeOff,
  Check,
  Bot,
  Sparkles,
  GraduationCap,
  Flame,
  Building,
  Sun,
  Moon,
  ShieldCheck,
  UserCheck,
  Crown,
} from 'lucide-react';
import { cn } from '../../lib/utils';

export { ADMIN_EMAIL, ADMIN_EMAILS, isDesignatedAdminEmail };

interface SignupApprovalPayload {
  uid: string;
  name: string;
  email: string;
  requestedRole: RequestableUserRole;
  department: string;
  designation: string;
  employeeId: string;
  authProvider: 'password' | 'google';
  nowIso: string;
  sourceLabel?: string;
}

async function dispatchSignupApprovalRequest(payload: SignupApprovalPayload) {
  const {
    uid,
    name,
    email,
    requestedRole,
    department,
    designation,
    employeeId,
    authProvider,
    nowIso,
    sourceLabel,
  } = payload;

  // 1. Always write Admin notification with structured metadata (works reliably on every ruleset)
  const arrivalMs = Date.parse(nowIso) || Date.now();
  try {
    await setDoc(
      doc(db, 'notifications', `role-req-${uid}`),
      {
        id: `role-req-${uid}`,
        recipientRole: 'Admin',
        title: `New ${requestedRole} Account Request`,
        desc: `${name} (${email}) requested ${requestedRole} access in ${department || 'Campus'}${sourceLabel ? ` (${sourceLabel})` : ''}.`,
        time: formatRealTimestamp(arrivalMs),
        timestamp: arrivalMs,
        createdAt: nowIso,
        read: false,
        type: 'role_request',
        createdByUid: uid,
        metadata: {
          requestUid: uid,
          requestedRole,
          applicantName: name,
          applicantEmail: email,
          department: department || 'Engineering & Technology',
          designation,
          employeeId,
          requestStatus: 'pending',
          authProvider,
          createdAt: nowIso,
        },
      },
      { merge: true }
    );
  } catch (notifErr) {
    console.warn('Admin notification dispatch notice:', notifErr);
  }

  // 2. Independently mirror into role_requests collection (non-blocking if rules differ)
  try {
    await setDoc(
      doc(db, 'role_requests', uid),
      {
        id: uid,
        uid,
        name,
        email,
        requestedRole,
        department: department || 'Engineering & Technology',
        designation,
        employeeId,
        status: 'pending',
        authProvider,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      { merge: true }
    );
  } catch (reqErr) {
    console.warn('Role request mirror notice:', reqErr);
  }
}

interface AuthModalProps {
  initialMode?: 'signin' | 'signup';
  pendingAttendanceScan?: boolean;
  initialEmail?: string;
  initialRole?: RequestableUserRole;
  initialOpenResetModal?: boolean;
  fromApprovalEmail?: boolean;
  onSuccess?: () => void;
}

export const AuthScreen: React.FC<AuthModalProps> = ({
  initialMode = 'signin',
  pendingAttendanceScan = false,
  initialEmail,
  initialRole,
  initialOpenResetModal = false,
  fromApprovalEmail = false,
  onSuccess,
}) => {
  const { isDarkMode, toggleDarkMode } = useERP();
  const [isSignUp, setIsSignUp] = useState(fromApprovalEmail ? false : initialMode === 'signup');
  const [activeScene, setActiveScene] = useState<AnimationScene>('robot');
  const [focusedField, setFocusedField] = useState<'email' | 'password' | 'name' | 'general' | null>(null);

  const [email, setEmail] = useState(
    () => (initialEmail && initialEmail.trim()) || safeStorageGet('omnicampus_remember_email') || ''
  );
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);

  // Sign up fields
  const [fullName, setFullName] = useState('');
  const [department, setDepartment] = useState('Computer Science & Engineering');
  const [role, setRole] = useState<UserRole>(initialRole || 'Student');

  const [error, setError] = useState<string | null>(() => consumePendingAuthMismatchError());
  const [socialNotice, setSocialNotice] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isResetModalOpen, setIsResetModalOpen] = useState(Boolean(initialOpenResetModal));
  const [isResettingPassword, setIsResettingPassword] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [resetOobCode, setResetOobCode] = useState('');

  const pageContainerRef = useRef<HTMLDivElement>(null);
  const googleSignInInFlightRef = useRef(false);

  // Apply pre-filled approval email / role / reset modal trigger when opened from an approval email
  useEffect(() => {
    if (initialEmail && initialEmail.trim()) {
      setEmail(initialEmail.trim());
      setIsSignUp(false);
    }
    if (initialRole) {
      setRole(initialRole);
    }
    if (initialOpenResetModal) {
      setIsSignUp(false);
      setIsResetModalOpen(true);
    }
  }, [initialEmail, initialRole, initialOpenResetModal]);

  // Check if user landed from legitimate password reset link
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('mode') === 'resetPassword') {
        setResetEmail(params.get('email') || '');
        setResetToken(params.get('token') || '');
        setResetOobCode(params.get('oobCode') || '');
        setIsResettingPassword(true);
      }
    }
  }, []);

  if (isResettingPassword) {
    return (
      <SetNewPasswordScreen
        email={resetEmail}
        oobCode={resetOobCode}
        token={resetToken}
        onComplete={(updatedEmail) => {
          setIsResettingPassword(false);
          if (updatedEmail) {
            setEmail(updatedEmail);
            setPassword('');
            setError(null);
            setSocialNotice('New password saved. Sign in below with your new password.');
          }
          if (typeof window !== 'undefined') {
            const cleanUrl = window.location.origin + window.location.pathname;
            window.history.replaceState({}, document.title, cleanUrl);
          }
        }}
      />
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setPendingAuthMismatchError(null);
    setSocialNotice(null);
    setIsLoading(true);

    if (rememberMe && email.trim()) {
      safeStorageSet('omnicampus_remember_email', email.trim());
    } else {
      safeStorageRemove('omnicampus_remember_email');
    }

    try {
      const trimmedEmail = email.trim();
      const cleanEmail = trimmedEmail.toLowerCase();
      const isValidEmailFormat = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail);

      if (!isValidEmailFormat) {
        setError('Please enter a valid registered email address (e.g. name@university.edu).');
        setIsLoading(false);
        return;
      }

      const isDesignatedAdmin = isDesignatedAdminEmail(cleanEmail);
      // Hold ERPContext auth listener until selected login role is verified against the account
      setLoginRoleCheckInFlight(true);

      if (isSignUp) {
        if (!fullName.trim()) {
          setError('Please enter your full name.');
          setIsLoading(false);
          return;
        }
        if (password.length < 6) {
          setError('Password must be at least 6 characters.');
          setIsLoading(false);
          return;
        }

        const userCred = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
        const firebaseUser = userCred.user;

        await updateProfile(firebaseUser, {
          displayName: fullName.trim(),
        });

        const assignedRole: UserRole = isDesignatedAdmin
          ? 'Admin'
          : role === 'Director'
          ? 'Director'
          : role === 'Faculty'
          ? 'Faculty'
          : 'Student';

        const isStaffRole = assignedRole === 'Faculty' || assignedRole === 'Director';
        const requiresAdminApproval = !isDesignatedAdmin;
        const facultyYear = new Date().getFullYear();
        const uniqueStaffId = `${assignedRole === 'Director' ? 'DIR' : 'FAC'}-${facultyYear}-${Math.floor(1000 + Math.random() * 9000)}`;
        const uniqueStudentId = `STU-${facultyYear}-${Math.floor(1000 + Math.random() * 9000)}`;
        const resolvedIdNumber = isStaffRole ? uniqueStaffId : uniqueStudentId;
        const resolvedDesignation =
          assignedRole === 'Director'
            ? 'Director'
            : assignedRole === 'Faculty'
            ? 'Assistant Professor'
            : 'Student';
        const nowIso = new Date().toISOString();

        const userDocRef = doc(db, 'users', firebaseUser.uid);
        const assignedCategory: RequestableUserRole = isDesignatedAdmin
          ? 'Director'
          : assignedRole === 'Director'
          ? 'Director'
          : assignedRole === 'Faculty'
          ? 'Faculty'
          : 'Student';

        await setDoc(userDocRef, {
          uid: firebaseUser.uid,
          email: firebaseUser.email,
          name: fullName.trim(),
          role: assignedRole,
          category: assignedCategory,
          ...(requiresAdminApproval
            ? {
                approvalStatus: 'pending',
                requestedRole: assignedRole as RequestableUserRole,
                signupRequestAt: nowIso,
                authProvider: 'password',
              }
            : {
                approvalStatus: 'approved',
              }),
          department: department,
          idNumber: resolvedIdNumber,
          ...(isStaffRole
            ? {
                employeeId: uniqueStaffId,
                facultyId: uniqueStaffId,
                designation: resolvedDesignation,
              }
            : {
                designation: resolvedDesignation,
              }),
          avatar: getSketchAvatar(assignedRole),
          campus: 'Main Tech Campus',
          createdAt: nowIso,
          updatedAt: nowIso,
        });

        if (requiresAdminApproval) {
          await dispatchSignupApprovalRequest({
            uid: firebaseUser.uid,
            name: fullName.trim(),
            email: firebaseUser.email || trimmedEmail,
            requestedRole: assignedRole as RequestableUserRole,
            department: department || 'Engineering & Technology',
            designation: resolvedDesignation,
            employeeId: resolvedIdNumber,
            authProvider: 'password',
            nowIso,
            sourceLabel: 'Sign Up',
          });
        }
      } else {
        let userCred;
        try {
          userCred = await signInWithEmailAndPassword(auth, trimmedEmail, password);
        } catch (signErr: any) {
          const isMissingOrInvalidCred =
            signErr?.code === 'auth/user-not-found' ||
            signErr?.code === 'auth/invalid-credential' ||
            signErr?.message?.includes('user-not-found') ||
            signErr?.message?.includes('invalid-credential');

          if (isDesignatedAdmin && isMissingOrInvalidCred) {
            let bootstrapResult: { configured?: boolean; verified?: boolean } = {};
            try {
              const resp = await fetch('/api/auth/verify-admin-bootstrap', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email: cleanEmail, password }),
              });
              if (resp.ok) {
                bootstrapResult = (await resp.json()) as { configured?: boolean; verified?: boolean };
              }
            } catch {
              // Non-blocking fallback
            }

            if (bootstrapResult.configured && bootstrapResult.verified) {
              try {
                userCred = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
                await updateProfile(userCred.user, {
                  displayName: getAdminDisplayName(cleanEmail),
                });
              } catch (createErr: any) {
                if (createErr?.code === 'auth/email-already-in-use') {
                  setError(
                    'Incorrect password for this admin account. Sign in with Google or use Forgot Password to reset it.'
                  );
                  setIsLoading(false);
                  return;
                }
                throw createErr;
              }
            } else if (!bootstrapResult.configured) {
              setError(
                'Admin account not yet registered or password mismatch. Switch to Sign Up once to register your password for this admin email, or sign in with Google.'
              );
              setIsLoading(false);
              return;
            } else {
              throw signErr;
            }
          } else {
            throw signErr;
          }
        }

        const firebaseUser = userCred.user;

        // Enforce strict Director category for designated Admin/Director accounts BEFORE reading/writing Firestore
        if (isDesignatedAdmin) {
          const adminRoleCheck = validateLoginPortalRole({
            selectedRole: role,
            accountRole: 'Admin',
            accountCategory: 'Director',
            isDesignatedAdmin: true,
          });
          if (!adminRoleCheck.allowed) {
            const mismatchMsg =
              adminRoleCheck.message ||
              'Invalid user: This account is registered under the Director category. Please select the Director category to sign in.';
            await signOut(auth).catch(() => {});
            setPendingAuthMismatchError(mismatchMsg);
            setError(mismatchMsg);
            setIsLoading(false);
            return;
          }
        }

        // Ensure Firestore receives the fresh auth token immediately across all browsers
        await firebaseUser.getIdToken(true).catch(() => {});

        const userDocRef = doc(db, 'users', firebaseUser.uid);
        let snap;
        try {
          snap = await getDoc(userDocRef);
        } catch (docErr) {
          if (isTransientFirestoreAuthSyncError(docErr)) {
            await new Promise((resolve) => setTimeout(resolve, 350));
            await firebaseUser.getIdToken(true).catch(() => {});
            snap = await getDoc(userDocRef);
          } else {
            throw docErr;
          }
        }
        const facultyYear = new Date().getFullYear();
        const uniqueFacultyId = `FAC-${facultyYear}-${Math.floor(1000 + Math.random() * 9000)}`;

        if (!snap.exists()) {
          // Check if this email belongs to an existing Faculty/Director, Student, or Google Form Admission record
          let matchedAdmission: Record<string, any> | null = null;
          let matchedDirectoryRole: RequestableUserRole | null = null;
          if (!isDesignatedAdmin) {
            try {
              const facSnap = await getDocs(
                query(collection(db, 'faculty'), where('email', '==', cleanEmail))
              );
              if (!facSnap.empty) {
                const facData = facSnap.docs[0].data() as Record<string, any>;
                const isDir =
                  facData.role === 'Director' ||
                  facData.category === 'Director' ||
                  String(facData.designation || '').toLowerCase().includes('director');
                matchedDirectoryRole = isDir ? 'Director' : 'Faculty';
              }
            } catch {
              // Non-blocking fallback lookup
            }

            if (!matchedDirectoryRole) {
              try {
                const stuSnap = await getDocs(
                  query(collection(db, 'students'), where('email', '==', cleanEmail))
                );
                if (!stuSnap.empty) {
                  matchedDirectoryRole = 'Student';
                }
              } catch {
                // Non-blocking fallback lookup
              }
            }

            if (!matchedDirectoryRole) {
              try {
                const admSnap = await getDocs(
                  query(collection(db, 'admissions'), where('email', '==', cleanEmail))
                );
                if (!admSnap.empty) {
                  matchedAdmission = { id: admSnap.docs[0].id, ...admSnap.docs[0].data() };
                }
              } catch {
                // Non-blocking fallback lookup
              }
            }

            if (matchedDirectoryRole) {
              const dirRoleCheck = validateLoginPortalRole({
                selectedRole: role,
                accountRole: matchedDirectoryRole,
                accountCategory: matchedDirectoryRole,
                isDesignatedAdmin: false,
              });
              if (!dirRoleCheck.allowed) {
                const mismatchMsg =
                  dirRoleCheck.message ||
                  `Invalid user: This account is registered under the ${matchedDirectoryRole} category. Please select the ${matchedDirectoryRole} category to sign in.`;
                await signOut(auth).catch(() => {});
                setPendingAuthMismatchError(mismatchMsg);
                setError(mismatchMsg);
                setIsLoading(false);
                return;
              }
            }
          }

          if (matchedAdmission) {
            const admissionRoleCheck = validateLoginPortalRole({
              selectedRole: role,
              accountRole: 'Student',
              accountCategory: 'Student',
              isDesignatedAdmin: false,
            });
            if (!admissionRoleCheck.allowed) {
              const mismatchMsg =
                admissionRoleCheck.message ||
                'Invalid user: This account is registered under the Student category. Please select the Student category to sign in.';
              await signOut(auth).catch(() => {});
              setPendingAuthMismatchError(mismatchMsg);
              setError(mismatchMsg);
              setIsLoading(false);
              return;
            }
            const enrollmentNo =
              matchedAdmission.enrollmentNo || generateStudentEnrollmentNo(matchedAdmission.id);
            const derivedDept =
              matchedAdmission.department ||
              deriveDepartmentFromCourse(matchedAdmission.programApplied || '');
            const nowIso = new Date().toISOString();
            const fullAddr = [matchedAdmission.address, matchedAdmission.city]
              .filter(Boolean)
              .join(', ');

            await setDoc(userDocRef, {
              uid: firebaseUser.uid,
              email: firebaseUser.email,
              name: matchedAdmission.candidateName || firebaseUser.displayName || 'Student',
              role: 'Student',
              category: 'Student',
              department: derivedDept,
              program: matchedAdmission.programApplied || '',
              semester: 1,
              idNumber: enrollmentNo,
              phone: matchedAdmission.phone || '',
              address: fullAddr || matchedAdmission.address || '',
              city: matchedAdmission.city || '',
              avatar: getSketchAvatar('Student'),
              campus: 'Main Tech Campus',
              mustChangePassword: false,
              registrationSource: 'Google Form',
              admissionId: matchedAdmission.id,
              createdAt: nowIso,
              updatedAt: nowIso,
            });

            try {
              await setDoc(
                doc(db, 'students', firebaseUser.uid),
                {
                  id: firebaseUser.uid,
                  enrollmentNo,
                  name: matchedAdmission.candidateName || firebaseUser.displayName || 'Student',
                  email: firebaseUser.email,
                  avatar: getSketchAvatar('Student'),
                  department: derivedDept,
                  program: matchedAdmission.programApplied || '',
                  semester: 1,
                  section: 'A',
                  cgpa: 0,
                  attendancePct: 0,
                  feeStatus: 'Partial',
                  status: 'Active',
                  mentor: 'Admissions Office',
                  phone: matchedAdmission.phone || '',
                  address: matchedAdmission.address || '',
                  city: matchedAdmission.city || '',
                  admissionYear: facultyYear,
                  creditsEarned: 0,
                  registrationSource: 'Google Form',
                  admissionId: matchedAdmission.id,
                  createdByUid: firebaseUser.uid,
                  createdAt: nowIso,
                },
                { merge: true }
              );
            } catch (stuErr) {
              console.warn('Student profile sync notice:', stuErr);
            }
          } else {
            const chosenRole: UserRole = isDesignatedAdmin
              ? 'Admin'
              : matchedDirectoryRole
              ? matchedDirectoryRole
              : role === 'Director'
              ? 'Director'
              : role === 'Faculty'
              ? 'Faculty'
              : 'Student';
            const chosenCategory: RequestableUserRole = isDesignatedAdmin
              ? 'Director'
              : chosenRole === 'Director'
              ? 'Director'
              : chosenRole === 'Faculty'
              ? 'Faculty'
              : 'Student';

            const isStaffRole = chosenRole === 'Faculty' || chosenRole === 'Director';
            const staffId = chosenRole === 'Director'
              ? `DIR-${facultyYear}-${Math.floor(1000 + Math.random() * 9000)}`
              : uniqueFacultyId;
            const nowIso = new Date().toISOString();
            const resolvedName =
              firebaseUser.displayName ||
              (isDesignatedAdmin
                ? getAdminDisplayName(cleanEmail)
                : chosenRole === 'Director'
                ? 'Director'
                : chosenRole === 'Faculty'
                ? 'Faculty Member'
                : 'Student Member');

            const requiresAdminApproval = !isDesignatedAdmin && !matchedDirectoryRole;
            const resolvedIdNumber = isStaffRole
              ? staffId
              : `STU-${facultyYear}-${Math.floor(1000 + Math.random() * 9000)}`;
            const resolvedDesignation =
              chosenRole === 'Director'
                ? 'Director'
                : chosenRole === 'Faculty'
                ? 'Assistant Professor'
                : 'Student';

            await setDoc(userDocRef, {
              uid: firebaseUser.uid,
              email: firebaseUser.email,
              name: resolvedName,
              role: chosenRole,
              category: chosenCategory,
              ...(requiresAdminApproval
                ? {
                    approvalStatus: 'pending',
                    requestedRole: chosenRole as RequestableUserRole,
                    signupRequestAt: nowIso,
                    authProvider: 'password',
                  }
                : { approvalStatus: 'approved' }),
              department: isDesignatedAdmin ? 'University Governance & Administration' : department || 'Computer Science & Engineering',
              idNumber: resolvedIdNumber,
              ...(isStaffRole
                ? {
                    employeeId: staffId,
                    facultyId: staffId,
                    designation: resolvedDesignation,
                  }
                : {
                    designation: resolvedDesignation,
                  }),
              avatar: getSketchAvatar(chosenRole),
              campus: 'Main Tech Campus',
              createdAt: nowIso,
              updatedAt: nowIso,
            });

            if (requiresAdminApproval) {
              await dispatchSignupApprovalRequest({
                uid: firebaseUser.uid,
                name: resolvedName,
                email: firebaseUser.email || trimmedEmail,
                requestedRole: chosenRole as RequestableUserRole,
                department: department || 'Computer Science & Engineering',
                designation: resolvedDesignation,
                employeeId: resolvedIdNumber,
                authProvider: 'password',
                nowIso,
                sourceLabel: 'New Account',
              });
            }
          }
        } else {
          const data = snap.data();
          const isRegisteredFormStudent =
            data.registrationSource === 'Google Form' || data.mustChangePassword === true;

          if (isDesignatedAdmin) {
            if (data.role !== 'Admin' || data.category !== 'Director') {
              await setDoc(
                userDocRef,
                {
                  role: 'Admin',
                  category: 'Director',
                  approvalStatus: 'approved',
                  updatedAt: new Date().toISOString(),
                },
                { merge: true }
              );
            }
          } else if (isRegisteredFormStudent) {
            const formStudentRoleCheck = validateLoginPortalRole({
              selectedRole: role,
              accountRole: 'Student',
              accountCategory: 'Student',
              isDesignatedAdmin: false,
            });
            if (!formStudentRoleCheck.allowed) {
              const mismatchMsg =
                formStudentRoleCheck.message ||
                'Invalid user: This account is registered under the Student category. Please select the Student category to sign in.';
              await signOut(auth).catch(() => {});
              setPendingAuthMismatchError(mismatchMsg);
              setError(mismatchMsg);
              setIsLoading(false);
              return;
            }
            // Preserve Student role & category for form-registered students and ensure their Student profile exists
            const nowIso = new Date().toISOString();
            await setDoc(
              userDocRef,
              { role: 'Student', category: 'Student', updatedAt: nowIso },
              { merge: true }
            );
            try {
              const stuRef = doc(db, 'students', firebaseUser.uid);
              const stuSnap = await getDoc(stuRef);
              if (!stuSnap.exists()) {
                await setDoc(
                  stuRef,
                  {
                    id: firebaseUser.uid,
                    enrollmentNo: data.idNumber || generateStudentEnrollmentNo(firebaseUser.uid),
                    name: data.name || firebaseUser.displayName || 'Student',
                    email: data.email || firebaseUser.email,
                    avatar: data.avatar || getSketchAvatar('Student'),
                    department:
                      data.department || deriveDepartmentFromCourse(data.program || ''),
                    program: data.program || '',
                    semester: data.semester || 1,
                    section: 'A',
                    cgpa: 0,
                    attendancePct: 0,
                    feeStatus: 'Partial',
                    status: 'Active',
                    mentor: 'Admissions Office',
                    phone: data.phone || '',
                    address: data.address || '',
                    city: data.city || '',
                    admissionYear: facultyYear,
                    creditsEarned: 0,
                    registrationSource: 'Google Form',
                    admissionId: data.admissionId || '',
                    createdByUid: firebaseUser.uid,
                    createdAt: nowIso,
                  },
                  { merge: true }
                );
              }
            } catch (stuErr) {
              console.warn('Student master profile sync notice:', stuErr);
            }
          } else {
            // Existing user signing in: strictly reject portal/role mismatch (Faculty -> Faculty, Director -> Director, Student -> Student)
            const existingRole: UserRole =
              data.role === 'Director' || data.role === 'Faculty' || data.role === 'Student'
                ? data.role
                : 'Student';
            const existingStatus = data.approvalStatus as string | undefined;
            const nowIso = new Date().toISOString();

            let alreadyApprovedMeta: RoleDecisionMetadata | null = null;
            if (existingStatus === 'pending' || existingStatus === 'rejected') {
              try {
                const reqNotifSnap = await getDoc(doc(db, 'notifications', `role-req-${firebaseUser.uid}`));
                if (reqNotifSnap.exists()) {
                  const meta = (reqNotifSnap.data()?.metadata || null) as RoleDecisionMetadata | null;
                  if (isVerifiedAdminDecision(meta) && meta?.requestStatus === 'approved') {
                    alreadyApprovedMeta = meta;
                  }
                }
              } catch {
                // Non-blocking
              }
            }

            const effectiveRole = alreadyApprovedMeta?.requestedRole || existingRole;
            const effectiveStatus = alreadyApprovedMeta ? 'approved' : existingStatus;
            const roleCheck = validateLoginPortalRole({
              selectedRole: role,
              accountRole: effectiveRole,
              accountCategory: data.category,
              requestedRole: data.requestedRole,
              approvalStatus: effectiveStatus,
              isDesignatedAdmin: false,
            });

            if (!roleCheck.allowed) {
              const mismatchMsg =
                roleCheck.message ||
                `Invalid user: This account is registered under the ${effectiveRole} category. Please select the ${effectiveRole} category to sign in.`;
              await signOut(auth).catch(() => {});
              setPendingAuthMismatchError(mismatchMsg);
              setError(mismatchMsg);
              setIsLoading(false);
              return;
            }

            if (existingStatus === 'pending' || existingStatus === 'rejected') {
              if (alreadyApprovedMeta) {
                await setDoc(
                  userDocRef,
                  {
                    role: effectiveRole,
                    category: effectiveRole,
                    approvalStatus: 'approved',
                    approvedBy: alreadyApprovedMeta.reviewedBy || '',
                    approvedAt: alreadyApprovedMeta.reviewedAt || nowIso,
                    rejectedReason: '',
                    ...(alreadyApprovedMeta.employeeId ? { idNumber: alreadyApprovedMeta.employeeId } : {}),
                    updatedAt: nowIso,
                  },
                  { merge: true }
                ).catch(() => {});
              } else if (existingStatus === 'pending') {
                // Only ensure Admin notification exists if not already present (never overwrite Admin review)
                let notifExists = false;
                try {
                  const checkSnap = await getDoc(doc(db, 'notifications', `role-req-${firebaseUser.uid}`));
                  notifExists = checkSnap.exists();
                } catch {
                  notifExists = false;
                }
                if (!notifExists) {
                  const pendingRole: RequestableUserRole =
                    data.requestedRole === 'Director' || existingRole === 'Director'
                      ? 'Director'
                      : data.requestedRole === 'Faculty' || existingRole === 'Faculty'
                      ? 'Faculty'
                      : 'Student';
                  await dispatchSignupApprovalRequest({
                    uid: firebaseUser.uid,
                    name: data.name || firebaseUser.displayName || pendingRole,
                    email: data.email || firebaseUser.email || trimmedEmail,
                    requestedRole: pendingRole,
                    department: data.department || department || 'Computer Science & Engineering',
                    designation: data.designation || (pendingRole === 'Director' ? 'Director' : pendingRole === 'Faculty' ? 'Assistant Professor' : 'Student'),
                    employeeId: data.idNumber || data.employeeId || data.facultyId || '',
                    authProvider: data.authProvider === 'google' ? 'google' : 'password',
                    nowIso: data.signupRequestAt || data.createdAt || nowIso,
                  });
                }
              }
            } else {
              // Already approved account matching the selected login category: keep role & persist category
              await setDoc(userDocRef, { category: roleCheck.expectedRole || effectiveRole, updatedAt: nowIso }, { merge: true });
            }
          }
        }

        if (isDesignatedAdmin) {
          try {
            const credRef = doc(db, 'system_credentials', `admin_auth_${firebaseUser.uid}`);
            await setDoc(credRef, {
              adminEmail: firebaseUser.email || cleanEmail,
              role: 'Admin',
              passwordConfigured: true,
              authProvider: 'firebase_auth',
              lastAuthenticated: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            }, { merge: true });
          } catch (sysErr) {
            console.warn('System credentials sync:', sysErr);
          }
        }
      }

      setPendingAuthMismatchError(null);
      onSuccess?.();
    } catch (err: unknown) {
      if (auth.currentUser) {
        await signOut(auth).catch(() => {});
      }
      const authCode = getFirebaseAuthErrorCode(err);
      const isExpectedUserError =
        authCode === 'auth/invalid-credential' ||
        authCode === 'auth/wrong-password' ||
        authCode === 'auth/user-not-found' ||
        authCode === 'auth/email-already-in-use' ||
        authCode === 'auth/weak-password' ||
        authCode === 'auth/invalid-email' ||
        authCode === 'auth/too-many-requests';

      if (!isExpectedUserError) {
        console.warn('Authentication notice:', err);
      }

      setError(formatCrossBrowserAuthError(err, isSignUp ? 'signup' : 'signin'));
    } finally {
      setLoginRoleCheckInFlight(false);
      notifyLoginRoleCheckSettled();
      setIsLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    if (googleSignInInFlightRef.current) return;
    googleSignInInFlightRef.current = true;
    setError(null);
    setPendingAuthMismatchError(null);
    setSocialNotice(null);
    setIsLoading(true);
    // Hold ERPContext auth listener synchronously (no await) so popup gesture stays valid
    setLoginRoleCheckInFlight(true);
    try {
      // Trigger signInWithPopup synchronously inside the click handler (before any await)
      // so Safari, Firefox, Brave, and Edge honor the user gesture and do not block the popup.
      const userCred = await signInWithPopup(auth, googleProvider, browserPopupRedirectResolver);
      const firebaseUser = userCred.user;
      await firebaseUser.getIdToken(true).catch(() => {});
      const cleanEmail = (firebaseUser.email || '').trim().toLowerCase();
      const isDesignatedAdmin = isDesignatedAdminEmail(cleanEmail);

      // Strictly enforce Director category for designated Admin/Director accounts on Google Sign-In too
      if (isDesignatedAdmin) {
        const adminRoleCheck = validateLoginPortalRole({
          selectedRole: role,
          accountRole: 'Admin',
          accountCategory: 'Director',
          isDesignatedAdmin: true,
        });
        if (!adminRoleCheck.allowed) {
          const mismatchMsg =
            adminRoleCheck.message ||
            'Invalid user: This account is registered under the Director category. Please select the Director category to sign in.';
          await signOut(auth).catch(() => {});
          setPendingAuthMismatchError(mismatchMsg);
          setError(mismatchMsg);
          setIsLoading(false);
          return;
        }
      }

      const assignedRole: UserRole = isDesignatedAdmin
        ? 'Admin'
        : role === 'Director'
        ? 'Director'
        : role === 'Faculty'
        ? 'Faculty'
        : 'Student';
      const assignedCategory: RequestableUserRole = isDesignatedAdmin
        ? 'Director'
        : assignedRole === 'Director'
        ? 'Director'
        : assignedRole === 'Faculty'
        ? 'Faculty'
        : 'Student';

      const userDocRef = doc(db, 'users', firebaseUser.uid);
      let snap;
      try {
        snap = await getDoc(userDocRef);
      } catch (docErr) {
        if (isTransientFirestoreAuthSyncError(docErr)) {
          await new Promise((resolve) => setTimeout(resolve, 350));
          await firebaseUser.getIdToken(true).catch(() => {});
          snap = await getDoc(userDocRef);
        } else {
          throw docErr;
        }
      }
      const facultyYear = new Date().getFullYear();
      const uniqueFacultyId = `FAC-${facultyYear}-${Math.floor(1000 + Math.random() * 9000)}`;
      const uniqueDirectorId = `DIR-${facultyYear}-${Math.floor(1000 + Math.random() * 9000)}`;

      if (!snap.exists()) {
        const isStaffRole = assignedRole === 'Faculty' || assignedRole === 'Director';
        const staffId = assignedRole === 'Director' ? uniqueDirectorId : uniqueFacultyId;
        const idNumber = isStaffRole
          ? staffId
          : assignedRole === 'Student'
          ? `STU-${facultyYear}-${Math.floor(1000 + Math.random() * 9000)}`
          : 'ADM-2026-001';
        const nowIso = new Date().toISOString();
        const resolvedName =
          firebaseUser.displayName ||
          (assignedRole === 'Director'
            ? 'Director'
            : assignedRole === 'Faculty'
            ? 'Faculty Member'
            : 'Campus Member');

        const requiresAdminApproval = !isDesignatedAdmin;
        const resolvedDesignation =
          assignedRole === 'Director'
            ? 'Director'
            : assignedRole === 'Faculty'
            ? 'Assistant Professor'
            : assignedRole === 'Admin'
            ? 'Administrator'
            : 'Student';

        await setDoc(userDocRef, {
          uid: firebaseUser.uid,
          email: firebaseUser.email,
          name: resolvedName,
          role: assignedRole,
          category: assignedCategory,
          ...(requiresAdminApproval
            ? {
                approvalStatus: 'pending',
                requestedRole: assignedRole as RequestableUserRole,
                signupRequestAt: nowIso,
                authProvider: 'google',
              }
            : { approvalStatus: 'approved' }),
          department: department || (assignedRole === 'Admin' ? 'University Administration' : 'Computer Science & AI'),
          idNumber,
          ...(isStaffRole
            ? {
                employeeId: staffId,
                facultyId: staffId,
                designation: resolvedDesignation,
              }
            : {
                designation: resolvedDesignation,
              }),
          avatar: getSketchAvatar(assignedRole),
          campus: 'Main Tech Campus',
          createdAt: nowIso,
          updatedAt: nowIso,
        });

        if (requiresAdminApproval) {
          await dispatchSignupApprovalRequest({
            uid: firebaseUser.uid,
            name: resolvedName,
            email: firebaseUser.email || cleanEmail,
            requestedRole: assignedRole as RequestableUserRole,
            department: department || 'Computer Science & AI',
            designation: resolvedDesignation,
            employeeId: idNumber,
            authProvider: 'google',
            nowIso,
            sourceLabel: 'Google Sign-Up',
          });
        }
      } else {
        const data = snap.data();
        if (isDesignatedAdmin) {
          if (data.role !== 'Admin' || data.category !== 'Director') {
            await setDoc(
              userDocRef,
              {
                role: 'Admin',
                category: 'Director',
                approvalStatus: 'approved',
                updatedAt: new Date().toISOString(),
              },
              { merge: true }
            );
          }
        } else {
          const isRegisteredFormStudent =
            data.registrationSource === 'Google Form' || data.mustChangePassword === true;
          const existingRole: UserRole = isRegisteredFormStudent
            ? 'Student'
            : data.role === 'Director' || data.role === 'Faculty' || data.role === 'Student'
            ? data.role
            : 'Student';
          const existingStatus = data.approvalStatus as string | undefined;
          const nowIso = new Date().toISOString();

          let alreadyApprovedMeta: RoleDecisionMetadata | null = null;
          let notifExists = false;
          if (!isRegisteredFormStudent && (existingStatus === 'pending' || existingStatus === 'rejected')) {
            try {
              const reqNotifSnap = await getDoc(doc(db, 'notifications', `role-req-${firebaseUser.uid}`));
              notifExists = reqNotifSnap.exists();
              if (notifExists) {
                const meta = (reqNotifSnap.data()?.metadata || null) as RoleDecisionMetadata | null;
                if (isVerifiedAdminDecision(meta) && meta?.requestStatus === 'approved') {
                  alreadyApprovedMeta = meta;
                }
              }
            } catch {
              // Non-blocking
            }
          }

          const effectiveRole = alreadyApprovedMeta?.requestedRole || existingRole;
          const effectiveStatus = alreadyApprovedMeta ? 'approved' : existingStatus;
          const roleCheck = validateLoginPortalRole({
            selectedRole: role,
            accountRole: effectiveRole,
            accountCategory: isRegisteredFormStudent ? 'Student' : data.category,
            requestedRole: data.requestedRole,
            approvalStatus: effectiveStatus,
            isDesignatedAdmin: false,
          });

          if (!roleCheck.allowed) {
            const mismatchMsg =
              roleCheck.message ||
              `Invalid user: This account is registered under the ${effectiveRole} category. Please select the ${effectiveRole} category to sign in.`;
            await signOut(auth).catch(() => {});
            setPendingAuthMismatchError(mismatchMsg);
            setError(mismatchMsg);
            setIsLoading(false);
            return;
          }

          if (!isRegisteredFormStudent && (existingStatus === 'pending' || existingStatus === 'rejected')) {
            if (alreadyApprovedMeta) {
              await setDoc(
                userDocRef,
                {
                  role: effectiveRole,
                  category: effectiveRole,
                  approvalStatus: 'approved',
                  approvedBy: alreadyApprovedMeta.reviewedBy || '',
                  approvedAt: alreadyApprovedMeta.reviewedAt || nowIso,
                  rejectedReason: '',
                  ...(alreadyApprovedMeta.employeeId ? { idNumber: alreadyApprovedMeta.employeeId } : {}),
                  updatedAt: nowIso,
                },
                { merge: true }
              ).catch(() => {});
            } else if (existingStatus === 'pending' && !notifExists) {
              const pendingRole: RequestableUserRole =
                data.requestedRole === 'Director' || existingRole === 'Director'
                  ? 'Director'
                  : data.requestedRole === 'Faculty' || existingRole === 'Faculty'
                  ? 'Faculty'
                  : 'Student';
              await dispatchSignupApprovalRequest({
                uid: firebaseUser.uid,
                name: data.name || firebaseUser.displayName || pendingRole,
                email: data.email || firebaseUser.email || cleanEmail,
                requestedRole: pendingRole,
                department: data.department || department || 'Computer Science & AI',
                designation: data.designation || (pendingRole === 'Director' ? 'Director' : pendingRole === 'Faculty' ? 'Assistant Professor' : 'Student'),
                employeeId: data.idNumber || data.employeeId || data.facultyId || '',
                authProvider: 'google',
                nowIso: data.signupRequestAt || data.createdAt || nowIso,
                sourceLabel: 'Google Sign-In',
              });
            }
          } else {
            await setDoc(
              userDocRef,
              { category: roleCheck.expectedRole || effectiveRole, updatedAt: nowIso },
              { merge: true }
            );
          }
        }
      }

      setPendingAuthMismatchError(null);
      onSuccess?.();
    } catch (err: unknown) {
      if (auth.currentUser) {
        await signOut(auth).catch(() => {});
      }
      if (!isDismissedPopupError(err)) {
        console.warn('Google Sign-in notice:', err);
        setError(formatCrossBrowserAuthError(err, 'google'));
      }
    } finally {
      setLoginRoleCheckInFlight(false);
      notifyLoginRoleCheckSettled();
      googleSignInInFlightRef.current = false;
      setIsLoading(false);
    }
  };

  const handleSocialNotice = (provider: string) => {
    setSocialNotice(`${provider} Single Sign-On is connecting. Use Google SSO for verified 1-click access.`);
    setTimeout(() => setSocialNotice(null), 4000);
  };

  // Color refraction glow adapted dynamically from active animation scene
  const sceneAuraColors = {
    robot: isDarkMode
      ? 'from-cyan-500/25 via-sky-600/15 to-blue-600/25'
      : 'from-cyan-400/25 via-sky-300/20 to-blue-400/25',
    welcome: isDarkMode
      ? 'from-emerald-500/25 via-teal-600/15 to-cyan-600/25'
      : 'from-emerald-400/25 via-teal-300/20 to-cyan-400/25',
    study: isDarkMode
      ? 'from-violet-500/25 via-purple-600/15 to-fuchsia-600/25'
      : 'from-violet-400/25 via-purple-300/20 to-fuchsia-400/25',
    studying: isDarkMode
      ? 'from-amber-500/25 via-orange-600/15 to-rose-600/25'
      : 'from-amber-400/25 via-orange-300/20 to-rose-400/25',
  }[activeScene];

  return (
    <div
      ref={pageContainerRef}
      id="auth-page-container"
      data-overscroll-container="page"
      className={cn(
        'w-full h-[100dvh] min-h-[100dvh] relative overflow-x-hidden overflow-y-auto overscroll-contain transition-colors duration-700 selection:bg-blue-500 selection:text-white',
        isDarkMode
          ? 'bg-gradient-to-br from-[#111317] via-[#1a1e25] to-[#2b313d] text-white'
          : 'bg-gradient-to-br from-[#f8fafc] via-[#edf2f8] to-[#dbe4ef] text-slate-900'
      )}
    >
      {/* =========================================================================
          CONTINUOUS FULL-CANVAS ATMOSPHERIC LIGHT FIELD (Hardware-Accelerated)
          ========================================================================= */}
      <div
        className="pointer-events-none fixed inset-0 opacity-70 dark:opacity-60 transition-opacity duration-700"
        style={{
          backgroundImage: `
            radial-gradient(circle at 15% 15%, rgba(56, 189, 248, 0.12) 0%, transparent 50%),
            radial-gradient(circle at 85% 85%, rgba(99, 102, 241, 0.12) 0%, transparent 50%)
          `,
        }}
      />

      {/* Floating Top Controls: Scene Switcher (Left) & Dark Mode Toggle (Right) */}
      <div className="fixed sm:absolute top-3 left-3 sm:top-5 sm:left-6 z-40 flex items-center gap-1 bg-white/45 dark:bg-white/10 backdrop-blur-2xl p-1 sm:px-2 sm:py-1 rounded-2xl border border-white/70 dark:border-white/20 shadow-[0_6px_16px_rgba(0,0,0,0.06),inset_0_1px_2px_rgba(255,255,255,0.8)]">
        {[
          { id: 'robot' as AnimationScene, label: 'Cyber AI', icon: Bot, color: 'text-cyan-600 dark:text-cyan-400' },
          { id: 'welcome' as AnimationScene, label: 'Welcome', icon: Sparkles, color: 'text-emerald-600 dark:text-emerald-400' },
          { id: 'study' as AnimationScene, label: 'Academy', icon: GraduationCap, color: 'text-violet-600 dark:text-violet-400' },
          { id: 'studying' as AnimationScene, label: 'Focus', icon: Flame, color: 'text-amber-600 dark:text-amber-400' },
        ].map((sceneItem) => {
          const Icon = sceneItem.icon;
          const isActive = activeScene === sceneItem.id;
          return (
            <button
              key={sceneItem.id}
              type="button"
              onClick={() => setActiveScene(sceneItem.id)}
              title={`Switch to ${sceneItem.label}`}
              className={cn(
                'px-2 py-1 rounded-xl text-[10px] sm:text-[11px] font-semibold flex items-center gap-1 transition-all duration-200 cursor-pointer',
                isActive
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-white/40 dark:hover:bg-white/10'
              )}
            >
              <Icon className={cn('w-3 h-3 sm:w-3.5 sm:h-3.5', isActive ? 'text-white' : sceneItem.color)} />
              <span className="hidden md:inline">{sceneItem.label}</span>
            </button>
          );
        })}
      </div>

      {/* Dark Mode Toggle (Top Right) */}
      <div className="fixed sm:absolute top-3 right-3 sm:top-5 sm:right-6 z-40">
        <button
          type="button"
          onClick={toggleDarkMode}
          title={isDarkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-2xl bg-white/45 dark:bg-white/10 backdrop-blur-2xl border border-white/70 dark:border-white/20 shadow-[0_6px_16px_rgba(0,0,0,0.06),inset_0_1px_2px_rgba(255,255,255,0.8)] text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:scale-105 active:scale-95 transition-all cursor-pointer"
        >
          {isDarkMode ? (
            <>
              <Sun className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden sm:inline">Light</span>
            </>
          ) : (
            <>
              <Moon className="w-3.5 h-3.5 text-slate-700" />
              <span className="hidden sm:inline">Dark</span>
            </>
          )}
        </button>
      </div>

      {/* Scrollable Inner Flex Canvas: centers when room allows, scrolls cleanly on shorter viewports */}
      <div
        data-overscroll-content="true"
        className="relative z-10 w-full min-h-full flex flex-col lg:flex-row items-center justify-start lg:justify-between gap-4 lg:gap-8 px-3 sm:px-6 lg:px-10 xl:px-16 pt-16 sm:pt-18 pb-10 lg:py-12"
      >
      {/* =========================================================================
          SECTION 1: ANIMATION STAGE (Fully accessible in Tablet & Mobile at top;
          Side-by-side on desktop)
          ========================================================================= */}
      <div className="w-full lg:w-[52%] xl:w-[56%] flex flex-col items-center justify-center pb-2 sm:pb-4 lg:pb-0 shrink-0 pointer-events-auto z-10">
        <RobotAuthScene
          focusedField={focusedField}
          authMode={isSignUp ? 'signup' : 'signin'}
          activeScene={activeScene}
          onSceneChange={setActiveScene}
        />
      </div>

      {/* =========================================================================
          SECTION 2: GLASSMORPHIC LOGIN WINDOW OVERLAY
          (Fully scrollable across all screen heights — never clipped at top or bottom)
          ========================================================================= */}
      <div className="w-full lg:w-[48%] xl:w-[44%] flex items-center justify-center shrink-0 z-20">
        <motion.div
          id="auth-form-panel"
          initial={{ opacity: 0, y: 12, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className="w-full max-w-[360px] sm:max-w-[400px] lg:max-w-[430px] xl:max-w-[460px] relative"
        >
          {/* Dynamic Ambient Refraction Glow adapting to active animation scene */}
          <div
            className={cn(
              'absolute -inset-1.5 rounded-[2.5rem] lg:rounded-[2.75rem] blur-2xl pointer-events-none transition-all duration-1000 -z-10 bg-gradient-to-tr',
              sceneAuraColors
            )}
          />

          {/* CURVED BOX CONTAINER WITH GLASSMORPHIC EFFECT */}
          <div
            className={cn(
              'relative w-full rounded-[2rem] sm:rounded-[2.25rem] lg:rounded-[2.5rem] border p-5 sm:p-6 lg:p-6 xl:p-7 flex flex-col overflow-hidden transition-all duration-700 backdrop-blur-3xl',
              isDarkMode
                ? 'bg-[#000000]/45 border-white/20 shadow-[0_20px_50px_rgba(0,0,0,0.7),inset_0_2px_4px_rgba(255,255,255,0.2),inset_0_-2px_4px_rgba(0,0,0,0.6)]'
                : 'bg-white/35 sm:bg-white/45 border-white/75 shadow-[0_20px_50px_-15px_rgba(37,99,235,0.18),0_8px_20px_-5px_rgba(15,23,42,0.06),inset_0_2px_4px_rgba(255,255,255,0.95),inset_0_-2px_4px_rgba(255,255,255,0.4)]'
            )}
          >
            {/* Top Specular Glass Reflection Sweep */}
            <div className="absolute top-0 left-8 right-8 h-px bg-gradient-to-r from-transparent via-white/80 to-transparent pointer-events-none" />

            {/* WHITE GLASSMORPHIC LOGO */}
            <div className="flex justify-center mb-2 sm:mb-2.5 lg:mb-3">
              <div
                className={cn(
                  'w-11 h-11 sm:w-12 sm:h-12 lg:w-12 lg:h-12 xl:w-13 xl:h-13 rounded-xl sm:rounded-2xl flex items-center justify-center transition-all duration-500 backdrop-blur-2xl border shadow-md',
                  isDarkMode
                    ? 'bg-white/10 border-white/25 text-cyan-400 shadow-[inset_0_2px_4px_rgba(255,255,255,0.25)]'
                    : 'bg-white/60 border-white/80 text-blue-600 shadow-[inset_0_2px_4px_rgba(255,255,255,0.95),0_6px_16px_rgba(37,99,235,0.15)]'
                )}
              >
                <ShieldCheck className="w-5 h-5 sm:w-6 sm:h-6 lg:w-6 lg:h-6 xl:w-7 xl:h-7 stroke-[2.2]" />
              </div>
            </div>

            {/* Header: Title and Minimal Tagline */}
            <div className="text-center mb-3.5 sm:mb-4 lg:mb-4">
              <h1
                className={cn(
                  'text-2xl sm:text-3xl lg:text-3xl font-extrabold tracking-tight',
                  isDarkMode ? 'text-white' : 'text-[#0f172a]'
                )}
              >
                {pendingAttendanceScan
                  ? 'OmniCampus Attendance Login'
                  : isSignUp
                  ? 'Create Account'
                  : 'Welcome Back'}
              </h1>
              <p
                className={cn(
                  'text-[11px] sm:text-xs lg:text-sm font-medium tracking-wide mt-0.5',
                  isDarkMode ? 'text-slate-300' : 'text-[#64748b]'
                )}
              >
                {pendingAttendanceScan
                  ? 'Sign in with your ERP account to mark attendance Present'
                  : isSignUp
                  ? 'Sign up to continue'
                  : 'Sign in to continue'}
              </p>
            </div>

            {pendingAttendanceScan && (
              <div className="mb-3 p-2.5 lg:p-3 rounded-xl lg:rounded-2xl bg-teal-500/15 backdrop-blur-md border border-teal-400/35 flex items-start gap-2 text-teal-800 dark:text-teal-200 text-xs">
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-teal-600 dark:text-teal-300" />
                <span>
                  <strong>Attendance QR detected.</strong> Sign in to your OmniCampus ERP student
                  account and you will be moved straight to the Mark Present screen.
                </span>
              </div>
            )}

            {fromApprovalEmail && !pendingAttendanceScan && (
              <div className="mb-3 p-2.5 lg:p-3 rounded-xl lg:rounded-2xl bg-indigo-500/15 backdrop-blur-md border border-indigo-400/35 flex items-start gap-2 text-indigo-900 dark:text-indigo-200 text-xs">
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-indigo-600 dark:text-indigo-300" />
                <span>
                  <strong>Account Approved!</strong> Sign in with the password sent to your email,
                  or click{' '}
                  <button
                    type="button"
                    onClick={() => setIsResetModalOpen(true)}
                    className="underline font-bold cursor-pointer"
                  >
                    Generate New Password
                  </button>{' '}
                  to set a fresh password right now.
                </span>
              </div>
            )}

            {/* Error Message */}
            {error && (
              <div
                role="alert"
                className="mb-3 p-2.5 lg:p-3 rounded-xl lg:rounded-2xl bg-rose-500/15 backdrop-blur-md border border-rose-400/30 flex items-start gap-2 text-rose-600 dark:text-rose-300 text-xs lg:text-sm animate-shake"
              >
                <AlertCircle className="w-3.5 h-3.5 lg:w-4 lg:h-4 shrink-0 mt-0.5 text-rose-500" />
                <span>{error}</span>
              </div>
            )}

            {/* Social Notification */}
            {socialNotice && (
              <div className="mb-3 p-2.5 lg:p-3 rounded-xl lg:rounded-2xl bg-blue-500/15 backdrop-blur-md border border-blue-400/30 flex items-center gap-2 text-blue-700 dark:text-blue-300 text-xs lg:text-sm">
                <Check className="w-3.5 h-3.5 lg:w-4 lg:h-4 shrink-0 text-blue-500" />
                <span>{socialNotice}</span>
              </div>
            )}

            {/* Form */}
            <form onSubmit={handleSubmit} className="space-y-3 sm:space-y-3.5 lg:space-y-4">
              {/* WHO ARE YOU: Student vs Faculty vs Director Selector (Available on Sign In & Sign Up) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between px-1">
                  <span className={cn(
                    'text-[10px] sm:text-[11px] font-black uppercase tracking-wider',
                    isDarkMode ? 'text-slate-300' : 'text-slate-700'
                  )}>
                    {isSignUp ? 'Register As:' : 'Sign In As:'}
                  </span>
                  <span className={cn(
                    'text-[10px] font-bold px-2 py-0.5 rounded-full',
                    role === 'Student'
                      ? 'bg-blue-500/20 text-blue-500 dark:text-cyan-300 border border-blue-400/30'
                      : role === 'Director'
                      ? 'bg-amber-500/20 text-amber-600 dark:text-amber-300 border border-amber-400/40'
                      : 'bg-indigo-500/20 text-indigo-500 dark:text-indigo-300 border border-indigo-400/30'
                  )}>
                    {role === 'Student'
                      ? '🎓 Student Portal'
                      : role === 'Director'
                      ? '👑 Director Portal'
                      : '👨‍🏫 Faculty Portal'}
                  </span>
                </div>

                <div
                  className={cn(
                    'grid grid-cols-3 gap-1 p-1 rounded-full border backdrop-blur-2xl transition-all',
                    isDarkMode
                      ? 'bg-white/10 border-white/20 shadow-[inset_0_2px_4px_rgba(255,255,255,0.15)]'
                      : 'bg-white/60 border-white/80 shadow-[inset_0_2px_4px_rgba(255,255,255,0.9)]'
                  )}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setRole('Student');
                      setError(null);
                      if (activeScene === 'robot') setActiveScene('study');
                    }}
                    className={cn(
                      'py-2 px-2 sm:px-3 rounded-full text-[11px] sm:text-xs font-black flex items-center justify-center gap-1 transition-all cursor-pointer select-none',
                      role === 'Student'
                        ? 'bg-blue-600 text-white shadow-md scale-102 ring-2 ring-blue-400/50'
                        : isDarkMode
                        ? 'text-slate-300 hover:text-white hover:bg-white/10'
                        : 'text-slate-700 hover:text-slate-900 hover:bg-white/60'
                    )}
                  >
                    <GraduationCap className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.4] shrink-0" />
                    <span>Student</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setRole('Faculty');
                      setError(null);
                      if (activeScene === 'robot') setActiveScene('welcome');
                    }}
                    className={cn(
                      'py-2 px-2 sm:px-3 rounded-full text-[11px] sm:text-xs font-black flex items-center justify-center gap-1 transition-all cursor-pointer select-none',
                      role === 'Faculty'
                        ? 'bg-indigo-600 text-white shadow-md scale-102 ring-2 ring-indigo-400/50'
                        : isDarkMode
                        ? 'text-slate-300 hover:text-white hover:bg-white/10'
                        : 'text-slate-700 hover:text-slate-900 hover:bg-white/60'
                    )}
                  >
                    <UserCheck className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.4] shrink-0" />
                    <span>Faculty</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setRole('Director');
                      setError(null);
                      if (activeScene === 'robot') setActiveScene('studying');
                    }}
                    className={cn(
                      'py-2 px-2 sm:px-3 rounded-full text-[11px] sm:text-xs font-black flex items-center justify-center gap-1 transition-all cursor-pointer select-none',
                      role === 'Director'
                        ? 'bg-amber-600 text-white shadow-md scale-102 ring-2 ring-amber-400/50'
                        : isDarkMode
                        ? 'text-slate-300 hover:text-white hover:bg-white/10'
                        : 'text-slate-700 hover:text-slate-900 hover:bg-white/60'
                    )}
                  >
                    <Crown className="w-3.5 h-3.5 sm:w-4 sm:h-4 stroke-[2.4] shrink-0" />
                    <span>Director</span>
                  </button>
                </div>
                {isSignUp && (
                  <p
                    className={cn(
                      'text-[10px] sm:text-[11px] font-medium px-2 flex items-center gap-1.5',
                      isDarkMode ? 'text-amber-300/90' : 'text-amber-700'
                    )}
                  >
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      All new {role} account requests are sent to the Administrator for approval before portal access is enabled.
                    </span>
                  </p>
                )}
              </div>

              {/* If signing up: Full legal name */}
              {isSignUp && (
                <div className="depth-input-container relative flex items-center rounded-full! transition-all duration-300 h-10 sm:h-11 lg:h-12 xl:h-13">
                  <User className="w-4 h-4 lg:w-5 lg:h-5 ml-4 lg:ml-5 shrink-0 stroke-[2]" />
                  <input
                    type="text"
                    required
                    value={fullName}
                    onFocus={() => setFocusedField('name')}
                    onBlur={() => setFocusedField(null)}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Full Name"
                    style={{ backgroundColor: 'transparent', outline: 'none' }}
                    className="glass-input w-full bg-transparent px-3 py-2 lg:px-4 lg:py-3 text-xs sm:text-sm lg:text-base font-medium text-slate-900 dark:text-slate-50 focus:outline-hidden border-0"
                  />
                </div>
              )}

              {/* DEPTH FIELD: Email Address */}
              <div className="depth-input-container relative flex items-center rounded-full! transition-all duration-300 h-10 sm:h-11 lg:h-12 xl:h-13">
                <User className="w-4 h-4 lg:w-5 lg:h-5 ml-4 lg:ml-5 shrink-0 stroke-[2]" />
                <input
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onFocus={() => setFocusedField('email')}
                  onBlur={() => setFocusedField(null)}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Registered Email Address (e.g. name@university.edu)"
                  style={{ backgroundColor: 'transparent', outline: 'none' }}
                  className="glass-input w-full bg-transparent px-3 py-2 lg:px-4 lg:py-3 text-xs sm:text-sm lg:text-base font-medium text-slate-900 dark:text-slate-50 focus:outline-hidden border-0"
                />
              </div>

              {/* DEPTH FIELD: Password */}
              <div className="depth-input-container relative flex items-center rounded-full! transition-all duration-300 h-10 sm:h-11 lg:h-12 xl:h-13">
                <Lock className="w-4 h-4 lg:w-5 lg:h-5 ml-4 lg:ml-5 shrink-0 stroke-[2]" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onFocus={() => setFocusedField('password')}
                  onBlur={() => setFocusedField(null)}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password"
                  style={{ backgroundColor: 'transparent', outline: 'none' }}
                  className="glass-input w-full bg-transparent px-3 py-2 lg:px-4 lg:py-3 text-xs sm:text-sm lg:text-base font-medium text-slate-900 dark:text-slate-50 focus:outline-hidden border-0"
                />
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => setShowPassword(!showPassword)}
                  className="no-theme-btn mr-3.5 lg:mr-4.5 p-1 text-slate-500 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4 lg:w-5 lg:h-5 stroke-[2]" />
                  ) : (
                    <Eye className="w-4 h-4 lg:w-5 lg:h-5 stroke-[2]" />
                  )}
                </button>
              </div>

              {/* If signing up: Department selector (Especially for Faculty) */}
              {isSignUp && (
                <div className="depth-input-container relative flex items-center rounded-full! h-10 sm:h-11 lg:h-12 xl:h-13">
                  <Building className="w-3.5 h-3.5 lg:w-4 lg:h-4 ml-3.5 lg:ml-4 shrink-0 pointer-events-none" />
                  <select
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    className="glass-input w-full bg-transparent px-2.5 py-1.5 lg:px-3 lg:py-2 text-xs lg:text-sm font-medium text-slate-900 dark:text-slate-50 focus:outline-hidden cursor-pointer"
                  >
                    <option value="Computer Science & Engineering">Computer Science & Engineering</option>
                    <option value="Electrical & Electronics">Electrical & Electronics</option>
                    <option value="Mechanical Engineering">Mechanical Engineering</option>
                    <option value="Business Administration">Business Administration</option>
                    <option value="Data Science & Artificial Intelligence">Data Science & Artificial Intelligence</option>
                  </select>
                </div>
              )}

              {/* Remember Me & Forgot Password Row */}
              {!isSignUp && (
                <div className="flex items-center justify-between px-1 py-0.5 lg:py-1">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setRememberMe(!rememberMe)}
                      className={cn(
                        'w-4 h-4 lg:w-4.5 lg:h-4.5 rounded-sm lg:rounded-md flex items-center justify-center transition-all cursor-pointer',
                        rememberMe
                          ? 'bg-[#2563eb] text-white shadow-xs'
                          : isDarkMode
                          ? 'bg-white/10 border border-white/20'
                          : 'bg-white/70 border border-slate-300'
                      )}
                    >
                      {rememberMe && <Check className="w-3 h-3 lg:w-3.5 lg:h-3.5 stroke-[3]" />}
                    </button>
                    <span
                      onClick={() => setRememberMe(!rememberMe)}
                      className={cn(
                        'text-[11px] sm:text-xs lg:text-sm font-semibold cursor-pointer select-none',
                        isDarkMode ? 'text-slate-200' : 'text-[#334155]'
                      )}
                    >
                      Remember Me
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setIsResetModalOpen(true)}
                    className={cn(
                      'text-[11px] sm:text-xs lg:text-sm font-bold hover:underline cursor-pointer transition-colors',
                      isDarkMode ? 'text-cyan-400 hover:text-cyan-300' : 'text-[#2563eb] hover:text-[#1d4ed8]'
                    )}
                  >
                    Forgot / Generate Password?
                  </button>
                </div>
              )}

              {/* Vibrant Blue 3D Pill Button with Arrow (Enlarged on laptop/desktop) */}
              <button
                type="submit"
                disabled={isLoading}
                className="w-full h-10 sm:h-11 lg:h-12 xl:h-13.5 rounded-full text-white font-bold text-xs sm:text-sm lg:text-base transition-all duration-300 relative overflow-hidden flex items-center justify-between px-3.5 sm:px-4 lg:px-5 group cursor-pointer disabled:opacity-50 bg-gradient-to-r from-[#2c77f4] via-[#1d65ef] to-[#0f54e4] shadow-[0_8px_20px_rgba(29,101,239,0.38),inset_0_1px_2px_rgba(255,255,255,0.45)] hover:shadow-[0_12px_26px_rgba(29,101,239,0.48)] active:scale-[0.985] mt-1 lg:mt-2"
              >
                <div className="w-7 sm:w-8 lg:w-9 xl:w-10 shrink-0" />
                <span className="text-center font-bold tracking-wide">
                  {isLoading ? (isSignUp ? 'Creating...' : 'Signing In...') : (isSignUp ? 'Sign Up' : 'Login')}
                </span>
                <div className="w-7 h-7 sm:w-7.5 sm:h-7.5 lg:w-9 lg:h-9 xl:w-10 xl:h-10 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center text-white shrink-0 shadow-xs transition-transform group-hover:translate-x-0.5">
                  {isLoading ? (
                    <div className="w-3.5 h-3.5 lg:w-4 lg:h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <ArrowRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 lg:w-5 lg:h-5 stroke-[2.4]" />
                  )}
                </div>
              </button>
            </form>

            {/* Divider: OR CONTINUE WITH */}
            <div className="relative my-3 sm:my-3.5 lg:my-4 flex items-center justify-center">
              <div className={cn('w-full border-t', isDarkMode ? 'border-white/15' : 'border-[#d0dced]')} />
              <span
                className={cn(
                  'absolute px-2.5 lg:px-3 backdrop-blur-md text-[9px] sm:text-[10px] lg:text-[11px] font-bold tracking-widest uppercase rounded-full',
                  isDarkMode ? 'bg-black/60 text-slate-400' : 'bg-white/60 text-[#8a9bb2]'
                )}
              >
                Or Continue With
              </span>
            </div>

            {/* Social Logins: 3 White Glassmorphic Squircles */}
            <div className="flex items-center justify-center gap-3.5 sm:gap-4">
              {/* Google */}
              <button
                type="button"
                onClick={handleGoogleSignIn}
                title="Sign in with Google"
                disabled={isLoading}
                className={cn(
                  'w-11 h-11 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl backdrop-blur-2xl border hover:scale-105 active:scale-95 flex items-center justify-center cursor-pointer transition-all',
                  isDarkMode
                    ? 'bg-white/10 border-white/20 shadow-[0_6px_16px_rgba(0,0,0,0.4),inset_0_2px_3px_rgba(255,255,255,0.2)] hover:bg-white/15'
                    : 'bg-white/65 border-white/80 shadow-[0_6px_16px_rgba(148,163,184,0.18),inset_0_2px_3px_rgba(255,255,255,0.95)] hover:bg-white/80'
                )}
              >
                <svg className="w-5 h-5 lg:w-6 lg:h-6 xl:w-6.5 xl:h-6.5 shrink-0" viewBox="0 0 24 24">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                  />
                </svg>
              </button>

              {/* Discord */}
              <button
                type="button"
                onClick={() => handleSocialNotice('Discord')}
                title="Sign in with Discord"
                disabled={isLoading}
                className={cn(
                  'w-11 h-11 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl backdrop-blur-2xl border hover:scale-105 active:scale-95 flex items-center justify-center cursor-pointer transition-all',
                  isDarkMode
                    ? 'bg-white/10 border-white/20 shadow-[0_6px_16px_rgba(0,0,0,0.4),inset_0_2px_3px_rgba(255,255,255,0.2)] hover:bg-white/15'
                    : 'bg-white/65 border-white/80 shadow-[0_6px_16px_rgba(148,163,184,0.18),inset_0_2px_3px_rgba(255,255,255,0.95)] hover:bg-white/80'
                )}
              >
                <svg className="w-5 h-5 sm:w-5.5 sm:h-5.5 shrink-0" viewBox="0 0 24 24" fill="#5865F2">
                  <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.929 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.894.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
                </svg>
              </button>

              {/* Facebook */}
              <button
                type="button"
                onClick={() => handleSocialNotice('Facebook')}
                title="Sign in with Facebook"
                disabled={isLoading}
                className={cn(
                  'w-11 h-11 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl backdrop-blur-2xl border hover:scale-105 active:scale-95 flex items-center justify-center cursor-pointer transition-all',
                  isDarkMode
                    ? 'bg-white/10 border-white/20 shadow-[0_6px_16px_rgba(0,0,0,0.4),inset_0_2px_3px_rgba(255,255,255,0.2)] hover:bg-white/15'
                    : 'bg-white/65 border-white/80 shadow-[0_6px_16px_rgba(148,163,184,0.18),inset_0_2px_3px_rgba(255,255,255,0.95)] hover:bg-white/80'
                )}
              >
                <svg className="w-5 h-5 sm:w-5.5 sm:h-5.5 shrink-0" viewBox="0 0 24 24" fill="#1877F2">
                  <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
                </svg>
              </button>
            </div>

            {/* Bottom Toggle between Sign In and Sign Up */}
            <div className="mt-3 sm:mt-3.5 lg:mt-4 text-center">
              <span className={cn('text-[11px] sm:text-xs lg:text-sm', isDarkMode ? 'text-slate-400' : 'text-[#7c8ba0]')}>
                {isSignUp ? 'Already have an account? ' : "Don't have an account? "}
              </span>
              <button
                type="button"
                onClick={() => {
                  setIsSignUp(!isSignUp);
                  setError(null);
                }}
                className={cn(
                  'text-[11px] sm:text-xs lg:text-sm font-bold hover:underline cursor-pointer transition-colors',
                  isDarkMode ? 'text-cyan-400 hover:text-cyan-300' : 'text-[#2563eb] hover:text-[#1d4ed8]'
                )}
              >
                {isSignUp ? 'Sign In' : 'Sign Up'}
              </button>
            </div>
          </div>
        </motion.div>
      </div>
      </div>

      {/* Password Reset Modal (Reset via Email or Direct Reset) */}
      <FormalPasswordResetModal
        isOpen={isResetModalOpen}
        onClose={() => setIsResetModalOpen(false)}
        defaultEmail={email}
        onPasswordUpdated={(savedEmail) => {
          setEmail(savedEmail);
          setPassword('');
          setError(null);
          setSocialNotice('New password saved. Sign in below with your new password.');
          setIsResetModalOpen(false);
        }}
      />
    </div>
  );
};

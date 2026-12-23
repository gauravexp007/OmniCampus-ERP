import {
  createUserWithEmailAndPassword,
  signOut,
  updateProfile,
} from 'firebase/auth';
import { getStudentProvisionerAuth } from '../lib/firebase';

const UPPER_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const LOWER_CHARS = 'abcdefghijkmnopqrstuvwxyz';
const DIGIT_CHARS = '23456789';
const SYMBOL_CHARS = '@#$%&*!';
const ALL_CHARS = UPPER_CHARS + LOWER_CHARS + DIGIT_CHARS + SYMBOL_CHARS;

function secureRandomIndex(max: number): number {
  const array = new Uint32Array(1);
  crypto.getRandomValues(array);
  return array[0] % max;
}

/**
 * Generates a cryptographically strong, unique 12-character temporary login password
 * for each newly registered student. Never persisted in plaintext to the database.
 */
export function generateUniqueRegistrationPassword(): string {
  const required = [
    UPPER_CHARS[secureRandomIndex(UPPER_CHARS.length)],
    UPPER_CHARS[secureRandomIndex(UPPER_CHARS.length)],
    LOWER_CHARS[secureRandomIndex(LOWER_CHARS.length)],
    LOWER_CHARS[secureRandomIndex(LOWER_CHARS.length)],
    LOWER_CHARS[secureRandomIndex(LOWER_CHARS.length)],
    DIGIT_CHARS[secureRandomIndex(DIGIT_CHARS.length)],
    DIGIT_CHARS[secureRandomIndex(DIGIT_CHARS.length)],
    DIGIT_CHARS[secureRandomIndex(DIGIT_CHARS.length)],
    SYMBOL_CHARS[secureRandomIndex(SYMBOL_CHARS.length)],
  ];

  while (required.length < 12) {
    required.push(ALL_CHARS[secureRandomIndex(ALL_CHARS.length)]);
  }

  // Fisher-Yates shuffle using crypto.getRandomValues
  for (let i = required.length - 1; i > 0; i--) {
    const j = secureRandomIndex(i + 1);
    const tmp = required[i];
    required[i] = required[j];
    required[j] = tmp;
  }

  return required.join('');
}

export function generateStudentEnrollmentNo(seedSuffix?: string): string {
  const year = new Date().getFullYear();
  if (seedSuffix) {
    const clean = seedSuffix.replace(/[^a-zA-Z0-9]/g, '').slice(-4).toUpperCase();
    if (clean.length === 4) {
      return `OMNI-${year}-${clean}`;
    }
  }
  const rand = new Uint32Array(1);
  crypto.getRandomValues(rand);
  const num = 1000 + (rand[0] % 9000);
  return `OMNI-${year}-${num}`;
}

export function deriveDepartmentFromCourse(coursePreferred: string): string {
  const lower = (coursePreferred || '').toLowerCase();
  if (lower.includes('computer') || lower.includes('ai') || lower.includes('data') || lower.includes('cs-')) {
    return 'Computer Science & AI';
  }
  if (lower.includes('electron') || lower.includes('robot') || lower.includes('ec-')) {
    return 'Electronics & Robotics';
  }
  if (lower.includes('mechan') || lower.includes('aero') || lower.includes('me-')) {
    return 'Mechanical & Aerospace';
  }
  if (lower.includes('biomed') || lower.includes('bm-')) {
    return 'Biomedical Engineering';
  }
  if (lower.includes('mba') || lower.includes('manage') || lower.includes('mg-')) {
    return 'School of Management';
  }
  return 'Computer Science & Engineering';
}

export interface ProvisionStudentAccountResult {
  uid: string | null;
  alreadyExisted: boolean;
  tempPassword: string;
  enrollmentNo: string;
  department: string;
}

// Serialize secondary auth provisioning so rapid batch onboarding never races on shared auth state
let provisionChain: Promise<void> = Promise.resolve();

/**
 * Creates a Firebase Authentication email/password login for a newly registered student
 * using an isolated in-memory secondary Firebase app instance so the logged-in Admin session is never interrupted.
 */
export async function provisionStudentAccountFromRegistration(params: {
  email: string;
  candidateName: string;
  coursePreferred: string;
  existingEnrollmentNo?: string;
  responseId?: string;
}): Promise<ProvisionStudentAccountResult> {
  const runProvision = async (): Promise<ProvisionStudentAccountResult> => {
    const cleanEmail = params.email.trim().toLowerCase();
    const tempPassword = generateUniqueRegistrationPassword();
    const enrollmentNo =
      params.existingEnrollmentNo || generateStudentEnrollmentNo(params.responseId);
    const department = deriveDepartmentFromCourse(params.coursePreferred);

    const provisionerAuth = getStudentProvisionerAuth();

    try {
      // Clear any lingering secondary session before creating the next student login
      if (provisionerAuth.currentUser) {
        await signOut(provisionerAuth).catch(() => {});
      }

      const userCred = await createUserWithEmailAndPassword(
        provisionerAuth,
        cleanEmail,
        tempPassword
      );
      try {
        await updateProfile(userCred.user, {
          displayName: params.candidateName.trim(),
        });
      } catch {
        // Non-fatal profile display name notice
      }

      const createdUid = userCred.user.uid;

      return {
        uid: createdUid,
        alreadyExisted: false,
        tempPassword,
        enrollmentNo,
        department,
      };
    } catch (err: any) {
      if (err?.code === 'auth/email-already-in-use') {
        return {
          uid: null,
          alreadyExisted: true,
          tempPassword,
          enrollmentNo,
          department,
        };
      }

      if (err?.code === 'auth/invalid-email') {
        throw new Error('The student email address is invalid.');
      }
      if (err?.code === 'auth/too-many-requests') {
        throw new Error('Too many authentication requests in a short time. Please wait a moment and retry.');
      }
      if (err?.code === 'auth/network-request-failed') {
        throw new Error('Network error while creating the student login account. Please retry.');
      }

      throw new Error(
        err?.message || 'Unable to create student login account for this email address.'
      );
    } finally {
      await signOut(provisionerAuth).catch(() => {});
    }
  };

  const resultPromise = provisionChain.then(runProvision, runProvision);
  provisionChain = resultPromise.then(
    () => undefined,
    () => undefined
  );
  return resultPromise;
}

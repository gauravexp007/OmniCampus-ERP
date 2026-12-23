import {
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  updatePassword,
  signOut,
  confirmPasswordReset,
  verifyPasswordResetCode,
} from 'firebase/auth';
import { doc, setDoc } from 'firebase/firestore';
import { auth, db, getStudentProvisionerAuth } from '../lib/firebase';
import {
  formatPasswordResetAuthError,
  isValidEmailAddress,
  validateDirectPasswordResetInput,
} from '../utils/passwordResetHelpers';

export { formatPasswordResetAuthError };

export interface FormalMailDispatch {
  id: string;
  recipientEmail: string;
  dispatchedAt: string;
  status: 'Sent';
}

/**
 * Dispatches a genuine Firebase Authentication password reset email to the recipient.
 * Uses Firebase Auth's default verified handler so reset links work reliably across
 * all preview and production domains and genuinely save the new password in Firebase Auth.
 */
export async function dispatchFormalPasswordResetEmail(
  recipientEmail: string
): Promise<FormalMailDispatch> {
  const cleanEmail = recipientEmail.trim().toLowerCase();
  if (!isValidEmailAddress(cleanEmail)) {
    throw new Error('Please enter a valid email address.');
  }

  try {
    await sendPasswordResetEmail(auth, cleanEmail);
  } catch (err) {
    throw new Error(
      formatPasswordResetAuthError(
        err,
        'Could not send the password reset email. Please verify the email address and try again.'
      )
    );
  }

  return {
    id: `reset-${Date.now()}`,
    recipientEmail: cleanEmail,
    dispatchedAt: new Date().toISOString(),
    status: 'Sent',
  };
}

/**
 * Performs a real direct password update in Firebase Authentication using an isolated
 * in-memory secondary Auth instance so the Login screen never flashes or unmounts.
 * Verifies the user's current/temporary password, saves the new password permanently
 * in Firebase Auth, and clears any first-login flag in Firestore.
 */
export async function performDirectPasswordReset(params: {
  email: string;
  currentPassword: string;
  newPassword: string;
}): Promise<{ email: string; uid: string }> {
  const cleanEmail = params.email.trim().toLowerCase();
  const validationError = validateDirectPasswordResetInput({
    email: cleanEmail,
    currentPassword: params.currentPassword,
    newPassword: params.newPassword,
  });
  if (validationError) {
    throw new Error(validationError);
  }

  const secondaryAuth = getStudentProvisionerAuth();

  try {
    if (secondaryAuth.currentUser) {
      await signOut(secondaryAuth).catch(() => {});
    }

    const userCred = await signInWithEmailAndPassword(
      secondaryAuth,
      cleanEmail,
      params.currentPassword
    );
    await updatePassword(userCred.user, params.newPassword);

    const uid = userCred.user.uid;
    const nowIso = new Date().toISOString();

    // Best-effort Firestore metadata update (Firebase Auth password is already permanently saved)
    try {
      await setDoc(
        doc(db, 'users', uid),
        {
          mustChangePassword: false,
          passwordChangedAt: nowIso,
          updatedAt: nowIso,
        },
        { merge: true }
      );
    } catch {
      // Non-fatal when primary auth is signed out
    }

    return { email: cleanEmail, uid };
  } catch (err) {
    throw new Error(
      formatPasswordResetAuthError(
        err,
        'Could not update your password. Check your current password or use "Reset via Email".'
      )
    );
  } finally {
    await signOut(secondaryAuth).catch(() => {});
  }
}

/**
 * Completes a password reset using Firebase Auth's real one-time action code (oobCode)
 * received via email link.
 */
export async function confirmEmailLinkPasswordReset(
  oobCode: string,
  newPassword: string
): Promise<{ email: string }> {
  const code = (oobCode || '').trim();
  if (!code) {
    throw new Error('Missing password reset verification code.');
  }
  if (newPassword.length < 6) {
    throw new Error('New password must be at least 6 characters.');
  }

  try {
    const verifiedEmail = await verifyPasswordResetCode(auth, code);
    await confirmPasswordReset(auth, code, newPassword);
    return { email: verifiedEmail };
  } catch (err) {
    throw new Error(
      formatPasswordResetAuthError(
        err,
        'Could not complete password reset. Please request a fresh reset link.'
      )
    );
  }
}

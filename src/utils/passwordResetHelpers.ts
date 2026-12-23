export function isValidEmailAddress(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function validateDirectPasswordResetInput(params: {
  email: string;
  currentPassword: string;
  newPassword: string;
  confirmPassword?: string;
}): string | null {
  if (!isValidEmailAddress(params.email)) {
    return 'Please enter a valid email address.';
  }
  if (!params.currentPassword) {
    return 'Please enter your current or emailed password.';
  }
  if (params.newPassword.length < 6) {
    return 'New password must be at least 6 characters.';
  }
  if (params.confirmPassword !== undefined && params.newPassword !== params.confirmPassword) {
    return 'New passwords do not match.';
  }
  if (params.newPassword === params.currentPassword) {
    return 'Please choose a new password different from your current password.';
  }
  return null;
}

export function formatPasswordResetAuthError(err: unknown, fallback: string): string {
  const code = (err as { code?: string })?.code || '';
  switch (code) {
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/user-not-found':
      return 'No account was found for this email address.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
      return 'Current password is incorrect. Use "Reset via Email" if you forgot it.';
    case 'auth/weak-password':
      return 'New password must be at least 6 characters long.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a minute and try again.';
    case 'auth/expired-action-code':
      return 'This reset link has expired. Please request a new reset link by email.';
    case 'auth/invalid-action-code':
      return 'This reset link is invalid or already used. Please request a new one.';
    case 'auth/requires-recent-login':
      return 'Please sign out and sign in again, or use "Direct Reset" with your current password.';
    case 'auth/network-request-failed':
      return 'Network error. Please check your connection and try again.';
    default:
      if (err instanceof Error && err.message) {
        return err.message;
      }
      return fallback;
  }
}

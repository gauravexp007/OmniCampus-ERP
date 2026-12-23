export type AuthErrorContext = 'signin' | 'signup' | 'google' | 'workspace';

/**
 * Safely reads from Web Storage (localStorage / sessionStorage) without throwing
 * SecurityError or QuotaExceededError in Safari Private Mode, Firefox ETP,
 * Brave Shields, Edge Strict Tracking Prevention, or sandboxed iframes.
 */
export function safeStorageGet(
  key: string,
  kind: 'local' | 'session' = 'local'
): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const store = kind === 'session' ? window.sessionStorage : window.localStorage;
    return store.getItem(key);
  } catch {
    return null;
  }
}

export function safeStorageSet(
  key: string,
  value: string,
  kind: 'local' | 'session' = 'local'
): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const store = kind === 'session' ? window.sessionStorage : window.localStorage;
    store.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function safeStorageRemove(
  key: string,
  kind: 'local' | 'session' = 'local'
): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const store = kind === 'session' ? window.sessionStorage : window.localStorage;
    store.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

/**
 * Reliably extracts a Firebase Auth error code (e.g. "auth/popup-blocked")
 * whether exposed on `err.code` or embedded inside `err.message`.
 */
export function getFirebaseAuthErrorCode(err: unknown): string {
  if (typeof err === 'object' && err !== null && 'code' in err) {
    const rawCode = String((err as { code?: unknown }).code || '').trim();
    if (rawCode) return rawCode;
  }
  const msg = err instanceof Error ? err.message : String(err || '');
  const match = msg.match(/\b(auth\/[a-z0-9-]+)\b/i);
  return match ? match[1].toLowerCase() : '';
}

export function isDismissedPopupError(err: unknown): boolean {
  const code = getFirebaseAuthErrorCode(err);
  return code === 'auth/popup-closed-by-user';
}

export function isTransientFirestoreAuthSyncError(err: unknown): boolean {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '').toLowerCase()
      : '';
  const msg = (err instanceof Error ? err.message : String(err || '')).toLowerCase();
  return (
    code === 'permission-denied' ||
    code === 'unauthenticated' ||
    code === 'unavailable' ||
    msg.includes('permission-denied') ||
    msg.includes('insufficient permissions') ||
    msg.includes('unauthenticated')
  );
}

/**
 * Formats Firebase Auth and cross-browser OAuth popup/storage errors into clear,
 * actionable user messages that work across Chrome, Safari, Firefox, Edge, Brave, and mobile browsers.
 */
export function formatCrossBrowserAuthError(
  err: unknown,
  context: AuthErrorContext = 'signin'
): string {
  const code = getFirebaseAuthErrorCode(err);
  const rawMessage = err instanceof Error ? err.message : '';

  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password. Double-check your credentials, sign in with Google if you registered using Google, or use Forgot Password.';

    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Switch to Sign In to log in.';

    case 'auth/weak-password':
      return 'Password should be at least 6 characters.';

    case 'auth/invalid-email':
      return 'Please provide a valid email address.';

    case 'auth/too-many-requests':
      return 'Too many failed sign-in attempts. Please wait a moment or click Forgot Password.';

    case 'auth/user-disabled':
      return 'This account has been disabled. Please contact your campus administrator.';

    case 'auth/popup-blocked':
      return context === 'workspace'
        ? 'Google sign-in popup was blocked by your browser (common in Safari, Firefox, Brave, or Edge). Please allow popups for this site and click again.'
        : 'Google sign-in popup was blocked by your browser (common in Safari, Firefox, Brave, or Edge). Allow popups for this site and try again, or sign in with your Email & Password above.';

    case 'auth/popup-closed-by-user':
      return 'Google sign-in window was closed before completing authorization. Please try again.';

    case 'auth/cancelled-popup-request':
      return 'Another Google sign-in window was already open. Please close extra popups and click Sign in with Google once.';

    case 'auth/operation-not-supported-in-this-environment':
      return context === 'workspace'
        ? 'Your browser environment restricted the Google sign-in popup. Try opening the app directly in a standard browser tab with cookies/popups enabled.'
        : 'Google popup sign-in is restricted in this browser or private window. Sign in using Email & Password above, or open the app in a standard browser tab with popups enabled.';

    case 'auth/web-storage-unsupported':
      return 'Browser storage is blocked by strict privacy settings or Private Browsing. Enable site storage/cookies for this site, or try Email & Password sign-in.';

    case 'auth/unauthorized-domain': {
      const currentHost =
        typeof window !== 'undefined' && window.location?.hostname
          ? window.location.hostname
          : '';
      const hostHint = currentHost ? ` (${currentHost})` : '';
      return context === 'workspace'
        ? `This app domain${hostHint} is not authorized for Google OAuth sign-in. Add this host under Firebase Authentication > Settings > Authorized Domains and try again.`
        : `Google Sign-In is not yet authorized for this host domain${hostHint}. You can sign in immediately with Email & Password above, or add this domain under Firebase Authentication Authorized Domains.`;
    }

    case 'auth/account-exists-with-different-credential':
      return 'An account already exists with this email using a different sign-in method. Please sign in with Email & Password instead.';

    case 'auth/network-request-failed':
      return 'Network error while connecting to authentication servers. Check your internet connection (or disable strict ad/tracker blockers for googleapis.com) and try again.';

    case 'auth/internal-error':
      return context === 'workspace'
        ? 'Your browser blocked or interrupted the Google sign-in popup (often caused by Safari/Firefox/Brave tracking protection). Allow popups and disable strict shields for this site, then retry.'
        : 'Browser privacy or popup protection interrupted Google Sign-In. Allow popups for this site and retry, or use Email & Password sign-in above.';

    case 'auth/operation-not-allowed':
      return 'This sign-in method is currently disabled in Firebase Authentication settings. Please contact your administrator.';

    default:
      if (rawMessage && !rawMessage.startsWith('Firebase: Error (auth/')) {
        return rawMessage;
      }
      if (context === 'workspace') {
        return 'Unable to authenticate with Google. Please allow popups for this site and try again.';
      }
      if (context === 'google') {
        return 'Google Sign-In could not be completed in this browser. Allow popups for this site or sign in using Email & Password above.';
      }
      return 'Authentication failed. Please verify your credentials and try again.';
  }
}

export type WorkspaceAuthKind = 'applet' | 'erp';

/**
 * Checks whether a runtime hostname is permitted by a Firebase project's authorizedDomains list.
 * Supports exact matches and valid subdomain matches (e.g. "app.example.com" matches "example.com").
 */
export function isHostnameAuthorized(
  hostname: string,
  authorizedDomains?: readonly string[] | null
): boolean {
  const cleanHost = (hostname || '').trim().toLowerCase().replace(/:\d+$/, '');
  if (!cleanHost || !Array.isArray(authorizedDomains) || authorizedDomains.length === 0) {
    return false;
  }
  return authorizedDomains.some((rawDomain) => {
    const domain = String(rawDomain || '').trim().toLowerCase().replace(/:\d+$/, '');
    if (!domain) return false;
    return cleanHost === domain || cleanHost.endsWith(`.${domain}`);
  });
}

/**
 * Picks which isolated Firebase Auth project should handle Google Workspace (Forms/Gmail) OAuth
 * on the current host so custom/deployed domains (e.g. Vercel, Netlify, localhost) authorized in
 * the primary ERP Firebase project work on the first click without hitting auth/unauthorized-domain
 * on the separate AI Studio applet project.
 */
export function selectPreferredWorkspaceAuthKind(
  hostname: string,
  appletAuthorizedDomains?: readonly string[] | null,
  erpAuthorizedDomains?: readonly string[] | null
): WorkspaceAuthKind {
  const cleanHost = (hostname || '').trim().toLowerCase().replace(/:\d+$/, '');

  const hasAppletList = Array.isArray(appletAuthorizedDomains) && appletAuthorizedDomains.length > 0;
  const hasErpList = Array.isArray(erpAuthorizedDomains) && erpAuthorizedDomains.length > 0;

  const appletAllows = hasAppletList && isHostnameAuthorized(cleanHost, appletAuthorizedDomains);
  const erpAllows = hasErpList && isHostnameAuthorized(cleanHost, erpAuthorizedDomains);

  if (appletAllows && !erpAllows) return 'applet';
  if (erpAllows && !appletAllows) return 'erp';
  if (appletAllows && erpAllows) {
    return /^ais-(dev|pre|mob)-/i.test(cleanHost) ? 'applet' : 'erp';
  }

  // Synchronous heuristic before background config check completes:
  // AI Studio Cloud Run preview hosts use the provisioned applet OAuth project;
  // deployed domains (Vercel/Netlify/Firebase/custom) & localhost use the primary ERP project.
  return /^ais-(dev|pre|mob)-/i.test(cleanHost) ? 'applet' : 'erp';
}

export type PortalLoginRole = 'Student' | 'Faculty' | 'Director';

export interface RoleMatchResult {
  allowed: boolean;
  expectedRole?: PortalLoginRole;
  message?: string;
}

export function normalizePortalRole(rawRole: unknown): PortalLoginRole {
  if (rawRole === 'Director') return 'Director';
  if (rawRole === 'Faculty') return 'Faculty';
  return 'Student';
}

/**
 * Validates that the login portal category selected by the user strictly matches their
 * saved account category:
 * - Student accounts can only sign in under Student
 * - Faculty accounts can only sign in under Faculty
 * - Director accounts (and designated Admin accounts using the 3-tab portal) can only sign in under Director
 */
export function validateLoginPortalRole(params: {
  selectedRole: string;
  accountRole: unknown;
  accountCategory?: unknown;
  requestedRole?: unknown;
  approvalStatus?: unknown;
  isDesignatedAdmin: boolean;
}): RoleMatchResult {
  const selected = normalizePortalRole(params.selectedRole);

  // Designated Admin accounts use the Director category in the 3-role login selector
  if (params.isDesignatedAdmin) {
    if (selected === 'Director') {
      return { allowed: true, expectedRole: 'Director' };
    }
    return {
      allowed: false,
      expectedRole: 'Director',
      message: `Invalid user: This account is registered under the Director category. Please select the Director category instead of ${selected} to sign in.`,
    };
  }

  const status = typeof params.approvalStatus === 'string' ? params.approvalStatus : '';
  const isPendingOrRejected = status === 'pending' || status === 'rejected';
  const savedCategory =
    params.accountCategory === 'Director' ||
    params.accountCategory === 'Faculty' ||
    params.accountCategory === 'Student'
      ? params.accountCategory
      : params.accountRole;

  const expected: PortalLoginRole =
    isPendingOrRejected &&
    (params.requestedRole === 'Director' ||
      params.requestedRole === 'Faculty' ||
      params.requestedRole === 'Student')
      ? params.requestedRole
      : normalizePortalRole(savedCategory);

  if (selected === expected) {
    return { allowed: true, expectedRole: expected };
  }

  const statusNote = isPendingOrRejected
    ? `has a ${status} ${expected} category request`
    : `is registered under the ${expected} category`;

  return {
    allowed: false,
    expectedRole: expected,
    message: `Invalid user: This account ${statusNote}. Please select the ${expected} category instead of ${selected} to sign in.`,
  };
}

// In-memory verification gate so ERPContext defers entering the dashboard while AuthScreen
// verifies the selected login role against the account's Firestore role (zero token storage).
let loginRoleCheckInFlight = false;
let pendingAuthMismatchError: string | null = null;
const authGateListeners = new Set<() => void>();

export function setLoginRoleCheckInFlight(inFlight: boolean): void {
  loginRoleCheckInFlight = inFlight;
}

export function isLoginRoleCheckInFlight(): boolean {
  return loginRoleCheckInFlight;
}

export function subscribeLoginRoleCheckSettled(listener: () => void): () => void {
  authGateListeners.add(listener);
  return () => {
    authGateListeners.delete(listener);
  };
}

export function notifyLoginRoleCheckSettled(): void {
  authGateListeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // Ignore subscriber error
    }
  });
}

export function setPendingAuthMismatchError(message: string | null): void {
  pendingAuthMismatchError = message;
}

export function consumePendingAuthMismatchError(): string | null {
  const msg = pendingAuthMismatchError;
  pendingAuthMismatchError = null;
  return msg;
}

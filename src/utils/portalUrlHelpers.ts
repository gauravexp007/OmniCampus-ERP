import { resolvePublicQROrigin } from './qrAttendanceHelpers';
import type { RequestableUserRole } from '../types';

export type PortalLoginAction = 'login' | 'resetPassword';

export interface PortalLoginUrlOptions {
  email?: string;
  role?: RequestableUserRole;
  action?: PortalLoginAction;
  overrideOrigin?: string;
  pathname?: string;
}

export interface ExtractedPortalLoginParams {
  email: string;
  role?: RequestableUserRole;
  openReset: boolean;
}

/**
 * Builds an ERP portal URL that ALWAYS routes the recipient to the fresh Sign-In
 * (Login) screen (signing out any previously active browser session) with their
 * email pre-filled, and optionally opens the Generate / Reset Password window.
 */
export function buildPortalLoginUrl(options: PortalLoginUrlOptions = {}): string {
  const configuredPublicUrl =
    typeof import.meta !== 'undefined' &&
    (import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_PUBLIC_APP_URL;

  const runtimeOrigin =
    options.overrideOrigin !== undefined
      ? options.overrideOrigin
      : typeof window !== 'undefined'
      ? window.location.origin
      : 'https://omnicampus.edu';

  const publicOrigin = resolvePublicQROrigin(runtimeOrigin, configuredPublicUrl) || 'https://omnicampus.edu';

  const rawPathname =
    options.pathname !== undefined
      ? options.pathname
      : typeof window !== 'undefined'
      ? window.location.pathname
      : '/';
  const normalizedPath = rawPathname && rawPathname.startsWith('/') ? rawPathname : '/';

  const params = new URLSearchParams();
  params.set('mode', 'portalLogin');

  const cleanEmail = (options.email || '').trim().toLowerCase();
  if (cleanEmail) {
    params.set('email', cleanEmail);
  }

  if (options.role === 'Student' || options.role === 'Faculty' || options.role === 'Director') {
    params.set('role', options.role);
  }

  if (options.action === 'resetPassword') {
    params.set('action', 'resetPassword');
  }

  return `${publicOrigin}${normalizedPath}?${params.toString()}`;
}

/**
 * Extracts forced-login query params when a user opens an approval email link.
 * Recognizes both `mode=portalLogin` and `mode=studentLogin`.
 */
export function extractPortalLoginParamsFromLocation(
  search: string
): ExtractedPortalLoginParams | null {
  const params = new URLSearchParams(search || '');
  const mode = (params.get('mode') || '').trim();
  if (mode !== 'portalLogin' && mode !== 'studentLogin') {
    return null;
  }

  const email = (params.get('email') || '').trim().toLowerCase();
  const roleParam = (params.get('role') || '').trim();
  const role: RequestableUserRole | undefined =
    roleParam === 'Director' || roleParam === 'Faculty' || roleParam === 'Student'
      ? roleParam
      : mode === 'studentLogin'
      ? 'Student'
      : undefined;
  const openReset = (params.get('action') || '').trim() === 'resetPassword';

  return {
    email,
    role,
    openReset,
  };
}

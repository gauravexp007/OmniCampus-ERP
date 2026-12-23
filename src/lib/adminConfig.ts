export const ADMIN_EMAIL = 'fab.gaurav007@gmail.com';
export const SECONDARY_ADMIN_EMAIL = 'uk143918@gmail.com';

export const ADMIN_EMAILS = [
  ADMIN_EMAIL,
  SECONDARY_ADMIN_EMAIL,
] as const;

export function isDesignatedAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return ADMIN_EMAILS.some((adminEmail) => adminEmail.toLowerCase() === normalized);
}

export function getAdminDisplayName(email?: string | null): string {
  const normalized = (email || '').trim().toLowerCase();
  if (normalized === SECONDARY_ADMIN_EMAIL.toLowerCase()) {
    return 'Umesh (Administrator)';
  }
  if (normalized === ADMIN_EMAIL.toLowerCase()) {
    return 'Gaurav (Administrator)';
  }
  return 'Administrator';
}

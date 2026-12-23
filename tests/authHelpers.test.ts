import test from 'node:test';
import assert from 'node:assert/strict';
import {
  safeStorageGet,
  safeStorageSet,
  safeStorageRemove,
  getFirebaseAuthErrorCode,
  isDismissedPopupError,
  isTransientFirestoreAuthSyncError,
  formatCrossBrowserAuthError,
  isHostnameAuthorized,
  selectPreferredWorkspaceAuthKind,
} from '../src/utils/authHelpers';

test('safeStorage helpers do not throw when window/storage is unavailable', () => {
  assert.equal(safeStorageGet('omnicampus_remember_email'), null);
  assert.equal(safeStorageSet('omnicampus_remember_email', 'test@university.edu'), false);
  assert.equal(safeStorageRemove('omnicampus_remember_email'), false);
});

test('getFirebaseAuthErrorCode extracts codes from Firebase error objects and messages', () => {
  assert.equal(getFirebaseAuthErrorCode({ code: 'auth/popup-blocked' }), 'auth/popup-blocked');
  assert.equal(
    getFirebaseAuthErrorCode(new Error('Firebase: Error (auth/unauthorized-domain).')),
    'auth/unauthorized-domain'
  );
  assert.equal(getFirebaseAuthErrorCode(new Error('Generic failure')), '');
});

test('isDismissedPopupError identifies user-dismissed popup without hiding real errors', () => {
  assert.equal(isDismissedPopupError({ code: 'auth/popup-closed-by-user' }), true);
  assert.equal(isDismissedPopupError({ code: 'auth/popup-blocked' }), false);
  assert.equal(isDismissedPopupError({ code: 'auth/internal-error' }), false);
});

test('isTransientFirestoreAuthSyncError catches post-login Firestore permission/unauthenticated handoff races', () => {
  assert.equal(isTransientFirestoreAuthSyncError({ code: 'permission-denied' }), true);
  assert.equal(
    isTransientFirestoreAuthSyncError(new Error('Missing or insufficient permissions.')),
    true
  );
  assert.equal(isTransientFirestoreAuthSyncError({ code: 'auth/wrong-password' }), false);
});

test('formatCrossBrowserAuthError maps Safari/Firefox/Brave/Edge auth errors cleanly', () => {
  const popupBlocked = formatCrossBrowserAuthError({ code: 'auth/popup-blocked' }, 'google');
  assert.match(popupBlocked, /popup was blocked/i);
  assert.match(popupBlocked, /Safari|Firefox|Brave|Edge/i);

  const storageBlocked = formatCrossBrowserAuthError(
    { code: 'auth/web-storage-unsupported' },
    'signin'
  );
  assert.match(storageBlocked, /storage is blocked/i);

  const unauthorizedDomain = formatCrossBrowserAuthError(
    { code: 'auth/unauthorized-domain' },
    'google'
  );
  assert.match(unauthorizedDomain, /Authorized Domains/i);

  const internalErr = formatCrossBrowserAuthError({ code: 'auth/internal-error' }, 'workspace');
  assert.match(internalErr, /tracking protection|popups/i);

  const rawFirebaseErr = formatCrossBrowserAuthError(
    new Error('Firebase: Error (auth/unknown-code).'),
    'google'
  );
  assert.doesNotMatch(rawFirebaseErr, /Firebase: Error/);
});

test('isHostnameAuthorized matches exact domains and valid subdomains without spoofing', () => {
  const allowed = ['localhost', 'omnicampus-gamma.vercel.app', 'omnicampus.edu'];
  assert.equal(isHostnameAuthorized('omnicampus-gamma.vercel.app', allowed), true);
  assert.equal(isHostnameAuthorized('portal.omnicampus.edu', allowed), true);
  assert.equal(isHostnameAuthorized('localhost:3000', allowed), true);
  assert.equal(isHostnameAuthorized('evil-omnicampus.edu', allowed), false);
  assert.equal(isHostnameAuthorized('ais-dev-abc.run.app', allowed), false);
});

test('selectPreferredWorkspaceAuthKind routes Vercel/custom/localhost to primary ERP project and ais-dev to applet project', () => {
  const appletDomains = [
    'ais-dev-2zrrpveriexej6lst3dfqz-861354031244.asia-southeast1.run.app',
    'ais-pre-2zrrpveriexej6lst3dfqz-861354031244.asia-southeast1.run.app',
  ];
  const erpDomains = [
    'localhost',
    'omnicampus-gamma.vercel.app',
    'ais-pre-2zrrpveriexej6lst3dfqz-861354031244.asia-southeast1.run.app',
  ];

  // Live domain list resolution
  assert.equal(
    selectPreferredWorkspaceAuthKind('omnicampus-gamma.vercel.app', appletDomains, erpDomains),
    'erp'
  );
  assert.equal(
    selectPreferredWorkspaceAuthKind('localhost', appletDomains, erpDomains),
    'erp'
  );
  assert.equal(
    selectPreferredWorkspaceAuthKind(
      'ais-dev-2zrrpveriexej6lst3dfqz-861354031244.asia-southeast1.run.app',
      appletDomains,
      erpDomains
    ),
    'applet'
  );
  assert.equal(
    selectPreferredWorkspaceAuthKind(
      'ais-pre-2zrrpveriexej6lst3dfqz-861354031244.asia-southeast1.run.app',
      appletDomains,
      erpDomains
    ),
    'applet'
  );

  // Synchronous heuristic before background config completes
  assert.equal(selectPreferredWorkspaceAuthKind('omnicampus-gamma.vercel.app', null, null), 'erp');
  assert.equal(selectPreferredWorkspaceAuthKind('ais-dev-xyz.run.app', null, null), 'applet');
});

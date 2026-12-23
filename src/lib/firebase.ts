import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  initializeAuth,
  indexedDBLocalPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
  inMemoryPersistence,
  browserPopupRedirectResolver,
  GoogleAuthProvider,
  Auth,
} from 'firebase/auth';
import {
  initializeFirestore,
  getFirestore,
  memoryLocalCache,
  doc,
  getDocFromServer,
} from 'firebase/firestore';
import firebaseAppletConfig from '../../firebase-applet-config.json';
import {
  selectPreferredWorkspaceAuthKind,
  type WorkspaceAuthKind,
} from '../utils/authHelpers';

// Primary ERP Firebase project (hosts Firestore DB ai-studio-omnicampuserp-4e76130e-d37a-4a19-a5af-4a9e6a020950 and ERP user accounts)
const appletConfigWithDb = firebaseAppletConfig as typeof firebaseAppletConfig & {
  firestoreDatabaseId?: string;
};

const isAppletConfigErpProject = firebaseAppletConfig.projectId === 'erp-system-4c6a0';

export const firebaseConfig = isAppletConfigErpProject
  ? {
      apiKey: firebaseAppletConfig.apiKey,
      authDomain: firebaseAppletConfig.authDomain,
      projectId: firebaseAppletConfig.projectId,
      storageBucket: firebaseAppletConfig.storageBucket,
      messagingSenderId: firebaseAppletConfig.messagingSenderId,
      appId: firebaseAppletConfig.appId,
      measurementId: firebaseAppletConfig.measurementId,
    }
  : {
      apiKey: 'AIzaSyBXUV6nx4LNIza2jiqFsje1dy0z65-njQY',
      authDomain: 'erp-system-4c6a0.firebaseapp.com',
      projectId: 'erp-system-4c6a0',
      storageBucket: 'erp-system-4c6a0.firebasestorage.app',
      messagingSenderId: '449072295693',
      appId: '1:449072295693:web:1e7031275819f8ceb58a44',
      measurementId: 'G-39VK93P392',
    };

// Initialize primary ERP Firebase app once
export const app = getApps().some((a) => a.name === '[DEFAULT]')
  ? getApp()
  : initializeApp(firebaseConfig);

// Cross-browser resilient Firebase Authentication initialization:
// Cascades cleanly from IndexedDB -> localStorage -> sessionStorage -> in-memory
// so Safari (ITP/Private), Firefox (ETP/Private), Brave Shields, Edge Strict, and iframes
// never crash with auth/web-storage-unsupported or hang on locked IndexedDB.
function getResilientPrimaryAuth(targetApp: ReturnType<typeof initializeApp>): Auth {
  try {
    return initializeAuth(targetApp, {
      persistence: [
        indexedDBLocalPersistence,
        browserLocalPersistence,
        browserSessionPersistence,
        inMemoryPersistence,
      ],
      popupRedirectResolver: browserPopupRedirectResolver,
    });
  } catch {
    return getAuth(targetApp);
  }
}

// Initialize primary ERP Firebase Authentication
export const auth = getResilientPrimaryAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({
  prompt: 'select_account',
});
export { browserPopupRedirectResolver };

/**
 * Waits safely for Firebase Auth initial state restoration with a bounded timeout
 * so browsers with restricted/slow storage never stall auth-dependent calls.
 */
export async function waitForAuthReady(timeoutMs = 5000): Promise<void> {
  if (typeof auth.authStateReady !== 'function') return;
  try {
    await Promise.race([
      auth.authStateReady(),
      new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
    ]);
  } catch {
    // Proceed gracefully if storage layer rejected readiness check
  }
}

/**
 * Forces a Firebase ID token refresh on the primary ERP Auth session when available.
 * Prevents intermittent permission-denied / unauthenticated errors after idle tabs or OAuth popups.
 */
export async function ensureFreshFirebaseToken(forceRefresh = false): Promise<string | null> {
  await waitForAuthReady(3000);
  const current = auth.currentUser;
  if (!current) return null;
  try {
    return await current.getIdToken(forceRefresh);
  } catch {
    if (!forceRefresh) {
      try {
        return await current.getIdToken(true);
      } catch {
        return null;
      }
    }
    return null;
  }
}

function getIsolatedInMemoryAuth(targetApp: ReturnType<typeof initializeApp>): Auth {
  try {
    return initializeAuth(targetApp, {
      persistence: inMemoryPersistence,
      popupRedirectResolver: browserPopupRedirectResolver,
    });
  } catch {
    return getAuth(targetApp);
  }
}

// Dedicated Workspace OAuth apps (strictly inMemoryPersistence so Google Forms/Gmail OAuth popups
// never collide with or sign out the primary ERP Auth session):
// 1. workspaceAuth: AI Studio provisioned OAuth project (firebase-applet-config.json)
// 2. workspaceErpAuth: Primary ERP Firebase project (erp-system-4c6a0, where custom/Vercel domains are authorized)
const workspaceOAuthConfig = {
  apiKey: firebaseAppletConfig.apiKey,
  authDomain: firebaseAppletConfig.authDomain,
  projectId: firebaseAppletConfig.projectId,
  storageBucket: firebaseAppletConfig.storageBucket,
  messagingSenderId: firebaseAppletConfig.messagingSenderId,
  appId: firebaseAppletConfig.appId,
  measurementId: firebaseAppletConfig.measurementId || undefined,
};

const WORKSPACE_APP_NAME = 'workspace-oauth';
const workspaceApp = getApps().some((a) => a.name === WORKSPACE_APP_NAME)
  ? getApp(WORKSPACE_APP_NAME)
  : initializeApp(workspaceOAuthConfig, WORKSPACE_APP_NAME);

export const workspaceAuth = getIsolatedInMemoryAuth(workspaceApp);

const WORKSPACE_ERP_APP_NAME = 'workspace-oauth-erp';
const workspaceErpApp = getApps().some((a) => a.name === WORKSPACE_ERP_APP_NAME)
  ? getApp(WORKSPACE_ERP_APP_NAME)
  : initializeApp(firebaseConfig, WORKSPACE_ERP_APP_NAME);

export const workspaceErpAuth = isAppletConfigErpProject
  ? workspaceAuth
  : getIsolatedInMemoryAuth(workspaceErpApp);

// Background authorized-domain detection so signInWithPopup synchronously picks the authorized
// Firebase project on the very first click (zero popup-blocker risk on Vercel/custom/AI Studio hosts).
let cachedAppletAuthorizedDomains: string[] | null = null;
let cachedErpAuthorizedDomains: string[] | null = null;
let pinnedWorkspaceAuthKind: WorkspaceAuthKind | null = null;

async function fetchProjectAuthorizedDomains(apiKey: string): Promise<string[] | null> {
  if (!apiKey || typeof fetch !== 'function') return null;
  try {
    const resp = await fetch(
      `https://www.googleapis.com/identitytoolkit/v3/relyingparty/getProjectConfig?key=${encodeURIComponent(apiKey)}`,
      { cache: 'no-store' }
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as { authorizedDomains?: unknown };
    return Array.isArray(data?.authorizedDomains)
      ? data.authorizedDomains.map((d) => String(d || '').trim().toLowerCase()).filter(Boolean)
      : null;
  } catch {
    return null;
  }
}

if (typeof window !== 'undefined' && !isAppletConfigErpProject) {
  window.setTimeout(() => {
    void Promise.all([
      fetchProjectAuthorizedDomains(workspaceOAuthConfig.apiKey),
      fetchProjectAuthorizedDomains(firebaseConfig.apiKey),
    ]).then(([appletDomains, erpDomains]) => {
      cachedAppletAuthorizedDomains = appletDomains;
      cachedErpAuthorizedDomains = erpDomains;
    });
  }, 1200);
}

export function pinWorkspaceAuthKind(kind: WorkspaceAuthKind) {
  pinnedWorkspaceAuthKind = kind;
}

export function getOrderedWorkspaceAuthCandidates(): Array<{
  kind: WorkspaceAuthKind;
  authInstance: Auth;
}> {
  if (isAppletConfigErpProject) {
    return [{ kind: 'erp', authInstance: workspaceAuth }];
  }
  const hostname = typeof window !== 'undefined' ? window.location.hostname : '';
  const preferred: WorkspaceAuthKind =
    pinnedWorkspaceAuthKind ||
    selectPreferredWorkspaceAuthKind(
      hostname,
      cachedAppletAuthorizedDomains,
      cachedErpAuthorizedDomains
    );

  return preferred === 'erp'
    ? [
        { kind: 'erp', authInstance: workspaceErpAuth },
        { kind: 'applet', authInstance: workspaceAuth },
      ]
    : [
        { kind: 'applet', authInstance: workspaceAuth },
        { kind: 'erp', authInstance: workspaceErpAuth },
      ];
}

// Secondary Auth instance on the primary ERP project used to provision new student logins without signing out Admin
// Strictly uses inMemoryPersistence so provisioning never alters the primary Admin session or IndexedDB state.
const PROVISIONER_APP_NAME = 'student-provisioner';
let cachedProvisionerAuth: Auth | null = null;
export function getStudentProvisionerAuth() {
  if (cachedProvisionerAuth) return cachedProvisionerAuth;
  const provisionerApp = getApps().some((a) => a.name === PROVISIONER_APP_NAME)
    ? getApp(PROVISIONER_APP_NAME)
    : initializeApp(firebaseConfig, PROVISIONER_APP_NAME);
  cachedProvisionerAuth = getIsolatedInMemoryAuth(provisionerApp);
  return cachedProvisionerAuth;
}

// Database ID configured for this application instance
export const databaseId =
  appletConfigWithDb.firestoreDatabaseId ||
  'ai-studio-omnicampuserp-4e76130e-d37a-4a19-a5af-4a9e6a020950';

// Initialize Cloud Firestore with auto-detected long-polling and in-memory cache:
// uses fast WebChannel streaming normally (avoiding HTTP/1.1 socket exhaustion & 10s timeouts)
// while automatically falling back to HTTP long-polling inside restrictive proxies/iframes,
// and avoids IndexedDB lock stalls in sandboxed iframes.
let firestoreDb;
try {
  firestoreDb = initializeFirestore(
    app,
    {
      experimentalAutoDetectLongPolling: true,
      localCache: memoryLocalCache(),
      ignoreUndefinedProperties: true,
    },
    databaseId
  );
} catch {
  firestoreDb = getFirestore(app, databaseId);
}

export const db = firestoreDb;

// Validate Firestore server connectivity on startup
async function testConnection() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  const attempt = async () => {
    await getDocFromServer(doc(db, 'test', 'connection'));
  };

  try {
    await attempt();
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes('the client is offline') || msg.includes('unavailable')) {
      // Retry once after a short delay to avoid false positives from cold-start network hiccups
      await new Promise((resolve) => setTimeout(resolve, 2500));
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      try {
        await attempt();
      } catch (retryError) {
        if (
          retryError instanceof Error &&
          retryError.message.includes('the client is offline')
        ) {
          console.error('Please check your Firebase configuration.');
        }
      }
    }
  }
}
if (typeof window !== 'undefined') {
  window.setTimeout(() => {
    void testConnection();
  }, 500);
}

export default app;

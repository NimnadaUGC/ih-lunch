import { initializeApp, getApps } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, signOut, connectAuthEmulator } from 'firebase/auth';
import { getFirestore, doc, setDoc, arrayUnion, updateDoc, connectFirestoreEmulator } from 'firebase/firestore';
import { getMessaging, getToken, onMessage, isSupported } from 'firebase/messaging';
import { getFunctions, connectFunctionsEmulator } from 'firebase/functions';

// Config pulled from Vite env vars (define in .env.local)
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

// Ensure app initialized BEFORE exporting auth/db (prevents "no-app" runtime error)
if (!getApps().length) {
  const missing = Object.entries(firebaseConfig).filter(([_,v]) => !v).map(([k])=>k);
  if (missing.length) {
    // Log a clear warning; UI EnvCheck component will also surface this.
    // Using console.warn instead of throwing so the page can render diagnostic panel.
    console.warn('[Firebase Config] Missing env vars:', missing.join(', '));
  }
  try {
    initializeApp(firebaseConfig);
  } catch (e) {
    console.error('Firebase initializeApp failed:', e);
  }
}

export const initFirebase = () => { /* kept for backward compatibility */ };

export const auth = getAuth();
export const db = getFirestore();
// Region (default us-central1) configurable via VITE_FIREBASE_FUNCTIONS_REGION
const FUNCTIONS_REGION = import.meta.env.VITE_FIREBASE_FUNCTIONS_REGION || 'us-central1';
export const functionsClient = getFunctions(undefined, FUNCTIONS_REGION);

// Connect to Functions emulator in local dev if explicitly configured.
try {
  const isLocalhost = typeof window !== 'undefined' && window.location.hostname === 'localhost';
  const shouldUseFunctionsEmu = (import.meta.env.VITE_USE_FUNCTIONS_EMULATOR ?? (isLocalhost ? '1' : '0')) === '1';
  if (shouldUseFunctionsEmu) {
    const host = import.meta.env.VITE_FUNCTIONS_EMULATOR_HOST || 'localhost';
    const port = Number(import.meta.env.VITE_FUNCTIONS_EMULATOR_PORT) || 5001;
    connectFunctionsEmulator(functionsClient, host, port);
  }
  const shouldUseFsEmu = (import.meta.env.VITE_USE_FIRESTORE_EMULATOR ?? (isLocalhost ? '1' : '0')) === '1';
  if (shouldUseFsEmu) {
    const fHost = import.meta.env.VITE_FIRESTORE_EMULATOR_HOST || 'localhost';
    const fPort = Number(import.meta.env.VITE_FIRESTORE_EMULATOR_PORT) || 8080;
    connectFirestoreEmulator(db, fHost, fPort);
  }
  const shouldUseAuthEmu = (import.meta.env.VITE_USE_AUTH_EMULATOR ?? (isLocalhost ? '1' : '0')) === '1';
  if (shouldUseAuthEmu) {
    const aHost = import.meta.env.VITE_AUTH_EMULATOR_HOST || 'http://localhost';
    const aPort = Number(import.meta.env.VITE_AUTH_EMULATOR_PORT) || 9099;
    connectAuthEmulator(auth, `${aHost}:${aPort}`, { disableWarnings: true });
  }
} catch { /* ignore */ }

type InitMessagingOptions = {
  requestPermission?: boolean;
  registerHandler?: (payload: any) => void;
};

export async function initMessaging(options?: InitMessagingOptions) {
  if (!(await isSupported())) {
    return { token: null as string | null, permission: 'unsupported' as const };
  }
  try {
    const { requestPermission = false, registerHandler } = options || {};
    const messaging = getMessaging();
    if (registerHandler) onMessage(messaging, registerHandler);

    const currentPermission = typeof Notification === 'undefined' ? 'default' : Notification.permission;
    if (currentPermission === 'denied') {
      return { token: null as string | null, permission: 'denied' as const };
    }
    if (currentPermission === 'default' && !requestPermission) {
      return { token: null as string | null, permission: 'default' as const };
    }

    const perm = currentPermission === 'granted' ? 'granted' : await Notification.requestPermission();
    if (perm !== 'granted') {
      return { token: null as string | null, permission: perm as 'default' | 'denied' };
    }
    const vapid = import.meta.env.VITE_FIREBASE_VAPID_KEY;
    let swReg: ServiceWorkerRegistration | undefined = await navigator.serviceWorker.getRegistration('/sw.js');
    if (!swReg && 'serviceWorker' in navigator) {
      try {
        swReg = await navigator.serviceWorker.register('/sw.js');
      } catch {
        swReg = undefined;
      }
    }
    const token = await getToken(messaging, {
      ...(vapid ? { vapidKey: vapid } : {}),
      ...(swReg ? { serviceWorkerRegistration: swReg } : {}),
    });
    // store token in user doc for notifications
    const u = auth.currentUser;
    if (u && token) {
      const ref = doc(db, 'users', u.uid);
      try {
        await updateDoc(ref, { fcmTokens: arrayUnion(token) });
      } catch {
        await setDoc(ref, { fcmTokens: [token] }, { merge: true });
      }
    }
    return { token: token || null, permission: 'granted' as const };
  } catch {
    return { token: null as string | null, permission: 'default' as const };
  }
}
const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: 'select_account' });

export async function signInWithGoogle() {
  try {
    await signInWithPopup(auth, provider);
  } catch (err: any) {
    const code = err?.code || '';
    const message = err?.message || '';
    const shouldRedirect = code === 'auth/popup-blocked' || code === 'auth/popup-closed-by-user' || /Cross-Origin-Opener-Policy/i.test(message);
    if (shouldRedirect) {
      await signInWithRedirect(auth, provider);
      return;
    }
    throw err;
  }
}

export function signOutUser() {
  return signOut(auth);
}

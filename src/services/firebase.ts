import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
// @ts-expect-error — getReactNativePersistence lives in Firebase's RN-specific
// build (@firebase/auth/dist/rn), which Metro resolves correctly at runtime
// via the package's "react-native" field, but tsc's Node-style resolution
// can't see. Known SDK issue: github.com/firebase/firebase-js-sdk/issues/9316
import { initializeAuth, getReactNativePersistence, getAuth, Auth } from 'firebase/auth';
import { getFirestore, type Firestore } from 'firebase/firestore';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Reads from EXPO_PUBLIC_* env vars — Expo inlines these at build time.
// Create a .env file (gitignored) with real values; see .env.example.
const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId,
);

let app: FirebaseApp | null = null;
let auth: Auth | null = null;
let db: Firestore | null = null;

if (isFirebaseConfigured) {
  app = getApps().length ? getApp() : initializeApp(firebaseConfig);

  // initializeAuth can only be called once per app — guard against Fast
  // Refresh calling this module twice during development.
  try {
    auth = initializeAuth(app, { persistence: getReactNativePersistence(AsyncStorage) });
  } catch {
    auth = getAuth(app);
  }

  db = getFirestore(app);
} else {
  console.warn(
    'Firebase is not configured. Copy .env.example to .env and fill in EXPO_PUBLIC_FIREBASE_* values.',
  );
}

export { auth, db };

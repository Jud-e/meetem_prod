import { applicationDefault, cert, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { createApp } from './app.js';
import { firebaseAuthProvider } from './auth.js';
import { configFromEnv } from './config.js';
import { FirestoreStore } from './firestoreStore.js';
import { expoPushSender } from './push.js';

// Credentials: GOOGLE_APPLICATION_CREDENTIALS (path, outside the repo) or FIREBASE_SERVICE_ACCOUNT_JSON (host secret).
const json = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
initializeApp({ credential: json ? cert(JSON.parse(json)) : applicationDefault() });

const app = createApp({
  store: new FirestoreStore(getFirestore()),
  auth: firebaseAuthProvider,
  config: configFromEnv(),
  push: expoPushSender(),
  log: (line) => console.log(new Date().toLocaleTimeString(), line),
  trustProxy: Number(process.env.TRUST_PROXY ?? 0),
});

const port = Number(process.env.PORT ?? 8080);
app.listen(port, () => console.log(`MeetEm API listening on :${port}`));
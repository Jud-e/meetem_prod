import { applicationDefault, cert, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { firebaseAuthProvider } from '../auth.js';
import { FirestoreStore } from '../firestoreStore.js';
import { run, USAGE } from './commands.js';
import { Moderation } from './moderation.js';

const argv = process.argv.slice(2);
if (argv.length === 0 || argv[0] === 'help' || argv[0] === '--help') {
  console.log(USAGE); // no database connection needed just to read the help
  process.exit(0);
}

const json = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
initializeApp({ credential: json ? cert(JSON.parse(json)) : applicationDefault() });
const mod = new Moderation(new FirestoreStore(getFirestore()), firebaseAuthProvider);

run(argv, mod).catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
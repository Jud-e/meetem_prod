import { applicationDefault, cert, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { FirestoreStore } from './firestoreStore.js';
import { Store } from './store.js';

const DAY = 86_400_000;

/** Deletes reports older than `days`. Exported so it can be tested; the CLI below calls it. */
export async function purgeOldReports(store: Store, now: number, days: number): Promise<number> {
  if (!Number.isFinite(days) || days < 1) throw new Error('Retention must be at least 1 day.');
  return store.purgeReportsBefore(now - days * DAY);
}

// CLI: `npm run purge-reports` (run on a schedule, e.g. weekly). Retention from REPORT_RETENTION_DAYS (default 90).
if (process.argv[1]?.endsWith('purgeReports.js') || process.argv[1]?.endsWith('purgeReports.ts')) {
  const json = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  initializeApp({ credential: json ? cert(JSON.parse(json)) : applicationDefault() });
  const days = Number(process.env.REPORT_RETENTION_DAYS ?? 90);
  purgeOldReports(new FirestoreStore(getFirestore()), Date.now(), days)
    .then((n) => console.log(`Deleted ${n} report(s) older than ${days} days.`))
    .catch((e) => {
      console.error('Purge failed:', e);
      process.exit(1);
    });
}
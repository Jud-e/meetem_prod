// Seeds the curated sample events into Firestore using admin credentials (bypasses the security rules).
//
// One-time setup:
//   1. npm install --save-dev firebase-admin --legacy-peer-deps
//   2. Firebase Console -> Project settings -> Service accounts -> Generate new private key.
//      Save it OUTSIDE the repo (never commit it).
//   3. PowerShell:  $env:GOOGLE_APPLICATION_CREDENTIALS = "C:\path\to\serviceAccountKey.json"
//   4. node scripts/seed-events.mjs
//
// Re-running is safe: documents are keyed by id and overwritten.
import { readFileSync } from 'node:fs';
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const rows = JSON.parse(readFileSync(new URL('../src/data/curatedEvents.json', import.meta.url), 'utf8'));

initializeApp({ credential: applicationDefault() });
const db = getFirestore();

for (const { id, offsetHours, ...event } of rows) {
  const time = new Date(Date.now() + offsetHours * 3600_000).toISOString();
  await db.collection('events').doc(id).set({ ...event, time, createdAt: Date.now() });
  console.log('seeded', id, event.name);
}
console.log(`Done: ${rows.length} events.`);
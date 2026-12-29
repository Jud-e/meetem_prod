// Run:  npx firebase emulators:exec --only firestore --project demo-meetem "node --test firestore-tests/rules.test.mjs"
// Needs: npm i -D @firebase/rules-unit-testing firebase-tools --legacy-peer-deps
import { readFileSync } from 'node:fs';
import { test, before, after, beforeEach } from 'node:test';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, addDoc, collection, writeBatch, query, where, getDocs, runTransaction } from 'firebase/firestore';

let env;
before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-meetem',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8085 },
  });
});
after(() => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'groups/g1'), {
      eventId: 'e1', eventName: 'Test', memberIds: ['alice', 'bob', 'carol'], memberCount: 3,
      maxMembers: 10, excludedUserIds: ['banned1'], createdAt: Date.now(),
    });
    await setDoc(doc(db, 'eventStats/e1'), { interestCount: 5 });
    await setDoc(doc(db, 'interests/e1_bob'), { eventId: 'e1', userId: 'bob' });
  });
});
const as = (uid) => env.authenticatedContext(uid).firestore();
const anon = () => env.unauthenticatedContext().firestore();

const goodEvent = (uid) => ({
  name: 'Chess in the park', category: 'games', time: new Date(Date.now() + 86400000).toISOString(),
  lat: 49.2, lng: -122.9, venue: 'Queens Park', publicPlace: true, interestCount: 0, isUgc: true,
  createdBy: uid, createdAt: Date.now(),
});

// withSecurityRulesDisabled() does not return the callback's value, so hand results out through a variable.
async function seed(fn) {
  let out;
  await env.withSecurityRulesDisabled(async (c) => {
    out = await fn(c.firestore());
  });
  return out;
}
const seedEvent = (uid) => seed(async (db) => {
  const ref = doc(collection(db, 'events'));
  await setDoc(ref, goodEvent(uid));
  return ref.id;
});

// ---------- events ----------
test('signed-out users cannot read events', () => assertFails(getDoc(doc(anon(), 'events/x'))));
test('clients cannot create events directly (the backend does)', async () => {
  await assertFails(addDoc(collection(as('alice'), 'events'), goodEvent('alice')));
  await assertFails(addDoc(collection(as('alice'), 'events'), { ...goodEvent('alice'), imageData: 'data:image/jpeg;base64,/9j/4AAQ' }));
  await assertFails(setDoc(doc(as('alice'), 'events/mine'), goodEvent('alice')));
});
test('cannot delete a sourced (non-UGC) event even if createdBy matches', async () => {
  await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'events/src1'), { ...goodEvent('alice'), isUgc: false }));
  await assertFails(deleteDoc(doc(as('alice'), 'events/src1')));
});
test('events cannot be updated', async () => {
  const id = await seedEvent('alice');
  await assertFails(updateDoc(doc(as('alice'), 'events', id), { name: 'Changed' }));
});
test('a host cannot delete their own event directly (cancelling goes through the backend)', async () => {
  const id = await seedEvent('alice');
  await assertFails(deleteDoc(doc(as('alice'), 'events', id)));
});
test("cannot delete someone else's event", async () => {
  const id = await seedEvent('alice');
  await assertFails(deleteDoc(doc(as('mallory'), 'events', id)));
});

// ---------- interests / stats ----------
test('interest toggle (create interest + stat +1 in one commit) works', async () => {
  const db = as('dave'); const b = writeBatch(db);
  b.set(doc(db, 'interests/e1_dave'), { eventId: 'e1', userId: 'dave' });
  b.set(doc(db, 'eventStats/e1'), { interestCount: 6 });
  await assertSucceeds(b.commit());
});
test('LOOPHOLE: bumping the stat without an interest doc is rejected', () =>
  assertFails(setDoc(doc(as('mallory'), 'eventStats/e1'), { interestCount: 6 })));
test('LOOPHOLE: repeated +1 brute force is rejected', async () => {
  for (let i = 0; i < 3; i++) await assertFails(setDoc(doc(as('mallory'), 'eventStats/e1'), { interestCount: 6 + i }));
});
test('cannot create an interest for someone else', () =>
  assertFails(setDoc(doc(as('mallory'), 'interests/e1_bob2'), { eventId: 'e1', userId: 'bob2' })));
test('cannot read another person\'s interest (exists)', () => assertFails(getDoc(doc(as('mallory'), 'interests/e1_bob'))));
test('LOOPHOLE: cannot probe whether another person has NOT shown interest', () =>
  assertFails(getDoc(doc(as('mallory'), 'interests/e1_carol'))));
test('can read my own interest doc, even if missing', () => assertSucceeds(getDoc(doc(as('carol'), 'interests/e1_carol'))));
test('can list only my own interests', async () => {
  await assertSucceeds(getDocs(query(collection(as('bob'), 'interests'), where('userId', '==', 'bob'))));
  await assertFails(getDocs(query(collection(as('mallory'), 'interests'), where('userId', '==', 'bob'))));
});

// ---------- groups ----------
test('clients cannot create groups directly (the backend does)', async () => {
  const g = { eventId: 'e1', eventName: 'X', memberIds: ['alice'], memberCount: 1, maxMembers: 5, excludedUserIds: [], createdAt: Date.now() };
  await assertFails(addDoc(collection(as('alice'), 'groups'), g));
  await assertFails(addDoc(collection(as('alice'), 'groups'), { ...g, maxMembers: 50 }));
  await assertFails(setDoc(doc(as('alice'), 'groups/mine'), g));
});
test('join works', () =>
  assertSucceeds(updateDoc(doc(as('dave'), 'groups/g1'), { memberIds: ['alice', 'bob', 'carol', 'dave'], memberCount: 4 })));
test('banned user cannot join', () =>
  assertFails(updateDoc(doc(as('banned1'), 'groups/g1'), { memberIds: ['alice', 'bob', 'carol', 'banned1'], memberCount: 4 })));
test('LOOPHOLE: joining while clearing the ban list is rejected', () =>
  assertFails(updateDoc(doc(as('dave'), 'groups/g1'), { memberIds: ['alice', 'bob', 'carol', 'dave'], memberCount: 4, excludedUserIds: [] })));
test('LOOPHOLE: joining while banning others is rejected', () =>
  assertFails(updateDoc(doc(as('dave'), 'groups/g1'), { memberIds: ['alice', 'bob', 'carol', 'dave'], memberCount: 4, excludedUserIds: ['banned1', 'bob'] })));
test('leave works', () => assertSucceeds(updateDoc(doc(as('carol'), 'groups/g1'), { memberIds: ['alice', 'bob'], memberCount: 2 })));
test('LOOPHOLE: leaving while kicking someone else and adding a fake member is rejected', () =>
  assertFails(updateDoc(doc(as('carol'), 'groups/g1'), { memberIds: ['alice', 'ghost'], memberCount: 2 })));
test('LOOPHOLE: leave with duplicate ids standing in for a dropped member is rejected', async () => {
  await env.withSecurityRulesDisabled((c) => updateDoc(doc(c.firestore(), 'groups/g1'), { memberIds: ['alice', 'bob', 'carol', 'dave'], memberCount: 4 }));
  await assertFails(updateDoc(doc(as('alice'), 'groups/g1'), { memberIds: ['bob', 'bob', 'carol'], memberCount: 3 }));
});
test('cannot add someone else to the group', () =>
  assertFails(updateDoc(doc(as('alice'), 'groups/g1'), { memberIds: ['alice', 'bob', 'carol', 'eve'], memberCount: 4 })));
test('cannot change maxMembers', () => assertFails(updateDoc(doc(as('alice'), 'groups/g1'), { maxMembers: 99 })));
test('cannot exceed group capacity', async () => {
  await env.withSecurityRulesDisabled((c) => updateDoc(doc(c.firestore(), 'groups/g1'), { maxMembers: 3 }));
  await assertFails(updateDoc(doc(as('dave'), 'groups/g1'), { memberIds: ['alice', 'bob', 'carol', 'dave'], memberCount: 4 }));
});

// ---------- backend-only data: clients can no longer write messages, reports or tallies ----------
const seedTally = (reporters) =>
  env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'groupReports/g1_carol'), { groupId: 'g1', userId: 'carol', reporterIds: reporters }));

test('clients cannot remove a member, even with 3 reports on file', async () => {
  await seedTally(['alice', 'bob', 'dave']);
  await assertFails(updateDoc(doc(as('alice'), 'groups/g1'), {
    memberIds: ['alice', 'bob'], memberCount: 2, excludedUserIds: ['banned1', 'carol'], lastRemovedUserId: 'carol',
  }));
});
test('clients cannot create or edit report tallies', async () => {
  await assertFails(setDoc(doc(as('alice'), 'groupReports/g1_carol'), { groupId: 'g1', userId: 'carol', reporterIds: ['alice'] }));
  await seedTally(['alice']);
  await assertFails(updateDoc(doc(as('bob'), 'groupReports/g1_carol'), { reporterIds: ['alice', 'bob'] }));
});
test('clients cannot read report tallies (not even reporters or the reported person)', async () => {
  await seedTally(['alice']);
  await assertFails(getDoc(doc(as('alice'), 'groupReports/g1_carol')));
  await assertFails(getDoc(doc(as('carol'), 'groupReports/g1_carol')));
  await assertFails(getDoc(doc(as('mallory'), 'groupReports/g1_carol')));
});
test('clients cannot file or read full reports directly', async () => {
  const report = { groupId: 'g1', reporterId: 'alice', reportedUserId: 'carol', reportedName: 'carol', reason: 'spam', messageId: null, messageText: null, createdAt: Date.now() };
  const id = await seed(async (db) => (await addDoc(collection(db, 'reports'), report)).id);
  await assertFails(addDoc(collection(as('alice'), 'reports'), report));
  await assertFails(getDoc(doc(as('alice'), 'reports', id)));
});
test('clients cannot send messages directly (the backend does)', () =>
  assertFails(addDoc(collection(as('alice'), 'groups/g1/messages'), { senderId: 'alice', senderName: 'alice', text: 'hi', sentAt: Date.now() })));
test('non-members cannot read the chat', () => assertFails(getDocs(collection(as('mallory'), 'groups/g1/messages'))));
test('messages are immutable for clients', async () => {
  const id = await seed(async (db) =>
    (await addDoc(collection(db, 'groups/g1/messages'), { senderId: 'alice', senderName: 'alice', text: 'hi', sentAt: Date.now() })).id);
  await assertFails(updateDoc(doc(as('alice'), 'groups/g1/messages', id), { text: 'edited' }));
  await assertFails(deleteDoc(doc(as('alice'), 'groups/g1/messages', id)));
});
test('removed member can no longer read the chat', async () => {
  await env.withSecurityRulesDisabled((c) => updateDoc(doc(c.firestore(), 'groups/g1'), { memberIds: ['alice', 'bob'], memberCount: 2 }));
  await assertFails(getDocs(collection(as('carol'), 'groups/g1/messages')));
});
test('a user profile or username record cannot be read or written by clients', async () => {
  await assertFails(setDoc(doc(as('alice'), 'users/alice'), { username: 'someone_else' }));
  await assertFails(getDoc(doc(as('alice'), 'users/alice')));
  await assertFails(setDoc(doc(as('alice'), 'usernames/admin'), { ownerId: 'alice' }));
  await assertFails(getDoc(doc(as('alice'), 'usernames/alice')));
});

// ---------- blocks / default deny ----------
test('blocks are private to their owner', async () => {
  await assertSucceeds(setDoc(doc(as('alice'), 'users/alice/blocks/bob'), { name: 'bob', blockedAt: Date.now() }));
  await assertFails(getDoc(doc(as('bob'), 'users/alice/blocks/bob')));
  await assertFails(setDoc(doc(as('bob'), 'users/alice/blocks/carol'), { name: 'c', blockedAt: Date.now() }));
});
test('block docs with extra fields are rejected', () =>
  assertFails(setDoc(doc(as('alice'), 'users/alice/blocks/bob'), { name: 'bob', blockedAt: Date.now(), junk: 'x' })));
test('unknown collections are denied', async () => {
  await assertFails(setDoc(doc(as('alice'), 'admin/x'), { a: 1 }));
  await assertFails(getDoc(doc(as('alice'), 'users/alice')));
});

// ---------- positive tests added after the first emulator run (things users must still be able to do) ----------
test('un-toggling interest (delete interest doc + stat -1 in one commit) works', async () => {
  const db = as('bob'); const b = writeBatch(db);
  b.delete(doc(db, 'interests/e1_bob'));
  b.set(doc(db, 'eventStats/e1'), { interestCount: 4 });
  await assertSucceeds(b.commit());
});
test('LOOPHOLE: lowering the stat without deleting my interest doc is rejected', () =>
  assertFails(setDoc(doc(as('bob'), 'eventStats/e1'), { interestCount: 4 })));
test('leaving with "don\'t rejoin" (adds only myself to the ban list) works', () =>
  assertSucceeds(updateDoc(doc(as('carol'), 'groups/g1'), { memberIds: ['alice', 'bob'], memberCount: 2, excludedUserIds: ['banned1', 'carol'] })));
test('a member can read the group chat', () => assertSucceeds(getDocs(collection(as('alice'), 'groups/g1/messages'))));
test('signed-in users can read groups and events', async () => {
  await assertSucceeds(getDoc(doc(as('mallory'), 'groups/g1')));
  await assertSucceeds(getDocs(collection(as('mallory'), 'events')));
});

// ---------- exact replay of what the app does ----------
// Mirrors src/services/eventService.ts toggleInterest(): a transaction that reads, then writes interest + stats.
async function appToggleInterest(db, eventId, uid) {
  const interestRef = doc(db, 'interests', `${eventId}_${uid}`);
  const statsRef = doc(db, 'eventStats', eventId);
  return runTransaction(db, async (tx) => {
    const [i, s] = await Promise.all([tx.get(interestRef), tx.get(statsRef)]);
    const current = s.exists() ? (s.data().interestCount ?? 0) : 0;
    if (i.exists()) {
      tx.delete(interestRef);
      tx.set(statsRef, { interestCount: Math.max(0, current - 1) });
      return false;
    }
    tx.set(interestRef, { eventId, userId: uid });
    tx.set(statsRef, { interestCount: current + 1 });
    return true;
  });
}
test('APP REPLAY: backend-created event (interest + stat 1 already there): creator can un-toggle and re-toggle', async () => {
  const id = await seedEvent('alice');
  await env.withSecurityRulesDisabled(async (c) => {
    await setDoc(doc(c.firestore(), `interests/${id}_alice`), { eventId: id, userId: 'alice' });
    await setDoc(doc(c.firestore(), `eventStats/${id}`), { interestCount: 1 });
  });
  const db = as('alice');
  await assertSucceeds(appToggleInterest(db, id, 'alice')); // off
  await assertSucceeds(appToggleInterest(db, id, 'alice')); // on again
});
test('APP REPLAY: toggle interest on a built-in event that has no stats doc yet', () =>
  assertSucceeds(appToggleInterest(as('dave'), 'e7', 'dave')));
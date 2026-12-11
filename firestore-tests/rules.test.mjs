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

// ---------- events ----------
test('signed-out users cannot read events', () => assertFails(getDoc(doc(anon(), 'events/x'))));
test('valid community event is accepted', () => assertSucceeds(addDoc(collection(as('alice'), 'events'), goodEvent('alice'))));
test('event without public place is rejected', () => {
  const e = goodEvent('alice'); delete e.publicPlace;
  return assertFails(addDoc(collection(as('alice'), 'events'), e));
});
test('event with extra fields is rejected', () =>
  assertFails(addDoc(collection(as('alice'), 'events'), { ...goodEvent('alice'), featured: true })));
test('event impersonating another creator is rejected', () =>
  assertFails(addDoc(collection(as('mallory'), 'events'), goodEvent('alice'))));
test('event with out-of-range coordinates is rejected', () =>
  assertFails(addDoc(collection(as('alice'), 'events'), { ...goodEvent('alice'), lat: 999 })));
test('event with oversized image is rejected', () =>
  assertFails(addDoc(collection(as('alice'), 'events'), { ...goodEvent('alice'), imageData: 'data:image/jpeg;base64,' + 'A'.repeat(300001) })));
test('event image that is not a jpeg data URI is rejected', () =>
  assertFails(addDoc(collection(as('alice'), 'events'), { ...goodEvent('alice'), imageData: '<script>alert(1)</script>' })));
test('small jpeg data URI is accepted', () =>
  assertSucceeds(addDoc(collection(as('alice'), 'events'), { ...goodEvent('alice'), imageData: 'data:image/jpeg;base64,/9j/4AAQ' })));
test('event with a non-ISO time is rejected', () =>
  assertFails(addDoc(collection(as('alice'), 'events'), { ...goodEvent('alice'), time: 'whenever' })));
test('cannot delete a sourced (non-UGC) event even if createdBy matches', async () => {
  await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'events/src1'), { ...goodEvent('alice'), isUgc: false }));
  await assertFails(deleteDoc(doc(as('alice'), 'events/src1')));
});
test('events cannot be updated', async () => {
  const ref = await addDoc(collection(as('alice'), 'events'), goodEvent('alice'));
  await assertFails(updateDoc(doc(as('alice'), 'events', ref.id), { name: 'Changed' }));
});
test("cannot delete someone else's event", async () => {
  const ref = await addDoc(collection(as('alice'), 'events'), goodEvent('alice'));
  await assertFails(deleteDoc(doc(as('mallory'), 'events', ref.id)));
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
test('create group as sole member', () =>
  assertSucceeds(addDoc(collection(as('alice'), 'groups'), {
    eventId: 'e1', eventName: 'X', memberIds: ['alice'], memberCount: 1, maxMembers: 5, excludedUserIds: [], createdAt: Date.now(),
  })));
test('create group with extra field is rejected', () =>
  assertFails(addDoc(collection(as('alice'), 'groups'), {
    eventId: 'e1', eventName: 'X', memberIds: ['alice'], memberCount: 1, maxMembers: 5, excludedUserIds: [], createdAt: Date.now(), admin: 'alice',
  })));
test('create group with size 50 is rejected', () =>
  assertFails(addDoc(collection(as('alice'), 'groups'), {
    eventId: 'e1', eventName: 'X', memberIds: ['alice'], memberCount: 1, maxMembers: 50, excludedUserIds: [], createdAt: Date.now(),
  })));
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

// ---------- reports + removal ----------
const removeCarol = (db) => updateDoc(doc(db, 'groups/g1'), {
  memberIds: ['alice', 'bob'], memberCount: 2, excludedUserIds: ['banned1', 'carol'], lastRemovedUserId: 'carol',
});
test('removal is rejected with fewer than 3 reports', async () => {
  await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'groupReports/g1_carol'), { groupId: 'g1', userId: 'carol', reporterIds: ['alice', 'bob'] }));
  await assertFails(removeCarol(as('alice')));
});
test('removal is allowed with 3 reports', async () => {
  await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'groupReports/g1_carol'), { groupId: 'g1', userId: 'carol', reporterIds: ['alice', 'bob', 'dave'] }));
  await assertSucceeds(removeCarol(as('alice')));
});
test('removal without any report doc is rejected', () => assertFails(removeCarol(as('alice'))));
test('non-member cannot trigger removal', async () => {
  await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'groupReports/g1_carol'), { groupId: 'g1', userId: 'carol', reporterIds: ['alice', 'bob', 'dave'] }));
  await assertFails(removeCarol(as('mallory')));
});
test('LOOPHOLE: removal that also kicks a second person is rejected', async () => {
  await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'groupReports/g1_carol'), { groupId: 'g1', userId: 'carol', reporterIds: ['alice', 'bob', 'dave'] }));
  await assertFails(updateDoc(doc(as('alice'), 'groups/g1'), {
    memberIds: ['alice', 'ghost'], memberCount: 2, excludedUserIds: ['banned1', 'carol'], lastRemovedUserId: 'carol',
  }));
});
test('member can file first report with only themselves as reporter', () =>
  assertSucceeds(setDoc(doc(as('alice'), 'groupReports/g1_carol'), { groupId: 'g1', userId: 'carol', reporterIds: ['alice'] })));
test('cannot create a tally pre-filled with fake reporters', () =>
  assertFails(setDoc(doc(as('alice'), 'groupReports/g1_carol'), { groupId: 'g1', userId: 'carol', reporterIds: ['alice', 'x', 'y'] })));
test('non-member cannot report', () =>
  assertFails(setDoc(doc(as('mallory'), 'groupReports/g1_carol'), { groupId: 'g1', userId: 'carol', reporterIds: ['mallory'] })));
test('same reporter cannot be counted twice', async () => {
  await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'groupReports/g1_carol'), { groupId: 'g1', userId: 'carol', reporterIds: ['alice'] }));
  await assertFails(updateDoc(doc(as('alice'), 'groupReports/g1_carol'), { reporterIds: ['alice', 'alice'] }));
});
test('second distinct reporter is accepted', async () => {
  await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'groupReports/g1_carol'), { groupId: 'g1', userId: 'carol', reporterIds: ['alice'] }));
  await assertSucceeds(updateDoc(doc(as('bob'), 'groupReports/g1_carol'), { reporterIds: ['alice', 'bob'] }));
});
test('reported person cannot look up reports about themselves', () =>
  assertFails(getDoc(doc(as('carol'), 'groupReports/g1_carol'))));
test('LOOPHOLE: target cannot add themselves to an existing tally', async () => {
  await env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), 'groupReports/g1_carol'), { groupId: 'g1', userId: 'carol', reporterIds: ['alice'] }));
  await assertFails(updateDoc(doc(as('carol'), 'groupReports/g1_carol'), { reporterIds: ['alice', 'carol'] }));
});
test('tally cannot grow after the target has left the group', async () => {
  await env.withSecurityRulesDisabled(async (c) => {
    await setDoc(doc(c.firestore(), 'groupReports/g1_carol'), { groupId: 'g1', userId: 'carol', reporterIds: ['alice'] });
    await updateDoc(doc(c.firestore(), 'groups/g1'), { memberIds: ['alice', 'bob'], memberCount: 2 });
  });
  await assertFails(updateDoc(doc(as('bob'), 'groupReports/g1_carol'), { reporterIds: ['alice', 'bob'] }));
});
test('full report about a non-member is rejected', () =>
  assertFails(addDoc(collection(as('alice'), 'reports'), { ...goodReport('alice'), reportedUserId: 'stranger' })));
test('cannot report yourself', () =>
  assertFails(setDoc(doc(as('alice'), 'groupReports/g1_alice'), { groupId: 'g1', userId: 'alice', reporterIds: ['alice'] })));
const goodReport = (rid) => ({ groupId: 'g1', reporterId: rid, reportedUserId: 'carol', reportedName: 'carol', reason: 'spam', messageId: null, messageText: null, createdAt: Date.now() });
test('valid report is accepted and unreadable', async () => {
  const ref = await assertSucceeds(addDoc(collection(as('alice'), 'reports'), goodReport('alice')));
  await assertFails(getDoc(doc(as('alice'), 'reports', ref.id)));
});
test('report from a non-member is rejected', () => assertFails(addDoc(collection(as('mallory'), 'reports'), goodReport('mallory'))));
test('report with huge message text is rejected', () =>
  assertFails(addDoc(collection(as('alice'), 'reports'), { ...goodReport('alice'), messageText: 'x'.repeat(501) })));

// ---------- messages ----------
const msg = (uid, extra = {}) => ({ senderId: uid, senderName: uid, text: 'hi', sentAt: Date.now(), ...extra });
test('member can send a message', () => assertSucceeds(addDoc(collection(as('alice'), 'groups/g1/messages'), msg('alice'))));
test('non-member cannot send or read', async () => {
  await assertFails(addDoc(collection(as('mallory'), 'groups/g1/messages'), msg('mallory')));
  await assertFails(getDocs(collection(as('mallory'), 'groups/g1/messages')));
});
test('cannot send as another user', () => assertFails(addDoc(collection(as('alice'), 'groups/g1/messages'), msg('bob'))));
test('LOOPHOLE: fake timestamp is rejected', () =>
  assertFails(addDoc(collection(as('alice'), 'groups/g1/messages'), msg('alice', { sentAt: Date.now() + 86400000 * 365 }))));
test('message with extra fields is rejected', () =>
  assertFails(addDoc(collection(as('alice'), 'groups/g1/messages'), msg('alice', { pinned: true }))));
test('messages are immutable', async () => {
  const ref = await addDoc(collection(as('alice'), 'groups/g1/messages'), msg('alice'));
  await assertFails(updateDoc(doc(as('alice'), 'groups/g1/messages', ref.id), { text: 'edited' }));
  await assertFails(deleteDoc(doc(as('alice'), 'groups/g1/messages', ref.id)));
});
test('removed member can no longer read the chat', async () => {
  await env.withSecurityRulesDisabled((c) => updateDoc(doc(c.firestore(), 'groups/g1'), { memberIds: ['alice', 'bob'], memberCount: 2 }));
  await assertFails(getDocs(collection(as('carol'), 'groups/g1/messages')));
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
test('creator can delete their own community event', async () => {
  const ref = await addDoc(collection(as('alice'), 'events'), goodEvent('alice'));
  await assertSucceeds(deleteDoc(doc(as('alice'), 'events', ref.id)));
});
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
test('APP REPLAY: create event, then toggle interest on the brand-new event (stats doc does not exist yet)', async () => {
  const db = as('alice');
  const ref = await assertSucceeds(addDoc(collection(db, 'events'), goodEvent('alice')));
  await assertSucceeds(appToggleInterest(db, ref.id, 'alice'));
  await assertSucceeds(appToggleInterest(db, ref.id, 'alice')); // and back off again
});
test('APP REPLAY: weekly event with schedule and a cover photo', async () => {
  const db = as('alice');
  const e = { ...goodEvent('alice'), schedule: { weekday: 3, hour: 18, minute: 30 }, imageData: 'data:image/jpeg;base64,' + 'A'.repeat(200000) };
  await assertSucceeds(addDoc(collection(db, 'events'), e));
});
test('APP REPLAY: toggle interest on a built-in event that has no stats doc yet', () =>
  assertSucceeds(appToggleInterest(as('dave'), 'e7', 'dave')));
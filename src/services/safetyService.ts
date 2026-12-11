import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  increment,
  onSnapshot,
  runTransaction,
  setDoc,
  Unsubscribe,
} from 'firebase/firestore';
import { db } from './firebase';

export type ReportReason = 'spam' | 'harassment' | 'unsafe' | 'inappropriate' | 'other';

export const REPORT_REASONS: { key: ReportReason; label: string; hint: string }[] = [
  { key: 'harassment', label: 'Harassment or hate', hint: 'Bullying, threats against a person, slurs' },
  { key: 'unsafe', label: 'Unsafe or threatening', hint: 'Violence, pressure to meet privately, asking for an address' },
  { key: 'spam', label: 'Spam or scam', hint: 'Ads, links, asking for money' },
  { key: 'inappropriate', label: 'Inappropriate content', hint: 'Sexual or graphic content' },
  { key: 'other', label: 'Something else', hint: "Anything that doesn't feel right" },
];

/** Reports from this many different members remove someone from a group (from the product brief). */
export const REMOVAL_THRESHOLD = 3;

export type ReportInput = {
  groupId: string;
  reporterId: string;
  reportedUserId: string;
  reportedName: string;
  reason: ReportReason;
  messageId?: string;
  messageText?: string;
};

export type ReportOutcome = { reportCount: number; removed: boolean; alreadyReported: boolean };

/**
 * Reports a member. Each member can report a given person once per group; when REMOVAL_THRESHOLD
 * different members have reported them, they're removed from the group and can't rejoin it.
 */
export async function reportMember(input: ReportInput): Promise<ReportOutcome> {
  if (!db) throw new Error('Firebase is not configured.');
  const firestore = db;
  const key = `${input.groupId}_${input.reportedUserId}`;
  const tallyRef = doc(firestore, 'groupReports', key);

  // 1. Count this reporter once (deterministic doc id, one entry per reporter).
  const { reportCount, alreadyReported } = await runTransaction(firestore, async (tx) => {
    const snap = await tx.get(tallyRef);
    if (!snap.exists()) {
      tx.set(tallyRef, { groupId: input.groupId, userId: input.reportedUserId, reporterIds: [input.reporterId] });
      return { reportCount: 1, alreadyReported: false };
    }
    const ids = (snap.data().reporterIds as string[]) ?? [];
    if (ids.includes(input.reporterId)) return { reportCount: ids.length, alreadyReported: true };
    tx.update(tallyRef, { reporterIds: arrayUnion(input.reporterId) });
    return { reportCount: ids.length + 1, alreadyReported: false };
  });

  // 2. Keep the full report (reason + the message) for later review in the Firebase console.
  if (!alreadyReported) {
    await addDoc(collection(firestore, 'reports'), {
      groupId: input.groupId,
      reporterId: input.reporterId,
      reportedUserId: input.reportedUserId,
      reportedName: input.reportedName,
      reason: input.reason,
      messageId: input.messageId ?? null,
      messageText: input.messageText?.slice(0, 500) ?? null,
      createdAt: Date.now(),
    });
  }

  // 3. Enough different reporters: remove them from the group.
  let removed = false;
  if (reportCount >= REMOVAL_THRESHOLD) removed = await removeReportedMember(input.groupId, input.reportedUserId);
  return { reportCount, removed, alreadyReported };
}

async function removeReportedMember(groupId: string, userId: string): Promise<boolean> {
  if (!db) return false;
  const firestore = db;
  const ref = doc(firestore, 'groups', groupId);
  return runTransaction(firestore, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return false;
    const memberIds = (snap.data().memberIds as string[]) ?? [];
    if (!memberIds.includes(userId)) return true; // already gone
    tx.update(ref, {
      memberIds: arrayRemove(userId),
      memberCount: increment(-1),
      excludedUserIds: arrayUnion(userId),
      lastRemovedUserId: userId, // lets the security rules verify which member is being removed
    });
    return true;
  });
}

// ---------- Blocking ----------

export type BlockedUser = { id: string; name: string };

export async function blockUser(ownerId: string, blockedId: string, blockedName: string): Promise<void> {
  if (!db) return;
  await setDoc(doc(db, 'users', ownerId, 'blocks', blockedId), { name: blockedName, blockedAt: Date.now() });
}

export async function unblockUser(ownerId: string, blockedId: string): Promise<void> {
  if (!db) return;
  await deleteDoc(doc(db, 'users', ownerId, 'blocks', blockedId));
}

export function subscribeToBlocks(ownerId: string, callback: (blocked: BlockedUser[]) => void): Unsubscribe {
  if (!db) {
    callback([]);
    return () => {};
  }
  return onSnapshot(
    collection(db, 'users', ownerId, 'blocks'),
    (snap) => callback(snap.docs.map((d) => ({ id: d.id, name: (d.data().name as string) ?? 'Blocked user' }))),
    (error) => {
      console.warn('subscribeToBlocks failed', error);
      callback([]);
    },
  );
}

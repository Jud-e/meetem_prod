import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  setDoc,
  Unsubscribe,
} from 'firebase/firestore';
import { apiFetch } from './api';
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

export type ReportOutcome = { removed: boolean; alreadyReported: boolean };

/**
 * Reports a member through the MeetEm server. Each member can report a given person once per group; when
 * REMOVAL_THRESHOLD different members have reported them, the server removes them from the group.
 */
export async function reportMember(input: ReportInput): Promise<ReportOutcome> {
  const res = await apiFetch<{ alreadyReported: boolean; removed: boolean }>(
    `/groups/${encodeURIComponent(input.groupId)}/reports`,
    {
      method: 'POST',
      body: {
        reportedUserId: input.reportedUserId,
        reason: input.reason,
        messageId: input.messageId ?? null,
        messageText: input.messageText?.slice(0, 500) ?? null,
      },
    },
  );
  return { removed: res.removed, alreadyReported: res.alreadyReported };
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
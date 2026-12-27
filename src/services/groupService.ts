import {
  collection,
  doc,
  onSnapshot,
  query,
  where,
  runTransaction,
  arrayUnion,
  arrayRemove,
  increment,
  Unsubscribe,
} from 'firebase/firestore';
import { apiFetch } from './api';
import { db } from './firebase';
import { Group, GROUP_CAPACITY, GROUP_MIN_SIZE, groupLimit } from '../types/models';

/** Live-subscribes to every group for [eventId], fullest-first (dense-fill). */
export function subscribeToGroupsForEvent(eventId: string, callback: (groups: Group[]) => void): Unsubscribe {
  if (!db) {
    callback([]);
    return () => {};
  }

  const groupsCol = collection(db, 'groups');
  // Filter only — sort client-side so we don't need a Firestore composite index.
  const q = query(groupsCol, where('eventId', '==', eventId));
  return onSnapshot(
    q,
    (snapshot) => {
      const groups = snapshot.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<Group, 'id'>) }))
        .sort((a, b) => b.memberCount - a.memberCount);
      callback(groups);
    },
    (error) => {
      console.warn('subscribeToGroupsForEvent failed', error);
      callback([]);
    },
  );
}

/**
 * Starts a group through the backend, which enforces the size limits and the "3 interested" rule for
 * community events. Throws ApiError (use friendlyError for a message). Returns the new group id.
 */
export async function createGroup(eventId: string, eventName: string, maxMembers: number = GROUP_CAPACITY): Promise<string> {
  const size = Math.min(GROUP_CAPACITY, Math.max(GROUP_MIN_SIZE, Math.round(maxMembers)));
  const res = await apiFetch<{ id: string }>(`/events/${encodeURIComponent(eventId)}/groups`, {
    method: 'POST',
    body: { eventName, maxMembers: size },
  });
  return res.id;
}

/**
 * Returns true if the user is now (or already was) a member.
 * Returns false if the group is full or the user previously left with
 * "don't rejoin". Uses a transaction so two simultaneous joins can't both
 * squeeze past the 20-member cap.
 */
export async function joinGroup(groupId: string, userId: string): Promise<boolean> {
  if (!db) return false;
  const ref = doc(db, 'groups', groupId);
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return false;
    const group = snap.data() as Group;

    if (group.memberIds.includes(userId)) return true; // already a member — no-op
    if (group.excludedUserIds.includes(userId)) return false;
    if (group.memberCount >= groupLimit(group)) return false;

    tx.update(ref, {
      memberIds: arrayUnion(userId),
      memberCount: increment(1),
    });
    return true;
  });
}

export async function leaveGroup(groupId: string, userId: string, dontRejoin: boolean): Promise<void> {
  if (!db) return;
  const ref = doc(db, 'groups', groupId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const group = snap.data() as Group;
    if (!group.memberIds.includes(userId)) return;

    tx.update(ref, {
      memberIds: arrayRemove(userId),
      memberCount: increment(-1),
      ...(dontRejoin ? { excludedUserIds: arrayUnion(userId) } : {}),
    });
  });
}

/** Live-subscribes to every group [userId] has joined, most recently created first. */
export function subscribeToMyGroups(userId: string, callback: (groups: Group[]) => void): Unsubscribe {
  if (!db) {
    callback([]);
    return () => {};
  }
  // Filter only — sort client-side so we don't need a Firestore composite index.
  const q = query(collection(db, 'groups'), where('memberIds', 'array-contains', userId));
  return onSnapshot(
    q,
    (snapshot) => {
      const groups = snapshot.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<Group, 'id'>) }))
        .sort((a, b) => b.createdAt - a.createdAt);
      callback(groups);
    },
    (error) => {
      console.warn('subscribeToMyGroups failed', error);
      callback([]);
    },
  );
}
import { FieldValue, Firestore } from 'firebase-admin/firestore';
import { ClaimResult, FileReportInput, FileReportResult, GroupRecord, NewMessage, ProfileRecord, Store } from './store.js';

/**
 * Firestore-backed store (admin credentials, so Firestore security rules do not apply here).
 * NOT exercised by the automated tests: it needs the Firestore emulator or a real project.
 * Collections used: users/{uid}, usernames/{name}, groups/{id}(/messages), groupReports/{key}, reports.
 */
export class FirestoreStore implements Store {
  constructor(private db: Firestore) {}

  async getProfile(uid: string): Promise<ProfileRecord | null> {
    const snap = await this.db.doc(`users/${uid}`).get();
    return snap.exists ? { username: snap.get('username') as string | undefined } : null;
  }

  async getGroup(groupId: string): Promise<GroupRecord | null> {
    const snap = await this.db.doc(`groups/${groupId}`).get();
    if (!snap.exists) return null;
    return {
      id: snap.id,
      memberIds: (snap.get('memberIds') as string[]) ?? [],
      excludedUserIds: (snap.get('excludedUserIds') as string[]) ?? [],
      eventId: snap.get('eventId') as string | undefined,
    };
  }

  async addMessage(groupId: string, m: NewMessage): Promise<string> {
    const ref = await this.db.collection(`groups/${groupId}/messages`).add({
      senderId: m.senderId,
      senderName: m.senderName,
      text: m.text,
      sentAt: m.sentAt,
    });
    return ref.id;
  }

  async isUsernameAvailable(uid: string, name: string, now: number): Promise<boolean> {
    const snap = await this.db.doc(`usernames/${name}`).get();
    if (!snap.exists) return true;
    const heldUntil = snap.get('heldUntil') as number | undefined;
    if (heldUntil !== undefined) return heldUntil <= now || snap.get('previousOwnerId') === uid;
    return snap.get('ownerId') === uid;
  }

  async claimUsername(uid: string, name: string, now: number, holdMs: number): Promise<ClaimResult> {
    const profileRef = this.db.doc(`users/${uid}`);
    const nameRef = this.db.doc(`usernames/${name}`);
    return this.db.runTransaction(async (tx) => {
      const [profileSnap, nameSnap] = await Promise.all([tx.get(profileRef), tx.get(nameRef)]);
      if (nameSnap.exists) {
        const heldUntil = nameSnap.get('heldUntil') as number | undefined;
        if (heldUntil !== undefined) {
          const free = heldUntil <= now || nameSnap.get('previousOwnerId') === uid;
          if (!free) return { status: 'held' } as const;
        } else {
          return nameSnap.get('ownerId') === uid ? ({ status: 'same', name } as const) : ({ status: 'taken' } as const);
        }
      }
      const old = profileSnap.exists ? (profileSnap.get('username') as string | undefined) : undefined;
      if (old && old !== name) {
        // Hold the old name so nobody (including a reported person) can instantly take it or a look-alike swap.
        tx.set(this.db.doc(`usernames/${old}`), { ownerId: uid, heldUntil: now + holdMs, previousOwnerId: uid });
      }
      tx.set(nameRef, { ownerId: uid, claimedAt: now });
      tx.set(profileRef, { username: name }, { merge: true });
      return { status: 'ok', name } as const;
    });
  }

  async fileReport(input: FileReportInput): Promise<FileReportResult> {
    const tallyRef = this.db.doc(`groupReports/${input.groupId}_${input.reportedUserId}`);
    const reportRef = this.db.collection('reports').doc();
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(tallyRef);
      const ids = snap.exists ? ((snap.get('reporterIds') as string[]) ?? []) : [];
      if (ids.includes(input.reporterId)) return { alreadyReported: true, reportCount: ids.length };
      if (snap.exists) tx.update(tallyRef, { reporterIds: FieldValue.arrayUnion(input.reporterId) });
      else tx.set(tallyRef, { groupId: input.groupId, userId: input.reportedUserId, reporterIds: [input.reporterId] });
      tx.set(reportRef, {
        groupId: input.groupId,
        reporterId: input.reporterId,
        reportedUserId: input.reportedUserId,
        reportedName: input.reportedName,
        reason: input.reason,
        messageId: input.messageId,
        messageText: input.messageText,
        createdAt: input.now,
      });
      return { alreadyReported: false, reportCount: ids.length + 1 };
    });
  }

  async removeMember(groupId: string, uid: string): Promise<boolean> {
    const ref = this.db.doc(`groups/${groupId}`);
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return false;
      const members = (snap.get('memberIds') as string[]) ?? [];
      if (!members.includes(uid)) return false;
      tx.update(ref, {
        memberIds: FieldValue.arrayRemove(uid),
        memberCount: FieldValue.increment(-1),
        excludedUserIds: FieldValue.arrayUnion(uid),
        lastRemovedUserId: uid,
      });
      return true;
    });
  }
}

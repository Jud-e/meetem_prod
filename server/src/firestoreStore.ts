import { updateCounts, Kind } from './chatActions.js';
import type { Arrival } from './store.js';
import { FieldValue, Firestore } from 'firebase-admin/firestore';
import { EventPatch, ReportRow, UserSummary, EventInfo, HostStats, NewEvent, NewGroup, PushTarget, ClaimResult, FileReportInput, FileReportResult, GroupRecord, NewMessage, ProfileRecord, Store } from './store.js';

/**
 * Firestore-backed store (admin credentials, so Firestore security rules do not apply here).
 * NOT exercised by the automated tests: it needs the Firestore emulator or a real project.
 * Collections used: users/{uid}, usernames/{name}, groups/{id}(/messages), groupReports/{key}, reports.
 */
export class FirestoreStore implements Store {
  constructor(private db: Firestore) {}

  async blockedBy(uid: string) {
    return (await this.db.collection('users/' + uid + '/blocks').select().get()).docs.map(d => d.id);
  }
  private arrivalRef(uid: string, groupId: string, start: number) {
    return this.db.collection('users/' + uid + '/arrivals').doc(groupId + '_' + start);
  }
  async setRecognition(uid: string, enabled: boolean) {
    await this.db.doc('users/' + uid).set({ familiarFaces: enabled }, { merge: true });
  }
  async optedIn(uids: string[]) {
    if (!uids.length) return [];
    const docs = await this.db.getAll(...uids.map(uid => this.db.doc('users/' + uid)),
      { fieldMask: ['familiarFaces', 'banned'] });
    return docs.filter(d => d.get('familiarFaces') === true && !d.get('banned')).map(d => d.id);
  }
  async arrivalHistory(uid: string) {
    const rows = await this.db.collection('users/' + uid + '/arrivals').where('status', '==', 'arrived').get();
    return rows.docs.map(d => d.data() as Arrival);
  }
  async putArrival(uid: string, row: Arrival) {
    await this.arrivalRef(uid, row.groupId, row.start).set(row);
  }
  async arrivals(uids: string[], groupId: string, start: number) {
    const result = new Map<string, Arrival>();
    if (!uids.length) return result;
    const docs = await this.db.getAll(...uids.map(uid => this.arrivalRef(uid, groupId, start)));
    docs.forEach((d, i) => { if (d.exists) result.set(uids[i]!, d.data() as Arrival); });
    return result;
  }

  async getProfile(uid: string): Promise<ProfileRecord | null> {
    const snap = await this.db.doc(`users/${uid}`).get();
    return snap.exists
      ? {
          username: snap.get('username') as string | undefined,
          verified: snap.get('verified') === true,
          strikes: (snap.get('strikes') as number | undefined) ?? 0,
          banned: snap.get('banned') === true,
        }
      : null;
  }

  async getGroup(groupId: string): Promise<GroupRecord | null> {
    const snap = await this.db.doc(`groups/${groupId}`).get();
    if (!snap.exists) return null;
    return {
      id: snap.id,
      memberIds: (snap.get('memberIds') as string[]) ?? [],
      excludedUserIds: (snap.get('excludedUserIds') as string[]) ?? [],
      eventId: snap.get('eventId') as string | undefined,
      eventName: snap.get('eventName') as string | undefined,
      maxMembers: snap.get('maxMembers') as number | undefined,
    };
  }

  async choose(group: string, message: string, uid: string, kind: Kind, index: number) {
    const doc = this.db.doc('groups/' + group + '/messages/' + message);
    const choice = this.db.doc('users/' + uid + '/chatChoices/' + group + '/' + kind + '/' + message);
    return this.db.runTransaction(async tx => {
      const [m, current, membership] = await tx.getAll(doc, choice, this.db.doc('groups/' + group));
      if (!m?.exists || !membership?.get('memberIds')?.includes(uid)) return null;
      const next = updateCounts(m.data() as NewMessage, kind, index, current?.get('index'));
      if (!next) return null;
      tx.update(doc, { [kind]: next.counts });
      if (next.selected === null) tx.delete(choice);
      else tx.set(choice, { index });
      return { selected: next.selected };
    });
  }

  async setMuted(uid: string, group: string, muted: boolean) {
    const doc = this.db.doc('users/' + uid + '/mutedGroups/' + group);
    if (muted) await doc.set({ muted });
    else await doc.delete();
  }

  async mutedUsers(uids: string[], group: string) {
    if (!uids.length) return [];
    const docs = await this.db.getAll(...uids.map(uid => this.db.doc('users/' + uid + '/mutedGroups/' + group)));
    return docs.filter(d => d.exists).map(d => d.ref.parent.parent!.id);
  }

  async addMessage(groupId: string, m: NewMessage): Promise<string> {
    const ref = await this.db.collection(`groups/${groupId}/messages`).add({
      senderId: m.senderId,
      senderName: m.senderName,
      text: m.text,
      sentAt: m.sentAt,
      ...(m.replyTo ? { replyTo: m.replyTo } : {}),
      ...(m.votes ? { votes: m.votes } : {}),
      ...(m.imageData ? { imageData: m.imageData } : {}),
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

  async deleteUserData(uid: string, now: number, holdMs: number): Promise<void> {
    const db = this.db;

    // 1. Hold the username so it can't be grabbed instantly, then remove the profile and blocks.
    const profile = await db.doc(`users/${uid}`).get();
    const name = profile.get('username') as string | undefined;
    if (name) await db.doc(`usernames/${name}`).set({ ownerId: uid, heldUntil: now + holdMs, previousOwnerId: uid });
    await db.recursiveDelete(db.doc(`users/${uid}`)); // includes users/{uid}/blocks

    // 2. Leave every group (keeps any ban list entries: a deleted account can't be "unbanned" into a group).
    const groups = await db.collection('groups').where('memberIds', 'array-contains', uid).get();
    for (const g of groups.docs) {
      await g.ref.update({ memberIds: FieldValue.arrayRemove(uid), memberCount: FieldValue.increment(-1) });
    }

    // 3. Remove interests and take them back out of the per-event tally (never below zero).
    const interests = await db.collection('interests').where('userId', '==', uid).get();
    for (const i of interests.docs) {
      const eventId = (i.get('eventId') as string | undefined) ?? i.id.slice(0, -(uid.length + 1));
      await db.runTransaction(async (tx) => {
        const statsRef = db.doc(`eventStats/${eventId}`);
        const st = await tx.get(statsRef);
        if (st.exists) tx.set(statsRef, { interestCount: Math.max(0, ((st.get('interestCount') as number) ?? 0) - 1) });
        tx.delete(i.ref);
      });
    }

    // 4. Delete events they created (only user-created events carry createdBy).
    const events = await db.collection('events').where('createdBy', '==', uid).get();
    for (const e of events.docs) await e.ref.delete();

    // 5. Anonymise their chat messages. Needs a collection-group index on messages.senderId (see docs/SECURITY.md);
    //    without it Firestore throws with a link to create it. We log and continue so the rest still completes.
    try {
      const msgs = await db.collectionGroup('messages').where('senderId', '==', uid).get();
      for (let i = 0; i < msgs.docs.length; i += 400) {
        const batch = db.batch();
        for (const m of msgs.docs.slice(i, i + 400)) {
          batch.update(m.ref, {
            senderId: 'deleted',
            senderName: 'Deleted user',
            text: '[deleted]',
            imageData: FieldValue.delete(), votes: FieldValue.delete(), reactions: FieldValue.delete(), replyTo: FieldValue.delete(),
          });
        }
        await batch.commit();
      }
    } catch (e) {
      console.error('deleteUserData: could not anonymise messages (missing collection-group index?)', e);
    }
  }

  async purgeReportsBefore(cutoff: number): Promise<number> {
    let removed = 0;
    for (;;) {
      const snap = await this.db.collection('reports').where('createdAt', '<', cutoff).limit(400).get();
      if (snap.empty) return removed;
      const batch = this.db.batch();
      snap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
      removed += snap.size;
    }
  }

  async createEvent(e: NewEvent): Promise<string> {
    const db = this.db;
    const ref = db.collection('events').doc();
    const batch = db.batch();
    batch.set(ref, { ...e, interestCount: 0, isUgc: true }); // includes hostTier
    batch.set(db.doc(`interests/${ref.id}_${e.createdBy}`), { eventId: ref.id, userId: e.createdBy });
    batch.set(db.doc(`eventStats/${ref.id}`), { interestCount: 1 });
    await batch.commit();
    return ref.id;
  }

  async countEventsCreatedSince(uid: string, since: number): Promise<number> {
    // Single-field query (no composite index needed); a person's events are few, so filter in memory.
    const snap = await this.db.collection('events').where('createdBy', '==', uid).get();
    return snap.docs.filter((d) => ((d.get('createdAt') as number) ?? 0) >= since).length;
  }

  async getEventInfo(eventId: string): Promise<EventInfo | null> {
    const [ev, stats] = await Promise.all([this.db.doc(`events/${eventId}`).get(), this.db.doc(`eventStats/${eventId}`).get()]);
    if (!ev.exists) return null;
    return {
      id: ev.id,
      name: (ev.get('name') as string) ?? '',
      isUgc: ev.get('isUgc') === true,
      interestCount: (stats.get('interestCount') as number | undefined) ?? 0,
      createdBy: ev.get('createdBy') as string | undefined,
      category: ev.get('category'),
      schedule: ev.get('schedule'),
      time: ev.get('time') as string | undefined,
      venue: ev.get('venue') as string | undefined,
      lat: ev.get('lat') as number | undefined,
      lng: ev.get('lng') as number | undefined,
      cancelled: ev.get('cancelled') === true,
      hidden: ev.get('hidden') === true,
    };
  }

  async createGroup(g: NewGroup): Promise<string> {
    const ref = await this.db.collection('groups').add({
      eventId: g.eventId,
      eventName: g.eventName,
      memberIds: [g.creatorId],
      memberCount: 1,
      maxMembers: g.maxMembers,
      excludedUserIds: [],
      createdAt: g.now,
    });
    return ref.id;
  }

  async getHostStats(uid: string, nowIso: string): Promise<HostStats> {
    const snap = await this.db.collection('events').where('createdBy', '==', uid).get();
    // ISO timestamps compare correctly as strings.
    const past = snap.docs.filter((d) => typeof d.get('time') === 'string' && (d.get('time') as string) < nowIso).length;
    return { eventsCreated: snap.size, pastEvents: past };
  }

  async addStrike(uid: string): Promise<void> {
    await this.db.doc(`users/${uid}`).set({ strikes: FieldValue.increment(1) }, { merge: true });
  }

  async addPushToken(uid: string, token: string): Promise<void> {
    const db = this.db;
    // A device belongs to one account at a time: take the token away from anyone else who had it.
    const others = await db.collection('users').where('pushTokens', 'array-contains', token).get();
    for (const d of others.docs) {
      if (d.id !== uid) await d.ref.update({ pushTokens: FieldValue.arrayRemove(token) });
    }
    await db.runTransaction(async (tx) => {
      const ref = db.doc(`users/${uid}`);
      const snap = await tx.get(ref);
      const current = ((snap.get('pushTokens') as string[] | undefined) ?? []).filter((t) => t !== token);
      tx.set(ref, { pushTokens: [...current, token].slice(-5) }, { merge: true });
    });
  }

  async removePushToken(uid: string, token: string): Promise<void> {
    await this.db.doc(`users/${uid}`).set({ pushTokens: FieldValue.arrayRemove(token) }, { merge: true });
  }

  async getPushTargets(uids: string[]): Promise<PushTarget[]> {
    if (uids.length === 0) return [];
    const snaps = await this.db.getAll(...uids.map((u) => this.db.doc(`users/${u}`)));
    return snaps.flatMap((s) => ((s.get('pushTokens') as string[] | undefined) ?? []).map((token) => ({ uid: s.id, token })));
  }

  async blockersOf(senderId: string, recipientUids: string[]): Promise<string[]> {
    if (recipientUids.length === 0) return [];
    const snaps = await this.db.getAll(...recipientUids.map((r) => this.db.doc(`users/${r}/blocks/${senderId}`)));
    return recipientUids.filter((_, i) => snaps[i]!.exists);
  }

  async updateEvent(eventId: string, patch: EventPatch, now: number): Promise<void> {
    const data: Record<string, unknown> = { updatedAt: now };
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) data[k] = FieldValue.delete();
      else if (v !== undefined) data[k] = v;
    }
    await this.db.doc(`events/${eventId}`).update(data);
  }

  async cancelEvent(eventId: string, now: number): Promise<void> {
    await this.db.doc(`events/${eventId}`).update({ cancelled: true, cancelledAt: now });
  }

  async getGroupsForEvent(eventId: string): Promise<GroupRecord[]> {
    const snap = await this.db.collection('groups').where('eventId', '==', eventId).get();
    return snap.docs.map((d) => ({
      id: d.id,
      memberIds: (d.get('memberIds') as string[]) ?? [],
      excludedUserIds: (d.get('excludedUserIds') as string[]) ?? [],
      eventId,
      eventName: d.get('eventName') as string | undefined,
    }));
  }

  // ---- moderation ----
  async listReports(opts: { status: 'open' | 'resolved' | 'all'; limit: number }): Promise<ReportRow[]> {
    // Newest first. Reports without a status count as open. Filtered in memory (a few hundred at most).
    const snap = await this.db.collection('reports').orderBy('createdAt', 'desc').limit(500).get();
    const rows = snap.docs.map((d): ReportRow => ({
      id: d.id,
      groupId: d.get('groupId') as string,
      reporterId: d.get('reporterId') as string,
      reportedUserId: d.get('reportedUserId') as string,
      reportedName: (d.get('reportedName') as string) ?? '',
      reason: d.get('reason') as string,
      messageId: (d.get('messageId') as string | null) ?? null,
      messageText: (d.get('messageText') as string | null) ?? null,
      createdAt: d.get('createdAt') as number,
      status: d.get('status') === 'resolved' ? 'resolved' : 'open',
      ...(d.get('resolution') ? { resolution: d.get('resolution') as string } : {}),
    }));
    return rows.filter((r) => opts.status === 'all' || r.status === opts.status).slice(0, opts.limit);
  }

  async resolveReport(reportId: string, note: string, now: number): Promise<boolean> {
    const ref = this.db.doc(`reports/${reportId}`);
    if (!(await ref.get()).exists) return false;
    await ref.update({ status: 'resolved', resolution: note, resolvedAt: now });
    return true;
  }

  async findUidByUsername(name: string): Promise<string | null> {
    const snap = await this.db.doc(`usernames/${name}`).get();
    if (!snap.exists || snap.get('heldUntil') !== undefined) return null;
    return (snap.get('ownerId') as string) ?? null;
  }

  async getUserSummary(uid: string): Promise<UserSummary> {
    const db = this.db;
    const [profile, groups, events, reports] = await Promise.all([
      db.doc(`users/${uid}`).get(),
      db.collection('groups').where('memberIds', 'array-contains', uid).get(),
      db.collection('events').where('createdBy', '==', uid).get(),
      db.collection('reports').where('reportedUserId', '==', uid).get(),
    ]);
    return {
      uid,
      ...(profile.get('username') ? { username: profile.get('username') as string } : {}),
      verified: profile.get('verified') === true,
      banned: profile.get('banned') === true,
      strikes: (profile.get('strikes') as number | undefined) ?? 0,
      groupIds: groups.docs.map((g) => g.id),
      eventsCreated: events.size,
      reportsAgainst: reports.size,
      distinctReporters: new Set(reports.docs.map((r) => r.get('reporterId') as string)).size,
    };
  }

  async setBanned(uid: string, banned: boolean): Promise<void> {
    await this.db.doc(`users/${uid}`).set({ banned }, { merge: true });
  }
  async setVerified(uid: string, verified: boolean): Promise<void> {
    await this.db.doc(`users/${uid}`).set({ verified }, { merge: true });
  }
  async clearStrikes(uid: string): Promise<void> {
    await this.db.doc(`users/${uid}`).set({ strikes: 0 }, { merge: true });
  }

  async removeFromAllGroups(uid: string): Promise<number> {
    const groups = await this.db.collection('groups').where('memberIds', 'array-contains', uid).get();
    for (const g of groups.docs) {
      await g.ref.update({ memberIds: FieldValue.arrayRemove(uid), memberCount: FieldValue.increment(-1) });
    }
    return groups.size;
  }

  async setEventHidden(eventId: string, hidden: boolean, reason: string, now: number): Promise<boolean> {
    const ref = this.db.doc(`events/${eventId}`);
    if (!(await ref.get()).exists) return false;
    await ref.update(hidden ? { hidden: true, hiddenReason: reason, hiddenAt: now } : { hidden: false, hiddenReason: FieldValue.delete() });
    return true;
  }

  async hideEventsBy(uid: string, reason: string, now: number): Promise<number> {
    const snap = await this.db.collection('events').where('createdBy', '==', uid).get();
    for (const d of snap.docs) await d.ref.update({ hidden: true, hiddenReason: reason, hiddenAt: now });
    return snap.size;
  }

  async removeMessage(groupId: string, messageId: string): Promise<boolean> {
    const ref = this.db.doc(`groups/${groupId}/messages/${messageId}`);
    if (!(await ref.get()).exists) return false;
    await ref.update({ text: '[removed by a moderator]', imageData: FieldValue.delete(), votes: FieldValue.delete(), reactions: FieldValue.delete(), replyTo: FieldValue.delete(), removedByModerator: true });
    return true;
  }
}
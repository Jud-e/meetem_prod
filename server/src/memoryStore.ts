import { EventInfo, NewEvent, NewGroup, ClaimResult, FileReportInput, FileReportResult, GroupRecord, NewMessage, ProfileRecord, Store } from './store.js';

type UsernameDoc = { ownerId: string; heldUntil?: number; previousOwnerId?: string };

/** In-memory store used by the tests. Behaves like the Firestore store but needs no network. */
export class MemoryStore implements Store {
  profiles = new Map<string, ProfileRecord>();
  groups = new Map<string, GroupRecord>();
  messages: { groupId: string; id: string; message: NewMessage }[] = [];
  usernames = new Map<string, UsernameDoc>();
  tallies = new Map<string, string[]>();
  reports: FileReportInput[] = [];
  events: { id: string; createdBy?: string; createdAt?: number; name?: string; isUgc?: boolean; data?: NewEvent }[] = [];
  interests: { eventId: string; userId: string }[] = [];
  stats = new Map<string, number>();
  blocks = new Map<string, string[]>();
  private seq = 0;

  async getProfile(uid: string) {
    return this.profiles.get(uid) ?? null;
  }
  async getGroup(groupId: string) {
    return this.groups.get(groupId) ?? null;
  }
  async addMessage(groupId: string, message: NewMessage) {
    const id = `m${++this.seq}`;
    this.messages.push({ groupId, id, message });
    return id;
  }

  private status(uid: string, name: string, now: number): 'free' | 'mine' | 'taken' | 'held' {
    const doc = this.usernames.get(name);
    if (!doc) return 'free';
    if (doc.heldUntil !== undefined) {
      if (doc.heldUntil <= now) return 'free';
      return doc.previousOwnerId === uid ? 'free' : 'held';
    }
    return doc.ownerId === uid ? 'mine' : 'taken';
  }

  async isUsernameAvailable(uid: string, name: string, now: number) {
    const s = this.status(uid, name, now);
    return s === 'free' || s === 'mine';
  }

  async claimUsername(uid: string, name: string, now: number, holdMs: number): Promise<ClaimResult> {
    const s = this.status(uid, name, now);
    if (s === 'mine') return { status: 'same', name };
    if (s === 'taken') return { status: 'taken' };
    if (s === 'held') return { status: 'held' };
    const old = this.profiles.get(uid)?.username;
    if (old && old !== name) {
      this.usernames.set(old, { ownerId: uid, heldUntil: now + holdMs, previousOwnerId: uid });
    }
    this.usernames.set(name, { ownerId: uid });
    this.profiles.set(uid, { ...(this.profiles.get(uid) ?? {}), username: name });
    return { status: 'ok', name };
  }

  async fileReport(input: FileReportInput): Promise<FileReportResult> {
    const key = `${input.groupId}_${input.reportedUserId}`;
    const ids = this.tallies.get(key) ?? [];
    if (ids.includes(input.reporterId)) return { alreadyReported: true, reportCount: ids.length };
    ids.push(input.reporterId);
    this.tallies.set(key, ids);
    this.reports.push(input);
    return { alreadyReported: false, reportCount: ids.length };
  }

  async removeMember(groupId: string, uid: string) {
    const g = this.groups.get(groupId);
    if (!g || !g.memberIds.includes(uid)) return false;
    g.memberIds = g.memberIds.filter((m) => m !== uid);
    if (!g.excludedUserIds.includes(uid)) g.excludedUserIds.push(uid);
    return true;
  }

  async deleteUserData(uid: string, now: number, holdMs: number): Promise<void> {
    const name = this.profiles.get(uid)?.username;
    if (name) this.usernames.set(name, { ownerId: uid, heldUntil: now + holdMs, previousOwnerId: uid });
    this.profiles.delete(uid);
    this.blocks.delete(uid);
    for (const g of this.groups.values()) g.memberIds = g.memberIds.filter((m) => m !== uid);
    for (const i of this.interests.filter((x) => x.userId === uid)) {
      this.stats.set(i.eventId, Math.max(0, (this.stats.get(i.eventId) ?? 0) - 1));
    }
    this.interests = this.interests.filter((x) => x.userId !== uid);
    this.events = this.events.filter((e) => e.createdBy !== uid);
    for (const m of this.messages) {
      if (m.message.senderId === uid) {
        m.message = { senderId: 'deleted', senderName: 'Deleted user', text: '[deleted]', sentAt: m.message.sentAt };
      }
    }
  }

  async purgeReportsBefore(cutoff: number): Promise<number> {
    const before = this.reports.length;
    this.reports = this.reports.filter((r) => r.now >= cutoff);
    return before - this.reports.length;
  }

  async createEvent(e: NewEvent): Promise<string> {
    const id = `ev${++this.seq}`;
    this.events.push({ id, createdBy: e.createdBy, createdAt: e.createdAt, name: e.name, isUgc: true, data: e });
    this.interests.push({ eventId: id, userId: e.createdBy });
    this.stats.set(id, 1);
    return id;
  }
  async countEventsCreatedSince(uid: string, since: number): Promise<number> {
    return this.events.filter((e) => e.createdBy === uid && (e.createdAt ?? 0) >= since).length;
  }
  async getEventInfo(eventId: string): Promise<EventInfo | null> {
    const e = this.events.find((x) => x.id === eventId);
    if (!e) return null;
    return { id: e.id, name: e.name ?? '', isUgc: e.isUgc ?? false, interestCount: this.stats.get(e.id) ?? 0 };
  }
  async createGroup(g: NewGroup): Promise<string> {
    const id = `grp${++this.seq}`;
    this.groups.set(id, { id, memberIds: [g.creatorId], excludedUserIds: [], eventId: g.eventId, eventName: g.eventName, maxMembers: g.maxMembers });
    return id;
  }
}
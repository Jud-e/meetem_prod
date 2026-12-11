import { ClaimResult, FileReportInput, FileReportResult, GroupRecord, NewMessage, ProfileRecord, Store } from './store.js';

type UsernameDoc = { ownerId: string; heldUntil?: number; previousOwnerId?: string };

/** In-memory store used by the tests. Behaves like the Firestore store but needs no network. */
export class MemoryStore implements Store {
  profiles = new Map<string, ProfileRecord>();
  groups = new Map<string, GroupRecord>();
  messages: { groupId: string; id: string; message: NewMessage }[] = [];
  usernames = new Map<string, UsernameDoc>();
  tallies = new Map<string, string[]>();
  reports: FileReportInput[] = [];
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
}

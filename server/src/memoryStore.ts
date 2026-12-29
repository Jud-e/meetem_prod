import { updateCounts, Kind } from './chatActions.js';
import type { Arrival } from './store.js';
import { EventPatch, ReportRow, UserSummary, EventInfo, HostStats, NewEvent, NewGroup, PushTarget, ClaimResult, FileReportInput, FileReportResult, GroupRecord, NewMessage, ProfileRecord, Store } from './store.js';

type UsernameDoc = { ownerId: string; heldUntil?: number; previousOwnerId?: string };

/** In-memory store used by the tests. Behaves like the Firestore store but needs no network. */
export class MemoryStore implements Store {
  profiles = new Map<string, ProfileRecord>();
  groups = new Map<string, GroupRecord>();
  messages: { groupId: string; id: string; message: NewMessage }[] = [];
  usernames = new Map<string, UsernameDoc>();
  tallies = new Map<string, string[]>();
  reports: FileReportInput[] = [];
  events: { id: string; createdBy?: string; createdAt?: number; name?: string; isUgc?: boolean; time?: string; data?: NewEvent; cancelled?: boolean; hidden?: boolean; hiddenReason?: string }[] = [];
  reportMeta = new Map<FileReportInput, { id: string; status: 'open' | 'resolved'; resolution?: string }>();
  pushTokens = new Map<string, string[]>();
  interests: { eventId: string; userId: string }[] = [];
  stats = new Map<string, number>();
  blocks = new Map<string, string[]>();
  private seq = 0;

  checkins = new Map<string, Map<string, Arrival>>();
  async blockedBy(uid: string) { return this.blocks.get(uid) ?? []; }
  recognition = new Set<string>();
  async setRecognition(uid: string, enabled: boolean) {
    if (enabled) this.recognition.add(uid);
    else this.recognition.delete(uid);
  }
  async optedIn(uids: string[]) {
    return uids.filter(uid => this.recognition.has(uid) && !this.profiles.get(uid)?.banned);
  }
  async arrivalHistory(uid: string) {
    return [...(this.checkins.get(uid)?.values() ?? [])].filter(row => row.status === 'arrived');
  }
  async putArrival(uid: string, row: Arrival) {
    const rows = this.checkins.get(uid) ?? new Map<string, Arrival>();
    rows.set(row.groupId + '_' + row.start, row);
    this.checkins.set(uid, rows);
  }
  async arrivals(uids: string[], groupId: string, start: number) {
    const result = new Map<string, Arrival>();
    for (const uid of uids) {
      const row = this.checkins.get(uid)?.get(groupId + '_' + start);
      if (row) result.set(uid, row);
    }
    return result;
  }

  async getProfile(uid: string) {
    return this.profiles.get(uid) ?? null;
  }
  async getGroup(groupId: string) {
    return this.groups.get(groupId) ?? null;
  }
  choices = new Map<string, number>();
  muted = new Set<string>();
  async choose(group: string, message: string, uid: string, kind: Kind, index: number) {
    const m = this.messages.find(x => x.groupId === group && x.id === message)?.message;
    const key = [uid, group, message, kind].join('/');
    const next = m && updateCounts(m, kind, index, this.choices.get(key));
    if (!m || !next) return null;
    m[kind] = next.counts;
    if (next.selected === null) this.choices.delete(key);
    else this.choices.set(key, index);
    return { selected: next.selected };
  }
  async setMuted(uid: string, group: string, muted: boolean) {
    if (muted) this.muted.add(uid + '/' + group);
    else this.muted.delete(uid + '/' + group);
  }
  async mutedUsers(uids: string[], group: string) {
    return uids.filter(uid => this.muted.has(uid + '/' + group));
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
    this.reportMeta.set(input, { id: `r${++this.seq}`, status: 'open' });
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
    this.checkins.delete(uid);
    this.recognition.delete(uid);
    this.blocks.delete(uid);
    this.pushTokens.delete(uid);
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
    this.events.push({ id, createdBy: e.createdBy, createdAt: e.createdAt, name: e.name, isUgc: true, time: e.time, data: e });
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
    return {
      id: e.id,
      name: e.name ?? '',
      isUgc: e.isUgc ?? false,
      interestCount: this.stats.get(e.id) ?? 0,
      ...(e.createdBy ? { createdBy: e.createdBy } : {}),
      ...(e.time ? { time: e.time } : {}),
      ...(e.data ? { venue: e.data.venue, category: e.data.category, schedule: e.data.schedule, lat: e.data.lat, lng: e.data.lng } : {}),
      cancelled: e.cancelled === true,
      hidden: e.hidden === true,
    };
  }
  async createGroup(g: NewGroup): Promise<string> {
    const id = `grp${++this.seq}`;
    this.groups.set(id, { id, memberIds: [g.creatorId], excludedUserIds: [], eventId: g.eventId, eventName: g.eventName, maxMembers: g.maxMembers });
    return id;
  }

  async getHostStats(uid: string, nowIso: string): Promise<HostStats> {
    const mine = this.events.filter((e) => e.createdBy === uid);
    return { eventsCreated: mine.length, pastEvents: mine.filter((e) => (e.time ?? '9999') < nowIso).length };
  }
  async addStrike(uid: string): Promise<void> {
    const p = this.profiles.get(uid) ?? {};
    this.profiles.set(uid, { ...p, strikes: (p.strikes ?? 0) + 1 });
  }
  async addPushToken(uid: string, token: string): Promise<void> {
    for (const [u, list] of this.pushTokens) this.pushTokens.set(u, list.filter((t) => t !== token || u === uid));
    const mine = (this.pushTokens.get(uid) ?? []).filter((t) => t !== token);
    this.pushTokens.set(uid, [...mine, token].slice(-5));
  }
  async removePushToken(uid: string, token: string): Promise<void> {
    this.pushTokens.set(uid, (this.pushTokens.get(uid) ?? []).filter((t) => t !== token));
  }
  async getPushTargets(uids: string[]): Promise<PushTarget[]> {
    return uids.flatMap((uid) => (this.pushTokens.get(uid) ?? []).map((token) => ({ uid, token })));
  }
  async blockersOf(senderId: string, recipientUids: string[]): Promise<string[]> {
    return recipientUids.filter((r) => (this.blocks.get(r) ?? []).includes(senderId));
  }

  async updateEvent(eventId: string, patch: EventPatch, _now: number): Promise<void> {
    const e = this.events.find((x) => x.id === eventId);
    if (!e || !e.data) return;
    const d = e.data as unknown as Record<string, unknown>;
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) delete d[k];
      else if (v !== undefined) d[k] = v;
    }
    if (patch.name) e.name = patch.name;
    if (patch.time) e.time = patch.time;
  }
  async cancelEvent(eventId: string, _now: number): Promise<void> {
    const e = this.events.find((x) => x.id === eventId);
    if (e) e.cancelled = true;
  }
  async getGroupsForEvent(eventId: string): Promise<GroupRecord[]> {
    return [...this.groups.values()].filter((g) => g.eventId === eventId);
  }

  // ---- moderation ----
  async listReports(opts: { status: 'open' | 'resolved' | 'all'; limit: number }): Promise<ReportRow[]> {
    const rows = this.reports.map((r): ReportRow => {
      const meta = this.reportMeta.get(r) ?? { id: `legacy-${r.now}`, status: 'open' as const };
      return {
        id: meta.id, groupId: r.groupId, reporterId: r.reporterId, reportedUserId: r.reportedUserId, reportedName: r.reportedName,
        reason: r.reason, messageId: r.messageId, messageText: r.messageText, createdAt: r.now, status: meta.status,
        ...(meta.resolution ? { resolution: meta.resolution } : {}),
      };
    });
    return rows.filter((r) => opts.status === 'all' || r.status === opts.status).sort((a, b) => b.createdAt - a.createdAt).slice(0, opts.limit);
  }
  async resolveReport(reportId: string, note: string, _now: number): Promise<boolean> {
    for (const [, meta] of this.reportMeta) {
      if (meta.id === reportId) {
        meta.status = 'resolved';
        meta.resolution = note;
        return true;
      }
    }
    return false;
  }
  async findUidByUsername(name: string): Promise<string | null> {
    const d = this.usernames.get(name);
    return d && d.heldUntil === undefined ? d.ownerId : null;
  }
  async getUserSummary(uid: string): Promise<UserSummary> {
    const p = this.profiles.get(uid);
    const against = this.reports.filter((r) => r.reportedUserId === uid);
    return {
      uid,
      ...(p?.username ? { username: p.username } : {}),
      verified: p?.verified === true,
      banned: p?.banned === true,
      strikes: p?.strikes ?? 0,
      groupIds: [...this.groups.values()].filter((g) => g.memberIds.includes(uid)).map((g) => g.id),
      eventsCreated: this.events.filter((e) => e.createdBy === uid).length,
      reportsAgainst: against.length,
      distinctReporters: new Set(against.map((r) => r.reporterId)).size,
    };
  }
  async setBanned(uid: string, banned: boolean): Promise<void> {
    this.profiles.set(uid, { ...(this.profiles.get(uid) ?? {}), banned });
  }
  async setVerified(uid: string, verified: boolean): Promise<void> {
    this.profiles.set(uid, { ...(this.profiles.get(uid) ?? {}), verified });
  }
  async clearStrikes(uid: string): Promise<void> {
    this.profiles.set(uid, { ...(this.profiles.get(uid) ?? {}), strikes: 0 });
  }
  async removeFromAllGroups(uid: string): Promise<number> {
    let n = 0;
    for (const g of this.groups.values()) {
      if (g.memberIds.includes(uid)) {
        g.memberIds = g.memberIds.filter((m) => m !== uid);
        n++;
      }
    }
    return n;
  }
  async setEventHidden(eventId: string, hidden: boolean, reason: string, _now: number): Promise<boolean> {
    const e = this.events.find((x) => x.id === eventId);
    if (!e) return false;
    e.hidden = hidden;
    e.hiddenReason = hidden ? reason : undefined;
    return true;
  }
  async hideEventsBy(uid: string, reason: string, _now: number): Promise<number> {
    const mine = this.events.filter((e) => e.createdBy === uid);
    mine.forEach((e) => {
      e.hidden = true;
      e.hiddenReason = reason;
    });
    return mine.length;
  }
  async removeMessage(groupId: string, messageId: string): Promise<boolean> {
    const m = this.messages.find((x) => x.groupId === groupId && x.id === messageId);
    if (!m) return false;
    m.message = { senderId: m.message.senderId, senderName: m.message.senderName, text: '[removed by a moderator]', sentAt: m.message.sentAt };
    return true;
  }
}
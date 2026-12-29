// The only place that knows how data is stored. Routes depend on this interface, so they can be tested
// with the in-memory store and run in production with the Firestore store.

export type GroupRecord = { id: string; memberIds: string[]; excludedUserIds: string[]; eventId?: string; eventName?: string; maxMembers?: number };
export type ProfileRecord = { username?: string; verified?: boolean; strikes?: number; banned?: boolean };

export type NewMessage = { replyTo?: string; votes?: number[]; reactions?: number[]; senderId: string; senderName: string; text: string; sentAt: number; imageData?: string };

export type ClaimResult =
  | { status: 'ok'; name: string }
  | { status: 'same'; name: string }
  | { status: 'taken' }
  | { status: 'held' };

export type FileReportInput = {
  groupId: string;
  reporterId: string;
  reportedUserId: string;
  reportedName: string;
  reason: string;
  messageId: string | null;
  messageText: string | null;
  now: number;
};
export type FileReportResult = { alreadyReported: boolean; reportCount: number };

export type HostTier = 'new' | 'trusted' | 'verified';
export type NewEvent = {
  name: string;
  category: string;
  time: string;
  lat: number;
  lng: number;
  priceCents?: number;
  setting?: 'Indoor' | 'Outdoor' | 'Both';
  venue: string;
  publicPlace: true;
  schedule?: { weekday: number; hour: number; minute: number };
  imageData?: string;
  createdBy: string;
  createdAt: number;
  hostTier: HostTier;
};
export type HostStats = { eventsCreated: number; pastEvents: number };
export type PushTarget = { uid: string; token: string };
export type EventInfo = {
  category?: string;
  schedule?: NewEvent['schedule'];
  id: string;
  name: string;
  isUgc: boolean;
  interestCount: number;
  createdBy?: string;
  time?: string;
  venue?: string;
  lat?: number;
  lng?: number;
  cancelled?: boolean;
  hidden?: boolean;
};
/** Fields a host may change. `null` removes the optional field (weekly repeat, cover photo). */
export type EventPatch = {
  priceCents?: number | null;
  setting?: 'Indoor' | 'Outdoor' | 'Both' | null;

  name?: string;
  category?: string;
  time?: string;
  lat?: number;
  lng?: number;
  venue?: string;
  schedule?: { weekday: number; hour: number; minute: number } | null;
  imageData?: string | null;
};
export type ReportRow = {
  id: string;
  groupId: string;
  reporterId: string;
  reportedUserId: string;
  reportedName: string;
  reason: string;
  messageId: string | null;
  messageText: string | null;
  createdAt: number;
  status: 'open' | 'resolved';
  resolution?: string;
};
export type UserSummary = {
  uid: string;
  username?: string;
  verified: boolean;
  banned: boolean;
  strikes: number;
  groupIds: string[];
  eventsCreated: number;
  reportsAgainst: number;
  distinctReporters: number;
};
export type NewGroup = { eventId: string; eventName: string; creatorId: string; maxMembers: number; now: number };

export type Arrival = {
  status: 'way' | 'late' | 'arrived' | 'out';
  groupId: string; eventId: string; start: number; category: string; updatedAt: number;
};

export interface Store {
  choose(group:string, message:string, uid:string, kind:'votes'|'reactions', index:number):Promise<{selected:number|null}|null>;
  setMuted(uid:string, group:string, muted:boolean):Promise<void>;
  mutedUsers(uids:string[],group:string):Promise<string[]>;
  setRecognition(uid: string, enabled: boolean): Promise<void>;
  optedIn(uids: string[]): Promise<string[]>;
  arrivalHistory(uid: string): Promise<Arrival[]>;
  putArrival(uid: string, row: Arrival): Promise<void>;
  arrivals(uids: string[], groupId: string, start: number): Promise<Map<string, Arrival>>;
  blockedBy(uid: string): Promise<string[]>;
  getProfile(uid: string): Promise<ProfileRecord | null>;
  getGroup(groupId: string): Promise<GroupRecord | null>;
  addMessage(groupId: string, message: NewMessage): Promise<string>;
  /** Atomically claim `name` for `uid`, releasing their previous name into a hold period. */
  claimUsername(uid: string, name: string, now: number, holdMs: number): Promise<ClaimResult>;
  isUsernameAvailable(uid: string, name: string, now: number): Promise<boolean>;
  /** Records the report once per (group, reporter, target) and updates the tally. */
  fileReport(input: FileReportInput): Promise<FileReportResult>;
  /** Removes the member and bans them from rejoining. Returns false if they were already gone. */
  removeMember(groupId: string, uid: string): Promise<boolean>;
  /**
   * Erases a person's data: profile + blocks, memberships, interests (and their tally contribution), their own
   * events, and anonymises their chat messages. Their username is held (not freed) so nobody can instantly
   * impersonate them. Reports filed about/by them are kept for safety and abuse handling.
   */
  deleteUserData(uid: string, now: number, holdMs: number): Promise<void>;
  /** Creates a community event and, in the same commit, the creator's own interest (tally = 1). Returns the id. */
  createEvent(event: NewEvent): Promise<string>;
  /** How many events this person created at or after `since` (ms). */
  countEventsCreatedSince(uid: string, since: number): Promise<number>;
  /** Event record from the database, or null for built-in events that only exist inside the app. */
  getEventInfo(eventId: string): Promise<EventInfo | null>;
  createGroup(group: NewGroup): Promise<string>;
  /** How many events this person has created, and how many of those have already taken place. */
  getHostStats(uid: string, nowIso: string): Promise<HostStats>;
  /** Adds one strike (a removal from a group after reports) to the person's record. */
  addStrike(uid: string): Promise<void>;
  /** Saves a device push token for `uid` (a token belongs to one account at a time; at most 5 per person). */
  addPushToken(uid: string, token: string): Promise<void>;
  removePushToken(uid: string, token: string): Promise<void>;
  getPushTargets(uids: string[]): Promise<PushTarget[]>;
  /** Which of `recipientUids` have blocked `senderId`. */
  blockersOf(senderId: string, recipientUids: string[]): Promise<string[]>;
  /** Changes an event the host owns. */
  updateEvent(eventId: string, patch: EventPatch, now: number): Promise<void>;
  cancelEvent(eventId: string, now: number): Promise<void>;
  getGroupsForEvent(eventId: string): Promise<GroupRecord[]>;

  // ---- Moderation (used by the admin command line tool) ----
  listReports(opts: { status: 'open' | 'resolved' | 'all'; limit: number }): Promise<ReportRow[]>;
  resolveReport(reportId: string, note: string, now: number): Promise<boolean>;
  findUidByUsername(name: string): Promise<string | null>;
  getUserSummary(uid: string): Promise<UserSummary>;
  setBanned(uid: string, banned: boolean): Promise<void>;
  setVerified(uid: string, verified: boolean): Promise<void>;
  clearStrikes(uid: string): Promise<void>;
  /** Takes the person out of every group they are in (no ban list entry). Returns how many groups. */
  removeFromAllGroups(uid: string): Promise<number>;
  setEventHidden(eventId: string, hidden: boolean, reason: string, now: number): Promise<boolean>;
  /** Hides every event the person created. Returns how many. */
  hideEventsBy(uid: string, reason: string, now: number): Promise<number>;
  removeMessage(groupId: string, messageId: string): Promise<boolean>;
  /** Deletes report records created before `cutoff` (ms). Returns how many were removed. */
  purgeReportsBefore(cutoff: number): Promise<number>;
}
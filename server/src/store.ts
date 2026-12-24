// The only place that knows how data is stored. Routes depend on this interface, so they can be tested
// with the in-memory store and run in production with the Firestore store.

export type GroupRecord = { id: string; memberIds: string[]; excludedUserIds: string[]; eventId?: string; eventName?: string; maxMembers?: number };
export type ProfileRecord = { username?: string };

export type NewMessage = { senderId: string; senderName: string; text: string; sentAt: number; imageData?: string };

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

export type NewEvent = {
  name: string;
  category: string;
  time: string;
  lat: number;
  lng: number;
  venue: string;
  publicPlace: true;
  schedule?: { weekday: number; hour: number; minute: number };
  imageData?: string;
  createdBy: string;
  createdAt: number;
};
export type EventInfo = { id: string; name: string; isUgc: boolean; interestCount: number };
export type NewGroup = { eventId: string; eventName: string; creatorId: string; maxMembers: number; now: number };

export interface Store {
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
  /** Deletes report records created before `cutoff` (ms). Returns how many were removed. */
  purgeReportsBefore(cutoff: number): Promise<number>;
}
// The only place that knows how data is stored. Routes depend on this interface, so they can be tested
// with the in-memory store and run in production with the Firestore store.

export type GroupRecord = { id: string; memberIds: string[]; excludedUserIds: string[]; eventId?: string };
export type ProfileRecord = { username?: string };

export type NewMessage = { senderId: string; senderName: string; text: string; sentAt: number };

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
}

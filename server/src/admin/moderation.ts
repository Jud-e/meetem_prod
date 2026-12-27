import { AuthProvider } from '../auth.js';
import { Store, UserSummary } from '../store.js';

export type Clock = () => number;

/**
 * Moderator actions. Used by the command line tool (src/admin/cli.ts); there is deliberately no public endpoint for any
 * of this, so the only way in is having the server's Firebase credentials.
 */
export class Moderation {
  constructor(
    private store: Store,
    private auth: AuthProvider,
    private now: Clock = Date.now,
  ) {}

  /** Accepts a user id, or `@username`. */
  async resolveUser(ref: string): Promise<string> {
    if (ref.startsWith('@')) {
      const uid = await this.store.findUidByUsername(ref.slice(1).toLowerCase());
      if (!uid) throw new Error(`No one currently holds the username ${ref}.`);
      return uid;
    }
    if (!ref.trim()) throw new Error('Give a user id or @username.');
    return ref;
  }

  async openReports(limit = 50) {
    return this.store.listReports({ status: 'open', limit });
  }

  async reports(status: 'open' | 'resolved' | 'all', limit = 50) {
    return this.store.listReports({ status, limit });
  }

  async resolveReport(id: string, note: string): Promise<void> {
    if (!(await this.store.resolveReport(id, note || 'resolved', this.now()))) throw new Error(`No report with id ${id}.`);
  }

  async user(ref: string): Promise<UserSummary> {
    return this.store.getUserSummary(await this.resolveUser(ref));
  }

  /**
   * Bans an account: sign-in is disabled and existing sessions are revoked, they are taken out of every group,
   * and their events are hidden. Their messages and reports stay as evidence. Undo with `unban`
   * (events stay hidden until you unhide them one by one).
   */
  async ban(ref: string, reason: string) {
    const uid = await this.resolveUser(ref);
    await this.auth.setDisabled(uid, true);
    await this.store.setBanned(uid, true);
    const groups = await this.store.removeFromAllGroups(uid);
    const events = await this.store.hideEventsBy(uid, reason || 'host banned', this.now());
    return { uid, groupsLeft: groups, eventsHidden: events };
  }

  async unban(ref: string) {
    const uid = await this.resolveUser(ref);
    await this.auth.setDisabled(uid, false);
    await this.store.setBanned(uid, false);
    return { uid };
  }

  async verify(ref: string, on: boolean) {
    const uid = await this.resolveUser(ref);
    await this.store.setVerified(uid, on);
    return { uid };
  }

  async clearStrikes(ref: string) {
    const uid = await this.resolveUser(ref);
    await this.store.clearStrikes(uid);
    return { uid };
  }

  async hideEvent(eventId: string, hidden: boolean, reason: string): Promise<void> {
    if (!(await this.store.setEventHidden(eventId, hidden, reason || 'moderator', this.now()))) throw new Error(`No event with id ${eventId}.`);
  }

  async removeMessage(groupId: string, messageId: string): Promise<void> {
    if (!(await this.store.removeMessage(groupId, messageId))) throw new Error('No such message.');
  }
}
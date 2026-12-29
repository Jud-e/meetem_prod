import { Config } from './config.js';
import { GroupRecord, Store } from './store.js';

export type PushMessage = { to: string; title: string; body: string; data: Record<string, string>; channelId: string; ttl: number };
export type PushResult = { invalidTokens: string[] };

/** Sends notifications. Swapped for a fake in tests; the real one talks to Expo's push service. */
export interface PushSender {
  send(messages: PushMessage[]): Promise<PushResult>;
}

export const noopPushSender: PushSender = { async send() { return { invalidTokens: [] }; } };

const EXPO_URL = 'https://exp.host/--/api/v2/push/send';

/** Expo push service. EXPO_ACCESS_TOKEN is optional (only needed if you turn on "enhanced push security" in Expo). */
export function expoPushSender(accessToken = process.env.EXPO_ACCESS_TOKEN): PushSender {
  return {
    async send(messages) {
      const invalidTokens: string[] = [];
      for (let i = 0; i < messages.length; i += 100) {
        const chunk = messages.slice(i, i + 100);
        const res = await fetch(EXPO_URL, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
          },
          body: JSON.stringify(chunk.map((m) => ({ ...m, sound: 'default' }))),
        });
        if (!res.ok) throw new Error(`Expo push responded ${res.status}`);
        const json = (await res.json()) as { data?: { status: string; details?: { error?: string } }[] };
        json.data?.forEach((ticket, idx) => {
          // "DeviceNotRegistered" means the app was uninstalled or the token is dead: stop sending to it.
          if (ticket.status === 'error' && ticket.details?.error === 'DeviceNotRegistered') invalidTokens.push(chunk[idx]!.to);
        });
      }
      return { invalidTokens };
    },
  };
}

export const EXPO_TOKEN_RE = /^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,100}\]$/;

const THROTTLE_MS = 20_000;
const lastSent = new Map<string, number>();

/**
 * Tells the other members of a group about a new message. Skips the sender, anyone who has blocked the sender,
 * and anyone who was already notified about this group in the last 20 seconds (so a busy chat is not a buzz storm).
 * Never throws: a push problem must not break sending a message.
 */
export async function notifyNewMessage(
  deps: { store: Store; push: PushSender; config: Config },
  group: GroupRecord,
  sender: { uid: string; name: string },
  message: { text: string; hasPhoto: boolean },
): Promise<void> {
  try {
    const { store, push, config } = deps;
    const now = config.now();
    if (lastSent.size > 5000) for (const [k, t] of lastSent) if (now - t > THROTTLE_MS) lastSent.delete(k);

    const others = group.memberIds.filter((m) => m !== sender.uid);
    const blockers = new Set(await store.blockersOf(sender.uid, others));
    const muted = new Set(await store.mutedUsers(others, group.id));
    const recipients = others.filter((m) => !muted.has(m) && !blockers.has(m) && now - (lastSent.get(`${m}:${group.id}`) ?? 0) >= THROTTLE_MS);
    if (recipients.length === 0) return;

    const targets = await store.getPushTargets(recipients);
    if (targets.length === 0) return;

    const preview = (message.text || (message.hasPhoto ? '📷 Photo' : '')).slice(0, 100);
    const body = config.pushPreview ? `${sender.name}: ${preview}` : 'New message';
    const title = config.pushPreview ? (group.eventName ?? 'MeetEm') : 'MeetEm';
    const result = await push.send(
      targets.map((t) => ({ to: t.token, title, body, data: { groupId: group.id }, channelId: 'chat', ttl: 3600 })),
    );
    for (const uid of new Set(targets.map((t) => t.uid))) lastSent.set(`${uid}:${group.id}`, now);
    await Promise.all(
      result.invalidTokens.map((tok) => {
        const owner = targets.find((t) => t.token === tok);
        return owner ? store.removePushToken(owner.uid, tok) : undefined;
      }),
    );
  } catch (e) {
    console.error('notifyNewMessage failed:', e);
  }
}

/**
 * Tells people in an event's groups that the host cancelled or changed it. The host is never notified of their own
 * action and anyone who blocked the host is skipped. Never throws.
 */
export async function notifyEventChange(
  deps: { store: Store; push: PushSender },
  event: { id: string; name: string; hostId: string },
  kind: 'cancelled' | 'changed',
  what: string[] = [],
): Promise<void> {
  try {
    const { store, push } = deps;
    const groups = await store.getGroupsForEvent(event.id);
    const members = [...new Set(groups.flatMap((g) => g.memberIds))].filter((m) => m !== event.hostId);
    if (members.length === 0) return;
    const blockers = new Set(await store.blockersOf(event.hostId, members));
    const recipients = members.filter((m) => !blockers.has(m));
    const targets = await store.getPushTargets(recipients);
    if (targets.length === 0) return;
    const body = kind === 'cancelled' ? `"${event.name}" was cancelled by the host.` : `"${event.name}" was updated: ${what.join(' and ')} changed.`;
    const groupOf = (uid: string) => groups.find((g) => g.memberIds.includes(uid))?.id ?? '';
    const result = await push.send(
      targets.map((t) => ({ to: t.token, title: 'MeetEm', body, data: { groupId: groupOf(t.uid) }, channelId: 'chat', ttl: 86_400 })),
    );
    await Promise.all(
      result.invalidTokens.map((tok) => {
        const owner = targets.find((t) => t.token === tok);
        return owner ? store.removePushToken(owner.uid, tok) : undefined;
      }),
    );
  } catch (e) {
    console.error('notifyEventChange failed:', e);
  }
}

/** Test helper: forget throttle state between tests. */
export function resetPushThrottle(): void {
  lastSent.clear();
}
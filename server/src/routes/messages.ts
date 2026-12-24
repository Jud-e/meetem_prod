import { Router } from 'express';
import { z } from 'zod';
import { Config } from '../config.js';
import { perUser } from '../middleware/limits.js';
import { Store } from '../store.js';
import { MESSAGE_MAX } from '../validation.js';

const body = z.object({ text: z.string() }).strict();

export function messagesRouter(store: Store, config: Config): Router {
  const r = Router();
  // At most 5 messages per 10 s and 40 per minute per account.
  const burst = perUser(10_000, 5, 'You are sending messages too fast.');
  const sustained = perUser(60_000, 40, 'Message limit reached. Try again in a minute.');

  r.post('/groups/:groupId/messages', burst, sustained, async (req, res) => {
    const parsed = body.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: 'Invalid message.' });
    const text = parsed.data.text.trim();
    if (text.length === 0 || text.length > MESSAGE_MAX) {
      return void res.status(400).json({ error: `Messages must be 1-${MESSAGE_MAX} characters.` });
    }

    const uid = req.uid!;
    const groupId = String(req.params.groupId);
    const group = await store.getGroup(groupId);
    if (!group || !group.memberIds.includes(uid)) {
      // Same answer for "no such group" and "not a member" so group ids can't be probed.
      return void res.status(403).json({ error: 'You are not a member of this group.' });
    }

    // The display name comes from the server's own record, so nobody can send as someone else's name.
    const profile = await store.getProfile(uid);
    if (!profile?.username) return void res.status(403).json({ error: 'Choose a username first.', code: 'username_required' });

    const id = await store.addMessage(groupId, {
      senderId: uid,
      senderName: profile.username,
      text,
      sentAt: config.now(),
    });
    res.status(201).json({ id });
  });
  return r;
}
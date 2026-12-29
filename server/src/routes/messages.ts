import express, { Router } from 'express';
import { z } from 'zod';
import { Config } from '../config.js';
import { perUser } from '../middleware/limits.js';
import { notifyNewMessage, PushSender } from '../push.js';
import { Store } from '../store.js';
import { IMAGE_BODY_LIMIT, isValidJpegDataUri, MESSAGE_MAX } from '../validation.js';

const body = z.object({ replyTo: z.string().regex(/^[\w-]{1,128}$/).optional(), poll: z.boolean().optional(), text: z.string().optional(), imageData: z.string().optional() }).strict();

/** Cloud Run sets K_SERVICE. Set PUSH_AWAIT=true on any other host that pauses the CPU between requests. */
const PUSH_WAIT_MS = 2500;
const awaitPushDefault = () => !!process.env.K_SERVICE || process.env.PUSH_AWAIT === 'true';

export function messagesRouter(store: Store, config: Config, push: PushSender, awaitPush = awaitPushDefault()): Router {
  const r = Router();
  // At most 5 messages per 10 s and 40 per minute per account.
  const burst = perUser(10_000, 5, 'You are sending messages too fast.');
  const sustained = perUser(60_000, 40, 'Message limit reached. Try again in a minute.');

  // Photos are heavier to store and send to everyone, so they get their own tighter limit.
  const photoLimit = perUser(60_000, 3, 'Photo limit reached. Try again in a minute.');

  r.post('/groups/:groupId/messages', burst, sustained, express.json({ limit: IMAGE_BODY_LIMIT }), async (req, res) => {
    const parsed = body.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: 'Invalid message.' });
    const text = (parsed.data.text ?? '').trim();
    const imageData = parsed.data.imageData;
    if (parsed.data.poll && (!text || imageData || text.length > 240)) {
      return void res.status(400).json({ error: 'Polls need a question up to 240 characters without a photo.' });
    }
    if (text.length > MESSAGE_MAX) {
      return void res.status(400).json({ error: `Messages can be at most ${MESSAGE_MAX} characters.` });
    }
    if (imageData !== undefined && !isValidJpegDataUri(imageData)) {
      return void res.status(400).json({ error: 'That photo could not be sent.' });
    }
    if (text.length === 0 && imageData === undefined) {
      return void res.status(400).json({ error: 'Write a message or add a photo.' });
    }
    if (imageData !== undefined) {
      const blocked = await new Promise<boolean>((resolve) => {
        photoLimit(req, res, (err?: unknown) => resolve(!!err));
        res.once('finish', () => resolve(true));
      });
      if (blocked || res.headersSent) return;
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
      ...(parsed.data.replyTo ? { replyTo: parsed.data.replyTo } : {}),
      ...(parsed.data.poll ? { votes: [0, 0, 0] } : {}),
      ...(imageData ? { imageData } : {}),
    });
    const notify = notifyNewMessage({ store, push, config }, group, { uid, name: profile.username }, { text, hasPhoto: imageData !== undefined });
    if (awaitPush) {
      // Serverless hosts (Cloud Run) pause the CPU once the reply is sent, so send the push first, but never wait long.
      await Promise.race([notify, new Promise((resolve) => setTimeout(resolve, PUSH_WAIT_MS))]);
      res.status(201).json({ id });
    } else {
      // A normal server: reply first, so a slow push service never delays sending a message.
      res.status(201).json({ id });
      void notify;
    }
  });
  return r;
}
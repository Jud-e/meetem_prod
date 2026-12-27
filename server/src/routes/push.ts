import { Router } from 'express';
import { z } from 'zod';
import { perUser } from '../middleware/limits.js';
import { EXPO_TOKEN_RE } from '../push.js';
import { Store } from '../store.js';

const body = z.object({ token: z.string().regex(EXPO_TOKEN_RE) }).strict();

export function pushRouter(store: Store): Router {
  const r = Router();
  const limit = perUser(3_600_000, 30, 'Too many requests. Try again later.');

  /** Saves this phone's push token for the signed-in person. */
  r.post('/push-token', limit, async (req, res) => {
    const parsed = body.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: 'Invalid push token.' });
    await store.addPushToken(req.uid!, parsed.data.token);
    res.json({ ok: true });
  });

  /** Stops notifications to this phone (call on sign-out). */
  r.post('/push-token/remove', limit, async (req, res) => {
    const parsed = body.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: 'Invalid push token.' });
    await store.removePushToken(req.uid!, parsed.data.token);
    res.json({ ok: true });
  });
  return r;
}
import { Router } from 'express';
import { z } from 'zod';
import { Config } from '../config.js';
import { perUser } from '../middleware/limits.js';
import { Store } from '../store.js';
import { checkUsername } from '../validation.js';

const body = z.object({ username: z.string() }).strict();

export function usernamesRouter(store: Store, config: Config): Router {
  const r = Router();
  // Availability checks are the easiest thing to enumerate, so keep them tight.
  const checkLimit = perUser(60_000, 20, 'Too many username checks. Try again shortly.');
  const claimLimit = perUser(3_600_000, 10, 'Too many username changes. Try again later.');

  r.get('/username/available', checkLimit, async (req, res) => {
    const check = checkUsername(req.query.name);
    if (!check.ok) return void res.status(400).json({ available: false, error: check.reason });
    const available = await store.isUsernameAvailable(req.uid!, check.name, config.now());
    res.json({ available });
  });

  r.post('/username', claimLimit, async (req, res) => {
    const parsed = body.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: 'Invalid request.' });
    const check = checkUsername(parsed.data.username);
    if (!check.ok) return void res.status(400).json({ error: check.reason });

    const result = await store.claimUsername(req.uid!, check.name, config.now(), config.usernameHoldMs);
    if (result.status === 'taken') return void res.status(409).json({ error: 'That username is taken.' });
    if (result.status === 'held') return void res.status(409).json({ error: 'That username is temporarily unavailable.' });
    res.json({ username: result.name });
  });
  return r;
}

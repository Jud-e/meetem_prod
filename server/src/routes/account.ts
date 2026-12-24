import { Router } from 'express';
import { z } from 'zod';
import { AuthProvider } from '../auth.js';
import { Config } from '../config.js';
import { perUser } from '../middleware/limits.js';
import { Store } from '../store.js';

const body = z.object({ confirm: z.literal('DELETE') }).strict();

export function accountRouter(store: Store, auth: AuthProvider, config: Config): Router {
  const r = Router();
  const limit = perUser(3_600_000, 3, 'Too many attempts. Try again later.');

  /** Permanently deletes the caller's account. Only ever acts on the authenticated uid. */
  r.post('/account/delete', limit, async (req, res) => {
    if (!body.safeParse(req.body).success) return void res.status(400).json({ error: 'Confirmation required.' });
    const uid = req.uid!;
    // Data first, then the login. If the login deletion fails, the person can safely retry (data deletion is idempotent).
    await store.deleteUserData(uid, config.now(), config.usernameHoldMs);
    await auth.deleteUser(uid);
    res.json({ deleted: true });
  });
  return r;
}
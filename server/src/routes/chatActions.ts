import { Router } from 'express';
import { z } from 'zod';
import type { Store } from '../store.js';
import type { Config } from '../config.js';
import { perUser } from '../middleware/limits.js';
const input = z
  .object({
    messageId: z.string().regex(/^[\w-]{1,128}$/),
    kind: z.enum(['votes', 'reactions']),
    index: z.number().int().min(0).max(3),
  })
  .strict();
export function chatActionsRouter(store: Store, _config: Config) {
  const r = Router();
  const limit = perUser(60000, 40, 'Please wait a moment.');
  r.post('/groups/:id/action', limit, async (req, res) => {
    const id = String(req.params.id),
      uid = req.uid!;
    const group = /^[\w-]{1,128}$/.test(id) ? await store.getGroup(id) : null;
    if (!group?.memberIds.includes(uid)) return void res.status(403).json({ error: 'Group unavailable.' });
    const data = input.safeParse(req.body);
    if (!data.success) return void res.status(400).json({ error: 'Invalid selection.' });
    const { kind, index, messageId } = data.data;
    const result = await store.choose(id, messageId, uid, kind, index);
    if (!result) return void res.status(409).json({ error: 'Selection unavailable.' });
    res.json(result);
  });
  r.route('/groups/:id/mute').all(limit, async (req, res) => {
    const id = String(req.params.id),
      uid = req.uid!;
    const group = /^[\w-]{1,128}$/.test(id) ? await store.getGroup(id) : null;
    if (!group?.memberIds.includes(uid)) return void res.status(403).json({ error: 'Group unavailable.' });
    if (req.method === 'POST') {
      if (typeof req.body?.muted !== 'boolean')
        return void res.status(400).json({ error: 'Invalid mute state.' });
      await store.setMuted(uid, id, req.body.muted);
    }
    res.json({ muted: (await store.mutedUsers([uid], id)).includes(uid) });
  });
  return r;
}

import { Router } from 'express';
import type { Config } from '../config.js';
import type { Store } from '../store.js';
import { perUser } from '../middleware/limits.js';
import { z } from 'zod';

export function familiarRouter(store: Store, config: Config) {
  const r = Router();
  const limit = perUser(60000, 20, 'Please try again in a minute.');
  r.get('/me/familiar', limit, async (req, res) => {
    const uid = req.uid!;
    res.set('Cache-Control', 'no-store').json({ enabled: (await store.optedIn([uid])).includes(uid) });
  });
  r.post('/me/familiar', limit, async (req, res) => {
    const parsed = z.object({ enabled: z.boolean() }).strict().safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: 'Invalid setting.' });
    await store.setRecognition(req.uid!, parsed.data.enabled);
    res.json(parsed.data);
  });
  r.get('/events/:id/familiar', limit, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const uid = req.uid!,
      id = String(req.params.id);
    if (!/^[\w-]{1,128}$/.test(id) || !(await store.optedIn([uid])).length)
      return void res.json({ count: 0 });
    const event = await store.getEventInfo(id);
    const now = config.now();
    if (
      !event ||
      event.hidden ||
      event.cancelled ||
      (!event.schedule && !(Date.parse(event.time ?? '') > now))
    )
      return void res.json({ count: 0 });
    // Exclude sessions still open for check-in. Only exact group + occurrence matches count.
    const past = (await store.arrivalHistory(uid))
      .filter((row) => row.start + 3600000 < now)
      .sort((a, b) => b.start - a.start)
      .slice(0, 20);
    if (!past.length) return void res.json({ count: 0 });
    const groups = await store.getGroupsForEvent(id);
    const blocked = new Set([uid, ...(await store.blockedBy(uid))]);
    const members = [...new Set(groups.flatMap((g) => g.memberIds))].filter((u) => !blocked.has(u));
    // Fail closed on oversized gatherings instead of truncating counts or unbounded fan-out.
    if (!members.length || members.length > 100) return void res.json({ count: 0 });
    const opted = await store.optedIn(members);
    if (!opted.length) return void res.json({ count: 0 });
    const blockers = new Set(await store.blockersOf(uid, opted));
    const candidates = opted.filter((u) => !blockers.has(u));
    const met = new Set<string>();
    for (const visit of past) {
      const remaining = candidates.filter((u) => !met.has(u));
      if (!remaining.length) break;
      const prior = await store.getGroup(visit.groupId);
      // Leaving a group also withdraws it from recognition.
      if (!prior?.memberIds.includes(uid)) continue;
      const together = remaining.filter((u) => prior.memberIds.includes(u));
      if (!together.length) continue;
      const rows = await store.arrivals(together, visit.groupId, visit.start);
      for (const [other, row] of rows)
        if (row.status === 'arrived' && row.eventId === visit.eventId) met.add(other);
    }
    res.json({ count: met.size });
  });
  return r;
}

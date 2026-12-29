import { Router } from 'express';
import { z } from 'zod';
import type { Config } from '../config.js';
import type { EventInfo, Store } from '../store.js';
import { perUser } from '../middleware/limits.js';

const hour = 3600000;
const body = z
  .object({ status: z.enum(['way', 'late', 'arrived', 'out']), start: z.number().int() })
  .strict();
const local = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Vancouver',
  weekday: 'short',
  hour: '2-digit',
  hourCycle: 'h23',
  minute: '2-digit',
});

// Weekly schedules are local wall times in MeetEm's Vancouver market.
export function validStart(e: EventInfo, start: number, now: number) {
  if (!Number.isSafeInteger(start) || Math.abs(now - start) > hour || e.hidden || e.cancelled) return false;
  if (!e.schedule) return !!e.time && Date.parse(e.time) === start;
  const parts = Object.fromEntries(local.formatToParts(start).map((p) => [p.type, p.value]));
  const { weekday, hour: h, minute } = e.schedule;
  return (
    start % 60000 === 0 &&
    parts.weekday === ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][weekday] &&
    Number(parts.hour) === h &&
    Number(parts.minute) === minute
  );
}

export function arrivalRouter(store: Store, config: Config) {
  const r = Router();
  const limit = perUser(60000, 30, 'Try again in a moment.');
  r.route('/groups/:id/arrival').all(limit, async (req, res) => {
    const uid = req.uid!,
      id = String(req.params.id);
    if (!['GET', 'POST'].includes(req.method)) return void res.sendStatus(405);
    const parsed = req.method === 'POST' ? body.safeParse(req.body) : null;
    if (parsed && !parsed.success) return void res.status(400).json({ error: 'Invalid status.' });
    const start = parsed?.data?.start ?? Number(req.query.start);
    const group = /^[\w-]{1,128}$/.test(id) ? await store.getGroup(id) : null;
    if (!group?.eventId || !group.memberIds.includes(uid))
      return void res.status(403).json({ error: 'Group unavailable.' });
    const event = await store.getEventInfo(group.eventId);
    const now = config.now();
    if (!event || !validStart(event, start, now))
      return void res.status(409).json({ error: 'Check-in is closed for this event.' });
    if (parsed?.data)
      await store.putArrival(uid, {
        groupId: id,
        eventId: event.id,
        category: event.category ?? 'other',
        start,
        status: parsed.data.status,
        updatedAt: now,
      });
    const [blocked, blockers] = await Promise.all([
      store.blockedBy(uid),
      store.blockersOf(uid, group.memberIds),
    ]);
    const members = group.memberIds.filter((u) => !blocked.includes(u) && !blockers.includes(u));
    const rows = await store.arrivals(members, id, start);
    const counts = { way: 0, late: 0, arrived: 0, out: 0 };
    for (const row of rows.values()) counts[row.status]++;
    res.set('Cache-Control', 'no-store').json({ counts, mine: rows.get(uid)?.status ?? null });
  });
  return r;
}

import { Router } from 'express';
import type { Config } from '../config.js';
import type { Arrival, Store } from '../store.js';
import { perUser } from '../middleware/limits.js';

const local = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Vancouver',
  year: 'numeric',
  month: '2-digit',
  weekday: 'short',
  hourCycle: 'h23',
  hour: '2-digit',
});
const parts = (timestamp: number) =>
  Object.fromEntries(local.formatToParts(timestamp).map((p) => [p.type, p.value]));

export function progress(rows: Arrival[], now: number) {
  const current = parts(now);
  const topics = new Set<string>();
  const seen = new Set<string>();
  let month = 0,
    mornings = 0,
    nights = 0,
    weekends = 0;
  for (const row of rows) {
    const key = row.eventId + '_' + row.start;
    if (row.status !== 'arrived' || seen.has(key) || row.start > now) continue;
    seen.add(key);
    if (row.category !== 'other') topics.add(row.category);
    const date = parts(row.start);
    if (date.year === current.year && date.month === current.month) month++;
    const h = Number(date.hour);
    if (h >= 5 && h < 12) mornings++;
    if (h >= 20 || h < 5) nights++;
    if (date.weekday === 'Sat' || date.weekday === 'Sun') weekends++;
  }
  const visits = seen.size;
  const xp = 25 * visits + 10 * topics.size;
  return { visits, topics: topics.size, month, mornings, nights, weekends, xp };
}

export function passportRouter(store: Store, config: Config) {
  const r = Router();
  r.get('/me/passport', perUser(60000, 15, 'Please wait before refreshing.'), async (req, res) => {
    const rows = await store.arrivalHistory(req.uid!);
    res.set('Cache-Control', 'no-store').json(progress(rows, config.now()));
  });
  return r;
}

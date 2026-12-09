import { EventItem, EventSchedule } from '@/types/models';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Epoch millis of the next time the event starts (the next occurrence, for recurring events). */
export function nextStart(event: Pick<EventItem, 'time' | 'schedule'>, now = Date.now()): number {
  const s = event.schedule;
  if (!s) return new Date(event.time).getTime();
  const d = new Date(now);
  d.setHours(s.hour, s.minute, 0, 0);
  d.setDate(d.getDate() + ((s.weekday - d.getDay() + 7) % 7));
  if (d.getTime() < now) d.setDate(d.getDate() + 7);
  return d.getTime();
}

function clock(hour: number, minute: number): string {
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12}:${String(minute).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`;
}

export function scheduleLabel(s: EventSchedule): string {
  return `Every ${WEEKDAYS[s.weekday]} · ${clock(s.hour, s.minute)}`;
}

export { clock as formatClock, WEEKDAYS };
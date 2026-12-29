import type { EventItem } from '../types/models';
import type { Preferences } from '../services/preferences';
import { nextStart } from './eventTime';
import { matchesFilter } from './eventFilters';

export type Centre = [number, number];
export type Capacity = { limit: number; open: boolean };
export type GroupsByEvent = Record<string, Capacity[]>;
export type ExploreFilters = Preferences & {
  date: string; customDate: string; maxPrice: string; from: string; to: string;
  source: string; setting: string; size: string; open: boolean; popular: boolean;
  centre?: Centre;
};

export const initialFilters: ExploreFilters = {
  topics: [], days: [], times: [], distance: 'Any distance', budget: 'Any price',
  date: 'Any day', customDate: '', maxPrice: '', from: '', to: '', source: 'All', setting: 'Any',
  size: 'Any size', open: false, popular: false,
};

export function filterCount(f: ExploreFilters) {
  return [f.topics.length, f.days.length, f.times.length || f.from || f.to,
    f.distance !== initialFilters.distance, f.budget !== initialFilters.budget,
    f.date !== initialFilters.date, f.source !== 'All', f.setting !== 'Any',
    f.size !== 'Any size', f.open, f.popular].filter(Boolean).length;
}

function localDate(d: Date) {
  return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
}

export function filterError(f: ExploreFilters) {
  if (f.date === 'Custom' && (!/^\d{4}-\d\d-\d\d$/.test(f.customDate) ||
      localDate(new Date(f.customDate + 'T12:00:00')) !== f.customDate)) return 'Enter a valid date as YYYY-MM-DD.';
  if ([f.from, f.to].some(t => t && !/^([01]\d|2[0-3]):[0-5]\d$/.test(t))) return 'Use 24-hour times like 18:30.';
  if (f.budget === 'Custom' && !/^\d{1,5}([.,]\d{1,2})?$/.test(f.maxPrice)) return 'Enter a maximum price in CAD.';
  if (f.distance !== 'Any distance' && !f.centre) return 'Open the map before setting a distance.';
  return '';
}

function km([lng, lat]: Centre, e: EventItem) {
  const r = Math.PI / 180;
  const a = Math.sin((e.lat-lat)*r/2)**2 + Math.cos(lat*r)*Math.cos(e.lat*r)*Math.sin((e.lng-lng)*r/2)**2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function filterEvents(events: EventItem[], f: ExploreFilters, groups: GroupsByEvent, now: number) {
  if (filterError(f)) return [];
  const today = new Date(now);
  const tomorrow = new Date(now);
  tomorrow.setDate(today.getDate()+1);
  const sunday = new Date(now);
  sunday.setDate(today.getDate() + (7-today.getDay())%7);
  const from = f.from || '00:00', to = f.to || '23:59';
  return events.filter(e => {
    if (f.topics.length && !f.topics.includes(e.category)) return false;
    if (f.source !== 'All' && (f.source === 'Community') !== e.isUgc) return false;
    if (f.popular && !matchesFilter(e, 'popular', now)) return false;
    if (f.setting !== 'Any' && f.setting !== e.setting && e.setting !== 'Both') return false;
    if (f.distance !== 'Any distance' && f.centre && km(f.centre, e) > parseInt(f.distance, 10)) return false;
    if (f.budget !== 'Any price') {
      if (e.priceCents == null) return false;
      const max = f.budget === 'Custom' ? Number(f.maxPrice.replace(',', '.')) : Number(f.budget.match(/\d+/)?.[0] ?? 0);
      if (f.budget === 'Paid' ? e.priceCents <= 0 : e.priceCents > Math.round(max * 100)) return false;
    }
    if ((f.open || f.size !== 'Any size') && !groups[e.id]?.some(g =>
      (!f.open || g.open) && (f.size === 'Any size' ||
        (g.limit <= 5 ? '2–5' : g.limit <= 10 ? '6–10' : '11–20') === f.size))) return false;
    const d = new Date(nextStart(e, now));
    const weekend = d.getDay() === 0 || d.getDay() === 6;
    if (f.days.length && !f.days.includes(weekend ? 'Weekends' : 'Weekdays')) return false;
    if (f.date === 'Soon' && !matchesFilter(e, 'soon', now)) return false;
    if (f.date === 'Today' && localDate(d) !== localDate(today)) return false;
    if (f.date === 'Tomorrow' && localDate(d) !== localDate(tomorrow)) return false;
    if (f.date === 'This weekend' && (!weekend || localDate(d) < localDate(today) || localDate(d) > localDate(sunday))) return false;
    if (f.date === 'Custom' && localDate(d) !== f.customDate) return false;
    const h = d.getHours();
    if (f.times.length && !f.times.includes(h < 5 || h >= 22 ? 'Late night' : h < 12 ? 'Morning' : h < 17 ? 'Afternoon' : 'Evening')) return false;
    const t = d.toTimeString().slice(0,5);
    return from <= to ? t >= from && t <= to : t >= from || t <= to;
  });
}

import { EventCategory, EventItem } from '../types/models';
import { nextStart } from '../data/eventTime';

export type EventFilter = 'all' | 'soon' | 'popular' | 'community';

export const FILTERS: { key: EventFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'soon', label: 'Soon' },
  { key: 'popular', label: 'Popular' },
  { key: 'community', label: 'Community' },
];

const SOON_WINDOW_MS = 6 * 3600_000;
const POPULAR_MIN_INTERESTED = 20;

export function isSoon(event: EventItem, now = Date.now()): boolean {
  const start = nextStart(event, now);
  return start >= now && start - now <= SOON_WINDOW_MS;
}

export function matchesFilter(event: EventItem, filter: EventFilter, now = Date.now()): boolean {
  switch (filter) {
    case 'soon':
      return isSoon(event, now);
    case 'popular':
      return event.interestCount >= POPULAR_MIN_INTERESTED;
    case 'community':
      return event.isUgc;
    default:
      return true;
  }
}

export function formatEventTime(event: EventItem): string {
  const when = new Date(nextStart(event)).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
  return event.schedule ? `Weekly · next ${when}` : when;
}

export function matchesCategory(event: EventItem, category: EventCategory | null): boolean {
  return category === null || event.category === category;
}
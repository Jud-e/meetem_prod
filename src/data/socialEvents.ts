import type { EventItem, Group } from '../types/models';
import { nextStart } from './eventTime';
import { matchesFilter } from './eventFilters';
import type { GroupsByEvent } from './exploreFilters';

export const planTabs = ['Upcoming', 'Interested', 'Hosting', 'Past'] as const;
export type PlanTab = typeof planTabs[number];

export function buildPlans(events: EventItem[], uid: string | undefined, interests: Set<string>, groups: Group[], now: number) {
  const plans: Record<PlanTab, EventItem[]> = { Upcoming: [], Interested: [], Hosting: [], Past: [] };
  const chats = new Map<string, Group>();
  if (!uid) return { plans, chats };
  for (const group of groups) {
    if (group.memberIds.includes(uid) && !chats.has(group.eventId)) chats.set(group.eventId, group);
  }
  for (const e of events) {
    if (e.hidden || e.cancelled) continue;
    const host = e.createdBy === uid;
    const joined = chats.has(e.id);
    const saved = interests.has(e.id);
    if (!host && !joined && !saved) continue;
    const start = nextStart(e, now);
    if (!Number.isFinite(start)) continue;
    if (start < now) plans.Past.push(e);
    else {
      if (host || joined) plans.Upcoming.push(e);
      if (host) plans.Hosting.push(e);
      // The server automatically marks hosts as interested.
      if (saved && !host) plans.Interested.push(e);
    }
  }
  for (const tab of planTabs) {
    plans[tab].sort((a, b) => (nextStart(a, now) - nextStart(b, now)) * (tab === 'Past' ? -1 : 1));
  }
  return { plans, chats };
}

export function upcoming(events: EventItem[], now: number) {
  return events.filter(e => !e.hidden && !e.cancelled && nextStart(e, now) >= now)
    .sort((a,b) => nextStart(a, now) - nextStart(b, now));
}

// The caller supplies upcoming events in preference order. Use local calendar boundaries.
export function collections(ranked: EventItem[], topics: string[], groups: GroupsByEvent, now: number) {
  const evening = new Date(now);
  evening.setHours(17, 0, 0, 0);
  const midnight = new Date(now);
  midnight.setHours(24, 0, 0, 0);
  const monday = new Date(midnight);
  monday.setDate(monday.getDate() + (7 - new Date(now).getDay()) % 7);
  const saturday = new Date(monday);
  saturday.setDate(saturday.getDate() - 2);
  const byTime = [...ranked].sort((a, b) => nextStart(a, now) - nextStart(b, now));
  const between = (start: Date, end: Date) => byTime.filter(e => {
    const t = nextStart(e, now);
    return t >= start.getTime() && t < end.getTime();
  });
  return [
    { title: 'For you', items: ranked.slice(0, 6) },
    { title: 'Tonight', items: between(evening, midnight) },
    { title: 'This weekend', items: between(saturday, monday) },
    { title: 'Open groups', items: byTime.filter(e => groups[e.id]?.some(g => g.open)) },
    { title: 'Popular', items: ranked.filter(e => matchesFilter(e, 'popular', now)).sort((a,b) => b.interestCount-a.interestCount) },
    { title: 'Free to join', items: byTime.filter(e => e.priceCents === 0) },
    { title: 'Recently added', items: byTime.filter(e => e.createdAt && e.createdAt <= now && now-e.createdAt < 7*86400000)
      .sort((a,b) => (b.createdAt ?? 0) - (a.createdAt ?? 0)) },
    { title: 'Try something different', items: topics.length ? byTime.filter(e => !topics.includes(e.category)) : [] },
  ].filter(section => section.items.length);
}

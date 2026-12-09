import curated from './curatedEvents.json';
import { EventCategory, EventItem, EventSchedule } from '../types/models';

type CuratedRow = {
  id: string;
  name: string;
  category: string;
  lat: number;
  lng: number;
  interestCount: number;
  isUgc: boolean;
  offsetHours: number;
  schedule?: EventSchedule;
  venue?: string;
  description?: string;
};

/** Built-in sample events. Shown until/unless the same ids exist in Firestore (which then win). */
export const mockEvents: EventItem[] = (curated as CuratedRow[]).map(({ offsetHours, category, ...rest }) => ({
  ...rest,
  category: category as EventCategory,
  time: new Date(Date.now() + offsetHours * 3600_000).toISOString(),
}));

export function getEventById(id: string): EventItem | undefined {
  return mockEvents.find((e) => e.id === id);
}
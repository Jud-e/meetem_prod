import AsyncStorage from '@react-native-async-storage/async-storage';
import { CATEGORIES } from '@/data/categories';
import { nextStart } from '@/data/eventTime';
import type { EventItem } from '@/types/models';

export const DAYS = ['Weekdays', 'Weekends'];
export const TIMES = ['Morning', 'Afternoon', 'Evening', 'Late night'];
export const DISTANCES = ['5 km', '10 km', '25 km', '50 km', 'Any distance'];
export const BUDGETS = ['Free only', 'Paid', 'Up to $15', 'Up to $30', 'Up to $50', 'Any price'];

export type Preferences = {
  topics: string[];
  days: string[];
  times: string[];
  distance: string;
  budget: string;
};

export const defaults: Preferences = {
  topics: [], days: [], times: [], distance: 'Any distance', budget: 'Any price',
};

const key = (uid: string) => 'meetem.preferences.v1.' + uid;

export async function loadPreferences(uid: string): Promise<Preferences> {
  const raw = await AsyncStorage.getItem(key(uid));
  if (!raw) return defaults;
  const data = JSON.parse(raw);
  const selected = (values: unknown, options: string[]) =>
    options.filter(option => Array.isArray(values) && values.includes(option));
  return {
    topics: selected(data?.topics, CATEGORIES.map(item => item.key)),
    days: selected(data?.days, DAYS),
    times: selected(data?.times, TIMES),
    distance: DISTANCES.includes(data?.distance) ? data.distance : defaults.distance,
    budget: BUDGETS.includes(data?.budget) ? data.budget : defaults.budget,
  };
}

export const savePreferences = (uid: string, value: Preferences) =>
  AsyncStorage.setItem(key(uid), JSON.stringify(value));
export const clearPreferences = (uid: string) => AsyncStorage.removeItem(key(uid));

// Prefer matching cards without removing pins or overriding explicit filters.
export function rankEvents(events: EventItem[], prefs: Preferences, now = Date.now()) {
  if (!prefs.topics.length && !prefs.days.length && !prefs.times.length) return events;
  return events.map(event => {
    const start = new Date(nextStart(event, now));
    const day = DAYS[start.getDay() === 0 || start.getDay() === 6 ? 1 : 0];
    const hour = start.getHours();
    const time = TIMES[hour < 5 || hour >= 22 ? 3 : hour < 12 ? 0 : hour < 17 ? 1 : 2];
    const score = (prefs.topics.includes(event.category) ? 3 : 0)
      + Number(prefs.days.includes(day)) + Number(prefs.times.includes(time));
    return { event, score };
  }).sort((a, b) => b.score - a.score).map(item => item.event);
}

import {
  collection,
  doc,
  onSnapshot,
  query,
  runTransaction,
  Unsubscribe,
  where,
} from 'firebase/firestore';
import { apiFetch } from './api';
import { db } from './firebase';
import { EventCategory, EventItem, EventSchedule } from '../types/models';

/** Events stored in Firestore (community-created now; sourced feeds later). */
export function subscribeToEvents(callback: (events: EventItem[]) => void): Unsubscribe {
  if (!db) {
    callback([]);
    return () => {};
  }
  return onSnapshot(
    collection(db, 'events'),
    (snap) => callback(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EventItem, 'id'>) }))),
    (error) => {
      console.warn('subscribeToEvents failed', error);
      callback([]);
    },
  );
}

/** Live "extra interested" counts per event id, added on top of an event's base count. */
export function subscribeToEventStats(callback: (stats: Record<string, number>) => void): Unsubscribe {
  if (!db) {
    callback({});
    return () => {};
  }
  return onSnapshot(
    collection(db, 'eventStats'),
    (snap) => {
      const out: Record<string, number> = {};
      snap.docs.forEach((d) => (out[d.id] = (d.data().interestCount as number) ?? 0));
      callback(out);
    },
    (error) => {
      console.warn('subscribeToEventStats failed', error);
      callback({});
    },
  );
}

/** Ids of the events this user has marked interest in. */
export function subscribeToMyInterests(userId: string, callback: (eventIds: Set<string>) => void): Unsubscribe {
  if (!db) {
    callback(new Set());
    return () => {};
  }
  const q = query(collection(db, 'interests'), where('userId', '==', userId));
  return onSnapshot(
    q,
    (snap) => callback(new Set(snap.docs.map((d) => d.data().eventId as string))),
    (error) => {
      console.warn('subscribeToMyInterests failed', error);
      callback(new Set());
    },
  );
}

/** Marks or unmarks interest. Returns the new state (true = interested). Atomic with the counter. */
export async function toggleInterest(eventId: string, userId: string): Promise<boolean> {
  if (!db) return false;
  const firestore = db;
  const interestRef = doc(firestore, 'interests', `${eventId}_${userId}`);
  const statsRef = doc(firestore, 'eventStats', eventId);
  return runTransaction(firestore, async (tx) => {
    const [interestSnap, statsSnap] = await Promise.all([tx.get(interestRef), tx.get(statsRef)]);
    const current = statsSnap.exists() ? ((statsSnap.data().interestCount as number) ?? 0) : 0;
    if (interestSnap.exists()) {
      tx.delete(interestRef);
      tx.set(statsRef, { interestCount: Math.max(0, current - 1) });
      return false;
    }
    tx.set(interestRef, { eventId, userId });
    tx.set(statsRef, { interestCount: current + 1 });
    return true;
  });
}

export type NewEventInput = {
  name: string;
  category: EventCategory;
  time: string; // ISO
  lat: number;
  lng: number;
  schedule?: EventSchedule;
  priceCents?: number;
  setting?: 'Indoor' | 'Outdoor' | 'Both';
  venue?: string;
  publicPlace?: boolean;
  imageData?: string; // data:image/jpeg;base64,...
};

/**
 * Creates a community event through the backend (which enforces public places, size limits and a daily cap,
 * and marks the creator as the first interested person). Returns the new event id.
 */
export async function createEvent(input: NewEventInput, _userId?: string): Promise<string | null> {
  const body: Record<string, unknown> = {
    name: input.name.trim(),
    category: input.category,
    time: input.time,
    lat: input.lat,
    lng: input.lng,
    priceCents: input.priceCents,
    setting: input.setting,
    venue: (input.venue ?? '').trim(),
    publicPlace: true, // the form requires it; the server insists on it
  };
  if (input.schedule) body.schedule = input.schedule;
  if (input.imageData) body.imageData = input.imageData;
  const res = await apiFetch<{ id: string }>('/events', { method: 'POST', body });
  return res.id;
}

export type EventChanges = {
  priceCents?: number | null;
  setting?: 'Indoor' | 'Outdoor' | 'Both' | null;

  name?: string;
  category?: EventCategory;
  time?: string; // ISO
  venue?: string;
  schedule?: EventSchedule | null; // null = stop repeating weekly
  imageData?: string | null; // null = back to the default photo
};

/** Changes an event you host, through the backend. Group members are notified of time/place/name changes. */
export async function updateEvent(eventId: string, changes: EventChanges): Promise<void> {
  await apiFetch(`/events/${encodeURIComponent(eventId)}`, { method: 'PATCH', body: changes });
}

/** Cancels an event you host. It disappears from the map and group members are told. */
export async function cancelEvent(eventId: string): Promise<void> {
  await apiFetch(`/events/${encodeURIComponent(eventId)}/cancel`, { method: 'POST', body: {} });
}
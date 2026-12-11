import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  runTransaction,
  Unsubscribe,
  where,
} from 'firebase/firestore';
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
  venue?: string;
  publicPlace?: boolean;
  imageData?: string; // data:image/jpeg;base64,...
};

/** Creates a community event and marks the creator as its first interested person. */
export async function createEvent(input: NewEventInput, userId: string): Promise<string | null> {
  if (!db) return null;
  const data: Record<string, unknown> = {
    name: input.name.trim(),
    category: input.category,
    time: input.time,
    lat: input.lat,
    lng: input.lng,
    interestCount: 0,
    isUgc: true,
    createdBy: userId,
    createdAt: Date.now(),
  };
  if (input.schedule) data.schedule = input.schedule;
  if (input.venue?.trim()) data.venue = input.venue.trim();
  data.publicPlace = true; // enforced by firestore.rules: community events must be in public places
  if (input.imageData) data.imageData = input.imageData;
  let ref;
  try {
    ref = await addDoc(collection(db, 'events'), data);
  } catch (e) {
    console.warn('createEvent: writing the event document failed', e);
    throw e;
  }
  try {
    await toggleInterest(ref.id, userId);
  } catch (e) {
    // The event itself exists at this point; only the creator's own "interested" mark failed.
    console.warn('createEvent: event saved, but marking the creator as interested failed', e);
  }
  return ref.id;
}

export async function deleteEvent(eventId: string): Promise<void> {
  if (!db) return;
  await deleteDoc(doc(db, 'events', eventId));
}
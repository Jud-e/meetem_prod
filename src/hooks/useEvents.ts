import { onAuthStateChanged } from 'firebase/auth';
import { useEffect, useMemo, useState } from 'react';
import { mockEvents } from '@/data/mockEvents';
import { auth } from '@/services/firebase';
import { subscribeToEvents, subscribeToEventStats, subscribeToMyInterests } from '@/services/eventService';
import { EventItem } from '@/types/models';

/**
 * All events: built-in samples + Firestore events (Firestore wins on matching ids), with each
 * event's interestCount = base count + live interest taps.
 */
// Last values received, so a screen that mounts later starts with data instead of flashing empty.
let cachedRemote: EventItem[] = [];
let cachedStats: Record<string, number> = {};
let cachedInterests: Set<string> = new Set();

export function useEvents(): EventItem[] {
  const [remote, setRemote] = useState<EventItem[]>(cachedRemote);
  const [stats, setStats] = useState<Record<string, number>>(cachedStats);

  useEffect(() => {
    // Wait for sign-in: Firestore rules only allow signed-in reads.
    if (!auth) return;
    let unsubs: (() => void)[] = [];
    const stop = onAuthStateChanged(auth, (user) => {
      unsubs.forEach((u) => u());
      unsubs = [];
      if (!user) {
        setRemote([]);
        setStats({});
        return;
      }
      unsubs = [
        subscribeToEvents((e) => setRemote((cachedRemote = e))),
        subscribeToEventStats((st) => setStats((cachedStats = st))),
      ];
    });
    return () => {
      stop();
      unsubs.forEach((u) => u());
    };
  }, []);

  return useMemo(() => {
    const byId = new Map<string, EventItem>();
    mockEvents.forEach((e) => byId.set(e.id, e));
    remote.forEach((e) => byId.set(e.id, e));
    return [...byId.values()]
  .filter((e) => !e.hidden && !e.cancelled)
  .map((e) => ({ ...e, interestCount: (e.interestCount ?? 0) + (stats[e.id] ?? 0) }));
  }, [remote, stats]);
}

/** Ids of events the signed-in user has marked interest in. */
export function useMyInterests(): Set<string> {
  const [ids, setIds] = useState<Set<string>>(cachedInterests);
  useEffect(() => {
    if (!auth) return;
    let unsub: (() => void) | undefined;
    const stop = onAuthStateChanged(auth, (user) => {
      unsub?.();
      unsub = undefined;
      if (!user) return setIds(new Set());
      unsub = subscribeToMyInterests(user.uid, (set) => setIds((cachedInterests = set)));
    });
    return () => {
      stop();
      unsub?.();
    };
  }, []);
  return ids;
}
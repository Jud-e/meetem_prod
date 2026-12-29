import { onAuthStateChanged } from 'firebase/auth';
import { createContext, createElement, ReactNode, useContext, useEffect, useMemo, useState } from 'react';
import { Platform } from 'react-native';
import { mockEvents } from '@/data/mockEvents';
import { auth } from '@/services/firebase';
import { subscribeToEvents, subscribeToEventStats, subscribeToMyInterests } from '@/services/eventService';
import { subscribeToMyGroups } from '@/services/groupService';
import type { EventItem, Group } from '@/types/models';

function emptyAccount(uid?: string) {
  return { uid, interests: new Set<string>(), groups: [] as Group[], events: [] as EventItem[],
    stats: {} as Record<string, number>, pending: !!uid, waitingGroups: !!uid, waitingInterests: !!uid };
}

const Account = createContext(emptyAccount());

// Every tab sees the same snapshot. Discard the previous account before attaching new listeners.
export function EventProvider({ children }: { children: ReactNode }) {
  // Sample dates are relative to startup. Render them only after web hydration.
  const [ready, setReady] = useState(Platform.OS !== 'web');
  const [data, set] = useState(() => emptyAccount(auth?.currentUser?.uid));
  useEffect(() => {
    setReady(true);
    if (!auth) return;
    let stop: (() => void)[] = [];
    const unsubscribe = onAuthStateChanged(auth, user => {
      stop.forEach(fn => fn());
      stop = [];
      set(emptyAccount(user?.uid));
      if (!user) return;
      const update = (patch: Partial<typeof data>) =>
        set(previous => previous.uid === user.uid ? { ...previous, ...patch } : previous);
      stop = [
        subscribeToEvents(events => update({ events, pending: false })),
        subscribeToEventStats(stats => update({ stats })),
        subscribeToMyInterests(user.uid, interests => update({ interests, waitingInterests: false })),
        subscribeToMyGroups(user.uid, groups => update({ groups, waitingGroups: false })),
      ];
    });
    return () => { unsubscribe(); stop.forEach(fn => fn()); };
  }, []);
  const value = useMemo(() => {
    const byId = new Map(mockEvents.map(event => [event.id, event]));
    for (const event of data.events) byId.set(event.id, event);
    const events = [...byId.values()].filter(e => !e.hidden && !e.cancelled)
      .map(e => ({ ...e, interestCount: (e.interestCount ?? 0) + (data.stats[e.id] ?? 0) }));
    return { ...data, events };
  }, [data]);
  if (!ready) return createElement(Account.Provider, { value: emptyAccount() }, children);
  return createElement(Account.Provider, { value }, children);
}

export function useEventAccount() { return useContext(Account); }
export function useEvents() { return useEventAccount().events; }
export function useMyInterests() { return useEventAccount().interests; }

import { useEffect, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { auth, db } from '@/services/firebase';
import { Group, groupLimit } from '@/types/models';
import type { GroupsByEvent } from '@/data/exploreFilters';

// Subscribe only while filtering groups. Never put membership lists into UI state.
export function useGroupCapacity(enabled: boolean, events: { id: string }[]) {
  const uid = auth?.currentUser?.uid;
  const [groups, setGroups] = useState<GroupsByEvent>({});
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  // Interest counts change often. Keep the listeners stable when event IDs are unchanged.
  const idsKey = enabled ? JSON.stringify(events.map(e => e.id).sort()) : '';
  useEffect(() => {
    setGroups({});
    setStatus('loading');
    if (!idsKey) return;
    if (!db || !uid) { setStatus('error'); return; }
    const ids: string[] = JSON.parse(idsKey);
    if (!ids.length) { setStatus('ready'); return; }
    const unsubscribes: (() => void)[] = [];
    const loaded = new Set<number>();
    const batchSize = 30;
    let failed = false;
    for (let i = 0; i < ids.length; i += batchSize) {
      const batch = ids.slice(i, i + batchSize);
      const q = query(collection(db, 'groups'), where('eventId', 'in', batch));
      unsubscribes.push(onSnapshot(q, snapshot => {
        if (failed) return;
        const next: GroupsByEvent = Object.create(null);
        for (const id of batch) next[id] = [];
        for (const doc of snapshot.docs) {
          const g = doc.data() as Group;
          const limit = groupLimit(g);
          const open = g.memberCount < limit && !g.excludedUserIds?.includes(uid) && !g.memberIds?.includes(uid);
          next[g.eventId].push({ limit, open });
        }
        setGroups(previous => ({ ...previous, ...next }));
        loaded.add(i);
        if (loaded.size === Math.ceil(ids.length / batchSize)) setStatus('ready');
      }, () => {
        failed = true;
        setGroups({});
        setStatus('error');
      }));
    }
    return () => unsubscribes.forEach(unsubscribe => unsubscribe());
  }, [idsKey, uid]);
  return { groups, status };
}

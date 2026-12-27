import { onAuthStateChanged } from 'firebase/auth';
import { useEffect, useMemo, useState } from 'react';
import { auth } from '@/services/firebase';
import { BlockedUser, subscribeToBlocks } from '@/services/safetyService';

let cachedBlocked: BlockedUser[] = [];

/** People the signed-in user has blocked. `ids` is for quick lookups, `list` for the management screen. */
export function useBlocks(): { ids: Set<string>; list: BlockedUser[] } {
  const [list, setList] = useState<BlockedUser[]>(cachedBlocked);

  useEffect(() => {
    if (!auth) return;
    let unsub: (() => void) | undefined;
    const stop = onAuthStateChanged(auth, (user) => {
      unsub?.();
      unsub = undefined;
      if (!user) return setList((cachedBlocked = []));
      unsub = subscribeToBlocks(user.uid, (b) => setList((cachedBlocked = b)));
    });
    return () => {
      stop();
      unsub?.();
    };
  }, []);

  const ids = useMemo(() => new Set(list.map((b) => b.id)), [list]);
  return { ids, list };
}

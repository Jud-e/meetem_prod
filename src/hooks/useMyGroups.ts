import { onAuthStateChanged } from 'firebase/auth';
import { useEffect, useState } from 'react';
import { auth } from '@/services/firebase';
import { subscribeToMyGroups } from '@/services/groupService';
import { Group } from '@/types/models';

/** The groups the signed-in user has joined, kept live. Empty when signed out or in no groups. */
export function useMyGroups(): Group[] {
  const [groups, setGroups] = useState<Group[]>([]);

  useEffect(() => {
    if (!auth) return;
    let unsubscribeGroups: (() => void) | undefined;
    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
      unsubscribeGroups?.();
      unsubscribeGroups = undefined;
      if (!user) {
        setGroups([]);
        return;
      }
      unsubscribeGroups = subscribeToMyGroups(user.uid, setGroups);
    });
    return () => {
      unsubscribeAuth();
      unsubscribeGroups?.();
    };
  }, []);

  return groups;
}
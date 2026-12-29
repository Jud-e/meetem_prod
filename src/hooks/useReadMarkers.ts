import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
const key = (uid: string, id: string) => 'meetem.read.' + uid + '.' + id;
export function useReadMarkers(uid: string, idsKey: string) {
  const [markers, setMarkers] = useState<Record<string, number>>({});
  useFocusEffect(
    useCallback(() => {
      let active = true;
      const ids: string[] = JSON.parse(idsKey);
      AsyncStorage.multiGet(ids.map((id) => key(uid, id)))
        .then((pairs) => {
          if (active) setMarkers(Object.fromEntries(pairs.map((pair, i) => [ids[i], Number(pair[1] || 0)])));
        })
        .catch(() => {});
      return () => {
        active = false;
      };
    }, [uid, idsKey]),
  );
  return markers;
}
export function useReadBoundary(uid: string, id: string, last: number | undefined) {
  const [boundary, setBoundary] = useState<number>();
  const [focused, setFocused] = useState(false);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      setBoundary(undefined);
      AsyncStorage.getItem(key(uid, id))
        .then((v) => {
          if (active) {
            setBoundary(Number(v || 0));
            setFocused(true);
          }
        })
        .catch(() => {});
      return () => {
        active = false;
        setFocused(false);
      };
    }, [uid, id]),
  );
  useEffect(() => {
    if (focused && last && boundary !== undefined && last > boundary)
      AsyncStorage.setItem(key(uid, id), String(last)).catch(() => {});
  }, [uid, id, last, focused, boundary]);
  return boundary;
}

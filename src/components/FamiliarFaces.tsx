import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, Switch, Text, View } from 'react-native';
import { apiFetch, friendlyError } from '@/services/api';
import { Notice, useMeetEmColors } from './MeetEmUI';

export function RecognitionSetting() {
  const c = useMeetEmColors();
  const [enabled, setEnabled] = useState<boolean>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      setError('');
      setEnabled(undefined);
      apiFetch<{ enabled: boolean }>('/me/familiar')
        .then((d) => {
          if (active) setEnabled(d.enabled);
        })
        .catch((e) => {
          if (active) setError(friendlyError(e));
        });
      return () => {
        active = false;
      };
    }, [retry]),
  );
  async function update(next: boolean) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const d = await apiFetch<{ enabled: boolean }>('/me/familiar', {
        method: 'POST',
        body: { enabled: next },
      });
      setEnabled(d.enabled);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={{ padding: 16, gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={{ color: c.text, fontWeight: '700', fontSize: 16 }}>Familiar faces</Text>
        {enabled !== undefined ? (
          <Switch
            accessibilityLabel="Familiar faces"
            disabled={busy}
            value={enabled}
            onValueChange={update}
          />
        ) : !error ? (
          <ActivityIndicator color={c.accent} />
        ) : null}
      </View>
      <Text style={{ color: c.muted, fontSize: 13, lineHeight: 19 }}>
        If you both opt in, people you checked in with can see a count of familiar faces at events whose
        groups you join. No names are shown, but someone could guess in a small group. Turn off anytime.
      </Text>
      {!!error && (
        <Pressable accessibilityRole="button" onPress={() => setRetry((n) => n + 1)}>
          <Text style={{ color: c.danger }}>{error} Tap to retry.</Text>
        </Pressable>
      )}
    </View>
  );
}

export function FamiliarFaces({ eventId }: { eventId: string }) {
  const [count, setCount] = useState(0);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      setCount(0);
      apiFetch<{ count: number }>('/events/' + encodeURIComponent(eventId) + '/familiar')
        .then((result) => {
          if (active) setCount(result.count);
        })
        .catch(() => {});
      return () => {
        active = false;
      };
    }, [eventId]),
  );
  if (!count) return null;
  return (
    <Notice icon="people-outline">
      {count} familiar {count === 1 ? 'face has' : 'faces have'} joined a group for this event.
    </Notice>
  );
}

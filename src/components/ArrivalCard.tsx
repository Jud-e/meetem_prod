import { MeetIcon } from '@/components/MeetIcon';
import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { AppState, Pressable, ScrollView, Text, View } from 'react-native';
import { useEvents } from '@/hooks/useEvents';
import { useEventClock } from '@/hooks/useEventClock';
import { nextStart, formatClock } from '@/data/eventTime';
import { apiFetch, friendlyError } from '@/services/api';
import { Chip, useMeetEmColors } from './MeetEmUI';

const choices = { way: 'On my way', arrived: "I've arrived", late: 'Running late', out: 'Can’t make it' };
type Status = keyof typeof choices;
type Summary = { mine: Status | null; counts: Record<Status, number> };

export function ArrivalCard({ groupId, eventId }: { groupId: string; eventId: string }) {
  const event = useEvents().find((e) => e.id === eventId);
  const now = useEventClock();
  if (!event) return null;
  const start = nextStart(event, now - 3600000);
  if (!Number.isFinite(start) || Math.abs(start - now) > 3600000) return null;
  const date = new Date(start);
  return (
    <CheckIn
      key={groupId + '_' + start}
      groupId={groupId}
      start={start}
      heading={formatClock(date.getHours(), date.getMinutes()) + ' · ' + (event.venue || event.name)}
    />
  );
}

function CheckIn({ groupId, start, heading }: { groupId: string; start: number; heading: string }) {
  const c = useMeetEmColors();
  const [data, setData] = useState<Summary>();
  const [expanded, toggle] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const version = useRef(0);
  const saving = useRef(false);
  const load = useCallback(
    async (status?: Status) => {
      if (saving.current) return;
      if (status) {
        saving.current = true;
        setBusy(true);
      }
      const request = ++version.current;
      const url = '/groups/' + encodeURIComponent(groupId) + '/arrival';
      try {
        const result = status
          ? await apiFetch<Summary>(url, { method: 'POST', body: { start, status } })
          : await apiFetch<Summary>(url + '?start=' + start);
        if (request === version.current) {
          setData(result);
          setError('');
        }
      } catch (e) {
        if (request === version.current) setError(friendlyError(e));
      } finally {
        if (status) {
          saving.current = false;
          setBusy(false);
        }
      }
    },
    [groupId, start],
  );
  useFocusEffect(
    useCallback(() => {
      void load();
      const timer = setInterval(() => {
        if (AppState.currentState === 'active') void load();
      }, 30000);
      return () => {
        clearInterval(timer);
        version.current++;
      };
    }, [load]),
  );
  const count = data?.counts;
  return (
    <View style={{ backgroundColor: c.soft, padding: 12, gap: 6 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={() => toggle(!expanded)}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text style={{ flex: 1, fontWeight: '700', color: c.accent }}>Check in · {heading}</Text>
          <MeetIcon name={expanded ? 'collapse' : 'expand'} color={c.accent} />
        </View>
        {count && (
          <Text style={{ color: c.text, fontSize: 13, marginTop: 4 }}>
            {count.arrived} arrived · {count.way} on the way · {count.late} late · {count.out} out
          </Text>
        )}
      </Pressable>
      {expanded && (
        <>
          <Text style={{ color: c.muted, fontSize: 12 }}>
            Optional · Group totals only · No location sharing
          </Text>
          <View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {(Object.keys(choices) as Status[]).map((key) => (
                <Chip
                  key={key}
                  label={choices[key]}
                  selected={data?.mine === key}
                  disabled={busy}
                  onPress={() => void load(key)}
                />
              ))}
            </ScrollView>
          </View>
          {!!error && <Text style={{ color: c.danger }}>{error}</Text>}
        </>
      )}
    </View>
  );
}

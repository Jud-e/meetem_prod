import { MeetIcon } from '@/components/MeetIcon';
import { useEffect, useState } from 'react';
import { Alert, Modal, Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { apiFetch, friendlyError } from '@/services/api';
import { useEvents } from '@/hooks/useEvents';
import { formatEventTime } from '@/data/eventFilters';
import type { ChatMessage } from '@/types/models';
import { Chip, useMeetEmColors } from './MeetEmUI';

const icons = ['👍', '❤️', '😂', '🎉'];
export async function choose(group: string, messageId: string, kind: 'votes' | 'reactions', index: number) {
  try {
    const result = await apiFetch<{ selected: number | null }>(
      '/groups/' + encodeURIComponent(group) + '/action',
      { method: 'POST', body: { messageId, kind, index } },
    );
    if (kind === 'votes')
      Alert.alert(
        result.selected === null ? 'Vote removed' : 'Vote saved',
        result.selected === null ? 'You can vote again.' : 'Select the same option to withdraw your vote.',
      );
  } catch (e) {
    Alert.alert('Could not update', friendlyError(e));
  }
}
export function Totals({ group, message }: { group: string; message: ChatMessage }) {
  const c = useMeetEmColors();
  if (!message.votes && !message.reactions?.some(Boolean)) return null;
  return (
    <View
      style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', paddingHorizontal: 16, paddingVertical: 5 }}
    >
      {message.votes?.map((n, i) => (
        <Chip
          key={i}
          selected={false}
          label={['Yes', 'Maybe', 'No'][i] + ' · ' + n}
          onPress={() => void choose(group, message.id, 'votes', i)}
        />
      ))}
      {message.reactions?.map((n, i) =>
        n > 0 ? (
          <Chip
            key={'r' + i}
            selected={false}
            label={icons[i] + ' ' + n}
            onPress={() => void choose(group, message.id, 'reactions', i)}
          />
        ) : null,
      )}
    </View>
  );
}
export function Tools({
  group,
  message,
  mine,
  close,
  reply,
  safety,
}: {
  group: string;
  message: ChatMessage;
  mine: boolean;
  close: () => void;
  reply: () => void;
  safety: () => void;
}) {
  const c = useMeetEmColors();
  return (
    <Modal visible transparent animationType="fade" onRequestClose={close}>
      <View style={{ flex: 1, backgroundColor: '#0007', justifyContent: 'center', padding: 20 }}>
        <View style={{ backgroundColor: c.surface, borderRadius: 24, padding: 20, gap: 16 }}>
          <Text numberOfLines={2} style={{ color: c.text, fontWeight: '600' }}>
            {message.senderName} · {message.text || 'Photo'}
          </Text>
          <View style={{ flexDirection: 'row', justifyContent: 'space-around' }}>
            {icons.map((icon, index) => (
              <Pressable
                key={icon}
                accessibilityRole="button"
                onPress={() => {
                  close();
                  void choose(group, message.id, 'reactions', index);
                }}
                style={{ padding: 9 }}
              >
                <Text style={{ fontSize: 24 }}>{icon}</Text>
              </Pressable>
            ))}
          </View>
          <Chip
            label="Reply in group"
            selected
            icon="return-up-back-outline"
            onPress={() => {
              close();
              reply();
            }}
          />
          {!mine && (
            <Chip
              label="Report or block"
              selected={false}
              onPress={() => {
                close();
                setTimeout(safety, 350);
              }}
            />
          )}
          <Chip label="Cancel" selected={false} onPress={close} />
        </View>
      </View>
    </Modal>
  );
}

export function MeetingPin({ group, eventId }: { group: string; eventId: string }) {
  const event = useEvents().find((e) => e.id === eventId);
  const router = useRouter();
  const c = useMeetEmColors();
  const [muted, setMuted] = useState<boolean>();
  const [busy, setBusy] = useState(false);
  const path = '/groups/' + encodeURIComponent(group) + '/mute';
  useEffect(() => {
    let active = true;
    apiFetch<{ muted: boolean }>(path)
      .then((d) => {
        if (active) setMuted(d.muted);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [path]);
  async function toggle() {
    setBusy(true);
    try {
      const value = await apiFetch<{ muted: boolean }>(path, { method: 'POST', body: { muted: !muted } });
      setMuted(value.muted);
    } catch (e) {
      Alert.alert('Could not update notifications', friendlyError(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <View
      style={{
        flexDirection: 'row',
        gap: 10,
        paddingHorizontal: 16,
        alignItems: 'center',
        backgroundColor: c.surface,
      }}
    >
      {event && (
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push({ pathname: '/event/[id]', params: { id: eventId } })}
          style={{ flex: 1, paddingVertical: 9 }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <MeetIcon name="venue" color={c.accent} size={16} />
            <Text numberOfLines={1} style={{ flex: 1, color: c.accent, fontWeight: '700' }}>
              {event.venue || event.name}
            </Text>
          </View>
          <Text numberOfLines={1} style={{ color: c.muted, fontSize: 12 }}>
            {formatEventTime(event)}
          </Text>
        </Pressable>
      )}
      {muted !== undefined && (
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={toggle}
          style={{ paddingVertical: 14 }}
        >
          <Text style={{ color: c.accent, fontWeight: '600' }}>{muted ? 'Unmute chat' : 'Mute chat'}</Text>
        </Pressable>
      )}
    </View>
  );
}

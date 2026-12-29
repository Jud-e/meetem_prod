import { Pop } from '@/components/Motion';
import { categoryMeta } from '@/data/categories';
import { eventImage } from '@/data/categoryImages';
import { formatClock, nextStart } from '@/data/eventTime';
import type { EventItem } from '@/types/models';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useMeetEmColors } from './MeetEmUI';

type Props = {
  event: EventItem; now: number; width?: number; saved?: boolean; host?: boolean;
  onSave?: () => void; busy?: boolean; chatId?: string; past?: boolean;
};

export function SocialEventCard({ event, now, width, saved, host, onSave, busy, chatId, past }: Props) {
  const c = useMeetEmColors();
  const router = useRouter();
  const date = new Date(nextStart(event, now));
  const day = date.toLocaleDateString('en-CA', {
    weekday: 'short', month: 'short', day: 'numeric',
    ...(date.getFullYear() !== new Date(now).getFullYear() ? { year: 'numeric' as const } : {})
  });
  const when = day + ' · ' + formatClock(date.getHours(), date.getMinutes());
  const cost = event.priceCents == null ? '' : event.priceCents === 0 ? 'Free' : '$' + (event.priceCents / 100).toFixed(2);
  const place = event.venue || categoryMeta(event.category).label;
  const open = () => router.push({ pathname: '/event/[id]', params: { id: event.id } });
  const chat = () => router.push({ pathname: '/group/[id]', params: { id: chatId! } });
  const edit = () => router.push({ pathname: '/edit-event', params: { id: event.id } });
  const status = host ? 'Hosting' : chatId ? 'Group joined' : saved ? 'Interested' : '';
  return <View style={[s.card, { width, minWidth: width, backgroundColor: c.surface, borderColor: c.border }]}>
    <Pressable accessibilityRole="button" accessibilityLabel={[event.name, when, place, cost, status].filter(Boolean).join(', ')}
      onPress={open} style={({ pressed }) => [!width && s.inline, pressed && { opacity: 0.75 }]}>
      <Image
        source={eventImage(event)}
        resizeMode="cover"
        style={width ? s.cover : s.thumb}
      />
      {/* {event.imageData
        ? <Image source={eventImage(event)} resizeMode="cover" style={width ? s.cover : s.thumb} />
        : <View style={[width ? s.cover : s.thumb, s.placeholder, { backgroundColor: categoryMeta(event.category).color + '18' }]}>
          <View style={[s.orbit, { borderColor: categoryMeta(event.category).color + '26' }]} />
          <Text style={{ fontSize: width ? 46 : 30 }}>{categoryMeta(event.category).emoji}</Text>
        </View>} */}
      <View style={[s.copy, !width && { flex: 1 }, !!onSave && !width && { paddingRight: 46 }]}>
        <Text numberOfLines={1} style={[s.when, { color: c.accent }]}>{when}</Text>
        <Text numberOfLines={2} style={[s.title, { color: c.text }]}>{event.name}</Text>
        <Text numberOfLines={1} style={{ color: c.muted }}>{place}</Text>
        <Text numberOfLines={1} style={[s.meta, { color: c.accent }]}>
          {[status || event.interestCount + ' interested', cost, event.schedule && 'Weekly'].filter(Boolean).join('  ·  ')}
        </Text>
      </View>
    </Pressable>
    {onSave && <Pressable accessibilityRole="button" disabled={busy}
      accessibilityLabel={(saved ? 'Remove interest in ' : 'Mark interest in ') + event.name}
      accessibilityState={{ selected: !!saved, busy }} onPress={onSave}
      style={[s.heart, { backgroundColor: c.surface, opacity: busy ? 0.5 : 1 }]}>
      <Pop active={!!saved}><Ionicons name={saved ? 'heart' : 'heart-outline'} size={22} color={saved ? c.error : c.accent} /></Pop>
    </Pressable>}
    {!width && (chatId || (host && !past)) && <View style={[s.actions, { borderColor: c.border }]}>
      {chatId && <Pressable accessibilityRole="button" style={s.action} onPress={chat}>
        <Ionicons name="chatbubbles-outline" size={17} color={c.accent} />
        <Text style={[s.when, { color: c.accent }]}>Open chat</Text>
      </Pressable>}
      {host && !past && <Pressable accessibilityRole="button" style={s.action} onPress={edit}>
        <Ionicons name="create-outline" size={17} color={c.accent} />
        <Text style={[s.when, { color: c.accent }]}>Edit event</Text>
      </Pressable>}
    </View>}
  </View>;
}

const s = StyleSheet.create({
  card: { borderRadius: 21, borderWidth: 1, overflow: 'hidden' },
  inline: { flexDirection: 'row', alignItems: 'center' },
  placeholder: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  orbit: { position: 'absolute', width: 156, height: 156, borderWidth: 16, borderRadius: 78 },
  cover: { width: '100%', height: 124 },
  thumb: { width: '24%', height: 96, borderRadius: 14, marginLeft: 12 },
  copy: { padding: 14, gap: 4 },
  when: { fontSize: 13, fontWeight: '700' },
  title: { fontSize: 18, fontWeight: '700', letterSpacing: -0.4 },
  meta: { fontSize: 12, fontWeight: '600', marginTop: 5 },
  heart: { position: 'absolute', top: 6, right: 6, height: 44, width: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', borderTopWidth: 1 },
  action: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 46 },
});

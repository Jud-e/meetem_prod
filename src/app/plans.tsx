import { Skeleton } from '@/components/Motion';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActionButton, Chip, useMeetEmColors } from '@/components/MeetEmUI';
import { BottomNav } from '@/components/map/BottomNav';
import { SocialEventCard } from '@/components/SocialEventCard';
import { buildPlans, PlanTab, planTabs } from '@/data/socialEvents';
import { useEventAccount } from '@/hooks/useEvents';
import { useEventClock } from '@/hooks/useEventClock';

const copy: Record<PlanTab, [string, string]> = {
  Upcoming: ['Events you host or have joined through a group.', 'No upcoming plans'],
  Interested: ['Events you marked with a heart.', 'No saved events yet'],
  Hosting: ['Upcoming events you created. Use the + on Explore to add one.', 'No events to host yet'],
  Past: ['Previous plans and interests, including events you may have missed.', 'No past plans yet'],
};

export default function Plans() {
  const c = useMeetEmColors();
  const router = useRouter();
  const [tab, select] = useState<PlanTab>('Upcoming');
  const now = useEventClock();
  const { events, uid, interests, groups, pending, waitingGroups, waitingInterests } = useEventAccount();
  const { plans, chats } = useMemo(() => buildPlans(events, uid, interests, groups, now), [events, uid, interests, groups, now]);
  const loading = pending || waitingGroups || waitingInterests;
  return <SafeAreaView style={[s.screen, { backgroundColor: c.background }]}>
    <Text accessibilityRole="header" style={[s.title, { color: c.text }]}>My Plans</Text>
    <View><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.tabs}>
      {planTabs.map(key => <Chip key={key} label={key + (plans[key].length ? ' · ' + plans[key].length : '')}
        selected={tab === key} onPress={() => select(key)} />)}
    </ScrollView></View>
    <Text style={[s.hint, { color: c.muted }]}>{copy[tab][0]}</Text>
    <FlatList key={tab} data={plans[tab]} keyExtractor={e => e.id} contentContainerStyle={s.list}
      renderItem={({ item }) => <SocialEventCard event={item} now={now} saved={interests.has(item.id)}
        chatId={chats.get(item.id)?.id} host={!!uid && item.createdBy === uid} past={tab === 'Past'} />}
      ListEmptyComponent={loading ? <Skeleton /> : <View style={s.empty}>
        <View style={[s.icon, { backgroundColor: c.soft }]}>
          <Ionicons name={tab === 'Interested' ? 'heart-outline' : 'calendar-outline'} color={c.accent} size={32} />
        </View>
        <Text style={[s.emptyTitle, { color: c.text }]}>{copy[tab][1]}</Text>
        <View style={{ width: '100%', maxWidth: 280 }}><ActionButton label={tab === 'Hosting' ? 'Open Explore' : 'Discover events'}
          onPress={() => router.navigate(tab === 'Hosting' ? '/map' : '/discover')} icon="arrow-forward" /></View>
      </View>} />
    <BottomNav active="plans" />
  </SafeAreaView>;
}

const s = StyleSheet.create({
  screen: { flex: 1, paddingBottom: 10 },
  title: { fontSize: 34, fontWeight: '700', letterSpacing: -1, margin: 20 },
  tabs: { paddingHorizontal: 20, gap: 8 },
  hint: { marginHorizontal: 20, marginVertical: 16, lineHeight: 20 },
  list: { paddingHorizontal: 16, gap: 14, paddingBottom: 24, flexGrow: 1 },
  empty: { alignItems: 'center', paddingTop: 42, gap: 18 },
  icon: { width: 74, height: 74, borderRadius: 37, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { fontSize: 20, fontWeight: '700' },
});

import { Skeleton } from '@/components/Motion';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BottomNav } from '@/components/map/BottomNav';
import { Chip, Notice, useMeetEmColors } from '@/components/MeetEmUI';
import { SocialEventCard } from '@/components/SocialEventCard';
import { categoryMeta } from '@/data/categories';
import { collections, upcoming } from '@/data/socialEvents';
import { useEventAccount } from '@/hooks/useEvents';
import { useEventClock } from '@/hooks/useEventClock';
import { useGroupCapacity } from '@/hooks/useGroupCapacity';
import { toggleInterest } from '@/services/eventService';
import { defaults, loadPreferences, rankEvents } from '@/services/preferences';
import type { EventItem } from '@/types/models';

export default function Discover() {
  const c = useMeetEmColors();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const now = useEventClock();
  const { events, interests, uid, pending } = useEventAccount();
  const [prefs, setPrefs] = useState(defaults);
  const [focused, setFocused] = useState(false);
  const [query, setQuery] = useState('');
  const [section, setSection] = useState('Highlights');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const lock = useRef(false);
  useFocusEffect(useCallback(() => {
    let active = true;
    setFocused(true);
    if (!uid) setPrefs(defaults);
    else loadPreferences(uid).catch(() => defaults).then(p => { if (active) setPrefs(p); });
    return () => { active = false; setFocused(false); };
  }, [uid]));

  const future = useMemo(() => upcoming(events, now), [events, now]);
  const { groups } = useGroupCapacity(focused && !!uid, future);
  const sections = useMemo(() => collections(rankEvents(future, prefs, now), prefs.topics, groups, now),
    [future, prefs, groups, now]);
  const term = query.trim().toLowerCase();
  const selected = sections.find(s => s.title === section);
  const highlights = !term && (section === 'Highlights' || (!selected && section !== 'All events'));
  const results = term ? future.filter(e =>
    [e.name, e.venue, categoryMeta(e.category).label].join(' ').toLowerCase().includes(term))
    : selected?.items ?? future;

  async function save(event: EventItem) {
    if (lock.current) return;
    if (!uid) { setError('Sign in to mark interest.'); return; }
    lock.current = true;
    setBusy(event.id);
    setError('');
    try {
      await toggleInterest(event.id, uid);
    } catch {
      setError('Could not update your plans. Check your connection and try again.');
    } finally {
      lock.current = false;
      setBusy('');
    }
  }

  function card(event: EventItem, cardWidth?: number) {
    const host = !!uid && event.createdBy === uid;
    return <SocialEventCard event={event} now={now} width={cardWidth} saved={interests.has(event.id)}
      busy={busy === event.id} host={host} onSave={host ? undefined : () => save(event)} />;
  }

  const empty = <Text style={[s.empty, { color: c.muted }]}>
    {term ? 'No matches. Try another activity or venue.' : 'No upcoming events yet. Check back soon.'}
  </Text>;
  return <SafeAreaView style={[s.screen, { backgroundColor: c.background }]}>
    <View style={s.header}>
      <Text accessibilityRole="header" style={[s.title, { color: c.text }]}>Discover</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Edit event preferences"
        onPress={() => router.push({ pathname: '/onboarding', params: { edit: '1' } })}
        style={[s.options, { backgroundColor: c.soft }]}>
        <Ionicons name="options-outline" size={23} color={c.accent} />
      </Pressable>
    </View>
    <View style={[s.search, { backgroundColor: c.surface, borderColor: c.border }]}>
      <Ionicons name="search-outline" size={20} color={c.accent} />
      <TextInput placeholder="Search events, places or topics" accessibilityLabel="Search all events"
        style={[s.input, { color: c.text }]} placeholderTextColor={c.muted} value={query}
        autoCorrect={false} returnKeyType="search" onChangeText={setQuery} />
      {!!query && <Pressable accessibilityRole="button" accessibilityLabel="Clear search" hitSlop={10} onPress={() => setQuery('')}>
        <Ionicons name="close-circle" size={22} color={c.muted} />
      </Pressable>}
    </View>
    {!term && <View><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.tabs}>
      {['Highlights', 'All events', ...sections.map(s => s.title)].map(title =>
        <Chip key={title} label={title} selected={highlights ? title === 'Highlights' : title === section}
          onPress={() => setSection(title)} />)}
    </ScrollView></View>}
    {!!error && <Notice danger>{error}</Notice>}
    {pending ? <View style={{flex:1,overflow:"hidden"}}><Skeleton kind="feed" rows={2}/></View> : highlights ? <FlatList data={sections} keyExtractor={item => item.title} ListEmptyComponent={empty}
      contentContainerStyle={s.rails} renderItem={({ item }) => <View>
        <View style={s.sectionHeader}>
          <Text accessibilityRole="header" style={[s.heading, { color: c.text }]}>{item.title}</Text>
          {item.items.length > 1 && <Pressable accessibilityRole="button" hitSlop={10}
            accessibilityLabel={'See all ' + item.title} onPress={() => setSection(item.title)}>
            <Text style={{ color: c.accent, fontWeight: '700' }}>See all</Text>
          </Pressable>}
        </View>
        <FlatList horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.row}
          data={item.items.slice(0, 6)} keyExtractor={e => e.id}
          renderItem={({ item: e }) => card(e, Math.min(width - (item.items.length > 1 ? 68 : 40), 360))} />
      </View>} /> :
      <FlatList key={term ? 'search' : section} data={results} contentContainerStyle={s.list}
        keyboardShouldPersistTaps="handled" keyExtractor={e => e.id} ListEmptyComponent={empty}
        renderItem={({ item }) => card(item)} />}
    <BottomNav active="discover" />
  </SafeAreaView>;
}

const s = StyleSheet.create({
  screen: { flex: 1, paddingBottom: 10 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginHorizontal: 20, marginVertical: 14 },
  title: { fontSize: 34, fontWeight: '700', letterSpacing: -1 },
  options: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  search: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, gap: 9, borderWidth: 1, borderRadius: 24, marginHorizontal: 20 },
  input: { flex: 1, minWidth: 0, height: 46, fontSize: 15 },
  tabs: { paddingHorizontal: 20, paddingVertical: 14, gap: 8 },
  rails: { gap: 24, paddingTop: 5, paddingBottom: 24 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: 20, marginBottom: 12 },
  heading: { fontSize: 21, fontWeight: '700', letterSpacing: -0.5, flexShrink: 1 },
  row: { paddingHorizontal: 20, gap: 12 },
  list: { paddingHorizontal: 16, paddingVertical: 10, gap: 12 },
  empty: { margin: 32, fontSize: 16, textAlign: 'center' },
});

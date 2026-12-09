import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  View,
  Text,
  Image,
  StyleSheet,
  ScrollView,
  Pressable,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { eventImage } from '@/data/categoryImages';
import { categoryMeta } from '@/data/categories';
import { formatEventTime } from '@/data/eventFilters';
import { nextStart, scheduleLabel } from '@/data/eventTime';
import { useEvents, useMyInterests } from '@/hooks/useEvents';
import { toggleInterest } from '@/services/eventService';
import { currentUserId } from '@/services/currentUser';
import { canCreateGroup, INTEREST_THRESHOLD } from '@/services/groupEligibility';
import { subscribeToGroupsForEvent, joinGroup, createGroup } from '@/services/groupService';
import { useTheme } from '@/theme/ThemeProvider';
import { Group, GROUP_CAPACITY, GROUP_MIN_SIZE, groupLimit } from '@/types/models';

function asId(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? '';
  return value ?? '';
}

export default function EventDetailScreen() {
  const { id: rawId } = useLocalSearchParams<{ id: string }>();
  const id = asId(rawId);
  const theme = useTheme();
  const router = useRouter();
  const events = useEvents();
  const event = events.find((e) => e.id === id);
  const myInterests = useMyInterests();
  const interested = myInterests.has(id);
  const [interestBusy, setInterestBusy] = useState(false);
  const [groupSize, setGroupSize] = useState(10);
  const [groups, setGroups] = useState<Group[]>([]);
  const [loadingGroups, setLoadingGroups] = useState(true);
  const [pendingGroupId, setPendingGroupId] = useState<string | null>(null);

  useEffect(() => {
    if (!event) {
      setLoadingGroups(false);
      return;
    }
    const unsubscribe = subscribeToGroupsForEvent(event.id, (g) => {
      setGroups(g);
      setLoadingGroups(false);
    });
    return unsubscribe;
  }, [event?.id]);

  if (!event) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
        <Pressable onPress={() => router.back()} style={{ padding: 24 }}>
          <Text style={{ color: theme.primary }}>‹ Back</Text>
        </Pressable>
        <Text style={{ color: theme.text, paddingHorizontal: 24 }}>Event not found.</Text>
      </SafeAreaView>
    );
  }

  const uid = currentUserId();
  const interestCount = event.interestCount;
  const eligible = canCreateGroup(event);
  const allFull = groups.length > 0 && groups.every((g) => g.memberCount >= groupLimit(g));
  const ev = event;

  async function handleToggleInterest() {
    if (interestBusy) return;
    setInterestBusy(true);
    try {
      await toggleInterest(ev.id, uid);
    } catch (e) {
      console.warn('toggleInterest failed', e);
    } finally {
      setInterestBusy(false);
    }
  }

  async function handleTapGroup(group: Group) {
    const alreadyMember = group.memberIds.includes(uid);
    if (!alreadyMember) {
      setPendingGroupId(group.id);
      const joined = await joinGroup(group.id, uid);
      setPendingGroupId(null);
      if (!joined) return;
    }
    router.push({ pathname: '/group/[id]', params: { id: group.id } });
  }

  async function handleCreate() {
    setPendingGroupId('create');
    const groupId = await createGroup(ev.id, ev.name, uid, groupSize);
    setPendingGroupId(null);
    if (!groupId) return;
    router.push({ pathname: '/group/[id]', params: { id: groupId } });
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={{ padding: 24 }}>
        <Pressable onPress={() => router.back()} style={{ marginBottom: 16 }}>
          <Text style={{ color: theme.primary, fontSize: 16 }}>‹ Back</Text>
        </Pressable>
        <Image source={eventImage(event)} style={styles.hero} resizeMode="cover" />
        {event.isUgc ? (
          <View style={[styles.badge, { backgroundColor: theme.primary + '1F' }]}>
            <Text style={{ color: theme.primary, fontSize: 11, fontWeight: '700' }}>COMMUNITY EVENT</Text>
          </View>
        ) : null}
        <Text style={[styles.title, { color: theme.text }]}>{event.name}</Text>
        <Text style={{ color: theme.textMuted, marginTop: 6 }}>
          {categoryMeta(event.category).emoji} {categoryMeta(event.category).label}
        </Text>
        <Text style={{ color: theme.textMuted, marginTop: 4 }}>
          {event.schedule
            ? `${scheduleLabel(event.schedule)}\nNext: ${new Date(nextStart(event)).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`
            : formatEventTime(event)}
        </Text>
        {event.venue ? <Text style={{ color: theme.textMuted, marginTop: 4 }}>📍 {event.venue}</Text> : null}
        {event.description ? <Text style={{ color: theme.text, marginTop: 12 }}>{event.description}</Text> : null}

        <View style={styles.interestRow}>
          <Text style={{ color: theme.text, fontSize: 16, fontWeight: '600', flex: 1 }}>{interestCount} interested</Text>
          <Pressable
            onPress={handleToggleInterest}
            style={[styles.interestButton, { borderColor: interested ? theme.primary : theme.border }]}
          >
            <Text style={{ color: interested ? theme.primary : theme.text, fontWeight: '600' }}>
              {interested ? "♥ I'm interested" : '♡ Mark interest'}
            </Text>
          </Pressable>
        </View>

        {event.isUgc && !eligible ? (
          <Text style={{ color: theme.textMuted, fontSize: 13, marginTop: 8 }}>
            Needs {INTEREST_THRESHOLD}+ interested before a group can be created.
          </Text>
        ) : null}

        <View style={[styles.divider, { backgroundColor: theme.border }]} />

        <Text style={[styles.sectionTitle, { color: theme.text }]}>Groups</Text>

        {loadingGroups ? (
          <ActivityIndicator color={theme.primary} style={{ marginTop: 12 }} />
        ) : groups.length === 0 ? (
          <Text style={{ color: theme.textMuted, marginTop: 8 }}>
            {eligible
              ? 'No groups yet — be the first to start one.'
              : 'No groups yet. Once enough people are interested, anyone can start one.'}
          </Text>
        ) : (
          groups.map((group) => (
            <GroupTile
              key={group.id}
              group={group}
              uid={uid}
              pending={pendingGroupId === group.id}
              onPress={() => handleTapGroup(group)}
            />
          ))
        )}

        {eligible && (groups.length === 0 || allFull) ? (
          <View style={styles.sizeRow}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: theme.text, fontWeight: '600' }}>Group size</Text>
              <Text style={{ color: theme.textMuted, fontSize: 12 }}>Smaller groups feel more personal (2–{GROUP_CAPACITY})</Text>
            </View>
            <Pressable
              onPress={() => setGroupSize((n) => Math.max(GROUP_MIN_SIZE, n - 1))}
              style={[styles.stepper, { borderColor: theme.border }]}
            >
              <Text style={{ color: theme.text, fontSize: 18 }}>−</Text>
            </Pressable>
            <Text style={{ color: theme.text, fontWeight: '700', fontSize: 18, width: 32, textAlign: 'center' }}>{groupSize}</Text>
            <Pressable
              onPress={() => setGroupSize((n) => Math.min(GROUP_CAPACITY, n + 1))}
              style={[styles.stepper, { borderColor: theme.border }]}
            >
              <Text style={{ color: theme.text, fontSize: 18 }}>+</Text>
            </Pressable>
          </View>
        ) : null}

        {eligible && (groups.length === 0 || allFull) ? (
          <Pressable onPress={handleCreate} style={[styles.createButton, { borderColor: theme.primary }]}>
            {pendingGroupId === 'create' ? (
              <ActivityIndicator color={theme.primary} />
            ) : (
              <Text style={{ color: theme.primary, fontWeight: '600' }}>
                {groups.length === 0 ? '+ Create a group' : '+ Start a new group'}
              </Text>
            )}
          </Pressable>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function GroupTile({
  group,
  uid,
  pending,
  onPress,
}: {
  group: Group;
  uid: string;
  pending: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const isMember = group.memberIds.includes(uid);
  const isExcluded = group.excludedUserIds.includes(uid);
  const limit = groupLimit(group);
  const isFull = group.memberCount >= limit;
  const canTap = isMember || (!isFull && !isExcluded);

  return (
    <Pressable onPress={canTap ? onPress : undefined} style={[styles.groupTile, { borderColor: theme.border }]}>
      <Text style={{ color: theme.text, flex: 1 }}>
        {group.memberCount}/{limit} members
      </Text>
      {pending ? (
        <ActivityIndicator color={theme.primary} size="small" />
      ) : isMember ? (
        <Text style={{ color: theme.primary, fontWeight: '600' }}>Joined ›</Text>
      ) : isExcluded ? (
        <Text style={{ color: theme.textMuted }}>Left</Text>
      ) : isFull ? (
        <Text style={{ color: theme.textMuted }}>Full</Text>
      ) : (
        <Text style={{ color: theme.primary, fontWeight: '600' }}>Join</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  hero: { width: '100%', height: 190, borderRadius: 16, marginBottom: 16 },
  badge: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20, marginBottom: 10 },
  title: { fontSize: 26, fontWeight: '700' },
  interestRow: { flexDirection: 'row', alignItems: 'center', marginTop: 24 },
  interestButton: {
    borderWidth: 1.5,
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  divider: { height: 1, marginVertical: 24 },
  sectionTitle: { fontSize: 18, fontWeight: '700', marginBottom: 8 },
  groupTile: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  sizeRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 16 },
  stepper: { width: 36, height: 36, borderRadius: 18, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  createButton: { marginTop: 16, height: 48, borderWidth: 1.5, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { getEventById } from '@/data/mockEvents';
import { currentUserId } from '@/services/currentUser';
import { canCreateGroup, INTEREST_THRESHOLD } from '@/services/groupEligibility';
import { subscribeToGroupsForEvent, joinGroup, createGroup } from '@/services/groupService';
import { useTheme } from '@/theme/ThemeProvider';
import { Group, GROUP_CAPACITY } from '@/types/models';

function asId(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? '';
  return value ?? '';
}
// import { auth } from '@/services/firebase';
// console.log('AUTH USER:', auth?.currentUser?.uid ?? 'NOT SIGNED IN');
export default function EventDetailScreen() {
  const { id: rawId } = useLocalSearchParams<{ id: string }>();
  const id = asId(rawId);
  const theme = useTheme();
  const router = useRouter();
  const event = getEventById(id);

  const [interested, setInterested] = useState(false);
  const [interestCount, setInterestCount] = useState(event?.interestCount ?? 0);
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
  const eligible = canCreateGroup({ ...event, interestCount });
  const allFull = groups.length > 0 && groups.every((g) => g.memberCount >= GROUP_CAPACITY);
  const ev = event;

  function toggleInterest() {
    setInterested((prev) => {
      setInterestCount((c) => c + (prev ? -1 : 1));
      return !prev;
    });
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
    const groupId = await createGroup(ev.id, ev.name, uid);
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
        {event.isUgc ? (
          <View style={[styles.badge, { backgroundColor: theme.primary + '1F' }]}>
            <Text style={{ color: theme.primary, fontSize: 11, fontWeight: '700' }}>COMMUNITY EVENT</Text>
          </View>
        ) : null}
        <Text style={[styles.title, { color: theme.text }]}>{event.name}</Text>
        <Text style={{ color: theme.textMuted, marginTop: 6 }}>
          {new Date(event.time).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}
        </Text>

        <View style={styles.interestRow}>
          <Text style={{ color: theme.text, fontSize: 16, fontWeight: '600', flex: 1 }}>{interestCount} interested</Text>
          <Pressable
            onPress={toggleInterest}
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
  const isFull = group.memberCount >= GROUP_CAPACITY;
  const canTap = isMember || (!isFull && !isExcluded);

  return (
    <Pressable onPress={canTap ? onPress : undefined} style={[styles.groupTile, { borderColor: theme.border }]}>
      <Text style={{ color: theme.text, flex: 1 }}>
        {group.memberCount}/{GROUP_CAPACITY} members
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
  createButton: { marginTop: 16, height: 48, borderWidth: 1.5, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
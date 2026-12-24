import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Image,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PrimaryButton } from '@/components/PrimaryButton';
import { hasAcknowledgedSafetyTips, SafetyTipsModal } from '@/components/safety/SafetyTipsModal';
import { eventImage } from '@/data/categoryImages';
import { categoryMeta } from '@/data/categories';
import { formatEventTime } from '@/data/eventFilters';
import { nextStart, scheduleLabel } from '@/data/eventTime';
import { useEvents, useMyInterests } from '@/hooks/useEvents';
import { currentUserId } from '@/services/currentUser';
import { toggleInterest } from '@/services/eventService';
import { canCreateGroup, INTEREST_THRESHOLD } from '@/services/groupEligibility';
import { friendlyError } from '@/services/api';
import { createGroup, joinGroup, subscribeToGroupsForEvent } from '@/services/groupService';
import { useTheme } from '@/theme/ThemeProvider';
import { Group, GROUP_CAPACITY, GROUP_MIN_SIZE, groupLimit } from '@/types/models';

function asId(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? '';
  return value ?? '';
}

// Sheet background opacity: slightly see-through so the map shows faintly behind it.
const SHEET_ALPHA = 'EB'; // ~92%

export default function EventDetailScreen() {
  const [tipsAction, setTipsAction] = useState<(() => void) | null>(null);
  const { id: rawId } = useLocalSearchParams<{ id: string }>();
  const id = asId(rawId);
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const events = useEvents();
  const event = events.find((e) => e.id === id);
  const myInterests = useMyInterests();
  const uid = currentUserId();

  // Optimistic interest: flip the button instantly, then let the live Firestore value take over.
  const serverInterested = myInterests.has(id);
  const [optimistic, setOptimistic] = useState<boolean | null>(null);
  const [interestError, setInterestError] = useState('');
  const interested = optimistic ?? serverInterested;
  useEffect(() => {
    if (optimistic !== null && optimistic === serverInterested) setOptimistic(null);
  }, [optimistic, serverInterested]);

  const [groupSize, setGroupSize] = useState(10);
  const [groups, setGroups] = useState<Group[]>([]);
  const [loadingGroups, setLoadingGroups] = useState(true);
  const [pendingGroupId, setPendingGroupId] = useState<string | null>(null);

  useEffect(() => {
    if (!event) {
      setLoadingGroups(false);
      return;
    }
    return subscribeToGroupsForEvent(event.id, (g) => {
      setGroups(g);
      setLoadingGroups(false);
    });
  }, [event?.id]);

  // Drag the handle area down to dismiss.
  const dragY = useRef(new Animated.Value(0)).current;
  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 4,
      onPanResponderMove: (_, g) => g.dy > 0 && dragY.setValue(g.dy),
      onPanResponderRelease: (_, g) => {
        if (g.dy > 100 || g.vy > 0.8) router.back();
        else Animated.spring(dragY, { toValue: 0, useNativeDriver: true }).start();
      },
    }),
  ).current;

  const sheetStyle = [
    styles.sheet,
    { backgroundColor: theme.surface + SHEET_ALPHA, paddingBottom: Math.max(insets.bottom, 16) },
    { transform: [{ translateY: dragY }] },
  ];

  const header = (
    <View {...pan.panHandlers} style={styles.handleArea}>
      <View style={[styles.handle, { backgroundColor: theme.border }]} />
    </View>
  );

  if (!event) {
    return (
      <View style={styles.root}>
        <Pressable style={styles.backdrop} onPress={() => router.back()} />
        <Animated.View style={sheetStyle}>
          {header}
          <Text style={{ color: theme.text, padding: 24 }}>Event not found.</Text>
        </Animated.View>
      </View>
    );
  }

  const ev = event;
  const myGroup = groups.find((g) => g.memberIds.includes(uid));
  const eligible = canCreateGroup(ev);
  const allFull = groups.length > 0 && groups.every((g) => g.memberCount >= groupLimit(g));
  // Show the count that matches what the button says right now.
  const shownCount = ev.interestCount + (optimistic !== null && optimistic !== serverInterested ? (optimistic ? 1 : -1) : 0);
  const cat = categoryMeta(ev.category);

  async function handleToggleInterest() {
    const next = !interested;
    setOptimistic(next);
    setInterestError('');
    try {
      await toggleInterest(ev.id, uid);
    } catch (e) {
      console.warn('toggleInterest failed', e);
      setOptimistic(null);
      setInterestError("Couldn't save that. Check your connection and try again.");
    }
  }

  // First time joining/creating a group: show the safety tips, then continue.
  async function withSafetyTips(action: () => void) {
    if (await hasAcknowledgedSafetyTips()) action();
    else setTipsAction(() => action);
  }

  function handleTapGroup(group: Group) {
    withSafetyTips(() => doJoin(group));
  }

  async function doJoin(group: Group) {
    setPendingGroupId(group.id);
    try {
      const joined = await joinGroup(group.id, uid);
      if (joined) router.push({ pathname: '/group/[id]', params: { id: group.id } });
      else Alert.alert("Couldn't join", 'This group is full, or you are not able to join it.');
    } catch (e) {
      console.warn('joinGroup failed', e);
      Alert.alert("Couldn't join", 'Something went wrong. Please try again.');
    } finally {
      setPendingGroupId(null);
    }
  }

  function handleCreate() {
    withSafetyTips(doCreate);
  }

  async function doCreate() {
    setPendingGroupId('create');
    try {
      const groupId = await createGroup(ev.id, ev.name, groupSize);
      if (groupId) router.push({ pathname: '/group/[id]', params: { id: groupId } });
    } catch (e) {
      console.warn('createGroup failed', e);
      Alert.alert("Couldn't create the group", friendlyError(e, 'Something went wrong. Please try again.'));
    } finally {
      setPendingGroupId(null);
    }
  }

  return (
    <View style={styles.root}>
      <Pressable style={styles.backdrop} onPress={() => router.back()} />
      <Animated.View style={sheetStyle}>
        {header}
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <Image source={eventImage(ev)} style={styles.hero} resizeMode="cover" />

          {ev.isUgc ? (
            <View style={[styles.badge, { backgroundColor: theme.primary + '1F' }]}>
              <Text style={{ color: theme.primary, fontSize: 11, fontWeight: '700' }}>COMMUNITY EVENT</Text>
            </View>
          ) : null}
          <Text style={[styles.title, { color: theme.text }]}>{ev.name}</Text>
          <Text style={{ color: theme.textMuted, marginTop: 6 }}>
            {cat.emoji} {cat.label}
          </Text>
          <Text style={{ color: theme.textMuted, marginTop: 4 }}>
            {ev.schedule
              ? `${scheduleLabel(ev.schedule)}\nNext: ${new Date(nextStart(ev)).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`
              : formatEventTime(ev)}
          </Text>
          {ev.venue ? <Text style={{ color: theme.textMuted, marginTop: 4 }}>📍 {ev.venue}</Text> : null}
          {ev.description ? <Text style={{ color: theme.text, marginTop: 12 }}>{ev.description}</Text> : null}

          <View style={styles.interestRow}>
            <Text style={{ color: theme.text, fontSize: 16, fontWeight: '600', flex: 1 }}>{shownCount} interested</Text>
            <Pressable
              onPress={handleToggleInterest}
              style={[
                styles.interestButton,
                interested
                  ? { backgroundColor: theme.primary, borderColor: theme.primary }
                  : { borderColor: theme.border },
              ]}
            >
              <Text style={{ color: interested ? theme.onPrimary : theme.text, fontWeight: '600' }}>
                {interested ? '♥ Interested' : '♡ Mark interest'}
              </Text>
            </Pressable>
          </View>
          {interestError ? <Text style={{ color: theme.error, marginTop: 8, fontSize: 13 }}>{interestError}</Text> : null}

          {ev.isUgc && !eligible ? (
            <Text style={{ color: theme.textMuted, fontSize: 13, marginTop: 8 }}>
              Needs {INTEREST_THRESHOLD}+ interested before a group can be created.
            </Text>
          ) : null}

          <View style={[styles.divider, { backgroundColor: theme.border }]} />

          {loadingGroups ? (
            <ActivityIndicator color={theme.primary} style={{ marginTop: 4 }} />
          ) : myGroup ? (
            // Already in a group for this event: one clear way into the chat.
            <PrimaryButton
              label="Open messages"
              onPress={() => router.push({ pathname: '/group/[id]', params: { id: myGroup.id } })}
            />
          ) : (
            <>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>Groups</Text>
              {groups.length === 0 ? (
                <Text style={{ color: theme.textMuted, marginTop: 4 }}>
                  {eligible
                    ? 'No groups yet. Be the first to start one.'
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
                <>
                  <View style={styles.sizeRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: theme.text, fontWeight: '600' }}>Group size</Text>
                      <Text style={{ color: theme.textMuted, fontSize: 12 }}>
                        Smaller groups feel more personal (2–{GROUP_CAPACITY})
                      </Text>
                    </View>
                    <Pressable
                      onPress={() => setGroupSize((n) => Math.max(GROUP_MIN_SIZE, n - 1))}
                      style={[styles.stepper, { borderColor: theme.border }]}
                    >
                      <Text style={{ color: theme.text, fontSize: 18 }}>−</Text>
                    </Pressable>
                    <Text style={{ color: theme.text, fontWeight: '700', fontSize: 18, width: 32, textAlign: 'center' }}>
                      {groupSize}
                    </Text>
                    <Pressable
                      onPress={() => setGroupSize((n) => Math.min(GROUP_CAPACITY, n + 1))}
                      style={[styles.stepper, { borderColor: theme.border }]}
                    >
                      <Text style={{ color: theme.text, fontSize: 18 }}>+</Text>
                    </Pressable>
                  </View>
                  <Pressable onPress={handleCreate} style={[styles.createButton, { borderColor: theme.primary }]}>
                    {pendingGroupId === 'create' ? (
                      <ActivityIndicator color={theme.primary} />
                    ) : (
                      <Text style={{ color: theme.primary, fontWeight: '600' }}>
                        {groups.length === 0 ? '+ Create a group' : '+ Start a new group'}
                      </Text>
                    )}
                  </Pressable>
                </>
              ) : null}
            </>
          )}
        </ScrollView>
      </Animated.View>
      <SafetyTipsModal
        inline
        visible={!!tipsAction}
        onCancel={() => setTipsAction(null)}
        onConfirm={() => {
          const run = tipsAction;
          setTipsAction(null);
          run?.();
        }}
      />
    </View>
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
  const isExcluded = group.excludedUserIds.includes(uid);
  const limit = groupLimit(group);
  const isFull = group.memberCount >= limit;
  const canTap = !isFull && !isExcluded;

  return (
    <Pressable onPress={canTap ? onPress : undefined} style={[styles.groupTile, { borderColor: theme.border }]}>
      <Text style={{ color: theme.text, flex: 1 }}>
        {group.memberCount}/{limit} members
      </Text>
      {pending ? (
        <ActivityIndicator color={theme.primary} size="small" />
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
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.25)' },
  sheet: {
    maxHeight: '82%',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: -4 },
    elevation: 16,
  },
  handleArea: { alignItems: 'center', paddingTop: 10, paddingBottom: 10 },
  handle: { width: 44, height: 5, borderRadius: 3 },
  content: { paddingHorizontal: 20, paddingBottom: 8 },
  hero: { width: '100%', height: 150, borderRadius: 16, marginBottom: 14 },
  badge: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20, marginBottom: 8 },
  title: { fontSize: 24, fontWeight: '700' },
  interestRow: { flexDirection: 'row', alignItems: 'center', marginTop: 20 },
  interestButton: {
    borderWidth: 1.5,
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  divider: { height: 1, marginVertical: 18 },
  sectionTitle: { fontSize: 18, fontWeight: '700', marginBottom: 4 },
  groupTile: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  sizeRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 16 },
  stepper: { width: 36, height: 36, borderRadius: 18, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  createButton: {
    marginTop: 16,
    height: 48,
    borderWidth: 1.5,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
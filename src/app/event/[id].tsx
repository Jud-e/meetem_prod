import { FamiliarFaces } from '@/components/FamiliarFaces';
import { Skeleton } from '@/components/Motion';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, Animated, Image, PanResponder, Pressable,
  ScrollView, StyleSheet, Text, View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ActionButton, Notice, useMeetEmColors, type MeetEmIcon } from '@/components/MeetEmUI';
import { hasAcknowledgedSafetyTips, SafetyTipsModal } from '@/components/safety/SafetyTipsModal';
import { categoryMeta } from '@/data/categories';
import { eventImage } from '@/data/categoryImages';
import { formatEventTime } from '@/data/eventFilters';
import { nextStart, scheduleLabel } from '@/data/eventTime';
import { useEvents, useMyInterests } from '@/hooks/useEvents';
import { friendlyError } from '@/services/api';
import { currentUserId } from '@/services/currentUser';
import { toggleInterest } from '@/services/eventService';
import { canCreateGroup, INTEREST_THRESHOLD } from '@/services/groupEligibility';
import { createGroup, joinGroup, subscribeToGroupsForEvent } from '@/services/groupService';
import { GROUP_CAPACITY, GROUP_MIN_SIZE, groupLimit, type Group } from '@/types/models';

function asId(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? '';
  return value ?? '';
}

function DetailRow({ icon, label, value, detail }: {
  icon: MeetEmIcon;
  label: string;
  value: string;
  detail?: string;
}) {
  const c = useMeetEmColors();
  return (
    <View style={s.detailRow}>
      <View style={[s.detailIcon, { backgroundColor: c.soft }]}>
        <Ionicons name={icon} size={21} color={c.accent} />
      </View>
      <View style={s.detailCopy}>
        <Text style={[s.detailLabel, { color: c.muted }]}>{label}</Text>
        <Text style={[s.detailValue, { color: c.text }]}>{value}</Text>
        {!!detail && <Text style={[s.detailLabel, { color: c.muted }]}>{detail}</Text>}
      </View>
    </View>
  );
}

export default function EventDetailScreen() {
  const c = useMeetEmColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id: rawId } = useLocalSearchParams<{ id: string }>();
  const id = asId(rawId);
  const events = useEvents();
  const event = events.find(e => e.id === id);
  const myInterests = useMyInterests();
  const uid = currentUserId();

  const [tipsAction, setTipsAction] = useState<(() => void) | null>(null);
  const checkingTipsRef = useRef(false);
  const pendingRef = useRef<string | null>(null);
  const interestRef = useRef(false);

  const serverInterested = myInterests.has(id);
  const [optimistic, setOptimistic] = useState<boolean | null>(null);
  const [interestError, setInterestError] = useState('');
  const [interestBusy, setInterestBusy] = useState(false);
  const interested = optimistic ?? serverInterested;

  useEffect(() => {
    if (optimistic !== null && optimistic === serverInterested) setOptimistic(null);
  }, [optimistic, serverInterested]);

  const [groupSize, setGroupSize] = useState(
    Math.max(GROUP_MIN_SIZE, Math.min(GROUP_CAPACITY, 10)),
  );
  const [groups, setGroups] = useState<Group[]>([]);
  const [loadingGroups, setLoadingGroups] = useState(true);
  const [pendingGroupId, setPendingGroupId] = useState<string | null>(null);

  useEffect(() => {
    setGroups([]);
    setLoadingGroups(!!event);
    if (!event) return;
    return subscribeToGroupsForEvent(event.id, (g) => {
      setGroups(g);
      setLoadingGroups(false);
    });
  }, [event?.id]);

  // Only the handle initiates drag-to-dismiss; scrolling the content remains independent.
  const dragY = useRef(new Animated.Value(0)).current;
  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => g.dy > 4 && Math.abs(g.dy) > Math.abs(g.dx),
    onPanResponderMove: (_, g) => dragY.setValue(Math.max(0, g.dy)),
    onPanResponderRelease: (_, g) => {
      if (g.dy > 100 || g.vy > 0.8) router.back();
      else Animated.spring(dragY, { toValue: 0, useNativeDriver: true }).start();
    },
    onPanResponderTerminate: () => {
      Animated.spring(dragY, { toValue: 0, useNativeDriver: true }).start();
    },
  })).current;

  const sheetStyle = [
    s.sheet,
    { backgroundColor: c.background, paddingBottom: Math.max(insets.bottom, 16) },
    { transform: [{ translateY: dragY }] },
  ];

  const header = <View style={[s.sheetHeader, { borderBottomColor: c.border }]}>
    <View {...pan.panHandlers} style={s.handleArea}>
      <View style={[s.handle, { backgroundColor: c.muted }]} />
    </View>
    <Pressable accessibilityRole="button" accessibilityLabel="Close event details"
      onPress={() => router.back()}
      style={({ pressed }) => [s.closeButton, { backgroundColor: pressed ? c.pressed : c.soft }]}>
      <Ionicons name="close" size={23} color={c.accent} />
    </Pressable>
  </View>;

  if (!event) return <View style={s.root}>
    <Pressable accessibilityLabel="Close event details" style={s.backdrop} onPress={() => router.back()} />
    <Animated.View style={sheetStyle}>
      {header}
      <View style={s.unavailable}>
        <Ionicons name="location-outline" size={40} color={c.accent} />
        <Text style={[s.sectionTitle, { color: c.text }]}>Event not found</Text>
        <Text style={[s.bodyText, { color: c.muted }]}>This event is not currently available.</Text>
        <ActionButton label="Back to explore" onPress={() => router.back()} />
      </View>
    </Animated.View>
  </View>;

  const ev = event;
  const isHost = ev.isUgc && !!uid && ev.createdBy === uid;
  const myGroup = groups.find(g => g.memberIds.includes(uid));
  const eligible = canCreateGroup(ev);
  const allFull = groups.length > 0 && groups.every(g => g.memberCount >= groupLimit(g));
  const shownCount = Math.max(0, ev.interestCount +
    (optimistic !== null && optimistic !== serverInterested ? (optimistic ? 1 : -1) : 0));
  const cat = categoryMeta(ev.category);
  const groupBusy = pendingGroupId !== null || !!tipsAction;

  async function handleToggleInterest() {
    if (interestRef.current) return;
    interestRef.current = true;
    setInterestBusy(true);
    setOptimistic(!interested);
    setInterestError('');
    try {
      await toggleInterest(ev.id, uid);
    } catch (e) {
      console.warn('toggleInterest failed', e);
      setOptimistic(null);
      setInterestError("Couldn't save that. Check your connection and try again.");
    } finally {
      interestRef.current = false;
      setInterestBusy(false);
    }
  }

  // First-time join/create actions still require the existing safety acknowledgement.
  async function withSafetyTips(action: () => void) {
    if (checkingTipsRef.current || pendingRef.current || tipsAction) return;
    checkingTipsRef.current = true;
    try {
      if (await hasAcknowledgedSafetyTips()) action();
      else setTipsAction(() => action);
    } catch (e) {
      Alert.alert('Could not check safety tips', friendlyError(e, 'Please try again.'));
    } finally {
      checkingTipsRef.current = false;
    }
  }

  function handleTapGroup(group: Group) {
    void withSafetyTips(() => { void doJoin(group); });
  }

  async function doJoin(group: Group) {
    if (pendingRef.current) return;
    pendingRef.current = group.id;
    setPendingGroupId(group.id);
    try {
      const joined = await joinGroup(group.id, uid);
      if (joined) router.push({ pathname: '/group/[id]', params: { id: group.id } });
      else Alert.alert("Couldn't join", 'This group is full, or you are not able to join it.');
    } catch (e) {
      console.warn('joinGroup failed', e);
      Alert.alert("Couldn't join", 'Something went wrong. Please try again.');
    } finally {
      pendingRef.current = null;
      setPendingGroupId(null);
    }
  }

  function handleCreate() {
    void withSafetyTips(() => { void doCreate(); });
  }

  async function doCreate() {
    if (pendingRef.current) return;
    pendingRef.current = 'create';
    setPendingGroupId('create');
    try {
      const groupId = await createGroup(ev.id, ev.name, groupSize);
      if (groupId) router.push({ pathname: '/group/[id]', params: { id: groupId } });
    } catch (e) {
      console.warn('createGroup failed', e);
      Alert.alert("Couldn't create the group", friendlyError(e, 'Something went wrong. Please try again.'));
    } finally {
      pendingRef.current = null;
      setPendingGroupId(null);
    }
  }

  const timeLabel = ev.schedule ? scheduleLabel(ev.schedule) : formatEventTime(ev);
  const nextLabel = ev.schedule
    ? 'Next: ' + new Date(nextStart(ev)).toLocaleString([], {
      weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
    })
    : undefined;

  return (
    <View style={s.root}>
      <Pressable accessibilityLabel="Dismiss event details" style={s.backdrop} onPress={() => router.back()} />
      <Animated.View style={sheetStyle}>
        {header}
        <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
          <Image source={eventImage(ev)} style={[s.hero, { backgroundColor: c.soft }]}
            resizeMode="cover" accessibilityLabel="Event cover" />

          <View style={s.tags}>
            <View style={[s.tag, { backgroundColor: c.soft }]}>
              <Text style={[s.tagText, { color: c.accent }]}>{cat.label}</Text>
            </View>
            {ev.isUgc && <View style={[s.tag, { borderWidth: 1, borderColor: c.border }]}>
              <Ionicons name="people-outline" size={14} color={c.accent} />
              <Text style={[s.tagText, { color: c.accent }]}>Community event</Text>
            </View>}
          </View>
          <Text accessibilityRole="header" style={[s.title, { color: c.text }]}>{ev.name}</Text>

          <View style={[s.detailCard, { backgroundColor: c.surface, borderColor: c.border }]}>
            <DetailRow icon="calendar-outline" label="Date & time" value={timeLabel} detail={nextLabel} />
            {ev.priceCents != null && <DetailRow icon="pricetag-outline" label="Per person"
              value={ev.priceCents === 0 ? 'Free' : '$' + (ev.priceCents / 100).toFixed(2) + ' CAD'} />}
            {!!ev.setting && <DetailRow icon="compass-outline" label="Setting" value={ev.setting} />}
            {!!ev.venue && <>
              <View style={[s.cardDivider, { backgroundColor: c.border }]} />
              <DetailRow icon="location-outline" label="Location" value={ev.venue} />
            </>}
          </View>

          {!!ev.description && <View style={s.section}>
            <Text accessibilityRole="header" style={[s.sectionTitle, { color: c.text }]}>About this event</Text>
            <Text style={[s.bodyText, { color: c.muted }]}>{ev.description}</Text>
          </View>}

          <View style={[s.interestCard, { backgroundColor: c.soft }]}>
            <View style={s.interestCopy}>
              <Ionicons name="people-outline" size={22} color={c.accent} />
              <Text style={[s.interestCount, { color: c.text }]}>{shownCount} interested</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={interested ? 'Remove interest' : 'Mark interest'}
              accessibilityState={{ selected: interested, busy: interestBusy, disabled: interestBusy }}
              onPress={handleToggleInterest} disabled={interestBusy}
              style={({ pressed }) => [s.interestButton, {
                backgroundColor: interested ? c.primary : c.surface,
                borderColor: interested ? c.primary : c.border
              }, pressed && { opacity: 0.75 }]}>
              {interestBusy ? <ActivityIndicator color={interested ? c.onPrimary : c.accent} size="small" /> :
                <Ionicons name={interested ? 'heart' : 'heart-outline'} size={19}
                  color={interested ? c.onPrimary : c.accent} />}
              <Text style={[s.interestLabel, { color: interested ? c.onPrimary : c.accent }]}>
                {interested ? 'Interested' : 'Mark interest'}
              </Text>
            </Pressable>
          </View>
          {!!interestError && <Notice danger icon="alert-circle-outline">{interestError}</Notice>}

          {ev.isUgc && !eligible && (
            <Notice icon="people-outline">Needs {INTEREST_THRESHOLD}+ interested before a group can be created.</Notice>
          )}

          {isHost && (
            <ActionButton label="Edit or cancel event" icon="create-outline" secondary
              onPress={() => router.push({ pathname: '/edit-event', params: { id: ev.id } })} />
          )}

          <View style={[s.divider, { backgroundColor: c.border }]} />
          <Text accessibilityRole="header" style={[s.sectionTitle, { color: c.text }]}>Groups</Text>

          {!!groups.length && <FamiliarFaces key={uid + ':' + ev.id} eventId={ev.id} />}

          {loadingGroups ? (
            <Skeleton rows={1}/>
          ) : myGroup ? (
            <View style={[s.myGroup, { backgroundColor: c.surface, borderColor: c.border }]}>
              <View style={[s.detailIcon, { backgroundColor: c.soft }]}>
                <Ionicons name="chatbubbles-outline" size={22} color={c.accent} />
              </View>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={[s.detailValue, { color: c.text }]}>You're in a group</Text>
                <Text style={[s.detailLabel, { color: c.muted }]}>{myGroup.memberCount} {myGroup.memberCount === 1 ? 'member' : 'members'}</Text>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="Open group messages"
                onPress={() => router.push({ pathname: '/group/[id]', params: { id: myGroup.id } })}
                style={({ pressed }) => [s.smallAction, { backgroundColor: c.primary }, pressed && { opacity: 0.75 }]}>
                <Text style={{ color: c.onPrimary, fontWeight: '700', fontSize: 13 }}>Open chat</Text>
                <Ionicons name="arrow-forward" size={16} color={c.onPrimary} />
              </Pressable>
            </View>
          ) : (
            <>
              {groups.length === 0 ? <View style={[s.emptyGroups, { backgroundColor: c.surface, borderColor: c.border }]}>
                <View style={[s.detailIcon, { backgroundColor: c.soft }]}>
                  <Ionicons name="people-outline" size={22} color={c.accent} />
                </View>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={[s.detailValue, { color: c.text }]}>No groups yet</Text>
                  <Text style={[s.bodyText, { color: c.muted }]}>
                    {eligible ? 'Be the first to start one.' : 'A group can open once enough people are interested.'}
                  </Text>
                </View>
              </View> : (
                <View style={s.groupList}>
                  {groups.map(group => (
                    <GroupTile key={group.id} group={group} uid={uid}
                      pending={pendingGroupId === group.id} disabled={groupBusy}
                      onPress={() => handleTapGroup(group)} />
                  ))}
                </View>
              )}

              {eligible && (groups.length === 0 || allFull) && (
                <View style={[s.createCard, { backgroundColor: c.surface, borderColor: c.border }]}>
                  <View style={s.sizeRow}>
                    <View style={{ flex: 1, gap: 4 }}>
                      <Text style={[s.detailValue, { color: c.text }]}>Group size</Text>
                      <Text style={[s.detailLabel, { color: c.muted }]}>
                        {GROUP_MIN_SIZE}–{GROUP_CAPACITY} members
                      </Text>
                    </View>
                    <Pressable accessibilityRole="button" accessibilityLabel="Decrease group size"
                      disabled={groupBusy || groupSize <= GROUP_MIN_SIZE}
                      onPress={() => setGroupSize(n => Math.max(GROUP_MIN_SIZE, n - 1))}
                      style={[s.stepper, { backgroundColor: c.soft },
                      (groupBusy || groupSize <= GROUP_MIN_SIZE) && s.disabled]}>
                      <Ionicons name="remove" size={22} color={c.accent} />
                    </Pressable>
                    <Text style={[s.sizeValue, { color: c.text }]}>{groupSize}</Text>
                    <Pressable accessibilityRole="button" accessibilityLabel="Increase group size"
                      disabled={groupBusy || groupSize >= GROUP_CAPACITY}
                      onPress={() => setGroupSize(n => Math.min(GROUP_CAPACITY, n + 1))}
                      style={[s.stepper, { backgroundColor: c.soft },
                      (groupBusy || groupSize >= GROUP_CAPACITY) && s.disabled]}>
                      <Ionicons name="add" size={22} color={c.accent} />
                    </Pressable>
                  </View>
                  <ActionButton label={groups.length === 0 ? 'Create a group' : 'Start a new group'}
                    icon="add" onPress={handleCreate} loading={pendingGroupId === 'create'} disabled={groupBusy} />
                </View>
              )}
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

function GroupTile({ group, uid, pending, disabled, onPress }: {
  group: Group; uid: string; pending: boolean; disabled: boolean; onPress: () => void;
}) {
  const c = useMeetEmColors();
  const isExcluded = group.excludedUserIds.includes(uid);
  const limit = groupLimit(group);
  const isFull = group.memberCount >= limit;
  const canTap = !isFull && !isExcluded && !disabled && !pending;
  const progress = limit > 0 ? Math.min(100, Math.max(0, group.memberCount / limit * 100)) : 0;

  return (
    <Pressable accessibilityRole="button"
      accessibilityLabel={`${group.memberCount} of ${limit} members, ${isExcluded ? 'Left' : isFull ? 'Full' : 'Join group'}`}
      accessibilityState={{ disabled: !canTap, busy: pending }}
      disabled={!canTap} onPress={onPress}
      style={({ pressed }) => [s.groupTile, { backgroundColor: pressed ? c.pressed : c.surface, borderColor: c.border }]}>
      <View style={[s.detailIcon, { backgroundColor: c.soft }]}>
        <Ionicons name="people-outline" size={21} color={c.accent} />
      </View>
      <View style={{ flex: 1, gap: 8 }}>
        <Text style={[s.detailValue, { color: c.text }]}>{group.memberCount}/{limit} members</Text>
        <View style={[s.progressTrack, { backgroundColor: c.soft }]}>
          <View style={[s.progressFill, { backgroundColor: c.accent, width: `${progress}%` }]} />
        </View>
      </View>
      {pending ? <ActivityIndicator color={c.accent} size="small" /> :
        isExcluded || isFull ? <Text style={[s.groupStatus, { color: c.muted }]}>{isExcluded ? 'Left' : 'Full'}</Text> :
          <View style={[s.smallAction, { backgroundColor: c.primary }, disabled && s.disabled]}>
            <Text style={{ color: c.onPrimary, fontWeight: '700', fontSize: 13 }}>Join</Text>
            <Ionicons name="arrow-forward" size={15} color={c.onPrimary} />
          </View>}
    </Pressable>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(12,25,18,0.34)' },
  sheet: {
    maxHeight: '88%', borderTopLeftRadius: 28, borderTopRightRadius: 28, elevation: 16,
    shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 16, shadowOffset: { width: 0, height: -4 }
  },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', minHeight: 49, paddingHorizontal: 17 },
  handleArea: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 16, marginLeft: 38 },
  handle: { width: 42, height: 5, borderRadius: 3, opacity: 0.55 },
  closeButton: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  content: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 16, gap: 16 },
  hero: { width: '100%', height: 195, borderRadius: 21 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 1 },
  tag: { minHeight: 29, borderRadius: 15, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 5, paddingHorizontal: 10 },
  tagText: { fontSize: 12, fontWeight: '700' },
  title: { fontSize: 29, fontWeight: '800', lineHeight: 35, letterSpacing: -0.7, marginTop: -7 },
  detailCard: { borderWidth: 1, borderRadius: 18, paddingHorizontal: 14, overflow: 'hidden' },
  detailRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 11, paddingVertical: 14 },
  detailIcon: { width: 43, height: 43, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  detailCopy: { flex: 1, gap: 4 },
  detailLabel: { fontSize: 12, lineHeight: 17 },
  detailValue: { fontSize: 15, fontWeight: '700', lineHeight: 20 },
  cardDivider: { height: StyleSheet.hairlineWidth, marginLeft: 54 },
  section: { gap: 8 },
  sectionTitle: { fontSize: 19, fontWeight: '800', letterSpacing: -0.3 },
  bodyText: { fontSize: 14, lineHeight: 21 },
  interestCard: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 12, padding: 13, borderRadius: 19 },
  interestCopy: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 7, minWidth: 100 },
  interestCount: { fontSize: 14, fontWeight: '700', flexShrink: 1 },
  interestButton: { borderRadius: 23, borderWidth: 1, minHeight: 44, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 6 },
  interestLabel: { fontSize: 13, fontWeight: '700' },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: 3 },
  myGroup: { flexDirection: 'row', flexWrap: 'wrap', gap: 11, alignItems: 'center', borderWidth: 1, borderRadius: 18, padding: 13 },
  emptyGroups: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 13, borderWidth: 1, borderRadius: 18 },
  groupList: { gap: 9 },
  groupTile: { flexDirection: 'row', alignItems: 'center', gap: 11, padding: 13, borderWidth: 1, borderRadius: 17 },
  progressTrack: { height: 5, borderRadius: 3, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 3 },
  groupStatus: { fontSize: 13, fontWeight: '600', paddingHorizontal: 9 },
  smallAction: { flexDirection: 'row', gap: 5, alignItems: 'center', justifyContent: 'center', minHeight: 40, paddingHorizontal: 12, borderRadius: 20 },
  createCard: { borderWidth: 1, borderRadius: 18, padding: 13, gap: 14 },
  sizeRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  stepper: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  sizeValue: { minWidth: 28, textAlign: 'center', fontSize: 19, fontWeight: '800' },
  disabled: { opacity: 0.45 },
  unavailable: { paddingHorizontal: 24, paddingVertical: 22, gap: 13 },
});
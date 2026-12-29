import { useReadMarkers } from '@/hooks/useReadMarkers';
import { useEventAccount } from '@/hooks/useEvents';
import { Skeleton } from '@/components/Motion';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState, type ComponentProps } from 'react';
import {
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { BottomNav } from '@/components/map/BottomNav';
import { useBlocks } from '@/hooks/useBlocks';
import { useMyGroups } from '@/hooks/useMyGroups';
import { subscribeToLastMessage } from '@/services/chatService';
import { currentUserId } from '@/services/currentUser';
import { useTheme } from '@/theme/ThemeProvider';
import type { Theme } from '@/theme/theme';
import { getEventAvatarStyle } from '@/components/MeetEmUI';
import type { ChatMessage, Group } from '@/types/models';

type IconName = ComponentProps<typeof Ionicons>['name'];
type Filter = 'all' | 'unread';

// Optional display metadata. Populate these from the associated event and
// the signed-in user's read state in useMyGroups when available.
// unreadCount MUST be per-user, not a shared count on the group document.
type InboxGroup = Group & {
  eventImageUrl?: string;
  imageUrl?: string;
  eventImageData?: string;
  imageData?: string;
  eventCategory?: string;
  category?: string;
  unreadCount?: number;
};

function shortTime(millis: number): string {
  const d = new Date(millis);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay
    ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    : d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function getPreview(
  last: ChatMessage | null | undefined,
  blocked: ReadonlySet<string>,
  userId: string | null | undefined,
): string {
  if (!last) return 'No messages yet — say hi!';
  if (blocked.has(last.senderId)) return 'Message from a blocked user';
  return `${last.senderId === userId ? 'You' : last.senderName}: ${last.imageData && !last.text ? 'Photo' : last.text}`;
}

function EventAvatar({ group }: { group: InboxGroup }) {
  const imageUri = group.eventImageUrl || group.imageUrl || group.eventImageData || group.imageData;
  const [failedUri, setFailedUri] = useState<string | undefined>();
  const theme = useTheme();
  const avatar = getEventAvatarStyle(group, theme);

  return (
    <View style={[styles.avatar, { backgroundColor: avatar.bg }]}>
      {imageUri && failedUri !== imageUri ? (
        <Image
          source={{ uri: imageUri }}
          style={styles.avatarImage}
          resizeMode="cover"
          onError={() => setFailedUri(imageUri)}
        />
      ) : (
        <Ionicons name={avatar.icon} size={30} color={avatar.fg} />
      )}
    </View>
  );
}

function GroupRow({
  group,
  last,
  preview,
  colors,
  onOpen,
}: {
  group: InboxGroup;
  last: ChatMessage | null | undefined;
  preview: string;
  colors: Theme;
  onOpen: () => void;
}) {
  const unreadCount = Math.max(0, group.unreadCount ?? 0);
  const hasUnread = unreadCount > 0;
  const memberLabel = `${group.memberCount} ${group.memberCount === 1 ? 'member' : 'members'}`;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${group.eventName}, ${preview}, ${memberLabel}${hasUnread ? ' · unread' : ''}`}
      onPress={onOpen}
      style={({ pressed }) => [
        styles.row,
        pressed && { backgroundColor: colors.pressed },
      ]}
    >
      <EventAvatar group={group} />

      <View style={styles.rowContent}>
        <View style={styles.rowTop}>
          <Text
            style={[styles.name, { color: colors.text }]}
            numberOfLines={2}
          >
            {group.eventName}
          </Text>
          {last && (
            <Text style={[styles.timestamp, { color: colors.textMuted }]}>
              {shortTime(last.sentAt)}
            </Text>
          )}
        </View>

        <View style={styles.previewRow}>
          <Text
            numberOfLines={1}
            style={[
              styles.preview,
              { color: hasUnread ? colors.text : colors.textMuted },
              hasUnread && styles.unreadPreview,
            ]}
          >
            {preview}
          </Text>
          {hasUnread && (
            <View style={[styles.unreadBadge, { backgroundColor: colors.primary }]}>
              <Text style={[styles.unreadBadgeText, { color: colors.onPrimary }]}>•</Text>
            </View>
          )}
        </View>

        <View style={styles.members}>
          <Ionicons name="people-outline" size={17} color={colors.textMuted} />
          <Text style={[styles.memberCount, { color: colors.textMuted }]}>
            {memberLabel}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

export default function MessagesScreen() {
  const colors = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { waitingGroups } = useEventAccount();
  const groups: readonly InboxGroup[] = useMyGroups();
  const blocks = useBlocks();
  const uid = currentUserId();

  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [lastMessages, setLastMessages] = useState<Record<string, ChatMessage | null>>({});

  // Keep listeners active across search/filter changes and FlatList virtualization.
  // A sorted ID key prevents reconnecting whenever the group array is recreated.
  const groupIdsKey = JSON.stringify(groups.map((group) => group.id).sort());

  useEffect(() => {
    const ids: string[] = JSON.parse(groupIdsKey);
    let active = true;
    setLastMessages((previous) =>
      Object.fromEntries(Object.entries(previous).filter(([id]) => ids.includes(id))),
    );

    const cleanups = ids.map((id) =>
      subscribeToLastMessage(id, (message) => {
        if (active) {
          setLastMessages((previous) => ({ ...previous, [id]: message }));
        }
      }),
    );

    return () => {
      active = false;
      cleanups.forEach((unsubscribe) => unsubscribe?.());
    };
  }, [groupIdsKey]);

  const markers = useReadMarkers(uid, groupIdsKey);
  const unreadTrackingAvailable = Object.keys(markers).length > 0;

  const visibleGroups = useMemo(() => {
    const term = query.trim().toLowerCase();
    return groups.map(group => {
      const last = lastMessages[group.id];
      const unread = last && last.senderId !== uid && !blocks.ids.has(last.senderId) && last.sentAt > (markers[group.id] ?? 0);
      return { ...group, unreadCount: unread ? 1 : 0 };
    })
      .filter((group) => filter === 'all' || (group.unreadCount ?? 0) > 0)
      .filter((group) => {
        if (!term) return true;
        const preview = getPreview(lastMessages[group.id], blocks.ids, uid);
        return (
          group.eventName.toLowerCase().includes(term) ||
          preview.toLowerCase().includes(term)
        );
      })
      .sort((a, b) =>
        (lastMessages[b.id]?.sentAt ?? 0) - (lastMessages[a.id]?.sentAt ?? 0),
      );
  }, [groups, filter, query, lastMessages, blocks.ids, uid, markers]);

  function toggleSearch() {
    if (searchOpen) setQuery('');
    setSearchOpen((value) => !value);
  }

  let emptyIcon: IconName = 'chatbubbles-outline';
  let emptyTitle = 'No group chats yet';
  let emptyMessage = 'Find an event on the map and join its group to start chatting.';

  if (query.trim()) {
    emptyIcon = 'search-outline';
    emptyTitle = 'No matches found';
    emptyMessage = 'Try a different event name or message.';
  } else if (filter === 'unread' && groups.length > 0) {
    emptyIcon = 'checkmark-done-outline';
    emptyTitle = unreadTrackingAvailable ? "You're all caught up" : 'Unread status unavailable';
    emptyMessage = unreadTrackingAvailable
      ? 'New unread conversations will appear here.'
      : 'Read tracking needs to be connected to your account.';
  }

  return (
    <SafeAreaView
      edges={['top']}
      style={[styles.container, { backgroundColor: colors.background }]}
    >
      <View style={styles.header}>
        <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
          Messages
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={searchOpen ? 'Close search' : 'Search messages'}
          hitSlop={8}
          onPress={toggleSearch}
          style={({ pressed }) => [
            styles.searchButton,
            { backgroundColor: pressed ? colors.pressed : colors.soft },
          ]}
        >
          <Ionicons
            name={searchOpen ? 'close-outline' : 'search-outline'}
            size={26}
            color={colors.text}
          />
        </Pressable>
      </View>

      {searchOpen && (
        <View style={[styles.searchField, { backgroundColor: colors.inputBackground, borderColor: colors.border }]}>
          <Ionicons name="search-outline" size={20} color={colors.textMuted} />
          <TextInput
            accessibilityLabel="Search conversations"
            autoFocus
            autoCapitalize="none"
            autoCorrect={false}
            value={query}
            onChangeText={setQuery}
            placeholder="Search conversations"
            placeholderTextColor={colors.textMuted}
            returnKeyType="search"
            style={[styles.searchInput, { color: colors.text }]}
          />
          {!!query && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              onPress={() => setQuery('')}
              hitSlop={8}
            >
              <Ionicons name="close-circle" size={20} color={colors.textMuted} />
            </Pressable>
          )}
        </View>
      )}

      <View
        style={[
          styles.filters,
          { backgroundColor: colors.inputBackground, borderColor: colors.border },
        ]}
      >
        {(['all', 'unread'] as const).map((item) => {
          const selected = filter === item;
          return (
            <Pressable
              key={item}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              onPress={() => setFilter(item)}
              style={[
                styles.filterTab,
                selected && { backgroundColor: colors.primary },
              ]}
            >
              <Text style={[
                styles.filterText,
                { color: selected ? colors.onPrimary : colors.text },
                selected && styles.filterTextSelected,
              ]}>
                {item === 'all' ? 'All' : 'Unread'}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <FlatList
        data={visibleGroups}
        keyExtractor={(group) => group.id}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: 110 + insets.bottom },
        ]}
        renderItem={({ item }) => (
          <GroupRow
            group={item}
            last={lastMessages[item.id]}
            preview={getPreview(lastMessages[item.id], blocks.ids, uid)}
            colors={colors}
            onOpen={() => router.push(`/group/${item.id}`)}
          />
        )}
        ItemSeparatorComponent={() => (
          <View style={[styles.separator, { backgroundColor: colors.border }]} />
        )}
        ListEmptyComponent={waitingGroups ? <Skeleton/> :
          <View style={styles.empty}>
            <View style={[styles.emptyIcon, { backgroundColor: colors.soft }]}>
              <Ionicons name={emptyIcon} size={32} color={colors.text} />
            </View>
            <Text style={[styles.emptyTitle, { color: colors.text }]}>{emptyTitle}</Text>
            <Text style={[styles.emptyMessage, { color: colors.textMuted }]}>{emptyMessage}</Text>
          </View>
        }
      />

      {/* Existing bottom navigation — unchanged. */}
      <View style={[styles.nav, { paddingBottom: Math.max(insets.bottom, 12) }]} pointerEvents="box-none">
        <BottomNav active="messages" />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 20,
  },
  title: { fontSize: 34, fontWeight: '800', letterSpacing: -1.1 },
  searchButton: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchField: {
    marginHorizontal: 20,
    marginBottom: 12,
    borderWidth: 1,
    borderRadius: 16,
    minHeight: 48,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  searchInput: { flex: 1, fontSize: 15, paddingVertical: 10 },
  filters: {
    flexDirection: 'row',
    marginHorizontal: 20,
    marginBottom: 14,
    borderWidth: 1,
    borderRadius: 24,
    overflow: 'hidden',
  },
  filterTab: {
    flex: 1,
    minHeight: 46,
    paddingHorizontal: 12,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 24,
  },
  filterText: { fontSize: 15, fontWeight: '500' },
  filterTextSelected: { fontWeight: '700' },
  listContent: { paddingHorizontal: 20, paddingTop: 4, flexGrow: 1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 102,
    paddingVertical: 14,
    borderRadius: 12,
  },
  rowContent: { flex: 1, minWidth: 0, gap: 5 },
  rowTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  avatar: {
    width: 68,
    height: 68,
    borderRadius: 34,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImage: { width: '100%', height: '100%' },
  name: { fontSize: 17, fontWeight: '700', flex: 1, letterSpacing: -0.3 },
  timestamp: { fontSize: 11, flexShrink: 0 },
  previewRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  preview: { fontSize: 14, flex: 1 },
  unreadPreview: { fontWeight: '600' },
  unreadBadge: {
    minWidth: 22,
    minHeight: 22,
    borderRadius: 11,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadBadgeText: { fontSize: 11, fontWeight: '700' },
  members: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  memberCount: { fontSize: 12 },
  separator: { height: StyleSheet.hairlineWidth },
  empty: { paddingTop: 58, alignItems: 'center', paddingHorizontal: 24, gap: 10 },
  emptyIcon: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: { fontSize: 18, fontWeight: '700', textAlign: 'center' },
  emptyMessage: { fontSize: 14, lineHeight: 21, textAlign: 'center' },
  nav: { position: 'absolute', left: 0, right: 0, bottom: 0 },
});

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
import type { ChatMessage, Group } from '@/types/models';

type IconName = ComponentProps<typeof Ionicons>['name'];
type Filter = 'all' | 'unread';

// Optional display metadata. Populate these from the associated event and
// the signed-in user's read state in useMyGroups when available.
// unreadCount MUST be per-user, not a shared count on the group document.
type InboxGroup = Group & {
  eventImageUrl?: string;
  imageUrl?: string;
  eventCategory?: string;
  category?: string;
  unreadCount?: number;
};

const LIGHT_COLORS = {
  background: '#FAF7F2',
  primary: '#104B36',
  selectedText: '#FFFFFF',
  text: '#171917',
  muted: '#686963',
  divider: '#E4DFD7',
  control: '#F3EFE8',
  pressed: '#EEEBE3',
  iconBg: '#E5ECE2',
};

const DARK_COLORS = {
  background: '#161C18',
  primary: '#1C654B',
  selectedText: '#FFFFFF',
  text: '#F3F4EE',
  muted: '#B2BAB2',
  divider: '#303C34',
  control: '#252E28',
  pressed: '#2B382F',
  iconBg: '#304339',
};

type InboxColors = typeof LIGHT_COLORS;

function getInboxColors(themeBackground: string): InboxColors {
  const hex = themeBackground.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) return LIGHT_COLORS;
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) < 128
    ? DARK_COLORS
    : LIGHT_COLORS;
}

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
  return `${last.senderId === userId ? 'You' : last.senderName}: ${last.text}`;
}

function getAvatarStyle(group: InboxGroup): { icon: IconName; bg: string; fg: string } {
  const tag = `${group.eventCategory ?? group.category ?? ''} ${group.eventName}`.toLowerCase();

  if (/volleyball|beach|sunset/.test(tag))
    return { icon: 'sunny-outline', bg: '#F6E3C7', fg: '#97601E' };
  if (/tech|code|developer|hackathon/.test(tag))
    return { icon: 'code-slash-outline', bg: '#DCE8F4', fg: '#345F89' };
  if (/walk|hike|outdoor|nature/.test(tag))
    return { icon: 'walk-outline', bg: '#DCE9D8', fg: '#386342' };
  if (/trivia|quiz|game/.test(tag))
    return { icon: 'bulb-outline', bg: '#EAE1F4', fg: '#72549C' };
  if (/market|shop|food|restaurant/.test(tag))
    return { icon: 'storefront-outline', bg: '#F3E0D6', fg: '#A15538' };
  if (/music|concert/.test(tag))
    return { icon: 'musical-notes-outline', bg: '#E7DFF2', fg: '#70508C' };
  if (/sport|soccer|football/.test(tag))
    return { icon: 'football-outline', bg: '#DFEBDD', fg: '#397347' };

  return { icon: 'chatbubbles-outline', bg: '#E5ECE2', fg: '#104B36' };
}

function EventAvatar({ group }: { group: InboxGroup }) {
  const imageUri = group.eventImageUrl || group.imageUrl;
  const [failedUri, setFailedUri] = useState<string | undefined>();
  const avatar = getAvatarStyle(group);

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
  colors: InboxColors;
  onOpen: () => void;
}) {
  const unreadCount = Math.max(0, group.unreadCount ?? 0);
  const hasUnread = unreadCount > 0;
  const memberLabel = `${group.memberCount} ${group.memberCount === 1 ? 'member' : 'members'}`;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${group.eventName}, ${preview}, ${memberLabel}${hasUnread ? `, ${unreadCount} unread messages` : ''}`}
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
            <Text style={[styles.timestamp, { color: colors.muted }]}>
              {shortTime(last.sentAt)}
            </Text>
          )}
        </View>

        <View style={styles.previewRow}>
          <Text
            numberOfLines={1}
            style={[
              styles.preview,
              { color: hasUnread ? colors.text : colors.muted },
              hasUnread && styles.unreadPreview,
            ]}
          >
            {preview}
          </Text>
          {hasUnread && (
            <View style={[styles.unreadBadge, { backgroundColor: colors.primary }]}>
              <Text style={styles.unreadBadgeText}>{unreadCount > 99 ? '99+' : unreadCount}</Text>
            </View>
          )}
        </View>

        <View style={styles.members}>
          <Ionicons name="people-outline" size={17} color={colors.muted} />
          <Text style={[styles.memberCount, { color: colors.muted }]}>
            {memberLabel}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

export default function MessagesScreen() {
  const theme = useTheme();
  const colors = getInboxColors(theme.background);
  const router = useRouter();
  const insets = useSafeAreaInsets();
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

  const unreadTrackingAvailable = groups.some(
    (group) => typeof group.unreadCount === 'number',
  );

  const visibleGroups = useMemo(() => {
    const term = query.trim().toLowerCase();
    return groups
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
  }, [groups, filter, query, lastMessages, blocks.ids, uid]);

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
            { backgroundColor: pressed ? colors.pressed : colors.iconBg },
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
        <View style={[styles.searchField, { backgroundColor: colors.control, borderColor: colors.divider }]}>
          <Ionicons name="search-outline" size={20} color={colors.muted} />
          <TextInput
            accessibilityLabel="Search conversations"
            autoFocus
            autoCapitalize="none"
            autoCorrect={false}
            value={query}
            onChangeText={setQuery}
            placeholder="Search conversations"
            placeholderTextColor={colors.muted}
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
              <Ionicons name="close-circle" size={20} color={colors.muted} />
            </Pressable>
          )}
        </View>
      )}

      <View
        style={[
          styles.filters,
          { backgroundColor: colors.control, borderColor: colors.divider },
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
                { color: selected ? colors.selectedText : colors.text },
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
          <View style={[styles.separator, { backgroundColor: colors.divider }]} />
        )}
        ListEmptyComponent={
          <View style={styles.empty}>
            <View style={[styles.emptyIcon, { backgroundColor: colors.iconBg }]}>
              <Ionicons name={emptyIcon} size={32} color={colors.text} />
            </View>
            <Text style={[styles.emptyTitle, { color: colors.text }]}>{emptyTitle}</Text>
            <Text style={[styles.emptyMessage, { color: colors.muted }]}>{emptyMessage}</Text>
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
  unreadBadgeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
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

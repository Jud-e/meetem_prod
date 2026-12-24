import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { doc, onSnapshot } from 'firebase/firestore';
import { useEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ReportModal } from '@/components/safety/ReportModal';
import { useBlocks } from '@/hooks/useBlocks';
import { blockUser, reportMember, type ReportReason } from '@/services/safetyService';
import { subscribeToMessages, sendMessage } from '@/services/chatService';
import { ApiError, friendlyError } from '@/services/api';
import { currentUserId } from '@/services/currentUser';
import { db } from '@/services/firebase';
import { leaveGroup } from '@/services/groupService';
import { useTheme } from '@/theme/ThemeProvider';
import type { ChatMessage, Group } from '@/types/models';

type IconName = ComponentProps<typeof Ionicons>['name'];

// Same optional event image/category metadata as the redesigned inbox.
// If your group document doesn't have these, a category icon is used.
type ChatGroup = Group & {
  eventImageUrl?: string;
  imageUrl?: string;
  eventCategory?: string;
  category?: string;
};

const LIGHT_COLORS = {
  background: '#FAF7F2',
  surface: '#FFFDFA',
  primary: '#104B36',
  onPrimary: '#FFFFFF',
  accent: '#104B36',
  text: '#171917',
  muted: '#686963',
  divider: '#E4DFD7',
  control: '#F3EFE8',
  pressed: '#EEEBE3',
  avatar: '#DDE8D6',
  iconBg: '#E5ECE2',
  disabled: '#DCE4D9',
  onDisabled: '#73806F',
};

const DARK_COLORS = {
  background: '#161C18',
  surface: '#202A23',
  primary: '#1C654B',
  onPrimary: '#FFFFFF',
  accent: '#B9DDC9',
  text: '#F3F4EE',
  muted: '#B2BAB2',
  divider: '#303C34',
  control: '#252E28',
  pressed: '#2B382F',
  avatar: '#304339',
  iconBg: '#304339',
  disabled: '#303C34',
  onDisabled: '#94A497',
};

type ChatColors = typeof LIGHT_COLORS;

function getChatColors(themeBackground: string): ChatColors {
  const hex = themeBackground.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) return LIGHT_COLORS;
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);

  return (0.299 * r + 0.587 * g + 0.114 * b) < 128
    ? DARK_COLORS
    : LIGHT_COLORS;
}

function asId(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? '';
  return value ?? '';
}

function memberLabel(group: ChatGroup | null): string {
  if (!group) return '';
  const count = group.memberCount ?? group.memberIds.length;
  return `${count} ${count === 1 ? 'member' : 'members'}`;
}

function getAvatarStyle(group: ChatGroup | null): { icon: IconName; bg: string; fg: string } {
  const tag = `${group?.eventCategory ?? group?.category ?? ''} ${group?.eventName ?? ''}`.toLowerCase();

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

function EventAvatar({ group }: { group: ChatGroup | null }) {
  const imageUri = group?.eventImageUrl || group?.imageUrl;
  const [failedUri, setFailedUri] = useState<string | undefined>();
  const avatar = getAvatarStyle(group);

  return (
    <View style={[styles.eventAvatar, { backgroundColor: avatar.bg }]}>
      {imageUri && failedUri !== imageUri ? (
        <Image
          source={{ uri: imageUri }}
          style={styles.avatarImage}
          resizeMode="cover"
          onError={() => setFailedUri(imageUri)}
        />
      ) : (
        <Ionicons name={avatar.icon} size={23} color={avatar.fg} />
      )}
    </View>
  );
}

function sameDay(a: number, b: number): boolean {
  return new Date(a).toDateString() === new Date(b).toDateString();
}

function dateLabel(millis: number): string {
  const date = new Date(millis);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);

  if (sameDay(millis, today.getTime())) return 'Today';
  if (sameDay(millis, yesterday.getTime())) return 'Yesterday';

  const options: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' };
  if (date.getFullYear() !== today.getFullYear()) options.year = 'numeric';
  return date.toLocaleDateString([], options);
}

function messageTime(millis: number): string {
  return new Date(millis).toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  });
}

function DateDivider({ date, colors }: { date: number; colors: ChatColors }) {
  return (
    <View style={styles.dateDivider}>
      <View style={[styles.dateLine, { backgroundColor: colors.divider }]} />
      <Text style={[styles.dateText, { color: colors.muted }]}>{dateLabel(date)}</Text>
      <View style={[styles.dateLine, { backgroundColor: colors.divider }]} />
    </View>
  );
}

function MessageBubble({
  message,
  isMe,
  firstInRun,
  lastInRun,
  colors,
  onLongPress,
}: {
  message: ChatMessage;
  isMe: boolean;
  firstInRun: boolean;
  lastInRun: boolean;
  colors: ChatColors;
  onLongPress: () => void;
}) {
  const initial = Array.from(message.senderName.trim())[0]?.toUpperCase() || '?';

  return (
    <View style={[
      styles.messageRow,
      isMe && styles.messageRowMine,
      { marginBottom: lastInRun ? 13 : 4 },
    ]}>
      {!isMe && (
        <View style={styles.senderAvatarSlot}>
          {firstInRun && (
            <View style={[styles.senderAvatar, { backgroundColor: colors.avatar }]}>
              <Text style={[styles.senderInitial, { color: colors.accent }]}>{initial}</Text>
            </View>
          )}
        </View>
      )}

      <Pressable
        accessible
        accessibilityLabel={`${isMe ? 'You' : message.senderName}, ${message.text}, ${messageTime(message.sentAt)}`}
        accessibilityHint={isMe ? undefined : 'Press and hold for report or block options'}
        onLongPress={isMe ? undefined : onLongPress}
        delayLongPress={350}
        style={({ pressed }) => [
          styles.bubble,
          isMe ? styles.bubbleMine : styles.bubbleTheirs,
          {
            backgroundColor: isMe ? colors.primary : pressed ? colors.pressed : colors.surface,
            borderColor: colors.divider,
            borderWidth: isMe ? 0 : 1,
          },
        ]}
      >
        {!isMe && firstInRun && (
          <Text style={[styles.senderName, { color: colors.accent }]}>
            {message.senderName}
          </Text>
        )}
        <Text style={[
          styles.messageText,
          { color: isMe ? colors.onPrimary : colors.text },
        ]}>
          {message.text}
        </Text>
      </Pressable>
    </View>
  );
}

function EmptyConversation({ colors, hiddenMessages }: { colors: ChatColors; hiddenMessages: boolean }) {
  return (
    <View style={styles.empty}>
      <View style={[styles.emptyIllustration, { backgroundColor: colors.iconBg }]}>
        <View style={[styles.emptyBubbleBehind, { backgroundColor: colors.avatar }]}>
          <Ionicons name="chatbubble" size={52} color={colors.avatar} />
        </View>
        <Ionicons name="chatbubble-ellipses" size={65} color={colors.accent} />
      </View>
      <Text style={[styles.emptyTitle, { color: colors.text }]}>
        {hiddenMessages ? 'No visible messages' : 'Start the conversation'}
      </Text>
      <Text style={[styles.emptyText, { color: colors.muted }]}>
        {hiddenMessages
          ? 'Messages from people you have blocked are hidden.'
          : 'Say hello to the group and get the conversation going.'}
      </Text>
      <Text style={[styles.safetyHint, { color: colors.muted }]}>
        Press and hold a message to report or block.
      </Text>
    </View>
  );
}

export default function GroupChatScreen() {
  const { id: rawId } = useLocalSearchParams<{ id: string }>();
  const id = asId(rawId);
  const theme = useTheme();
  const colors = getChatColors(theme.background);
  const router = useRouter();
  const uid = currentUserId();
  const listRef = useRef<FlatList<ChatMessage>>(null);

  const [group, setGroup] = useState<ChatGroup | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(true);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [reporting, setReporting] = useState<ChatMessage | null>(null);
  const blocks = useBlocks();

  // These refs guard deliberate leave actions, duplicate submissions,
  // and auto-scroll when the user is reading older messages.
  const wasMember = useRef(false);
  const leaving = useRef(false);
  const sendingRef = useRef(false);
  const stickToBottom = useRef(true);

  useEffect(() => {
    wasMember.current = false;
    leaving.current = false;
    setGroup(null);

    if (!id || !db) return;

    // Preserve live removal detection from the original screen.
    return onSnapshot(
      doc(db, 'groups', id),
      (snap) => {
        if (!snap.exists()) return;

        const g = { id: snap.id, ...(snap.data() as Omit<ChatGroup, 'id'>) };
        setGroup(g);

        if (g.memberIds.includes(uid)) {
          wasMember.current = true;
          return;
        }

        // Do not react to an initial stale snapshot before the user's join.
        if (wasMember.current && !leaving.current) {
          wasMember.current = false;
          Alert.alert(
            'Removed from group',
            'You were removed from this group after reports from other members.',
          );
          router.back();
        }
      },
      (error) => console.warn('group listener failed', error),
    );
    // Keep the listener stable for the active group and user.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, uid]);

  useEffect(() => {
    setMessages([]);
    setMessagesLoading(!!id);
    stickToBottom.current = true;

    if (!id) return;

    return subscribeToMessages(id, (msgs) => {
      setMessages(msgs);
      setMessagesLoading(false);
    });
  }, [id]);

  // Blocked users' messages are excluded before grouping or displaying dates.
  const visibleMessages = useMemo(
    () => messages
      .filter((message) => !blocks.ids.has(message.senderId))
      .sort((a, b) => a.sentAt - b.sentAt),
    [messages, blocks.ids],
  );

  function scrollToLatest(animated = false) {
    if (stickToBottom.current) {
      listRef.current?.scrollToEnd({ animated });
    }
  }

  async function handleSend() {
    if (!id || !text.trim() || sendingRef.current) return;

    const toSend = text;
    sendingRef.current = true;
    setSending(true);
    setText('');
    stickToBottom.current = true;

    try {
      await sendMessage(id, toSend);
      scrollToLatest(true);
    } catch (e) {
      // Restore the unsent message without overwriting a new draft.
      setText((draft) => draft ? `${toSend}\n${draft}` : toSend);

      if (e instanceof ApiError && e.code === 'username_required') {
        Alert.alert('Choose a username', 'Pick a username before you chat.', [
          { text: 'Not now', style: 'cancel' },
          { text: 'Choose username', onPress: () => router.push('/username') },
        ]);
      } else {
        Alert.alert('Message not sent', friendlyError(e));
      }
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }

  // Original reporting and blocking flows, still available by long-press.
  function openMessageActions(message: ChatMessage) {
    Alert.alert(message.senderName, 'What would you like to do?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Report message', onPress: () => setReporting(message) },
      {
        text: `Block ${message.senderName}`,
        style: 'destructive',
        onPress: () => Alert.alert(
          `Block ${message.senderName}?`,
          "You won't see their messages in any group. You can unblock them from your profile.",
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Block',
              style: 'destructive',
              onPress: async () => {
                try {
                  await blockUser(uid, message.senderId, message.senderName);
                } catch (e) {
                  Alert.alert('Could not block user', friendlyError(e));
                }
              },
            },
          ],
        ),
      },
    ]);
  }

  async function submitReport(reason: ReportReason) {
    const m = reporting;
    if (!m || !id) return;

    try {
      const outcome = await reportMember({
        groupId: id,
        reporterId: uid,
        reportedUserId: m.senderId,
        reportedName: m.senderName,
        reason,
        messageId: m.id,
        messageText: m.text,
      });

      setReporting(null);
      Alert.alert(
        outcome.alreadyReported ? 'Already reported' : 'Report sent',
        outcome.removed
          ? `${m.senderName} has been removed from this group.`
          : outcome.alreadyReported
            ? `You've already reported ${m.senderName} in this group.`
            : "Thanks. We've recorded your report.",
      );
    } catch (e) {
      console.warn('reportMember failed', e);
      Alert.alert(
        'Could not send report',
        friendlyError(e, 'Please check your connection and try again.'),
      );
    }
  }

  async function performLeave(dontRejoin: boolean) {
    if (!id || leaving.current) return;

    leaving.current = true;
    try {
      await leaveGroup(id, uid, dontRejoin);
      router.back();
    } catch (e) {
      leaving.current = false;
      Alert.alert('Could not leave group', friendlyError(e));
    }
  }

  function confirmLeave() {
    Alert.alert('Leave this group?', "Choose how you'd like to leave.", [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Leave', onPress: () => { void performLeave(false); } },
      {
        text: "Leave and don't rejoin",
        style: 'destructive',
        onPress: () => { void performLeave(true); },
      },
    ]);
  }

  function openGroupOptions() {
    Alert.alert(group?.eventName ?? 'Group chat', memberLabel(group), [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Leave group', style: 'destructive', onPress: confirmLeave },
    ]);
  }

  const canSend = !!id && !!text.trim() && !sending;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Group identity and safe, discoverable navigation. */}
      <View style={[styles.header, { borderBottomColor: colors.divider }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back to messages"
          onPress={() => router.back()}
          style={({ pressed }) => [
            styles.headerButton,
            pressed && { backgroundColor: colors.pressed },
          ]}
        >
          <Ionicons name="chevron-back" size={26} color={colors.accent} />
        </Pressable>

        <EventAvatar group={group} />

        <View style={styles.headerIdentity}>
          <Text
            accessibilityRole="header"
            numberOfLines={2}
            style={[styles.groupName, { color: colors.text }]}
          >
            {group?.eventName ?? 'Group chat'}
          </Text>
          {!!group && (
            <Text style={[styles.groupMembers, { color: colors.muted }]}>
              {memberLabel(group)}
            </Text>
          )}
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Group options"
          onPress={openGroupOptions}
          style={({ pressed }) => [
            styles.headerButton,
            pressed && { backgroundColor: colors.pressed },
          ]}
        >
          <Ionicons name="ellipsis-horizontal" size={25} color={colors.accent} />
        </Pressable>
      </View>

      <KeyboardAvoidingView
        style={styles.chatArea}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <FlatList
          ref={listRef}
          data={visibleMessages}
          keyExtractor={(message) => message.id}
          contentContainerStyle={[
            styles.messageList,
            visibleMessages.length === 0 && styles.emptyList,
          ]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          showsVerticalScrollIndicator={false}
          scrollEventThrottle={32}
          onContentSizeChange={() => scrollToLatest(false)}
          onLayout={() => scrollToLatest(false)}
          onScroll={({ nativeEvent }) => {
            const distanceFromEnd =
              nativeEvent.contentSize.height -
              nativeEvent.layoutMeasurement.height -
              nativeEvent.contentOffset.y;
            stickToBottom.current = distanceFromEnd < 100;
          }}
          renderItem={({ item, index }) => {
            const previous = visibleMessages[index - 1];
            const next = visibleMessages[index + 1];
            const newDay = !previous || !sameDay(previous.sentAt, item.sentAt);
            const firstInRun = !previous || newDay || previous.senderId !== item.senderId;
            const lastInRun = !next ||
              next.senderId !== item.senderId ||
              !sameDay(next.sentAt, item.sentAt);

            return (
              <View>
                {newDay && <DateDivider date={item.sentAt} colors={colors} />}
                <MessageBubble
                  message={item}
                  isMe={item.senderId === uid}
                  firstInRun={firstInRun}
                  lastInRun={lastInRun}
                  colors={colors}
                  onLongPress={() => openMessageActions(item)}
                />
              </View>
            );
          }}
          ListEmptyComponent={messagesLoading ? (
            <View style={styles.loading}>
              <ActivityIndicator size="small" color={colors.accent} />
            </View>
          ) : (
            <EmptyConversation colors={colors} hiddenMessages={messages.length > 0} />
          )}
        />

        {/* Fixed composer; expands for longer messages and respects the keyboard. */}
        <View style={[styles.composer, { borderTopColor: colors.divider, backgroundColor: colors.background }]}>
          <TextInput
            accessibilityLabel="Message the group"
            value={text}
            onChangeText={setText}
            placeholder="Message the group…"
            placeholderTextColor={colors.muted}
            multiline
            style={[
              styles.input,
              { backgroundColor: colors.surface, color: colors.text, borderColor: colors.divider },
            ]}
          />

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Send message"
            accessibilityState={{ disabled: !canSend, busy: sending }}
            onPress={handleSend}
            disabled={!canSend}
            style={({ pressed }) => [
              styles.sendButton,
              { backgroundColor: canSend || sending ? colors.primary : colors.disabled },
              pressed && { opacity: 0.8 },
            ]}
          >
            {sending ? (
              <ActivityIndicator size="small" color={colors.onPrimary} />
            ) : (
              <Ionicons
                name="paper-plane-outline"
                size={24}
                color={canSend ? colors.onPrimary : colors.onDisabled}
              />
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>

      <ReportModal
        visible={!!reporting}
        name={reporting?.senderName ?? ''}
        excerpt={reporting?.text}
        onCancel={() => setReporting(null)}
        onSubmit={submitReport}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 12,
    gap: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eventAvatar: {
    width: 50,
    height: 50,
    borderRadius: 25,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImage: { width: '100%', height: '100%' },
  headerIdentity: { flex: 1, minWidth: 0, gap: 3 },
  groupName: { fontSize: 19, fontWeight: '700', letterSpacing: -0.4 },
  groupMembers: { fontSize: 13 },
  chatArea: { flex: 1 },
  messageList: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 12 },
  emptyList: { flexGrow: 1, justifyContent: 'center' },
  dateDivider: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginHorizontal: 22,
    marginTop: 10,
    marginBottom: 20,
  },
  dateLine: { flex: 1, height: StyleSheet.hairlineWidth },
  dateText: { fontSize: 12, fontWeight: '500' },
  messageRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 9 },
  messageRowMine: { justifyContent: 'flex-end' },
  senderAvatarSlot: { width: 34, marginTop: 7 },
  senderAvatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  senderInitial: { fontSize: 15, fontWeight: '700' },
  bubble: {
    maxWidth: '76%',
    flexShrink: 1,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 18,
  },
  bubbleTheirs: { borderTopLeftRadius: 8 },
  bubbleMine: { borderTopRightRadius: 8 },
  senderName: { fontSize: 12, fontWeight: '700', marginBottom: 4 },
  messageText: { fontSize: 16, lineHeight: 22 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  empty: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
    paddingBottom: 40,
  },
  emptyIllustration: {
    width: 124,
    height: 124,
    borderRadius: 62,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  emptyBubbleBehind: {
    position: 'absolute',
    right: 15,
    bottom: 18,
    borderRadius: 26,
  },
  emptyTitle: {
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: -0.5,
    textAlign: 'center',
  },
  emptyText: {
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
    marginTop: 8,
    maxWidth: 280,
  },
  safetyHint: {
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
    marginTop: 26,
    maxWidth: 280,
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 8,
    gap: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  input: {
    flex: 1,
    minHeight: 48,
    maxHeight: 120,
    borderWidth: 1,
    borderRadius: 24,
    paddingHorizontal: 17,
    paddingTop: 12,
    paddingBottom: 12,
    fontSize: 15,
    lineHeight: 21,
    textAlignVertical: 'top',
  },
  sendButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

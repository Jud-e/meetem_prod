import { MeetIcon } from '@/components/MeetIcon';
import { MeetingPin, Tools, Totals } from '@/components/ChatTools';
import { useReadBoundary } from '@/hooks/useReadMarkers';
import { Skeleton } from '@/components/Motion';
import { ArrivalCard } from '@/components/ArrivalCard';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { doc, onSnapshot } from 'firebase/firestore';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Modal,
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
import { CHAT_PHOTO, compressToDataUri } from '@/services/imageUtil';
import { leaveGroup } from '@/services/groupService';
import { useTheme } from '@/theme/ThemeProvider';
import type { Theme } from '@/theme/theme';
import { getEventAvatarStyle } from '@/components/MeetEmUI';
import type { ChatMessage, Group } from '@/types/models';

// Same optional event image/category metadata as the redesigned inbox.
// If your group document doesn't have these, a category icon is used.
type ChatGroup = Group & {
  eventImageUrl?: string;
  imageUrl?: string;
  eventImageData?: string;
  imageData?: string;
  eventCategory?: string;
  category?: string;
};

function asId(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? '';
  return value ?? '';
}

function memberLabel(group: ChatGroup | null): string {
  if (!group) return '';
  const count = group.memberCount ?? group.memberIds.length;
  return `${count} ${count === 1 ? 'member' : 'members'}`;
}

function EventAvatar({ group }: { group: ChatGroup | null }) {
  const imageUri = group?.eventImageUrl || group?.imageUrl || group?.eventImageData || group?.imageData;
  const [failedUri, setFailedUri] = useState<string | undefined>();
  const theme = useTheme();
  const avatar = getEventAvatarStyle(group, theme);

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

function DateDivider({ date, colors }: { date: number; colors: Theme }) {
  return (
    <View style={styles.dateDivider}>
      <View style={[styles.dateLine, { backgroundColor: colors.border }]} />
      <Text style={[styles.dateText, { color: colors.textMuted }]}>{dateLabel(date)}</Text>
      <View style={[styles.dateLine, { backgroundColor: colors.border }]} />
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
  onOpenPhoto,
}: {
  message: ChatMessage;
  isMe: boolean;
  firstInRun: boolean;
  lastInRun: boolean;
  colors: Theme;
  onLongPress: () => void;
  onOpenPhoto: (uri: string) => void;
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
            <View style={[styles.senderAvatar, { backgroundColor: colors.avatarBackground }]}>
              <Text style={[styles.senderInitial, { color: colors.accent }]}>{initial}</Text>
            </View>
          )}
        </View>
      )}

      <Pressable
        accessible
        accessibilityLabel={`${isMe ? 'You' : message.senderName}, ${message.imageData ? 'Photo. ' : ''}${message.text || ''}, ${messageTime(message.sentAt)}`}
        accessibilityHint={message.imageData ? (isMe ? 'Tap to view photo' : 'Tap to view photo, press and hold to report or block') : isMe ? undefined : 'Press and hold for report or block options'}
        onPress={message.imageData ? () => { if (message.imageData) onOpenPhoto(message.imageData); } : undefined}
        onLongPress={message.removedByModerator || message.senderId === 'deleted' ? undefined : onLongPress}
        delayLongPress={350}
        style={({ pressed }) => [
          styles.bubble,
          isMe ? styles.bubbleMine : styles.bubbleTheirs,
          {
            backgroundColor: isMe ? colors.primary : pressed ? colors.pressed : colors.surface,
            borderColor: colors.border,
            borderWidth: isMe ? 0 : 1,
          },
        ]}
      >
        {!isMe && firstInRun && (
          <Text style={[styles.senderName, { color: colors.accent }]}>
            {message.senderName}
          </Text>
        )}
        {!!message.imageData && (
          <Image source={{ uri: message.imageData }}
            accessibilityLabel="Shared photo"
            style={[styles.messagePhoto, !!message.text && { marginBottom: 9 }]}
            resizeMode="cover" />
        )}
        {!!message.text && <Text style={[
          styles.messageText,
          { color: isMe ? colors.onPrimary : colors.text },
        ]}>
          {message.text}
        </Text>}
      </Pressable>
    </View>
  );
}

function EmptyConversation({ colors, hiddenMessages }: { colors: Theme; hiddenMessages: boolean }) {
  return (
    <View style={styles.empty}>
      <View style={[styles.emptyIllustration, { backgroundColor: colors.soft }]}>
        <View style={[styles.emptyBubbleBehind, { backgroundColor: colors.avatarBackground }]}>
          <Ionicons name="chatbubble" size={52} color={colors.avatarBackground} />
        </View>
        <Ionicons name="chatbubble-ellipses" size={65} color={colors.accent} />
      </View>
      <Text style={[styles.emptyTitle, { color: colors.text }]}>
        {hiddenMessages ? 'No visible messages' : 'Start the conversation'}
      </Text>
      <Text style={[styles.emptyText, { color: colors.textMuted }]}>
        {hiddenMessages
          ? 'Messages from people you have blocked are hidden.'
          : 'Say hello to the group and get the conversation going.'}
      </Text>
      <Text style={[styles.safetyHint, { color: colors.textMuted }]}>
        Hold a message to reply, react, report or block.
      </Text>
    </View>
  );
}

export default function GroupChatScreen() {
  const { id: rawId } = useLocalSearchParams<{ id: string }>();
  const id = asId(rawId);
  const colors = useTheme();
  const router = useRouter();
  const uid = currentUserId();
  const listRef = useRef<FlatList<ChatMessage>>(null);

  const [group, setGroup] = useState<ChatGroup | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(true);
  const [action, setAction] = useState<ChatMessage>();
  const [reply, setReply] = useState<string>();
  const [poll, setPoll] = useState(false);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [viewingPhoto, setViewingPhoto] = useState<string | null>(null);
  const [reporting, setReporting] = useState<ChatMessage | null>(null);
  const blocks = useBlocks();

  // These refs guard deliberate leave actions, duplicate submissions,
  // and auto-scroll when the user is reading older messages.
  const wasMember = useRef(false);
  const leaving = useRef(false);
  const sendingRef = useRef(false);
  const photoRef = useRef(false);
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

  const byId = useMemo(() => new Map(visibleMessages.map(m => [m.id,m])), [visibleMessages]);
  const boundary = useReadBoundary(uid, id, visibleMessages.at(-1)?.sentAt);
  const unread = boundary ? visibleMessages.find(m => m.sentAt > boundary && m.senderId !== uid)?.id : undefined;
  const target = reply && byId.get(reply);

  function scrollToLatest(animated = false) {
    if (stickToBottom.current) {
      listRef.current?.scrollToEnd({ animated });
    }
  }

  async function pickPhoto() {
    if (photoRef.current || sendingRef.current) return;
    photoRef.current = true;
    setPhotoBusy(true);
    try {
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
      if (res.canceled || !res.assets[0]) return;
      const data = await compressToDataUri(res.assets[0].uri, CHAT_PHOTO);
      if (!data) Alert.alert('Photo too large', 'Try a different photo.');
      else setPhoto(data);
    } catch (e) {
      console.warn('pickPhoto failed', e);
      Alert.alert('Could not load photo', 'Please try another one.');
    } finally {
      photoRef.current = false;
      setPhotoBusy(false);
    }
  }

  async function handleSend() {
    if (!id || sendingRef.current || photoRef.current || (!text.trim() && !photo)) return;

    const toSend = text;
    const photoToSend = photo;
    sendingRef.current = true;
    setSending(true);
    setText('');
    setPhoto(null);
    stickToBottom.current = true;

    try {
      await sendMessage(id, toSend, photoToSend ?? undefined, target ? target.id : undefined, poll);
      setReply(undefined);
      setPoll(false);
      scrollToLatest(true);
    } catch (e) {
      // Restore the unsent message without overwriting a new draft.
      setText((draft) => toSend && draft ? `${toSend}\n${draft}` : toSend || draft);
      setPhoto(photoToSend);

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
        messageText: m.text || (m.imageData ? '[photo]' : ''),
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

  const canSend = !!id && (!!text.trim() || !!photo) && !sending && !photoBusy;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Group identity and safe, discoverable navigation. */}
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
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
            <Text style={[styles.groupMembers, { color: colors.textMuted }]}>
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

      {group?.memberIds.includes(uid) && <MeetingPin key={id} group={id} eventId={group.eventId} />}
      {action && <Tools group={id} message={action} mine={action.senderId === uid}
        close={() => setAction(undefined)} reply={() => setReply(action.id)} safety={() => openMessageActions(action)} />}
      {group?.memberIds.includes(uid) && <ArrivalCard groupId={id} eventId={group.eventId} />}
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
            const parent = item.replyTo && byId.get(item.replyTo);
            const next = visibleMessages[index + 1];
            const newDay = !previous || !sameDay(previous.sentAt, item.sentAt);
            const firstInRun = !previous || newDay || previous.senderId !== item.senderId;
            const lastInRun = !next ||
              next.senderId !== item.senderId ||
              !sameDay(next.sentAt, item.sentAt);

            return (
              <View>
                {newDay && <DateDivider date={item.sentAt} colors={colors} />}
                {item.id === unread && <Text style={{ textAlign:'center',color:colors.accent,marginVertical:8 }}>New messages</Text>}
                {item.replyTo && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginHorizontal: 36, marginBottom: 4 }}>
                  <MeetIcon name="reply" size={16} color={colors.textMuted} />
                  <Text numberOfLines={1} style={{ flex: 1, color: colors.textMuted }}>{parent ? parent.senderName + ' · ' + (parent.text || 'Photo') : 'Original message unavailable'}</Text>
                </View>}
                <MessageBubble
                  message={item}
                  isMe={item.senderId === uid}
                  firstInRun={firstInRun}
                  lastInRun={lastInRun}
                  colors={colors}
                  onLongPress={() => setAction(item)}
                  onOpenPhoto={setViewingPhoto}
                />
                <Totals group={id} message={item} />
              </View>
            );
          }}
          ListEmptyComponent={messagesLoading ? (
            <Skeleton kind="chat" rows={4}/>
          ) : (
            <EmptyConversation colors={colors} hiddenMessages={messages.length > 0} />
          )}
        />

        {!!target && <Pressable accessibilityRole="button" accessibilityLabel="Cancel reply" onPress={() => setReply(undefined)}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12, backgroundColor: colors.soft }}>
          <MeetIcon name="dismiss" color={colors.accent} size={20} />
          <Text numberOfLines={1} style={{ flex: 1, color: colors.accent }}>Replying to {target.senderName} · {target.text || 'Photo'}</Text>
        </Pressable>}
        {poll && <Text style={{color:colors.accent,padding:10}}>Poll · Yes / Maybe / No · 240 characters max</Text>}
        {/* Attached photo stays visible until sent or removed. */}
        {!!photo && (
          <View style={[styles.attachment, { backgroundColor: colors.surface, borderTopColor: colors.border }]}>
            <Pressable accessibilityRole="button" accessibilityLabel="Preview attached photo"
              onPress={() => setViewingPhoto(photo)}>
              <Image source={{ uri: photo }} style={styles.attachmentImage} resizeMode="cover" />
            </Pressable>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text, fontWeight: '700', fontSize: 14 }}>Photo attached</Text>
              <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 4 }}>Ready to send</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Remove attached photo"
              disabled={sending} onPress={() => setPhoto(null)}
              style={[styles.attachmentRemove, { backgroundColor: colors.inputBackground }]}>
              <Ionicons name="close" size={21} color={colors.text} />
            </Pressable>
          </View>
        )}

        <View style={[styles.composer, { borderTopColor: photo ? 'transparent' : colors.border, backgroundColor: colors.background }]}>
          {!photo && <Pressable accessibilityRole="button" accessibilityLabel={poll ? 'Cancel poll' : 'Create poll'}
            disabled={sending || photoBusy} style={{padding:8}} onPress={()=>setPoll(!poll)}>
            <Ionicons name={poll ? 'close-circle' : 'stats-chart-outline'} size={23} color={colors.accent}/>
          </Pressable>}
          {!poll &&
          <Pressable accessibilityRole="button" accessibilityLabel="Add photo"
            accessibilityState={{ disabled: photoBusy || sending, busy: photoBusy }}
            onPress={pickPhoto} disabled={photoBusy || sending}
            style={({ pressed }) => [styles.photoButton, { backgroundColor: pressed ? colors.pressed : colors.soft },
              sending && { opacity: 0.6 }]}>
            {photoBusy ? <ActivityIndicator size="small" color={colors.accent} /> :
              <Ionicons name="image-outline" size={23} color={colors.accent} />}
          </Pressable>}
          <TextInput
            accessibilityLabel="Message the group"
            value={text}
            onChangeText={setText}
            placeholder={poll ? 'Ask a yes/no question…' : 'Message the group…'}
            placeholderTextColor={colors.textMuted}
            multiline
            style={[
              styles.input,
              { backgroundColor: colors.surface, color: colors.text, borderColor: colors.border },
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
              { backgroundColor: canSend || sending ? colors.primary : colors.disabledBackground },
              pressed && { opacity: 0.8 },
            ]}
          >
            {sending ? (
              <ActivityIndicator size="small" color={colors.onPrimary} />
            ) : (
              <Ionicons
                name="paper-plane-outline"
                size={24}
                color={canSend ? colors.onPrimary : colors.disabledText}
              />
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>

      <Modal visible={!!viewingPhoto} animationType="fade" onRequestClose={() => setViewingPhoto(null)}>
        <SafeAreaView style={styles.viewer}>
          <View style={styles.viewerHeader}>
            <Pressable accessibilityRole="button" accessibilityLabel="Close photo"
              onPress={() => setViewingPhoto(null)} style={styles.viewerClose}>
              <Ionicons name="close" size={26} color="#FFFFFF" />
            </Pressable>
          </View>
          {!!viewingPhoto && <Image source={{ uri: viewingPhoto }} style={styles.viewerImage}
            resizeMode="contain" accessibilityLabel="Full-size photo" />}
        </SafeAreaView>
      </Modal>

      <ReportModal
        visible={!!reporting}
        name={reporting?.senderName ?? ''}
        excerpt={reporting ? reporting.text || (reporting.imageData ? '[photo]' : '') : undefined}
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
  messagePhoto: { width: 220, maxWidth: '100%', height: 165, borderRadius: 12 },
  attachment: { borderTopWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: 12, alignItems: 'center', paddingHorizontal: 14, paddingTop: 10, paddingBottom: 8 },
  attachmentImage: { width: 62, height: 62, borderRadius: 12 },
  attachmentRemove: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  photoButton: { width: 44, height: 48, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  viewer: { flex: 1, backgroundColor: '#101510' },
  viewerHeader: { alignItems: 'flex-end', paddingHorizontal: 16, paddingVertical: 10 },
  viewerClose: { width: 46, height: 46, borderRadius: 23, backgroundColor: '#FFFFFF22', alignItems: 'center', justifyContent: 'center' },
  viewerImage: { flex: 1, width: '100%' },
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

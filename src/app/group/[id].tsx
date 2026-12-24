import { useLocalSearchParams, useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { doc, onSnapshot } from 'firebase/firestore';
import { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TextInput,
  Pressable,
  KeyboardAvoidingView,
  Platform,
  Alert,
  Image,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ReportModal } from '@/components/safety/ReportModal';
import { useBlocks } from '@/hooks/useBlocks';
import { blockUser, reportMember, ReportReason } from '@/services/safetyService';

import { subscribeToMessages, sendMessage } from '@/services/chatService';
import { ApiError, friendlyError } from '@/services/api';
import { currentUserId } from '@/services/currentUser';
import { db } from '@/services/firebase';
import { CHAT_PHOTO, compressToDataUri } from '@/services/imageUtil';
import { leaveGroup } from '@/services/groupService';
import { useTheme } from '@/theme/ThemeProvider';
import { ChatMessage, Group } from '@/types/models';

function asId(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? '';
  return value ?? '';
}

export default function GroupChatScreen() {
  const { id: rawId } = useLocalSearchParams<{ id: string }>();
  const id = asId(rawId);
  const theme = useTheme();
  const router = useRouter();
  const uid = currentUserId();
  const listRef = useRef<FlatList>(null);

  const [group, setGroup] = useState<Group | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState<string | null>(null); // compressed photo waiting to be sent
  const [photoBusy, setPhotoBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const blocks = useBlocks();
  const [reporting, setReporting] = useState<ChatMessage | null>(null);
  // Removal detection: only react once we've actually seen ourselves in the group, and not when we leave on purpose.
  const wasMember = useRef(false);
  const leaving = useRef(false);

  useEffect(() => {
    if (!id || !db) return;
    // Live, so we notice if this member gets removed after reports.
    return onSnapshot(
      doc(db, 'groups', id),
      (snap) => {
        if (!snap.exists()) return;
        const g = { id: snap.id, ...(snap.data() as Omit<Group, 'id'>) };
        setGroup(g);
        if (g.memberIds.includes(uid)) {
          wasMember.current = true;
          return;
        }
        // A first snapshot can be stale (from before our join arrived), so only treat "not a member" as a
        // removal after we've been seen as a member, and never when we chose to leave.
        if (wasMember.current && !leaving.current) {
          wasMember.current = false;
          Alert.alert('Removed from group', 'You were removed from this group after reports from other members.');
          router.back();
        }
      },
      (error) => console.warn('group listener failed', error),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    if (!id) return;
    const unsubscribe = subscribeToMessages(id, (msgs) => {
      setMessages(msgs);
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 50);
    });
    return unsubscribe;
  }, [id]);

  // People you've blocked disappear from the chat for you.
  const visibleMessages = messages.filter((m) => !blocks.ids.has(m.senderId));

  async function pickPhoto() {
    if (photoBusy) return;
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
      setPhotoBusy(false);
    }
  }

  async function handleSend() {
    if (!id || sending || (!text.trim() && !photo)) return;
    const toSend = text;
    const photoToSend = photo;
    setText('');
    setPhoto(null);
    setSending(true);
    try {
      await sendMessage(id, toSend, photoToSend ?? undefined);
    } catch (e) {
      setText(toSend); // give the message back so it isn't lost
      setPhoto(photoToSend);
      if (e instanceof ApiError && e.code === 'username_required') {
        Alert.alert('Choose a username', 'Pick a username before you chat.', [
          { text: 'Not now', style: 'cancel' },
          { text: 'Choose username', onPress: () => router.push('/username') },
        ]);
      } else {
        Alert.alert("Message not sent", friendlyError(e));
      }
    } finally {
      setSending(false);
    }
  }

  // Press and hold someone else's message: report it or block them.
  function openMessageActions(message: ChatMessage) {
    Alert.alert(message.senderName, 'What would you like to do?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Report message', onPress: () => setReporting(message) },
      {
        text: `Block ${message.senderName}`,
        style: 'destructive',
        onPress: () =>
          Alert.alert(`Block ${message.senderName}?`, "You won't see their messages in any group. You can unblock them from your profile.", [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Block', style: 'destructive', onPress: () => blockUser(uid, message.senderId, message.senderName) },
          ]),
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
      Alert.alert('Could not send report', friendlyError(e, 'Please check your connection and try again.'));
    }
  }

  function confirmLeave() {
    Alert.alert('Leave this group?', "Choose how you'd like to leave.", [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Leave',
        onPress: async () => {
          leaving.current = true;
          if (id) await leaveGroup(id, uid, false);
          router.back();
        },
      },
      {
        text: "Leave and don't rejoin",
        style: 'destructive',
        onPress: async () => {
          leaving.current = true;
          if (id) await leaveGroup(id, uid, true);
          router.back();
        },
      },
    ]);
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={[styles.header, { borderBottomColor: theme.border }]}>
        <Pressable onPress={() => router.back()}>
          <Text style={{ color: theme.primary, fontSize: 16 }}>‹ Back</Text>
        </Pressable>
        <Text style={{ color: theme.text, fontWeight: '700', fontSize: 16 }} numberOfLines={1}>
          {group?.eventName ?? 'Group chat'}
        </Text>
        <Pressable onPress={confirmLeave}>
          <Text style={{ color: theme.error }}>Leave</Text>
        </Pressable>
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <FlatList
          ref={listRef}
          data={visibleMessages}
          keyExtractor={(m) => m.id}
          contentContainerStyle={{ padding: 16 }}
          renderItem={({ item }) => (
            <MessageBubble message={item} isMe={item.senderId === uid} onLongPress={() => openMessageActions(item)} />
          )}
          ListEmptyComponent={
            <Text style={{ color: theme.textMuted, textAlign: 'center', marginTop: 40 }}>
              No messages yet. Say hi 👋{'\n'}Press and hold a message to report or block someone.
            </Text>
          }
        />
        {photo ? (
          <View style={[styles.previewRow, { borderTopColor: theme.border }]}>
            <Image source={{ uri: photo }} style={styles.previewImage} />
            <Pressable onPress={() => setPhoto(null)} hitSlop={8}>
              <Text style={{ color: theme.error, fontWeight: '600' }}>Remove</Text>
            </Pressable>
          </View>
        ) : null}
        <View style={[styles.inputRow, { borderTopColor: photo ? 'transparent' : theme.border }]}>
          <Pressable
            onPress={pickPhoto}
            disabled={photoBusy}
            accessibilityLabel="Add photo"
            style={[styles.photoButton, { backgroundColor: theme.inputBackground }]}
          >
            {photoBusy ? <ActivityIndicator size="small" /> : <Text style={{ fontSize: 18 }}>📷</Text>}
          </Pressable>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder="Message the group…"
            placeholderTextColor={theme.textMuted}
            style={[styles.input, { backgroundColor: theme.inputBackground, color: theme.text }]}
            onSubmitEditing={handleSend}
          />
          <Pressable onPress={handleSend} disabled={sending} style={[styles.sendButton, { backgroundColor: theme.primary, opacity: sending ? 0.6 : 1 }]}>
            <Text style={{ color: theme.onPrimary, fontWeight: '700' }}>↑</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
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

function MessageBubble({ message, isMe, onLongPress }: { message: ChatMessage; isMe: boolean; onLongPress: () => void }) {
  const theme = useTheme();
  return (
    <View style={[styles.bubbleWrap, { alignItems: isMe ? 'flex-end' : 'flex-start' }]}>
      <Pressable
        onLongPress={isMe ? undefined : onLongPress}
        delayLongPress={350}
        style={[
          styles.bubble,
          { backgroundColor: isMe ? theme.primary : theme.surface, borderColor: theme.border, borderWidth: isMe ? 0 : 1 },
        ]}
      >
        {!isMe ? (
          <Text style={{ color: theme.primary, fontSize: 11, fontWeight: '700', marginBottom: 2 }}>
            {message.senderName}
          </Text>
        ) : null}
        {message.imageData ? (
          <Image
            source={{ uri: message.imageData }}
            style={[styles.photo, message.text ? { marginBottom: 6 } : null]}
            resizeMode="cover"
            accessibilityLabel="Photo"
          />
        ) : null}
        {message.text ? <Text style={{ color: isMe ? theme.onPrimary : theme.text }}>{message.text}</Text> : null}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  bubbleWrap: { marginBottom: 8 },
  bubble: { maxWidth: '75%', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 16 },
  photo: { width: 220, height: 165, borderRadius: 10 },
  previewRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth },
  previewImage: { width: 64, height: 64, borderRadius: 10 },
  photoButton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', marginRight: 8 },
  inputRow: { flexDirection: 'row', alignItems: 'center', padding: 12, borderTopWidth: StyleSheet.hairlineWidth },
  input: { flex: 1, height: 44, borderRadius: 22, paddingHorizontal: 16 },
  sendButton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', marginLeft: 8 },
});
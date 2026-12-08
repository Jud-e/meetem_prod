import { sendMessage, subscribeToMessages } from '@/services/chatService';
import { currentUserId, currentUserName } from '@/services/currentUser';
import { db } from '@/services/firebase';
import { leaveGroup } from '@/services/groupService';
import { useTheme } from '@/theme/ThemeProvider';
import { ChatMessage, Group } from '@/types/models';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { doc, getDoc } from 'firebase/firestore';
import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from "react-native-safe-area-context";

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

  useEffect(() => {
    if (!id || !db) return;
    getDoc(doc(db, 'groups', id)).then((snap) => {
      if (snap.exists()) setGroup({ id: snap.id, ...(snap.data() as Omit<Group, 'id'>) });
    });
  }, [id]);

  useEffect(() => {
    if (!id) return;
    const unsubscribe = subscribeToMessages(id, (msgs) => {
      setMessages(msgs);
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 50);
    });
    return unsubscribe;
  }, [id]);

  async function handleSend() {
    if (!id || !text.trim()) return;
    const toSend = text;
    setText('');
    await sendMessage(id, uid, currentUserName(), toSend);
  }

  function confirmLeave() {
    Alert.alert('Leave this group?', "Choose how you'd like to leave.", [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Leave',
        onPress: async () => {
          if (id) await leaveGroup(id, uid, false);
          router.back();
        },
      },
      {
        text: "Leave and don't rejoin",
        style: 'destructive',
        onPress: async () => {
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
          data={messages}
          keyExtractor={(m) => m.id}
          contentContainerStyle={{ padding: 16 }}
          renderItem={({ item }) => <MessageBubble message={item} isMe={item.senderId === uid} />}
          ListEmptyComponent={
            <Text style={{ color: theme.textMuted, textAlign: 'center', marginTop: 40 }}>
              No messages yet. Say hi 👋
            </Text>
          }
        />
        <View style={[styles.inputRow, { borderTopColor: theme.border }]}>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder="Message the group…"
            placeholderTextColor={theme.textMuted}
            style={[styles.input, { backgroundColor: theme.inputBackground, color: theme.text }]}
            onSubmitEditing={handleSend}
          />
          <Pressable onPress={handleSend} style={[styles.sendButton, { backgroundColor: theme.primary }]}>
            <Text style={{ color: theme.onPrimary, fontWeight: '700' }}>↑</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function MessageBubble({ message, isMe }: { message: ChatMessage; isMe: boolean }) {
  const theme = useTheme();
  return (
    <View style={[styles.bubbleWrap, { alignItems: isMe ? 'flex-end' : 'flex-start' }]}>
      <View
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
        <Text style={{ color: isMe ? theme.onPrimary : theme.text }}>{message.text}</Text>
      </View>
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
  inputRow: { flexDirection: 'row', alignItems: 'center', padding: 12, borderTopWidth: StyleSheet.hairlineWidth },
  input: { flex: 1, height: 44, borderRadius: 22, paddingHorizontal: 16 },
  sendButton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', marginLeft: 8 },
});

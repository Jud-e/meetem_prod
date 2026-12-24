import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { BottomNav } from '@/components/map/BottomNav';
import { useBlocks } from '@/hooks/useBlocks';
import { useMyGroups } from '@/hooks/useMyGroups';
import { subscribeToLastMessage } from '@/services/chatService';
import { currentUserId } from '@/services/currentUser';
import { useTheme } from '@/theme/ThemeProvider';
import { ChatMessage, Group } from '@/types/models';

function shortTime(millis: number): string {
  const d = new Date(millis);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay
    ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    : d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function GroupRow({ group, onOpen }: { group: Group; onOpen: () => void }) {
  const theme = useTheme();
  const blocks = useBlocks();
  const [last, setLast] = useState<ChatMessage | null>(null);

  useEffect(() => subscribeToLastMessage(group.id, setLast), [group.id]);

  const preview = last && blocks.ids.has(last.senderId)
    ? 'Message from a blocked user'
    : last
    ? `${last.senderId === currentUserId() ? 'You' : last.senderName}: ${last.imageData && !last.text ? '📷 Photo' : last.text}`
    : 'No messages yet — say hi!';

  return (
    <Pressable onPress={onOpen} style={[styles.row, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <View style={[styles.avatar, { backgroundColor: theme.primary + '26' }]}>
        <Text style={{ fontSize: 22 }}>💬</Text>
      </View>
      <View style={{ flex: 1 }}>
        <View style={styles.rowTop}>
          <Text style={[styles.name, { color: theme.text }]} numberOfLines={1}>
            {group.eventName}
          </Text>
          {last ? <Text style={{ color: theme.textMuted, fontSize: 12 }}>{shortTime(last.sentAt)}</Text> : null}
        </View>
        <Text style={{ color: theme.textMuted, fontSize: 13, marginTop: 2 }} numberOfLines={1}>
          {preview}
        </Text>
        <Text style={{ color: theme.textMuted, fontSize: 12, marginTop: 4 }}>{group.memberCount} members</Text>
      </View>
    </Pressable>
  );
}

export default function MessagesScreen() {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const groups = useMyGroups();

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
      <Text style={[styles.title, { color: theme.text }]}>Messages</Text>
      <FlatList
        data={groups}
        keyExtractor={(g) => g.id}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 110 + insets.bottom, gap: 10 }}
        renderItem={({ item }) => <GroupRow group={item} onOpen={() => router.push(`/group/${item.id}`)} />}
        ListEmptyComponent={
          <Text style={{ color: theme.textMuted, textAlign: 'center', marginTop: 48 }}>
            You haven't joined any groups yet. Find an event on the map and join one.
          </Text>
        }
      />
      <View style={[styles.nav, { paddingBottom: Math.max(insets.bottom, 12) }]} pointerEvents="box-none">
        <BottomNav active="messages" />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  title: { fontSize: 28, fontWeight: '700', paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 },
  row: { flexDirection: 'row', gap: 12, padding: 14, borderRadius: 16, borderWidth: 1 },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  avatar: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 16, fontWeight: '700', flexShrink: 1 },
  nav: { position: 'absolute', left: 0, right: 0, bottom: 0 },
});
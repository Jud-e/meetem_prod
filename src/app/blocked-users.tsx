import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { EmptyState, Notice, ScreenHeader, useMeetEmColors } from '@/components/MeetEmUI';
import { useBlocks } from '@/hooks/useBlocks';
import { friendlyError } from '@/services/api';
import { currentUserId } from '@/services/currentUser';
import { unblockUser } from '@/services/safetyService';

export default function BlockedUsersScreen() {
  const c = useMeetEmColors();
  const router = useRouter();
  const { list } = useBlocks();
  const pendingRef = useRef(new Set<string>());
  const [pending, setPending] = useState<Set<string>>(new Set());

  async function handleUnblock(id: string) {
    if (pendingRef.current.has(id)) return;
    pendingRef.current.add(id);
    setPending(new Set(pendingRef.current));
    try {
      await unblockUser(currentUserId(), id);
    } catch (e) {
      Alert.alert('Could not unblock user', friendlyError(e, 'Please try again.'));
    } finally {
      pendingRef.current.delete(id);
      setPending(new Set(pendingRef.current));
    }
  }

  function confirmUnblock(id: string, name: string) {
    Alert.alert(`Unblock ${name}?`, 'Their messages will be visible to you again.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Unblock', onPress: () => { void handleUnblock(id); } },
    ]);
  }

  return <SafeAreaView style={{ flex: 1, backgroundColor: c.background }}>
    <ScreenHeader title="Blocked users" onBack={() => router.back()} />
    <FlatList data={list} keyExtractor={item => item.id}
      contentContainerStyle={s.list}
      ListHeaderComponent={<Notice icon="shield-checkmark-outline">You won't see messages from people you've blocked in any group.</Notice>}
      ItemSeparatorComponent={() => <View style={[s.separator, { backgroundColor: c.border }]} />}
      renderItem={({ item }) => {
        const working = pending.has(item.id);
        return <View style={s.row}>
          <View style={[s.avatar, { backgroundColor: c.soft }]}><Text style={[s.initial, { color: c.accent }]}>{item.name.trim().charAt(0).toUpperCase() || '?'}</Text></View>
          <Text numberOfLines={2} style={[s.name, { color: c.text }]}>{item.name}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={`Unblock ${item.name}`}
            accessibilityState={{ disabled: working, busy: working }} disabled={working}
            onPress={() => confirmUnblock(item.id, item.name)}
            style={({ pressed }) => [s.unblock, { borderColor: c.border, backgroundColor: pressed ? c.pressed : c.surface }]}>
            {working ? <ActivityIndicator color={c.accent} /> : <Text style={[s.unblockLabel, { color: c.accent }]}>Unblock</Text>}
          </Pressable>
        </View>;
      }}
      ListEmptyComponent={<EmptyState icon="shield-checkmark-outline" title="No blocked users" description="People you block will appear here. You can unblock them whenever you want." />} />
  </SafeAreaView>;
}

const s = StyleSheet.create({
  list: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 24, flexGrow: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 18, minHeight: 76 },
  avatar: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  initial: { fontSize: 18, fontWeight: '700' },
  name: { flex: 1, fontSize: 16, fontWeight: '700' },
  unblock: { minHeight: 42, minWidth: 88, paddingHorizontal: 13, borderRadius: 21, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  unblockLabel: { fontSize: 13, fontWeight: '700' },
  separator: { height: StyleSheet.hairlineWidth, marginLeft: 60 },
});

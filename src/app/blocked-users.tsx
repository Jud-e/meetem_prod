import { useRouter } from 'expo-router';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useBlocks } from '@/hooks/useBlocks';
import { currentUserId } from '@/services/currentUser';
import { unblockUser } from '@/services/safetyService';
import { useTheme } from '@/theme/ThemeProvider';

export default function BlockedUsersScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { list } = useBlocks();

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <Pressable onPress={() => router.back()} style={{ padding: 20 }}>
        <Text style={{ color: theme.primary, fontSize: 16 }}>‹ Back</Text>
      </Pressable>
      <Text style={[styles.title, { color: theme.text }]}>Blocked users</Text>
      <Text style={{ color: theme.textMuted, paddingHorizontal: 20, marginBottom: 12 }}>
        You won’t see messages from people you block, in any group.
      </Text>
      <FlatList
        data={list}
        keyExtractor={(b) => b.id}
        contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }}
        renderItem={({ item }) => (
          <View style={[styles.row, { borderColor: theme.border }]}>
            <Text style={{ color: theme.text, flex: 1, fontWeight: '600' }}>{item.name}</Text>
            <Pressable onPress={() => unblockUser(currentUserId(), item.id)}>
              <Text style={{ color: theme.primary, fontWeight: '600' }}>Unblock</Text>
            </Pressable>
          </View>
        )}
        ListEmptyComponent={<Text style={{ color: theme.textMuted, marginTop: 24 }}>You haven’t blocked anyone.</Text>}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  title: { fontSize: 28, fontWeight: '700', paddingHorizontal: 20, marginBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'center', padding: 14, borderWidth: 1, borderRadius: 14 },
});

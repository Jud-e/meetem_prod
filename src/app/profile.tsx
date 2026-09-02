import { useRouter } from 'expo-router';
import { signOut } from 'firebase/auth';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { SafeAreaView } from "react-native-safe-area-context";
import { auth } from '@/services/firebase';
import { useTheme } from '@/theme/ThemeProvider';

export default function ProfileScreen() {
  const theme = useTheme();
  const router = useRouter();
  const displayName = auth?.currentUser?.displayName || 'MeetEm user';
  const email = auth?.currentUser?.email ?? '';

  async function handleLogOut() {
    if (auth) await signOut(auth);
    router.replace('/');
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={styles.content}>
        <Pressable onPress={() => router.back()} style={styles.back}>
          <Text style={{ color: theme.primary, fontSize: 16 }}>‹ Back</Text>
        </Pressable>
        <View style={[styles.avatar, { backgroundColor: theme.primary + '26' }]}>
          <Text style={{ fontSize: 32 }}>🙂</Text>
        </View>
        <Text style={[styles.name, { color: theme.text }]}>{displayName}</Text>
        <Text style={{ color: theme.textMuted }}>{email}</Text>

        <View style={{ flex: 1 }} />
        <Pressable onPress={handleLogOut} style={[styles.logoutButton, { borderColor: theme.error }]}>
          <Text style={{ color: theme.error, fontWeight: '600' }}>Log out</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { flex: 1, alignItems: 'center', padding: 24, paddingTop: 16 },
  back: { alignSelf: 'flex-start', marginBottom: 24 },
  avatar: { width: 88, height: 88, borderRadius: 44, alignItems: 'center', justifyContent: 'center', marginBottom: 16 },
  name: { fontSize: 20, fontWeight: '700', marginBottom: 2 },
  logoutButton: {
    width: '100%',
    height: 48,
    borderWidth: 1.5,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
});

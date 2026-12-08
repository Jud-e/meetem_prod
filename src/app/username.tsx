import { AppTextInput } from '@/components/AppTextInput';
import { PrimaryButton } from '@/components/PrimaryButton';
import { authErrorMessage, setUsername as saveUsername } from '@/services/authService';
import { useTheme } from '@/theme/ThemeProvider';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from "react-native-safe-area-context";

export default function UsernamePickScreen() {
  const theme = useTheme();
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleContinue() {
    const clean = username.trim().replace(/^@/, '');
    if (clean.length < 3) {
      setError('Username must be at least 3 characters');
      return;
    }
    setLoading(true);
    try {
      await saveUsername(clean);
      router.push('/success');
    } catch (e) {
      setError(authErrorMessage(e));
    } finally {
      setLoading(false);
    }
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={styles.content}>
        <Text style={[styles.eyebrow, { color: theme.primary }]}>STEP 2 OF 3</Text>
        <Text style={[styles.title, { color: theme.text }]}>Pick a username</Text>
        <Text style={[styles.subtitle, { color: theme.textMuted }]}>You can always change this later.</Text>

        <View style={[styles.avatar, { backgroundColor: theme.primary + '26' }]}>
          <Text style={{ fontSize: 32 }}>🙂</Text>
        </View>

        <AppTextInput
          label="Username"
          placeholder="@sarah.chen"
          value={username}
          onChangeText={setUsername}
          autoCapitalize="none"
          error={error}
        />
        <Text style={{ color: theme.textMuted, fontSize: 13 }}>
          This is how other people will find and recognise you on MeetEm.
        </Text>

        <View style={{ flex: 1 }} />
        <PrimaryButton label="Continue →" onPress={handleContinue} loading={loading} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { flex: 1, paddingHorizontal: 24, paddingTop: 24, paddingBottom: 24 },
  eyebrow: { fontSize: 12, fontWeight: '700', letterSpacing: 0.6, marginBottom: 8 },
  title: { fontSize: 28, fontWeight: '700' },
  subtitle: { fontSize: 14, marginTop: 4, marginBottom: 24 },
  avatar: {
    width: 88,
    height: 88,
    borderRadius: 44,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: 24,
  },
});
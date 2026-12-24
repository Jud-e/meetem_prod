import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppTextInput } from '@/components/AppTextInput';
import { PrimaryButton } from '@/components/PrimaryButton';
import { friendlyError } from '@/services/api';
import { checkUsernameAvailable, setUsername as saveUsername } from '@/services/authService';
import { auth } from '@/services/firebase';
import { useTheme } from '@/theme/ThemeProvider';

const FORMAT_RE = /^[a-z0-9_.]{3,20}$/;

type Status = 'idle' | 'checking' | 'available' | 'unavailable' | 'invalid';

export default function EditProfileScreen() {
  const theme = useTheme();
  const router = useRouter();
  const current = auth?.currentUser?.displayName ?? '';
  const [username, setUsername] = useState(current);
  const [status, setStatus] = useState<Status>('idle');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);

  const clean = username.trim().replace(/^@/, '').toLowerCase();
  const unchanged = clean === current.toLowerCase();

  // Check availability shortly after the person stops typing.
  useEffect(() => {
    if (unchanged || clean.length === 0) {
      setStatus('idle');
      setMessage('');
      return;
    }
    if (!FORMAT_RE.test(clean)) {
      setStatus('invalid');
      setMessage('Use 3-20 characters: letters, numbers, "_" or ".".');
      return;
    }
    setStatus('checking');
    setMessage('');
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await checkUsernameAvailable(clean);
        if (cancelled) return;
        setStatus(res.available ? 'available' : 'unavailable');
        setMessage(res.available ? '' : (res.error ?? 'That username is not available.'));
      } catch (e) {
        if (cancelled) return;
        setStatus('idle'); // couldn't check; saving will still validate on the server
        setMessage(friendlyError(e));
      }
    }, 450);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [clean, unchanged]);

  const canSave = !unchanged && status !== 'invalid' && status !== 'unavailable' && status !== 'checking' && !saving;

  async function handleSave() {
    setSaving(true);
    try {
      await saveUsername(clean);
      Alert.alert('Username updated', `You are now @${clean}. Older messages keep your previous name.`);
      router.back();
    } catch (e) {
      setStatus('idle');
      setMessage(friendlyError(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={styles.content}>
        <Pressable onPress={() => router.back()} style={styles.back}>
          <Text style={{ color: theme.primary, fontSize: 16 }}>‹ Back</Text>
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Edit profile</Text>
        <Text style={[styles.subtitle, { color: theme.textMuted }]}>
          Your username is how other people see you. It is the only name shown in chats.
        </Text>

        <AppTextInput
          label="Username"
          value={username}
          onChangeText={setUsername}
          autoCapitalize="none"
          autoCorrect={false}
          error={status === 'invalid' || status === 'unavailable' || (status === 'idle' && message) ? message : undefined}
        />
        {status === 'checking' ? <Text style={{ color: theme.textMuted, fontSize: 13 }}>Checking…</Text> : null}
        {status === 'available' ? <Text style={{ color: theme.primary, fontSize: 13, fontWeight: '600' }}>✓ Available</Text> : null}
        <Text style={{ color: theme.textMuted, fontSize: 12, marginTop: 10 }}>
          Changes are limited to a few per hour. Your old username is held for a while before anyone else can take it.
        </Text>

        <View style={{ flex: 1 }} />
        <PrimaryButton label="Save" onPress={handleSave} loading={saving} disabled={!canSave} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { flex: 1, padding: 24, paddingTop: 16 },
  back: { alignSelf: 'flex-start', marginBottom: 24 },
  title: { fontSize: 28, fontWeight: '700' },
  subtitle: { fontSize: 14, marginTop: 4, marginBottom: 24 },
});
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { friendlyError } from '@/services/api';
import { setUsername as saveUsername } from '@/services/authService';
import { auth } from '@/services/firebase';
import { ActionButton, Field, FormPage, Heading, Notice, useMeetEmColors } from '@/components/MeetEmUI';

export default function UsernamePickScreen() {
  const c = useMeetEmColors();
  const router = useRouter();
  const [username, setUsername] = useState(() =>
    (auth?.currentUser?.displayName ?? '').toLowerCase().replace(/[^a-z0-9_.]/g, '').slice(0, 20),
  );
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const busy = useRef(false);
  const clean = username.trim().replace(/^@/, '');

  async function handleContinue() {
    if (busy.current) return;
    if (!/^[a-zA-Z0-9_.]{3,20}$/.test(clean)) {
      setError('Use 3-20 characters: letters, numbers, "_" or ".".');
      return;
    }
    busy.current = true;
    setLoading(true);
    try {
      setError('');
      await saveUsername(clean);
      router.replace('/onboarding');
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }

  return <FormPage onBack={() => router.back()} disabled={loading}>
    <Heading title="Pick a username." subtitle="This is how other people will recognize you on MeetEm." />
    <View style={s.preview}>
      <View style={[s.avatar, { backgroundColor: c.soft }]}>
        <Text style={[s.initial, { color: c.accent }]}>{clean.charAt(0).toUpperCase() || '@'}</Text>
      </View>
      <Text numberOfLines={1} style={[s.handle, { color: c.text }]}>{clean ? '@' + clean : 'Your username'}</Text>
    </View>
    <Field label="Username" placeholder="sarah.chen" icon="at-outline" value={username}
      onChangeText={value => { setUsername(value); setError(''); }} autoCapitalize="none" autoCorrect={false}
      error={error} editable={!loading} onSubmitEditing={handleContinue} returnKeyType="go" />
    <Notice icon="information-circle-outline">Use 3–20 letters, numbers, underscores or periods. You can change your username later.</Notice>
    <View style={{ flex: 1, minHeight: 28 }} />
    <ActionButton label="Continue" icon="arrow-forward" loading={loading} onPress={handleContinue} />
  </FormPage>;
}
const s = StyleSheet.create({
  preview: { alignItems: 'center', marginBottom: 30, gap: 10 },
  avatar: { width: 94, height: 94, borderRadius: 47, alignItems: 'center', justifyContent: 'center' },
  initial: { fontSize: 36, fontWeight: '700' },
  handle: { fontSize: 17, fontWeight: '700', maxWidth: '100%' },
});

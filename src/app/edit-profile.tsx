import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { ActionButton, Field, FormPage, Notice, useMeetEmColors } from '@/components/MeetEmUI';
import { friendlyError } from '@/services/api';
import { checkUsernameAvailable, setUsername as saveUsername } from '@/services/authService';
import { auth } from '@/services/firebase';

const FORMAT_RE = /^[a-z0-9_.]{3,20}$/;

type Status = 'idle' | 'checking' | 'available' | 'unavailable' | 'invalid';

export default function EditProfileScreen() {
  const c = useMeetEmColors();
  const router = useRouter();
  const current = auth?.currentUser?.displayName ?? '';
  const [username, setUsername] = useState(current);
  const [status, setStatus] = useState<Status>('idle');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);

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

  const canSave = FORMAT_RE.test(clean) && !unchanged && status !== 'invalid' && status !== 'unavailable' && status !== 'checking' && !saving;

  async function handleSave() {
    if (!canSave || busy.current) return;
    busy.current = true;
    setSaving(true);
    try {
      await saveUsername(clean);
      Alert.alert('Username updated', `You are now @${clean}. Older messages keep your previous name.`);
      router.back();
    } catch (e) {
      setStatus('idle');
      setMessage(friendlyError(e));
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }


  return <FormPage onBack={() => router.back()} headerTitle="Edit profile" disabled={saving}>
    <View style={s.preview}>
      <View style={[s.avatar, { backgroundColor: c.soft }]}>
        <Text style={[s.initial, { color: c.accent }]}>{clean.charAt(0).toUpperCase() || '@'}</Text>
      </View>
      <Text style={[s.handle, { color: c.text }]} numberOfLines={1}>{clean ? '@' + clean : 'Your username'}</Text>
    </View>
    <Text style={[s.description, { color: c.muted }]}>Your username is how other people see you. It is the only name shown in chats.</Text>
    <Field label="Username" value={username} onChangeText={setUsername} icon="at-outline"
      autoCapitalize="none" autoCorrect={false} editable={!saving}
      error={status === 'invalid' || status === 'unavailable' || (status === 'idle' && message) ? message : undefined} />
    {status === 'checking' && <View style={s.status}><ActivityIndicator size="small" color={c.accent} />
      <Text style={{ color: c.muted, fontSize: 13 }}>Checking availability…</Text></View>}
    {status === 'available' && <View style={s.status}><Ionicons name="checkmark-circle" size={18} color={c.accent} />
      <Text style={{ color: c.accent, fontSize: 13, fontWeight: '700' }}>Username available</Text></View>}
    <Notice>Changes are limited to a few per hour. Your old username is held for a while before anyone else can take it.</Notice>
    <View style={{ flex: 1, minHeight: 28 }} />
    <ActionButton label="Save changes" icon="checkmark" onPress={handleSave} loading={saving} disabled={!canSave} />
  </FormPage>;
}

const s = StyleSheet.create({
  preview: { alignItems: 'center', gap: 10, marginBottom: 24 },
  avatar: { width: 94, height: 94, borderRadius: 47, alignItems: 'center', justifyContent: 'center' },
  initial: { fontSize: 36, fontWeight: '700' },
  handle: { fontSize: 18, fontWeight: '700', maxWidth: '100%' },
  description: { fontSize: 14, lineHeight: 21, marginBottom: 24 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14 },
});

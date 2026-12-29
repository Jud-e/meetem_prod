import { Ionicons } from '@expo/vector-icons';
import { auth } from '@/services/firebase';
import { useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { ActionButton, FormPage, useMeetEmColors } from '@/components/MeetEmUI';

export default function SuccessScreen() {
  const c = useMeetEmColors();
  const router = useRouter();
  const firstName = auth?.currentUser?.displayName || 'there';

  // Clear the welcome/login/sign-up screens from the history so Back on the map leaves the app instead of returning to them.
  function startExploring() {
    if (router.canDismiss()) router.dismissAll();
    router.replace('/map');
  }

  return <FormPage>
    <View style={s.center}>
      <View style={[s.ring, { backgroundColor: c.soft }]}>
        <View style={[s.check, { backgroundColor: c.primary }]}>
          <Ionicons name="checkmark" size={55} color={c.onPrimary} />
        </View>
      </View>
      <Text accessibilityRole="header" style={[s.title, { color: c.text }]}>You're all set, {firstName}!</Text>
      <Text style={[s.subtitle, { color: c.muted }]}>Explore events nearby, find something you enjoy and meet people who share your interests.</Text>
    </View>
    <ActionButton label="Start exploring" icon="arrow-forward" onPress={startExploring} />
  </FormPage>;
}

const s = StyleSheet.create({
  center: { flex: 1, minHeight: 370, justifyContent: 'center', alignItems: 'center', marginBottom: 28 },
  ring: { width: 144, height: 144, borderRadius: 72, justifyContent: 'center', alignItems: 'center', marginBottom: 28 },
  check: { width: 104, height: 104, borderRadius: 52, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 35, letterSpacing: -1.1, fontWeight: '800', textAlign: 'center', lineHeight: 42 },
  subtitle: { fontSize: 16, lineHeight: 24, maxWidth: 320, textAlign: 'center', marginTop: 14 },
});
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { auth } from '@/services/firebase';
import { eventAvatarColors } from '@/theme/theme';
import { ActionButton, TextLink, useMeetEmColors } from '@/components/MeetEmUI';

export default function WelcomeScreen() {
  const c = useMeetEmColors();
  const router = useRouter();
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try { await auth?.authStateReady(); }
      catch (e) { console.warn('authStateReady failed', e); }
      if (cancelled) return;
      if (auth?.currentUser) router.replace('/map');
      else setChecking(false);
    })();
    return () => { cancelled = true; };
  }, [router]);

  if (checking) return <View style={[s.loading, { backgroundColor: c.background }]}>
    <ActivityIndicator color={c.accent} />
  </View>;

  return <SafeAreaView style={{ flex: 1, backgroundColor: c.background }}>
    <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
      <View style={s.content}>
        <View style={s.brand}><View style={[s.brandIcon, { backgroundColor: c.primary }]}><Ionicons name="compass-outline" size={24} color={c.onPrimary} /></View>
          <Text style={[s.brandName, { color: c.text }]}>MeetEm</Text>
        </View>
        <View style={[s.hero, { backgroundColor: c.soft }]}>
          <View style={[s.park, { backgroundColor: c.surface, opacity: 0.65 }]} />
          <View style={[s.road, s.roadA, { backgroundColor: c.surface }]} />
          <View style={[s.road, s.roadB, { backgroundColor: c.surface }]} />
          <View style={[s.road, s.roadC, { backgroundColor: c.surface }]} />
          <View style={[s.pin, s.pinOne, { backgroundColor: c.surface }]}>
            <Ionicons name="people-outline" size={27} color={c.accent} />
          </View>
          <View style={[s.pin, s.pinTwo, { backgroundColor: eventAvatarColors.beach.bg }]}>
            <Ionicons name="sunny-outline" size={25} color={eventAvatarColors.beach.fg} />
          </View>
          <View style={[s.pin, s.pinThree, { backgroundColor: c.primary }]}>
            <Ionicons name="location" size={52} color={c.onPrimary} />
          </View>
          <View style={[s.pin, s.pinFour, { backgroundColor: eventAvatarColors.technology.bg }]}>
            <Ionicons name="cafe-outline" size={25} color={eventAvatarColors.technology.fg} />
          </View>
        </View>
        <View style={s.copy}>
          <Text accessibilityRole="header" style={[s.title, { color: c.text }]}>Good company, closer than you think.</Text>
          <Text style={[s.subtitle, { color: c.muted }]}>Discover local events, meet new people and make plans together.</Text>
        </View>
        <View style={s.actions}>
          <ActionButton label="Get started" icon="arrow-forward" onPress={() => router.push('/signup')} />
          <TextLink onPress={() => router.push('/login')}>Already have an account? Log in</TextLink>
        </View>
      </View>
    </ScrollView>
  </SafeAreaView>;
}

const s = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scroll: { flexGrow: 1 },
  content: { flexGrow: 1, width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: 24, paddingTop: 16, paddingBottom: 20 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 9, marginBottom: 24 },
  brandIcon: { width: 38, height: 38, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  brandName: { fontSize: 23, fontWeight: '800', letterSpacing: -0.8 },
  hero: { height: 260, borderRadius: 27, overflow: 'hidden', position: 'relative', alignItems: 'center', justifyContent: 'center', marginBottom: 30 },
  park: { position: 'absolute', width: 155, height: 140, borderRadius: 45, transform: [{ rotate: '-18deg' }], left: -30, top: 24 },
  road: { position: 'absolute', height: 13, borderRadius: 10, width: '145%', opacity: 0.8 },
  roadA: { top: 74, transform: [{ rotate: '-30deg' }] },
  roadB: { top: 170, transform: [{ rotate: '25deg' }] },
  roadC: { top: 120, transform: [{ rotate: '79deg' }] },
  pin: { position: 'absolute', alignItems: 'center', justifyContent: 'center', width: 55, height: 55, borderRadius: 20, elevation: 2 },
  pinOne: { left: '12%', top: '18%' }, pinTwo: { right: '12%', top: '15%' },
  pinThree: { width: 90, height: 90, borderRadius: 33, top: '34%', left: '37%' },
  pinFour: { right: '17%', bottom: '12%' },
  copy: { marginBottom: 28 },
  title: { fontWeight: '800', fontSize: 37, lineHeight: 43, letterSpacing: -1.5 },
  subtitle: { fontSize: 16, lineHeight: 24, marginTop: 12 },
  actions: { marginTop: 'auto', gap: 5 },
});

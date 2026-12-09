import { PrimaryButton } from '@/components/PrimaryButton';
import { useTheme } from '@/theme/ThemeProvider';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { auth } from '@/services/firebase';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from "react-native-safe-area-context";

export default function WelcomeScreen() {
  const theme = useTheme();
  const router = useRouter();
  const [checking, setChecking] = useState(true);

  // If a saved session exists, skip onboarding and go straight to the map.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await auth?.authStateReady();
      } catch (e) {
        console.warn('authStateReady failed', e);
      }
      if (cancelled) return;
      if (auth?.currentUser) router.replace('/map');
      else setChecking(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [router]);

  if (checking) return <View style={{ flex: 1, backgroundColor: theme.background }} />;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={[styles.hero, { backgroundColor: theme.surface }]}>
        <Text style={{ fontSize: 64 }}>🗺️</Text>
      </View>
      <View style={styles.content}>
        <Text style={[styles.title, { color: theme.text }]}>Meet people{'\n'}near you.</Text>
        <Text style={[styles.subtitle, { color: theme.textMuted }]}>
          Join over 2.4M people discovering connections in their neighbourhood.
        </Text>
        <View style={{ height: 24 }} />
        <PrimaryButton label="Get started →" onPress={() => router.push('/signup')} />
        <View style={{ height: 8 }} />
        <Text style={[styles.link, { color: theme.textMuted }]} onPress={() => router.push('/login')}>
          Already have an account? Log in
        </Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  hero: { flex: 5, alignItems: 'center', justifyContent: 'center' },
  content: { flex: 4, paddingHorizontal: 24, justifyContent: 'center' },
  title: { fontSize: 32, fontWeight: '700', lineHeight: 38 },
  subtitle: { fontSize: 14, marginTop: 12, lineHeight: 20 },
  link: { fontSize: 14, textAlign: 'center', marginTop: 4 },
});
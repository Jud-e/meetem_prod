import { useRouter } from 'expo-router';
import { View, Text, StyleSheet, SafeAreaView } from 'react-native';

import { PrimaryButton } from '@/components/PrimaryButton';
import { useTheme } from '@/theme/ThemeProvider';

export default function WelcomeScreen() {
  const theme = useTheme();
  const router = useRouter();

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

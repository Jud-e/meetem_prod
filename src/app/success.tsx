import { PrimaryButton } from '@/components/PrimaryButton';
import { useTheme } from '@/theme/ThemeProvider';
import { useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from "react-native-safe-area-context";

export default function SuccessScreen() {
  const theme = useTheme();
  const router = useRouter();
  // TODO: pull the real display name once Firebase Auth is wired in — placeholder for now
  const firstName = 'there';

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={styles.content}>
        <View style={[styles.check, { backgroundColor: theme.primary }]}>
          <Text style={{ color: theme.onPrimary, fontSize: 24, fontWeight: '700' }}>✓</Text>
        </View>
        <Text style={[styles.title, { color: theme.text }]}>
          Welcome to{'\n'}MeetEm, {firstName}!
        </Text>
        <Text style={[styles.subtitle, { color: theme.textMuted }]}>
          Your account is ready. Start meeting people near you.
        </Text>

        <View style={styles.statsRow}>
          <Stat value="2.4M" label="Members" theme={theme} />
          <Stat value="140+" label="Topics" theme={theme} />
          <Stat value="4.8★" label="Rating" theme={theme} />
        </View>

        <View style={{ flex: 1 }} />
        <PrimaryButton label="Start exploring →" onPress={() => router.replace('/map')} />
      </View>
    </SafeAreaView>
  );
}

function Stat({ value, label, theme }: { value: string; label: string; theme: ReturnType<typeof useTheme> }) {
  return (
    <View style={{ alignItems: 'center' }}>
      <Text style={{ color: theme.text, fontSize: 18, fontWeight: '700' }}>{value}</Text>
      <Text style={{ color: theme.textMuted, fontSize: 13 }}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { flex: 1, paddingHorizontal: 24, paddingTop: 60, alignItems: 'center' },
  check: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 24,
  },
  title: { fontSize: 28, fontWeight: '700', textAlign: 'center' },
  subtitle: { fontSize: 14, textAlign: 'center', marginTop: 12, marginBottom: 28 },
  statsRow: { flexDirection: 'row', justifyContent: 'space-evenly', width: '100%' },
});

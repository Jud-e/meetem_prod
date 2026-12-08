import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text } from 'react-native';
import { useMyGroups } from '@/hooks/useMyGroups';
import { useTheme } from '@/theme/ThemeProvider';
import { GlassSurface } from './GlassSurface';

type Tab = { key: 'explore' | 'messages' | 'profile'; label: string; icon: string; href: '/map' | '/messages' | '/profile' };

const TABS: Tab[] = [
  { key: 'explore', label: 'Explore', icon: '🧭', href: '/map' },
  { key: 'messages', label: 'Messages', icon: '💬', href: '/messages' },
  { key: 'profile', label: 'Profile', icon: '👤', href: '/profile' },
];

export function BottomNav({ active }: { active: Tab['key'] }) {
  const theme = useTheme();
  const router = useRouter();
  const hasGroups = useMyGroups().length > 0;
  // Messages only appears once the user has joined at least one group.
  const tabs = TABS.filter((tab) => tab.key !== 'messages' || hasGroups);
  return (
    <GlassSurface style={styles.pill}>
      {tabs.map((tab) => {
        const selected = tab.key === active;
        return (
          <Pressable
            key={tab.key}
            onPress={() => !selected && router.navigate(tab.href)}
            style={[styles.tab, selected && { backgroundColor: theme.primary + '1F' }]}
          >
            <Text style={{ fontSize: 18 }}>{tab.icon}</Text>
            <Text style={[styles.label, { color: selected ? theme.primary : theme.scheme === 'dark' ? theme.text : theme.textMuted }]}>{tab.label}</Text>
          </Pressable>
        );
      })}
    </GlassSurface>
  );
}

const styles = StyleSheet.create({
  pill: {
    alignSelf: 'center',
    flexDirection: 'row',
    padding: 6,
    gap: 6,
    borderRadius: 32,
  },
  tab: { alignItems: 'center', justifyContent: 'center', width: 88, height: 54, borderRadius: 26 },
  label: { fontSize: 11, fontWeight: '600', marginTop: 2 },
});
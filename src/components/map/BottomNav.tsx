import { Pop } from '@/components/Motion';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text } from 'react-native';
import { useMyGroups } from '@/hooks/useMyGroups';
import { useTheme } from '@/theme/ThemeProvider';
import { GlassSurface } from './GlassSurface';

const tabs = [
  { key: 'explore', label: 'Explore', icon: 'compass-outline', href: '/map' },
  { key: 'discover', label: 'Discover', icon: 'sparkles-outline', href: '/discover' },
  { key: 'plans', label: 'My Plans', icon: 'calendar-outline', href: '/plans' },
  { key: 'messages', label: 'Messages', icon: 'chatbubbles-outline', href: '/messages' },
  { key: 'profile', label: 'Profile', icon: 'person-outline', href: '/profile' },
] as const;

export function BottomNav({ active }: { active: typeof tabs[number]['key'] }) {
  const c = useTheme();
  const router = useRouter();
  const hasGroups = useMyGroups().length > 0;
  return <GlassSurface style={styles.pill}>
    {tabs.filter(tab => tab.key !== 'messages' || hasGroups).map(tab => {
      const selected = tab.key === active;
      const color = selected ? c.accent : c.textMuted;
      return <Pressable key={tab.key} accessibilityRole="tab" accessibilityLabel={tab.label}
        accessibilityState={{ selected }} onPress={() => !selected && router.navigate(tab.href)}
        style={[styles.tab, selected && { backgroundColor: c.soft }]}>
        <Pop active={selected}><Ionicons name={tab.icon} size={21} color={color} /></Pop>
        <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.label, { color }]}>{tab.label}</Text>
      </Pressable>;
    })}
  </GlassSurface>;
}

const styles = StyleSheet.create({
  pill: { alignSelf: 'center', width: '94%', maxWidth: 470, flexDirection: 'row', padding: 5, borderRadius: 32 },
  tab: { flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'center', height: 54, borderRadius: 26 },
  label: { fontSize: 11, fontWeight: '600', marginTop: 3 },
});

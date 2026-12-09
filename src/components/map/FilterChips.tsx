import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { EventFilter, FILTERS } from '@/data/eventFilters';
import { useTheme } from '@/theme/ThemeProvider';
import { GlassSurface } from './GlassSurface';

type Props = {
  active: EventFilter;
  counts: Record<EventFilter, number>;
  onChange: (filter: EventFilter) => void;
};

export function FilterChips({ active, counts, onChange }: Props) {
  const theme = useTheme();
  // Dark theme's primary is a light teal, so selected chips need dark text to stay readable.
  const selectedText = theme.scheme === 'dark' ? theme.background : theme.onPrimary;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {FILTERS.map(({ key, label }) => {
        const selected = key === active;
        return (
          <Pressable key={key} onPress={() => onChange(key)}>
            <GlassSurface tint={selected ? theme.primary : undefined} style={styles.chip}>
              <Text style={[styles.label, { color: selected ? selectedText : theme.text }]}>{label}</Text>
              {key !== 'all' ? (
                <View style={[styles.badge, { backgroundColor: selected ? selectedText : theme.primary }]}>
                  <Text style={[styles.badgeText, { color: selected ? theme.primary : theme.onPrimary }]}>
                    {counts[key]}
                  </Text>
                </View>
              ) : null}
            </GlassSurface>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: 16, gap: 8, alignItems: 'center' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, paddingHorizontal: 16, borderRadius: 19 },
  label: { fontSize: 14, fontWeight: '600' },
  badge: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontSize: 11, fontWeight: '700' },
});
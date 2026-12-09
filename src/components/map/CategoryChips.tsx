import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { CATEGORIES } from '@/data/categories';
import { useTheme } from '@/theme/ThemeProvider';
import { EventCategory } from '@/types/models';
import { GlassSurface } from './GlassSurface';

type Props = { active: EventCategory | null; onChange: (category: EventCategory | null) => void };

export function CategoryChips({ active, onChange }: Props) {
  const theme = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {CATEGORIES.map((c) => {
        const selected = c.key === active;
        return (
          <Pressable key={c.key} onPress={() => onChange(selected ? null : c.key)}>
            <GlassSurface tint={selected ? c.color : undefined} style={styles.chip}>
              <Text style={{ fontSize: 14 }}>{c.emoji}</Text>
              <Text style={[styles.label, { color: selected ? '#FFFFFF' : theme.text }]}>{c.label}</Text>
            </GlassSurface>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: 16, gap: 8, alignItems: 'center' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 34, paddingHorizontal: 12, borderRadius: 17 },
  label: { fontSize: 13, fontWeight: '600' },
});
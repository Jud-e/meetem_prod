import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { categoryMeta } from '@/data/categories';
import { formatEventTime } from '@/data/eventFilters';
import { useTheme } from '@/theme/ThemeProvider';
import { EventItem } from '@/types/models';
import { GlassSurface } from './GlassSurface';

type Props = { value: string; onChange: (text: string) => void };

export function SearchBar({ value, onChange }: Props) {
  const theme = useTheme();

  return (
    <View style={{ flex: 1 }}>
      <GlassSurface style={styles.bar}>
        <Text style={{ fontSize: 16 }}>🔍</Text>
        <TextInput
          value={value}
          onChangeText={onChange}
          placeholder="Search events, topics, places"
          placeholderTextColor={theme.textMuted}
          style={[styles.input, { color: theme.text }]}
          returnKeyType="search"
          autoCorrect={false}
        />
        {value ? (
          <Pressable onPress={() => onChange('')} hitSlop={10}>
            <Text style={{ color: theme.textMuted, fontSize: 16 }}>✕</Text>
          </Pressable>
        ) : null}
      </GlassSurface>

    </View>
  );
}

/**
 * Matching events. Rendered by the map screen in the space under the search bar (in place of the
 * chips) rather than as an overflowing dropdown, because Android can't tap children that
 * overflow their parent.
 */
export function SearchResults({ results, onPick }: { results: EventItem[]; onPick: (event: EventItem) => void }) {
  const theme = useTheme();
  return (
    <View style={{ paddingHorizontal: 16 }}>
      <GlassSurface style={styles.results}>
        {results.length === 0 ? (
          <Text style={{ color: theme.textMuted, padding: 14 }}>No matching events.</Text>
        ) : (
          results.map((event) => {
            const cat = categoryMeta(event.category);
            return (
              <Pressable key={event.id} onPress={() => onPick(event)} style={styles.row}>
                <Text style={{ fontSize: 20 }}>{cat.emoji}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: theme.text, fontWeight: '600' }} numberOfLines={1}>
                    {event.name}
                  </Text>
                  <Text style={{ color: theme.textMuted, fontSize: 12 }} numberOfLines={1}>
                    {cat.label} · {formatEventTime(event)}
                  </Text>
                </View>
              </Pressable>
            );
          })
        )}
      </GlassSurface>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, paddingHorizontal: 14, borderRadius: 22 },
  input: { flex: 1, fontSize: 15, paddingVertical: 0 },
  results: { borderRadius: 18, paddingVertical: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 10 },
});
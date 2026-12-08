import { useEffect, useRef } from 'react';
import { FlatList, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { formatEventTime, isSoon } from '@/data/eventFilters';
import { useTheme } from '@/theme/ThemeProvider';
import { EventItem } from '@/types/models';

type Props = {
  events: EventItem[];
  selectedId: string | null;
  onSelect: (event: EventItem) => void;
  onOpen: (event: EventItem) => void;
};

const GAP = 12;
const SIDE = 16;

export function EventCarousel({ events, selectedId, onSelect, onOpen }: Props) {
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const cardWidth = Math.round(width * 0.8);
  const step = cardWidth + GAP;
  const listRef = useRef<FlatList<EventItem>>(null);

  // When a pin is tapped, bring its card into view.
  useEffect(() => {
    const index = events.findIndex((e) => e.id === selectedId);
    if (index >= 0) listRef.current?.scrollToOffset({ offset: index * step, animated: true });
  }, [selectedId, events, step]);

  if (events.length === 0) {
    return (
      <View style={[styles.empty, { backgroundColor: theme.surface, marginHorizontal: SIDE }]}>
        <Text style={{ color: theme.textMuted }}>No events match this filter.</Text>
      </View>
    );
  }

  return (
    <FlatList
      ref={listRef}
      data={events}
      horizontal
      keyExtractor={(e) => e.id}
      showsHorizontalScrollIndicator={false}
      snapToInterval={step}
      decelerationRate="fast"
      contentContainerStyle={{ paddingHorizontal: SIDE, gap: GAP }}
      onMomentumScrollEnd={(e) => {
        const index = Math.round(e.nativeEvent.contentOffset.x / step);
        const event = events[Math.min(Math.max(index, 0), events.length - 1)];
        if (event && event.id !== selectedId) onSelect(event);
      }}
      renderItem={({ item }) => (
        <Pressable
          onPress={() => onOpen(item)}
          style={[
            styles.card,
            { width: cardWidth, backgroundColor: theme.surface },
            item.id === selectedId && { borderColor: theme.primary, borderWidth: 2 },
          ]}
        >
          <View style={styles.tags}>
            {item.isUgc ? <Tag text="Community" color="#F59E0B" /> : <Tag text="Featured" color={theme.primary} />}
            {isSoon(item) ? <Tag text="Starting soon" color="#16A34A" /> : null}
          </View>
          <Text style={[styles.title, { color: theme.text }]} numberOfLines={2}>
            {item.name}
          </Text>
          <Text style={{ color: theme.textMuted, fontSize: 13, marginTop: 4 }}>{formatEventTime(item.time)}</Text>
          <View style={styles.footer}>
            <Text style={{ color: theme.text, fontWeight: '600' }}>{item.interestCount} interested</Text>
            <Text style={{ color: theme.primary, fontWeight: '700' }}>View details →</Text>
          </View>
        </Pressable>
      )}
    />
  );
}

function Tag({ text, color }: { text: string; color: string }) {
  return (
    <View style={[styles.tag, { backgroundColor: color + '26', borderColor: color + '66' }]}>
      <Text style={{ color, fontSize: 11, fontWeight: '700' }}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 20,
    padding: 16,
    borderWidth: 2,
    borderColor: 'transparent',
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  tags: { flexDirection: 'row', gap: 6, marginBottom: 8 },
  tag: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 12, borderWidth: 1 },
  title: { fontSize: 18, fontWeight: '700' },
  footer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 14 },
  empty: { borderRadius: 20, padding: 20, alignItems: 'center', elevation: 6 },
});
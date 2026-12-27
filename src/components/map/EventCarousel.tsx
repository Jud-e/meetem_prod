import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef } from 'react';
import {
  FlatList, Image, Pressable, StyleSheet, Text, useWindowDimensions, View,
} from 'react-native';

import { useMeetEmColors } from '@/components/MeetEmUI';
import { categoryMeta, COMMUNITY_COLOR, FEATURED_COLOR } from '@/data/categories';
import { eventImage } from '@/data/categoryImages';
import { formatEventTime, isSoon } from '@/data/eventFilters';
import type { EventItem } from '@/types/models';

type Props = {
  events: EventItem[];
  selectedId: string | null;
  onSelect: (event: EventItem) => void;
  onOpen: (event: EventItem) => void;
};

const GAP = 12;
const SIDE = 16;

export function EventCarousel({ events, selectedId, onSelect, onOpen }: Props) {
  const c = useMeetEmColors();
  const { width } = useWindowDimensions();
  const cardWidth = Math.min(Math.round(width * 0.84), 420);
  const imageWidth = Math.max(78, Math.min(Math.round(cardWidth * 0.31), 126));
  const step = cardWidth + GAP;
  const listRef = useRef<FlatList<EventItem>>(null);

  // Enough trailing space for even the last card to snap to the same
  // leading position as every other card.
  const trailingSpace = Math.max(SIDE, width - SIDE - cardWidth);
  const selectedIndex = events.findIndex(event => event.id === selectedId);

  // Selecting a pin brings the associated event card into view.
  useEffect(() => {
    if (selectedIndex >= 0) {
      listRef.current?.scrollToOffset({
        offset: selectedIndex * step,
        animated: true,
      });
    }
  }, [selectedIndex, step]);

  if (!events.length) {
    return (
      <View style={[styles.empty, {
        backgroundColor: c.surface,
        borderColor: c.border,
      }]}>
        <View style={[styles.emptyIcon, { backgroundColor: c.soft }]}>
          <Ionicons name="search-outline" size={23} color={c.accent} />
        </View>
        <View style={styles.emptyCopy}>
          <Text style={[styles.emptyTitle, { color: c.text }]}>No matching events</Text>
          <Text style={[styles.emptyText, { color: c.muted }]}>
            Try changing your filters.
          </Text>
        </View>
      </View>
    );
  }

  return (
    <FlatList
      ref={listRef}
      data={events}
      horizontal
      keyExtractor={event => event.id}
      extraData={selectedId}
      showsHorizontalScrollIndicator={false}
      snapToInterval={step}
      snapToAlignment="start"
      decelerationRate="fast"
      contentContainerStyle={{
        paddingLeft: SIDE,
        paddingRight: trailingSpace,
        paddingVertical: 4,
      }}
      ItemSeparatorComponent={() => <View style={{ width: GAP }} />}
      // Swiping between cards continues to select/centre their map pins.
      onMomentumScrollEnd={({ nativeEvent }) => {
        const index = Math.round(nativeEvent.contentOffset.x / step);
        const event = events[Math.min(Math.max(index, 0), events.length - 1)];
        if (event && event.id !== selectedId) onSelect(event);
      }}
      renderItem={({ item }) => {
        const selected = item.id === selectedId;
        const category = categoryMeta(item.category);
        const type = item.isUgc ? 'Community' : 'Featured';
        const typeColor = item.isUgc ? COMMUNITY_COLOR : FEATURED_COLOR;
        const soon = isSoon(item);
        const time = formatEventTime(item);

        return (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected }}
            accessibilityLabel={`${item.name}, ${type}, ${category.label}, ${time}, ${item.interestCount} interested${soon ? ', starting soon' : ''}`}
            accessibilityHint="Open event details"
            onPress={() => onOpen(item)}
            style={({ pressed }) => [
              styles.card,
              {
                width: cardWidth,
                backgroundColor: pressed ? c.pressed : c.surface,
                borderColor: selected ? c.accent : c.border,
              },
            ]}
          >
            <View style={[styles.imageWrap, {
              width: imageWidth,
              backgroundColor: c.soft,
            }]}>
              <Image
                source={eventImage(item)}
                style={styles.image}
                resizeMode="cover"
                accessibilityIgnoresInvertColors
              />
              {soon && (
                <View style={[styles.soon, { backgroundColor: c.primary }]}>
                  <Ionicons name="time-outline" size={12} color={c.onPrimary} />
                  <Text style={[styles.soonText, { color: c.onPrimary }]}>Soon</Text>
                </View>
              )}
            </View>

            <View style={styles.content}>
              <View style={styles.tags}>
                <View style={styles.tag}>
                  <View style={[styles.typeDot, { backgroundColor: typeColor }]} />
                  <Text style={[styles.typeText, { color: c.muted }]}>{type}</Text>
                </View>
                <View style={styles.tag}>
                  <View style={[styles.typeDot, { backgroundColor: category.color }]} />
                  <Text style={[styles.typeText, { color: c.muted }]}>{category.label}</Text>
                </View>
              </View>

              <Text style={[styles.title, { color: c.text }]} numberOfLines={2}>
                {item.name}
              </Text>

              <View style={styles.metadata}>
                <Ionicons name="calendar-outline" size={15} color={c.accent} />
                <Text style={[styles.metaText, { color: c.muted }]} numberOfLines={2}>
                  {time}
                </Text>
              </View>

              {!!item.venue && (
                <View style={styles.metadata}>
                  <Ionicons name="location-outline" size={15} color={c.accent} />
                  <Text style={[styles.metaText, { color: c.muted }]} numberOfLines={1}>
                    {item.venue}
                  </Text>
                </View>
              )}

              <View style={styles.cardFooter}>
                <View style={styles.interest}>
                  <Ionicons name="people-outline" size={16} color={c.accent} />
                  <Text style={[styles.interestText, { color: c.text }]} numberOfLines={1}>
                    {item.interestCount} interested
                  </Text>
                </View>
                <View style={[styles.openButton, {
                  backgroundColor: selected ? c.primary : c.soft,
                }]}>
                  <Ionicons
                    name="arrow-forward"
                    size={19}
                    color={selected ? c.onPrimary : c.accent}
                  />
                </View>
              </View>
            </View>
          </Pressable>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  card: {
    minHeight: 160,
    flexDirection: 'row',
    alignItems: 'stretch',
    padding: 10,
    gap: 12,
    borderRadius: 22,
    borderWidth: 2,
    shadowColor: '#18251C',
    shadowOpacity: 0.12,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  imageWrap: {
    borderRadius: 14,
    overflow: 'hidden',
    alignSelf: 'stretch',
    minHeight: 135,
  },
  image: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  soon: {
    position: 'absolute',
    top: 8,
    left: 7,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: 12,
  },
  soonText: { fontSize: 10, fontWeight: '700' },
  content: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 3,
    gap: 6,
  },
  tags: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 8, rowGap: 4 },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  typeDot: { width: 7, height: 7, borderRadius: 3.5 },
  typeText: { fontSize: 10, fontWeight: '600' },
  title: { fontSize: 17, fontWeight: '800', lineHeight: 21, letterSpacing: -0.3 },
  metadata: { flexDirection: 'row', alignItems: 'flex-start', gap: 5 },
  metaText: { flex: 1, minWidth: 0, fontSize: 12, lineHeight: 16 },
  cardFooter: {
    marginTop: 'auto',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 5,
  },
  interest: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 5 },
  interestText: { flex: 1, fontSize: 11, fontWeight: '700' },
  openButton: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  empty: {
    marginHorizontal: SIDE,
    padding: 15,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 19,
    borderWidth: 1,
    elevation: 3,
  },
  emptyIcon: { width: 44, height: 44, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  emptyCopy: { flex: 1, gap: 4 },
  emptyTitle: { fontSize: 15, fontWeight: '700' },
  emptyText: { fontSize: 13, lineHeight: 18 },
});

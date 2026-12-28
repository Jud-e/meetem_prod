import { Ionicons } from '@expo/vector-icons';
import { Camera, CameraRef, GeoJSONSource, GeoJSONSourceRef, Layer, Map } from '@maplibre/maplibre-react-native';
import { defaults, loadPreferences, rankEvents } from '@/services/preferences';
import { auth } from '@/services/firebase';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View, Keyboard } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { BottomNav } from '@/components/map/BottomNav';
import { EventCarousel } from '@/components/map/EventCarousel';
import { CATEGORIES, CATEGORY_COLOR_EXPRESSION, categoryMeta, COMMUNITY_COLOR, FEATURED_COLOR } from '@/data/categories';
import { EventFilter, FILTERS, matchesCategory, matchesFilter } from '@/data/eventFilters';
import { useEvents } from '@/hooks/useEvents';
import { Chip, useMeetEmColors } from '@/components/MeetEmUI';
import { EventCategory, EventItem } from '@/types/models';

// Free, keyless vector tiles (OpenStreetMap data); attribution is added by the style.
const MAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty';

// Metro Vancouver, per the product brief's target market. MapLibre uses [lng, lat].
const INITIAL_VIEW = { center: [-123.0, 49.24] as [number, number], zoom: 9.5 };

// Room reserved at the bottom of the map for the card carousel + nav, so a selected pin isn't hidden.
const CAMERA_BOTTOM_PADDING = 400;

export default function MapScreen() {
  const c = useMeetEmColors();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const cameraRef = useRef<CameraRef>(null);
  const sourceRef = useRef<GeoJSONSourceRef>(null);
  const events = useEvents();
  const [preferences, setPreferences] = useState(defaults);
  useFocusEffect(useCallback(() => {
    let active = true;
    const uid = auth?.currentUser?.uid;
    if (!uid) setPreferences(defaults);
    else loadPreferences(uid).catch(() => defaults).then(value => {
      if (active) setPreferences(value);
    });
    return () => { active = false; };
  }, []));
  const [filter, setFilter] = useState<EventFilter>('all');
  const [category, setCategory] = useState<EventCategory | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [placing, setPlacing] = useState(false);

  const visible = useMemo(
    () => events.filter((e) => matchesFilter(e, filter) && matchesCategory(e, category)),
    [events, filter, category],
  );
  const cards = useMemo(() => rankEvents(visible, preferences), [visible, preferences]);
  const counts = useMemo(
    () =>
      Object.fromEntries(
        FILTERS.map(({ key }) => [key, events.filter((e) => matchesFilter(e, key)).length]),
      ) as Record<EventFilter, number>,
    [events],
  );
  const searching = search.trim().length > 0;
  const results = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    return events
      .filter((e) => `${e.name} ${categoryMeta(e.category).label} ${e.venue ?? ''}`.toLowerCase().includes(q))
      .slice(0, 6);
  }, [events, search]);
  const geoJson = useMemo<GeoJSON.FeatureCollection<GeoJSON.Point>>(
    () => ({
      type: 'FeatureCollection',
      features: visible.map((e) => ({
        type: 'Feature',
        id: e.id,
        geometry: { type: 'Point', coordinates: [e.lng, e.lat] }, // [lng, lat]
        properties: { id: e.id, isUgc: e.isUgc, category: e.category },
      })),
    }),
    [visible],
  );

  const isSelected = ['==', ['get', 'id'], selectedId ?? ''] as const;
  const kindColor = ['case', ['get', 'isUgc'], COMMUNITY_COLOR, FEATURED_COLOR] as const;

  function select(event: EventItem) {
    setSelectedId(event.id);
    cameraRef.current?.flyTo({
      center: [event.lng, event.lat],
      zoom: 12.5,
      padding: { top: 0, left: 0, right: 0, bottom: CAMERA_BOTTOM_PADDING },
      duration: 700,
    });
  }

  function changeFilter(next: EventFilter) {
    setFilter(next);
    setSelectedId(null);
  }

  function changeCategory(next: EventCategory | null) {
    setCategory(next);
    setSelectedId(null);
  }

  function pickSearchResult(event: EventItem) {
    // Clear filters that would hide the picked event's pin and card.
    setFilter('all');
    setCategory(null);
    setSearch('');
    setPlacing(false);
    Keyboard.dismiss();
    select(event);
  }

  return (
    <View style={{ flex: 1 }}>
      <Map style={StyleSheet.absoluteFill} mapStyle={MAP_STYLE} onPress={(e) => {
          if (placing) {
            const [lng, lat] = e.nativeEvent.lngLat;
            setPlacing(false);
            router.push({ pathname: '/create-event', params: { lat: String(lat), lng: String(lng) } });
            return;
          }
          setSelectedId(null);
        }}
      >
        <Camera ref={cameraRef} initialViewState={INITIAL_VIEW} />
        <GeoJSONSource
          ref={sourceRef}
          id="events"
          data={geoJson}
          // Group nearby pins into one numbered bubble. Above zoom 12 every pin is shown on its own
          // (selecting an event flies to 12.5, so the chosen pin is always individual).
          cluster
          clusterRadius={45}
          clusterMaxZoom={12}
          onPress={(e) => {
            // Stop the tap from also reaching the Map's onPress (which clears the selection).
            e.stopPropagation();
            const feature = e.nativeEvent.features[0];
            if (feature?.properties?.cluster) {
              // Tapping a bubble zooms in just far enough to split it.
              const clusterId = feature.properties.cluster_id as number;
              const coords = (feature.geometry as GeoJSON.Point).coordinates as [number, number];
              sourceRef.current
                ?.getClusterExpansionZoom(clusterId)
                .then((zoom) => cameraRef.current?.flyTo({ center: coords, zoom: Math.min(zoom + 0.5, 14), duration: 500 }))
                .catch(() => cameraRef.current?.flyTo({ center: coords, zoom: 12.5, duration: 500 }));
              return;
            }
            const id = feature?.properties?.id as string | undefined;
            const event = visible.find((ev) => ev.id === id);
            if (event) select(event);
          }}
        >
          <Layer
            id="event-clusters"
            type="circle"
            filter={['has', 'point_count']}
            paint={{
              'circle-color': c.primary,
              'circle-opacity': 0.88,
              'circle-radius': ['step', ['get', 'point_count'], 16, 5, 20, 15, 25] as never,
              'circle-stroke-color': '#FFFFFF',
              'circle-stroke-width': 3,
            }}
          />
          <Layer
            id="event-cluster-count"
            type="symbol"
            filter={['has', 'point_count']}
            // Numbers are a separate layer on purpose: if the font name doesn't match the map style's glyph set,
            // only the numbers go missing; the bubbles still work.
            layout={{
              'text-field': ['to-string', ['get', 'point_count']] as never,
              'text-font': ['Noto Sans Bold'] as never,
              'text-size': 13,
              'text-allow-overlap': true,
              'text-ignore-placement': true,
            }}
            paint={{ 'text-color': '#FFFFFF' }}
          />
          <Layer
            id="event-pins"
            type="circle"
            filter={['!', ['has', 'point_count']]}
            // Draw the selected pin on top of any neighbours it overlaps.
            layout={{ 'circle-sort-key': ['case', isSelected, 1, 0] as never }}
            paint={{
              // One circle that restyles itself. Idle: blue (featured) or orange (community) with a white
              // edge. Selected: category colour with a blue or orange edge. Same edge width in both states
              // so the selected pin still reads as a single circle, not a circle inside a ring.
              'circle-radius': ['case', isSelected, 13, 11] as never,
              'circle-color': ['case', isSelected, CATEGORY_COLOR_EXPRESSION, kindColor] as never,
              'circle-stroke-color': ['case', isSelected, kindColor, '#FFFFFF'] as never,
              'circle-stroke-width': 3,
            }}
          />
        </GeoJSONSource>
      </Map>


      <SafeAreaView edges={['top']} style={styles.top} pointerEvents="box-none">
        <View style={styles.searchRow}>
          <View style={[styles.searchBox, { backgroundColor: c.surface, borderColor: c.border }]}>
            <Ionicons name="search-outline" size={21} color={c.accent} />
            <TextInput
              accessibilityLabel="Search events"
              placeholder="Search events nearby"
              placeholderTextColor={c.muted}
              value={search}
              onChangeText={setSearch}
              autoCorrect={false}
              returnKeyType="search"
              onSubmitEditing={() => { const result = results[0]; if (results.length === 1 && result) pickSearchResult(result); else Keyboard.dismiss(); }}
              style={[styles.searchInput, { color: c.text }]}
            />
            {!!search && <Pressable accessibilityRole="button" accessibilityLabel="Clear search"
              onPress={() => setSearch('')} hitSlop={8}>
              <Ionicons name="close-circle" size={21} color={c.muted} />
            </Pressable>}
          </View>
          <Pressable accessibilityRole="button"
            accessibilityLabel={placing ? 'Cancel event placement' : 'Add an event'}
            accessibilityState={{ selected: placing }}
            onPress={() => { setPlacing(p => !p); setSearch(''); Keyboard.dismiss(); }}
            style={({ pressed }) => [styles.addButton, { backgroundColor: c.primary }, pressed && { opacity: 0.75 }]}>
            <Ionicons name={placing ? 'close' : 'add'} size={27} color={c.onPrimary} />
          </Pressable>
        </View>

        {searching ? (
          <View style={[styles.results, { backgroundColor: c.surface, borderColor: c.border }]}>
            <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 280 }}>
              {results.length === 0 ? <Text style={[styles.noResults, { color: c.muted }]}>No matching events</Text> :
                results.map(event => <Pressable key={event.id}
                  accessibilityRole="button" onPress={() => pickSearchResult(event)}
                  style={({ pressed }) => [styles.resultRow, { borderBottomColor: c.border },
                    pressed && { backgroundColor: c.pressed }]}>
                  <View style={[styles.resultIcon, { backgroundColor: c.soft }]}>
                    <Ionicons name="location-outline" size={20} color={c.accent} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text numberOfLines={1} style={{ color: c.text, fontWeight: '700', fontSize: 15 }}>{event.name}</Text>
                    <Text numberOfLines={1} style={{ color: c.muted, fontSize: 12, marginTop: 3 }}>
                      {event.venue || categoryMeta(event.category).label}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={17} color={c.muted} />
                </Pressable>)}
            </ScrollView>
          </View>
        ) : (
          <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.chipRow}>
              {FILTERS.map(item => {
                const label = 'label' in item && typeof item.label === 'string'
                  ? item.label : String(item.key).replace(/[-_]/g, ' ').replace(/^./, ch => ch.toUpperCase());
                return <Chip key={item.key} label={`${label} · ${counts[item.key]}`}
                  selected={filter === item.key} onPress={() => changeFilter(item.key)} />;
              })}
            </ScrollView>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.chipRow}>
              <Chip label="All topics" selected={category === null} onPress={() => changeCategory(null)} />
              {CATEGORIES.map(item => <Chip key={item.key} label={item.label}
                selected={category === item.key}
                onPress={() => changeCategory(category === item.key ? null : item.key)} />)}
            </ScrollView>
          </>
        )}

        {placing && <View style={[styles.banner, { backgroundColor: c.surface, borderColor: c.border }]}>
          <Ionicons name="location" size={23} color={c.accent} />
          <Text style={{ color: c.text, fontWeight: '700', flex: 1, fontSize: 14 }}>Tap the map where your event will happen</Text>
        </View>}
      </SafeAreaView>

      <View style={[styles.bottom, { paddingBottom: Math.max(insets.bottom, 12) }]} pointerEvents="box-none">
        <EventCarousel
          events={cards}
          selectedId={selectedId}
          onSelect={select}
          onOpen={(event) => router.push(`/event/${event.id}`)}
        />
        <BottomNav active="explore" />
      </View>
    </View>
  );
}


const styles = StyleSheet.create({
  top: { position: 'absolute', top: 0, left: 0, right: 0, paddingTop: 10, gap: 9 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 16 },
  searchBox: { flex: 1, minHeight: 51, borderRadius: 25, borderWidth: 1, paddingHorizontal: 15, flexDirection: 'row', alignItems: 'center', gap: 9, elevation: 3 },
  searchInput: { flex: 1, minWidth: 0, fontSize: 15, paddingVertical: 12 },
  addButton: { width: 51, height: 51, borderRadius: 25.5, alignItems: 'center', justifyContent: 'center', elevation: 3 },
  chipRow: { paddingHorizontal: 16, gap: 8, paddingBottom: 2 },
  results: { marginHorizontal: 16, borderRadius: 18, borderWidth: 1, overflow: 'hidden', elevation: 3 },
  resultRow: { minHeight: 64, paddingHorizontal: 12, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  resultIcon: { width: 38, height: 38, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  noResults: { padding: 20, textAlign: 'center' },
  banner: { marginHorizontal: 16, paddingHorizontal: 14, paddingVertical: 13, borderWidth: 1, borderRadius: 17, flexDirection: 'row', alignItems: 'center', gap: 10, elevation: 3 },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, gap: 14 },
});

import { Camera, CameraRef, GeoJSONSource, GeoJSONSourceRef, Layer, Map } from '@maplibre/maplibre-react-native';
import { useRouter } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { BottomNav } from '@/components/map/BottomNav';
import { EventCarousel } from '@/components/map/EventCarousel';
import { CategoryChips } from '@/components/map/CategoryChips';
import { FilterChips } from '@/components/map/FilterChips';
import { GlassSurface } from '@/components/map/GlassSurface';
import { SearchBar, SearchResults } from '@/components/map/SearchBar';
import { CATEGORY_COLOR_EXPRESSION, categoryMeta, COMMUNITY_COLOR, FEATURED_COLOR } from '@/data/categories';
import { EventFilter, FILTERS, matchesCategory, matchesFilter } from '@/data/eventFilters';
import { useEvents } from '@/hooks/useEvents';
import { useTheme } from '@/theme/ThemeProvider';
import { EventCategory, EventItem } from '@/types/models';

// Free, keyless vector tiles (OpenStreetMap data); attribution is added by the style.
const MAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty';

// Metro Vancouver, per the product brief's target market. MapLibre uses [lng, lat].
const INITIAL_VIEW = { center: [-123.0, 49.24] as [number, number], zoom: 9.5 };

// Room reserved at the bottom of the map for the card carousel + nav, so a selected pin isn't hidden.
const CAMERA_BOTTOM_PADDING = 400;

export default function MapScreen() {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const cameraRef = useRef<CameraRef>(null);
  const sourceRef = useRef<GeoJSONSourceRef>(null);
  const events = useEvents();
  const [filter, setFilter] = useState<EventFilter>('all');
  const [category, setCategory] = useState<EventCategory | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [placing, setPlacing] = useState(false);

  const visible = useMemo(
    () => events.filter((e) => matchesFilter(e, filter) && matchesCategory(e, category)),
    [events, filter, category],
  );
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
              'circle-color': '#0F172A',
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
          <SearchBar value={search} onChange={setSearch} />
          <Pressable onPress={() => setPlacing((p) => !p)} accessibilityLabel="Add an event">
            <GlassSurface tint={placing ? theme.primary : undefined} style={styles.addButton}>
              <Text style={{ fontSize: 22, color: placing ? '#FFFFFF' : theme.text, fontWeight: '600' }}>
                {placing ? '✕' : '+'}
              </Text>
            </GlassSurface>
          </Pressable>
        </View>
        {searching ? (
          <SearchResults results={results} onPick={pickSearchResult} />
        ) : (
          <>
            <FilterChips active={filter} counts={counts} onChange={changeFilter} />
            <CategoryChips active={category} onChange={changeCategory} />
          </>
        )}
        {placing ? (
          <GlassSurface style={styles.banner}>
            <Text style={{ color: theme.text, fontWeight: '600', textAlign: 'center' }}>
              Tap the map where your event will happen
            </Text>
          </GlassSurface>
        ) : null}
      </SafeAreaView>

      <View style={[styles.bottom, { paddingBottom: Math.max(insets.bottom, 12) }]} pointerEvents="box-none">
        <EventCarousel
          events={visible}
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
  top: { position: 'absolute', top: 0, left: 0, right: 0, paddingTop: 8, gap: 10 },
  searchRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingHorizontal: 16 },
  addButton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  banner: { alignSelf: 'center', paddingHorizontal: 18, paddingVertical: 10, borderRadius: 18 },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, gap: 14 },
});
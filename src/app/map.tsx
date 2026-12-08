import { Camera, CameraRef, GeoJSONSource, Layer, Map } from '@maplibre/maplibre-react-native';
import { useRouter } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { BottomNav } from '@/components/map/BottomNav';
import { EventCarousel } from '@/components/map/EventCarousel';
import { FilterChips } from '@/components/map/FilterChips';
import { mockEvents } from '@/data/mockEvents';
import { EventFilter, FILTERS, matchesFilter } from '@/data/eventFilters';
import { useTheme } from '@/theme/ThemeProvider';
import { EventItem } from '@/types/models';

// Free, keyless vector tiles (OpenStreetMap data); attribution is added by the style.
const MAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty';

// Metro Vancouver, per the product brief's target market. MapLibre uses [lng, lat].
const INITIAL_VIEW = { center: [-123.0, 49.24] as [number, number], zoom: 9.5 };

// Room reserved at the bottom of the map for the card carousel + nav, so a selected pin isn't hidden.
const CAMERA_BOTTOM_PADDING = 260;

export default function MapScreen() {
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const cameraRef = useRef<CameraRef>(null);
  const [filter, setFilter] = useState<EventFilter>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const visible = useMemo(() => mockEvents.filter((e) => matchesFilter(e, filter)), [filter]);
  const counts = useMemo(
    () =>
      Object.fromEntries(
        FILTERS.map(({ key }) => [key, mockEvents.filter((e) => matchesFilter(e, key)).length]),
      ) as Record<EventFilter, number>,
    [],
  );
  const geoJson = useMemo<GeoJSON.FeatureCollection<GeoJSON.Point>>(
    () => ({
      type: 'FeatureCollection',
      features: visible.map((e) => ({
        type: 'Feature',
        id: e.id,
        geometry: { type: 'Point', coordinates: [e.lng, e.lat] }, // [lng, lat]
        properties: { id: e.id, isUgc: e.isUgc },
      })),
    }),
    [visible],
  );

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

  return (
    <View style={{ flex: 1 }}>
      <Map style={StyleSheet.absoluteFill} mapStyle={MAP_STYLE} onPress={() => setSelectedId(null)}>
        <Camera ref={cameraRef} initialViewState={INITIAL_VIEW} />
        <GeoJSONSource
          id="events"
          data={geoJson}
          onPress={(e) => {
            // Stop the tap from also reaching the Map's onPress (which clears the selection).
            e.stopPropagation();
            const id = e.nativeEvent.features[0]?.properties?.id as string | undefined;
            const event = visible.find((ev) => ev.id === id);
            if (event) select(event);
          }}
        >
          <Layer
            id="event-pins"
            type="circle"
            paint={{
              'circle-radius': ['case', ['==', ['get', 'id'], selectedId ?? ''], 15, 11],
              'circle-color': ['case', ['get', 'isUgc'], '#F59E0B', theme.primary],
              'circle-stroke-color': '#FFFFFF',
              'circle-stroke-width': 3,
            }}
          />
        </GeoJSONSource>
      </Map>

      <SafeAreaView edges={['top']} style={styles.top} pointerEvents="box-none">
        <FilterChips active={filter} counts={counts} onChange={changeFilter} />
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
  top: { position: 'absolute', top: 0, left: 0, right: 0, paddingTop: 8 },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, gap: 14 },
});
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Camera, Map, Marker } from "@maplibre/maplibre-react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { mockEvents } from "../data/mockEvents";
import { useTheme } from "../theme/ThemeProvider";
import { EventItem } from "../types/models";

// Free, keyless vector tiles (OpenStreetMap data); attribution is added by the style.
const MAP_STYLE = "https://tiles.openfreemap.org/styles/liberty";

// Metro Vancouver, per the product brief's target market. MapLibre uses [lng, lat].
const INITIAL_VIEW = { center: [-123.0, 49.24] as [number, number], zoom: 9.5 };

export default function MapScreen() {
  const theme = useTheme();
  const router = useRouter();
  const [selected, setSelected] = useState<EventItem | null>(null);

  return (
    <View style={{ flex: 1 }}>
      <Map style={StyleSheet.absoluteFill} mapStyle={MAP_STYLE} onPress={() => setSelected(null)}>
        <Camera initialViewState={INITIAL_VIEW} />
        {mockEvents.map((event) => (
          <Marker key={event.id} id={event.id} lngLat={[event.lng, event.lat]} onPress={() => setSelected(event)}>
            <View
              style={[
                styles.pin,
                { backgroundColor: event.isUgc ? "#F59E0B" : theme.primary },
                selected?.id === event.id && styles.pinSelected,
              ]}
            />
          </Marker>
        ))}
      </Map>

      <SafeAreaView style={styles.topBar} pointerEvents="box-none">
        <Pressable
          style={[styles.profileButton, { backgroundColor: theme.surface }]}
          onPress={() => router.push("/profile")}
        >
          <Text style={{ fontSize: 18 }}>👤</Text>
        </Pressable>
      </SafeAreaView>

      {selected ? (
        <View style={[styles.preview, { backgroundColor: theme.surface }]}>
          {selected.isUgc ? (
            <View style={[styles.badge, { backgroundColor: theme.primary + "1F" }]}>
              <Text style={{ color: theme.primary, fontSize: 11, fontWeight: "700" }}>COMMUNITY EVENT</Text>
            </View>
          ) : null}
          <Text style={[styles.previewTitle, { color: theme.text }]}>{selected.name}</Text>
          <Text style={{ color: theme.textMuted, fontSize: 13, marginTop: 4 }}>
            {selected.interestCount} interested
          </Text>
          <Pressable
            style={[styles.viewButton, { backgroundColor: theme.primary }]}
            onPress={() => {
              const id = selected.id;
              setSelected(null);
              router.push(`/event/${id}`);
            }}
          >
            <Text style={{ color: theme.onPrimary, fontWeight: "600" }}>View details →</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  pin: { width: 22, height: 22, borderRadius: 11, borderWidth: 3, borderColor: "#fff" },
  pinSelected: { transform: [{ scale: 1.3 }] },
  topBar: { position: "absolute", top: 0, right: 0, left: 0, alignItems: "flex-end", padding: 16 },
  profileButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  preview: {
    position: "absolute",
    left: 16,
    right: 16,
    bottom: 24,
    borderRadius: 16,
    padding: 18,
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  badge: { alignSelf: "flex-start", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20, marginBottom: 8 },
  previewTitle: { fontSize: 18, fontWeight: "700" },
  viewButton: { marginTop: 14, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center" },
});
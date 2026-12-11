import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppTextInput } from '@/components/AppTextInput';
import { PrimaryButton } from '@/components/PrimaryButton';
import { defaultImage } from '@/data/categoryImages';
import { CATEGORIES } from '@/data/categories';
import { formatClock, WEEKDAYS } from '@/data/eventTime';
import { currentUserId } from '@/services/currentUser';
import { createEvent } from '@/services/eventService';
import { useTheme } from '@/theme/ThemeProvider';
import { EventCategory } from '@/types/models';

const MINUTES = [0, 15, 30, 45];

// Firestore documents cap at 1 MB and the rules allow ~300 KB of image text, so keep covers small.
const MAX_IMAGE_CHARS = 250_000;

async function compressToDataUri(uri: string): Promise<string | null> {
  for (const [width, compress] of [[800, 0.6], [640, 0.5], [480, 0.4]] as const) {
    const out = await ImageManipulator.manipulateAsync(uri, [{ resize: { width } }], {
      compress,
      format: ImageManipulator.SaveFormat.JPEG,
      base64: true,
    });
    if (out.base64 && out.base64.length <= MAX_IMAGE_CHARS) return `data:image/jpeg;base64,${out.base64}`;
  }
  return null;
}

function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={[styles.chip, { backgroundColor: selected ? theme.primary : theme.inputBackground, borderColor: theme.border }]}
    >
      <Text style={{ color: selected ? theme.onPrimary : theme.text, fontWeight: '600', fontSize: 13 }}>{label}</Text>
    </Pressable>
  );
}

export default function CreateEventScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { lat, lng } = useLocalSearchParams<{ lat: string; lng: string }>();

  const [name, setName] = useState('');
  const [venue, setVenue] = useState('');
  const [publicOk, setPublicOk] = useState(false);
  const [category, setCategory] = useState<EventCategory>('games');
  const [dayOffset, setDayOffset] = useState(0);
  const [hour, setHour] = useState(18);
  const [minute, setMinute] = useState(0);
  const [weekly, setWeekly] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [imageData, setImageData] = useState<string | null>(null);
  const [imageBusy, setImageBusy] = useState(false);

  async function pickImage() {
    setImageBusy(true);
    try {
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [16, 9],
        quality: 1,
      });
      if (res.canceled || !res.assets[0]) return;
      const data = await compressToDataUri(res.assets[0].uri);
      if (!data) setError('That photo is too large. Try a different one.');
      else {
        setError('');
        setImageData(data);
      }
    } catch (e) {
      console.warn('pickImage failed', e);
      setError('Could not load that photo.');
    } finally {
      setImageBusy(false);
    }
  }

  // Today + the next 6 days.
  const days = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => {
        const d = new Date();
        d.setDate(d.getDate() + i);
        return { offset: i, label: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : `${WEEKDAYS[d.getDay()]} ${d.getDate()}`, date: d };
      }),
    [],
  );

  async function handleSubmit() {
    const latitude = Number(lat);
    const longitude = Number(lng);
    if (name.trim().length < 3) return setError('Give your event a name (3+ characters).');
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return setError('Pick a spot on the map first.');

    if (venue.trim().length < 3) return setError('Name the public place where people will meet.');
    if (!publicOk) return setError('Confirm that this is a public place.');

    const when = new Date(days[dayOffset].date);
    when.setHours(hour, minute, 0, 0);
    if (when.getTime() < Date.now()) return setError('That time has already passed.');

    setError('');
    setSaving(true);
    try {
      const id = await createEvent(
        {
          name,
          category,
          time: when.toISOString(),
          lat: latitude,
          lng: longitude,
          venue,
          publicPlace: true,
          imageData: imageData ?? undefined,
          schedule: weekly ? { weekday: when.getDay(), hour, minute } : undefined,
        },
        currentUserId(),
      );
      if (!id) return setError('Could not save the event. Check your connection.');
      router.replace('/map');
    } catch (e) {
      console.warn('createEvent failed', e);
      setError('Could not save the event. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={{ padding: 24, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
        <Pressable onPress={() => router.back()} style={{ marginBottom: 16 }}>
          <Text style={{ color: theme.primary, fontSize: 16 }}>‹ Back</Text>
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>New event</Text>
        <Text style={{ color: theme.textMuted, marginTop: 4, marginBottom: 20 }}>
          Community events need 3+ interested people before a group chat opens.
        </Text>

        <AppTextInput label="Event name" placeholder="Sunday chess in the park" value={name} onChangeText={setName} />
        <AppTextInput label="Public place" placeholder="Queen's Park bandstand" value={venue} onChangeText={setVenue} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 8, marginBottom: 4 }}>
          <Switch value={publicOk} onValueChange={setPublicOk} trackColor={{ true: theme.primary }} />
          <Text style={{ color: theme.textMuted, flex: 1, fontSize: 13 }}>
            This is a public place (park, library, café, community centre). MeetEm events must not be held at private homes.
          </Text>
        </View>

        <Text style={[styles.label, { color: theme.textMuted }]}>Topic</Text>
        <View style={styles.wrap}>
          {CATEGORIES.map((c) => (
            <Chip key={c.key} label={`${c.emoji} ${c.label}`} selected={category === c.key} onPress={() => setCategory(c.key)} />
          ))}
        </View>

        <Text style={[styles.label, { color: theme.textMuted }]}>Cover photo (optional)</Text>
        <Image
          source={imageData ? { uri: imageData } : defaultImage(category)}
          style={styles.cover}
          resizeMode="cover"
        />
        <View style={styles.wrap}>
          <Chip label={imageBusy ? 'Loading…' : imageData ? 'Change photo' : '📷 Add your own photo'} selected={false} onPress={pickImage} />
          {imageData ? <Chip label="Use default" selected={false} onPress={() => setImageData(null)} /> : null}
        </View>

        <Text style={[styles.label, { color: theme.textMuted }]}>Day</Text>
        <View style={styles.wrap}>
          {days.map((d) => (
            <Chip key={d.offset} label={d.label} selected={dayOffset === d.offset} onPress={() => setDayOffset(d.offset)} />
          ))}
        </View>

        <Text style={[styles.label, { color: theme.textMuted }]}>Time</Text>
        <View style={styles.timeRow}>
          <Pressable onPress={() => setHour((h) => (h + 23) % 24)} style={[styles.stepper, { borderColor: theme.border }]}>
            <Text style={{ color: theme.text, fontSize: 18 }}>−</Text>
          </Pressable>
          <Text style={{ color: theme.text, fontSize: 20, fontWeight: '700', minWidth: 110, textAlign: 'center' }}>
            {formatClock(hour, minute)}
          </Text>
          <Pressable onPress={() => setHour((h) => (h + 1) % 24)} style={[styles.stepper, { borderColor: theme.border }]}>
            <Text style={{ color: theme.text, fontSize: 18 }}>+</Text>
          </Pressable>
        </View>
        <View style={[styles.wrap, { marginTop: 10 }]}>
          {MINUTES.map((m) => (
            <Chip key={m} label={`:${String(m).padStart(2, '0')}`} selected={minute === m} onPress={() => setMinute(m)} />
          ))}
        </View>

        <View style={styles.weeklyRow}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: theme.text, fontWeight: '600' }}>Repeats weekly</Text>
            <Text style={{ color: theme.textMuted, fontSize: 12 }}>For regular meetups, like a weekly club</Text>
          </View>
          <Switch value={weekly} onValueChange={setWeekly} trackColor={{ true: theme.primary }} />
        </View>

        {error ? <Text style={{ color: theme.error, marginTop: 12 }}>{error}</Text> : null}
        <View style={{ height: 20 }} />
        {saving ? <ActivityIndicator color={theme.primary} /> : <PrimaryButton label="Create event" onPress={handleSubmit} />}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  title: { fontSize: 28, fontWeight: '700' },
  label: { fontSize: 13, fontWeight: '600', marginTop: 16, marginBottom: 8 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, height: 36, borderRadius: 18, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  cover: { width: '100%', height: 170, borderRadius: 14, marginBottom: 10 },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stepper: { width: 40, height: 40, borderRadius: 20, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  weeklyRow: { flexDirection: 'row', alignItems: 'center', marginTop: 20, gap: 12 },
});

import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppTextInput } from '@/components/AppTextInput';
import { PrimaryButton } from '@/components/PrimaryButton';
import { defaultImage } from '@/data/categoryImages';
import { CATEGORIES } from '@/data/categories';
import { formatClock, WEEKDAYS } from '@/data/eventTime';
import { useEvents } from '@/hooks/useEvents';
import { friendlyError } from '@/services/api';
import { cancelEvent, EventChanges, updateEvent } from '@/services/eventService';
import { compressToDataUri } from '@/services/imageUtil';
import { useTheme } from '@/theme/ThemeProvider';
import { EventCategory } from '@/types/models';

const MINUTES = [0, 15, 30, 45];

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

/**
 * Edit or cancel an event you host. Open with router.push({ pathname: '/edit-event', params: { id } }).
 * The pin's location is not editable (cancel and create a new event to move it somewhere else).
 */
export default function EditEventScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const events = useEvents();
  const event = events.find((e) => e.id === id);

  const start = event ? new Date(event.time) : new Date();
  const [name, setName] = useState(event?.name ?? '');
  const [venue, setVenue] = useState(event?.venue ?? '');
  const [category, setCategory] = useState<EventCategory>(event?.category ?? 'games');
  const [dayOffset, setDayOffset] = useState(0);
  const [hour, setHour] = useState(start.getHours());
  const [minute, setMinute] = useState(MINUTES.includes(start.getMinutes()) ? start.getMinutes() : 0);
  const [timeTouched, setTimeTouched] = useState(false);
  const [weekly, setWeekly] = useState(!!event?.schedule);
  const [imageData, setImageData] = useState<string | null>(event?.imageData ?? null);
  const [imageBusy, setImageBusy] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const days = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => {
        const d = new Date();
        d.setDate(d.getDate() + i);
        return { offset: i, label: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : `${WEEKDAYS[d.getDay()]} ${d.getDate()}`, date: d };
      }),
    [],
  );

  if (!event) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: theme.background, padding: 24 }]}>
        <Pressable onPress={() => router.back()}>
          <Text style={{ color: theme.primary, fontSize: 16 }}>‹ Back</Text>
        </Pressable>
        <Text style={{ color: theme.textMuted, marginTop: 24 }}>This event is no longer available.</Text>
      </SafeAreaView>
    );
  }

  async function pickImage() {
    setImageBusy(true);
    try {
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [16, 9], quality: 1 });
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

  async function handleSave() {
    if (!event) return;
    if (name.trim().length < 3) return setError('Give your event a name (3+ characters).');
    if (venue.trim().length < 3) return setError('Name the public place where people will meet.');

    // Send only what changed, so the server only notifies people about real changes.
    const changes: EventChanges = {};
    if (name.trim() !== event.name) changes.name = name.trim();
    if (venue.trim() !== (event.venue ?? '')) changes.venue = venue.trim();
    if (category !== event.category) changes.category = category;
    if ((imageData ?? null) !== (event.imageData ?? null)) changes.imageData = imageData;
    let when = new Date(event.time);
    if (timeTouched) {
      when = new Date(days[dayOffset].date);
      when.setHours(hour, minute, 0, 0);
      if (when.getTime() < Date.now()) return setError('That time has already passed.');
      changes.time = when.toISOString();
    }
    if (weekly !== !!event.schedule || (weekly && timeTouched)) {
      changes.schedule = weekly ? { weekday: when.getDay(), hour: timeTouched ? hour : when.getHours(), minute: timeTouched ? minute : when.getMinutes() } : null;
    }
    if (Object.keys(changes).length === 0) return router.back();

    setError('');
    setSaving(true);
    try {
      await updateEvent(event.id, changes);
      router.back();
    } catch (e) {
      console.warn('updateEvent failed', e);
      setError(friendlyError(e, 'Could not save your changes. Please try again.'));
    } finally {
      setSaving(false);
    }
  }

  function confirmCancel() {
    if (!event) return;
    Alert.alert('Cancel this event?', 'It will disappear from the map and everyone in its group chat will be told. This cannot be undone.', [
      { text: 'Keep event', style: 'cancel' },
      {
        text: 'Cancel event',
        style: 'destructive',
        onPress: async () => {
          setSaving(true);
          try {
            await cancelEvent(event.id);
            router.replace('/map');
          } catch (e) {
            console.warn('cancelEvent failed', e);
            setError(friendlyError(e, 'Could not cancel the event. Please try again.'));
            setSaving(false);
          }
        },
      },
    ]);
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={{ padding: 24, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
        <Pressable onPress={() => router.back()} style={{ marginBottom: 16 }}>
          <Text style={{ color: theme.primary, fontSize: 16 }}>‹ Back</Text>
        </Pressable>
        <Text style={[styles.title, { color: theme.text }]}>Edit event</Text>
        <Text style={{ color: theme.textMuted, marginTop: 4, marginBottom: 20 }}>
          People in the group chat are notified if you change the time, place or name.
        </Text>

        <AppTextInput label="Event name" value={name} onChangeText={setName} />
        <AppTextInput label="Public place" value={venue} onChangeText={setVenue} />

        <Text style={[styles.label, { color: theme.textMuted }]}>Topic</Text>
        <View style={styles.wrap}>
          {CATEGORIES.map((c) => (
            <Chip key={c.key} label={`${c.emoji} ${c.label}`} selected={category === c.key} onPress={() => setCategory(c.key)} />
          ))}
        </View>

        <Text style={[styles.label, { color: theme.textMuted }]}>Cover photo</Text>
        <Image source={imageData ? { uri: imageData } : defaultImage(category)} style={styles.cover} resizeMode="cover" />
        <View style={styles.wrap}>
          <Chip label={imageBusy ? 'Loading…' : imageData ? 'Change photo' : '📷 Add your own photo'} selected={false} onPress={pickImage} />
          {imageData ? <Chip label="Use default" selected={false} onPress={() => setImageData(null)} /> : null}
        </View>

        <Text style={[styles.label, { color: theme.textMuted }]}>
          {timeTouched ? 'New day' : `Currently ${start.toLocaleDateString()} ${formatClock(start.getHours(), start.getMinutes())} (tap to change)`}
        </Text>
        <View style={styles.wrap}>
          {days.map((d) => (
            <Chip
              key={d.offset}
              label={d.label}
              selected={timeTouched && dayOffset === d.offset}
              onPress={() => {
                setTimeTouched(true);
                setDayOffset(d.offset);
              }}
            />
          ))}
        </View>

        <Text style={[styles.label, { color: theme.textMuted }]}>Time</Text>
        <View style={styles.timeRow}>
          <Pressable
            onPress={() => {
              setTimeTouched(true);
              setHour((h) => (h + 23) % 24);
            }}
            style={[styles.stepper, { borderColor: theme.border }]}
          >
            <Text style={{ color: theme.text, fontSize: 18 }}>−</Text>
          </Pressable>
          <Text style={{ color: theme.text, fontSize: 20, fontWeight: '700', minWidth: 110, textAlign: 'center' }}>{formatClock(hour, minute)}</Text>
          <Pressable
            onPress={() => {
              setTimeTouched(true);
              setHour((h) => (h + 1) % 24);
            }}
            style={[styles.stepper, { borderColor: theme.border }]}
          >
            <Text style={{ color: theme.text, fontSize: 18 }}>+</Text>
          </Pressable>
        </View>
        <View style={[styles.wrap, { marginTop: 10 }]}>
          {MINUTES.map((m) => (
            <Chip
              key={m}
              label={`:${String(m).padStart(2, '0')}`}
              selected={minute === m}
              onPress={() => {
                setTimeTouched(true);
                setMinute(m);
              }}
            />
          ))}
        </View>

        <View style={styles.weeklyRow}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: theme.text, fontWeight: '600' }}>Repeats weekly</Text>
          </View>
          <Switch value={weekly} onValueChange={setWeekly} trackColor={{ true: theme.primary }} />
        </View>

        {error ? <Text style={{ color: theme.error, marginTop: 12 }}>{error}</Text> : null}
        <View style={{ height: 20 }} />
        {saving ? (
          <ActivityIndicator color={theme.primary} />
        ) : (
          <>
            <PrimaryButton label="Save changes" onPress={handleSave} />
            <Pressable onPress={confirmCancel} style={{ marginTop: 24, alignItems: 'center', padding: 12 }}>
              <Text style={{ color: theme.error, fontWeight: '700' }}>Cancel this event</Text>
            </Pressable>
          </>
        )}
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
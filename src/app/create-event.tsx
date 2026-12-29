import { EventOptions, parsePrice, type Setting } from '@/components/EventOptions';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Image, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { ActionButton, Chip, Field, FormPage, Notice, Section, useMeetEmColors } from '@/components/MeetEmUI';
import { defaultImage } from '@/data/categoryImages';
import { CATEGORIES } from '@/data/categories';
import { formatClock, WEEKDAYS } from '@/data/eventTime';
import { currentUserId } from '@/services/currentUser';
import { friendlyError } from '@/services/api';
import { createEvent } from '@/services/eventService';
import { compressToDataUri } from '@/services/imageUtil';
import type { EventCategory } from '@/types/models';

const MINUTES = [0, 15, 30, 45];

// Firestore documents cap at 1 MB and the rules allow ~300 KB of image text, so keep covers small.
export default function CreateEventScreen() {
  const c = useMeetEmColors();
  const router = useRouter();
  const { lat, lng } = useLocalSearchParams<{ lat: string; lng: string }>();

  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [setting, setSetting] = useState<Setting | undefined>(undefined);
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
  const submissionRef = useRef(false);
  const photoRef = useRef(false);

  async function pickImage() {
    if (photoRef.current || submissionRef.current) return;
    photoRef.current = true;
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
      photoRef.current = false;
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
    if (submissionRef.current || photoRef.current) return;
    const latitude = Number(lat);
    const longitude = Number(lng);
    if (name.trim().length < 3) return setError('Give your event a name (3+ characters).');
    if (!lat || !lng || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return setError('Pick a spot on the map first.');

    const priceCents = parsePrice(price);
    if (Number.isNaN(priceCents)) return setError('Enter a price from $0 to $99,999.99 with up to two decimal places.');
    if (venue.trim().length < 3) return setError('Name the public place where people will meet.');
    if (!publicOk) return setError('Confirm that this is a public place.');

    const when = new Date(days[dayOffset].date);
    when.setHours(hour, minute, 0, 0);
    if (when.getTime() < Date.now()) return setError('That time has already passed.');

    setError('');
    submissionRef.current = true;
    setSaving(true);
    try {
      const id = await createEvent(
        {
          name,
          category,
          time: when.toISOString(),
          lat: latitude,
          lng: longitude,
          venue, priceCents, setting,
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
      setError(friendlyError(e, 'Could not save the event. Please try again.'));
    } finally {
      submissionRef.current = false;
      setSaving(false);
    }
  }


  const disabled = saving || imageBusy;

  return <FormPage headerTitle="New event" onBack={() => router.back()} disabled={saving}>
    <View style={{ marginBottom: 24 }}>
      <Notice icon="people-outline">Community events need 3+ interested people before a group chat opens.</Notice>
    </View>

    <Section title="Event details">
      <Field label="Event name" placeholder="Sunday chess in the park" icon="calendar-outline"
        value={name} onChangeText={setName} editable={!saving} />
      <Field label="Public place" placeholder="Queen's Park bandstand" icon="location-outline"
        value={venue} onChangeText={setVenue} editable={!saving} />
      <View style={[s.switchCard, { backgroundColor: c.surface, borderColor: c.border }]}>
        <Ionicons name="shield-checkmark-outline" size={23} color={c.accent} />
        <View style={s.switchCopy}>
          <Text style={[s.switchTitle, { color: c.text }]}>This is a public place</Text>
          <Text style={[s.support, { color: c.muted }]}>Parks, libraries, cafés or community centres. No private homes.</Text>
        </View>
        <Switch accessibilityLabel="Confirm this is a public place" value={publicOk} disabled={saving}
          onValueChange={setPublicOk} trackColor={{ false: c.border, true: c.primary }} />
      </View>
    </Section>

    <EventOptions price={price} setPrice={setPrice} setting={setting} setSetting={setSetting} disabled={saving} />

    <Section title="Topic">
      <View style={s.wrap}>
        {CATEGORIES.map(item => <Chip key={item.key} label={item.label} selected={category === item.key}
          disabled={saving} onPress={() => setCategory(item.key)} />)}
      </View>
    </Section>

    <Section title="Cover photo (optional)">
      <View style={[s.coverWrap, { backgroundColor: c.soft, borderColor: c.border }]}>
        <Image source={imageData ? { uri: imageData } : defaultImage(category)}
          style={s.cover} resizeMode="cover" accessibilityLabel="Event cover photo" />
      </View>
      <ActionButton label={imageData ? 'Change photo' : 'Add your own photo'} icon="camera-outline"
        secondary onPress={pickImage} loading={imageBusy} disabled={saving} />
      {!!imageData && <Pressable accessibilityRole="button" disabled={disabled}
        onPress={() => setImageData(null)} style={s.reset}>
        <Text style={{ color: c.accent, fontWeight: '700', fontSize: 13 }}>Use default cover</Text>
      </Pressable>}
    </Section>

    <Section title="Date & time">
      <Text style={[s.label, { color: c.muted }]}>Day</Text>
      <View style={s.wrap}>
        {days.map(d => <Chip key={d.offset} label={d.label} selected={d.offset === dayOffset}
          disabled={saving} onPress={() => setDayOffset(d.offset)} />)}
      </View>
      <Text style={[s.label, { color: c.muted }]}>Time</Text>
      <View style={[s.timeCard, { backgroundColor: c.surface, borderColor: c.border }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="One hour earlier"
          disabled={saving} onPress={() => setHour(h => (h + 23) % 24)}
          style={[s.stepper, { backgroundColor: c.soft }]}><Ionicons name="remove" size={24} color={c.accent} /></Pressable>
        <Text style={[s.clock, { color: c.text }]}>{formatClock(hour, minute)}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="One hour later"
          disabled={saving} onPress={() => setHour(h => (h + 1) % 24)}
          style={[s.stepper, { backgroundColor: c.soft }]}><Ionicons name="add" size={24} color={c.accent} /></Pressable>
      </View>
      <View style={s.wrap}>
        {MINUTES.map(m => <Chip key={m} label={`:${String(m).padStart(2, '0')}`} selected={minute === m}
          disabled={saving} onPress={() => setMinute(m)} />)}
      </View>
      <View style={[s.switchCard, { backgroundColor: c.surface, borderColor: c.border }]}>
        <Ionicons name="repeat-outline" size={23} color={c.accent} />
        <View style={s.switchCopy}>
          <Text style={[s.switchTitle, { color: c.text }]}>Repeats weekly</Text>
          <Text style={[s.support, { color: c.muted }]}>For regular meetups and weekly clubs.</Text>
        </View>
        <Switch accessibilityLabel="Repeat weekly" value={weekly} onValueChange={setWeekly} disabled={saving}
          trackColor={{ false: c.border, true: c.primary }} />
      </View>
    </Section>

    {!!error && <View style={{ marginBottom: 16 }}><Notice danger icon="alert-circle-outline">{error}</Notice></View>}
    <ActionButton label="Create event" icon="arrow-forward" onPress={handleSubmit} loading={saving} disabled={imageBusy} />
  </FormPage>;
}

const s = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  label: { fontSize: 13, fontWeight: '700' },
  coverWrap: { borderRadius: 18, overflow: 'hidden', borderWidth: 1 },
  cover: { width: '100%', height: 190 },
  reset: { alignSelf: 'center', paddingVertical: 8 },
  switchCard: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: 17, borderWidth: 1 },
  switchCopy: { flex: 1, minWidth: 0, gap: 4 },
  switchTitle: { fontSize: 14, fontWeight: '700' },
  support: { fontSize: 12, lineHeight: 18 },
  timeCard: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderWidth: 1, borderRadius: 18 },
  stepper: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  clock: { flex: 1, textAlign: 'center', fontSize: 24, fontWeight: '800', letterSpacing: -0.5 },
});

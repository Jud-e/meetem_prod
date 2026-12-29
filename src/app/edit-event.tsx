import { EventOptions, parsePrice, type Setting } from '@/components/EventOptions';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { Alert, Image, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { ActionButton, Chip, Field, FormPage, Notice, Section, useMeetEmColors } from '@/components/MeetEmUI';
import { defaultImage } from '@/data/categoryImages';
import { CATEGORIES } from '@/data/categories';
import { formatClock, WEEKDAYS } from '@/data/eventTime';
import { useEvents } from '@/hooks/useEvents';
import { friendlyError } from '@/services/api';
import { cancelEvent, type EventChanges, updateEvent } from '@/services/eventService';
import { compressToDataUri } from '@/services/imageUtil';
import type { EventCategory } from '@/types/models';

const MINUTES = [0, 15, 30, 45];

/**
 * Edit or cancel an event you host. Open with router.push({ pathname: '/edit-event', params: { id } }).
 * The pin's location is not editable (cancel and create a new event to move it).
 */
export default function EditEventScreen() {
  const c = useMeetEmColors();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const events = useEvents();
  const event = events.find((e) => e.id === id);

  const start = event ? new Date(event.time) : new Date();
  const [name, setName] = useState(event?.name ?? '');
  const [price, setPrice] = useState(event?.priceCents == null ? '' : String(event.priceCents / 100));
  const [setting, setSetting] = useState<Setting | undefined>(event?.setting);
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
  const submissionRef = useRef(false);
  const photoRef = useRef(false);

  const days = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => {
        const d = new Date();
        d.setDate(d.getDate() + i);
        return { offset: i, label: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : `${WEEKDAYS[d.getDay()]} ${d.getDate()}`, date: d };
      }),
    [],
  );

  const touchTime = () => setTimeTouched(true);

  async function pickImage() {
    if (photoRef.current || submissionRef.current) return;
    photoRef.current = true;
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
      photoRef.current = false;
      setImageBusy(false);
    }
  }

  async function handleSave() {
    if (!event || submissionRef.current || photoRef.current) return;
    if (name.trim().length < 3) return setError('Give your event a name (3+ characters).');
    const priceCents = parsePrice(price);
    if (Number.isNaN(priceCents)) return setError('Enter a price from $0 to $99,999.99 with up to two decimal places.');
    if (venue.trim().length < 3) return setError('Name the public place where people will meet.');

    // Send only what changed, so the server only notifies people about real changes.
    const changes: EventChanges = {};
    if (priceCents !== event.priceCents) changes.priceCents = priceCents ?? null;
    if (setting !== event.setting) changes.setting = setting ?? null;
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
      changes.schedule = weekly
        ? { weekday: when.getDay(), hour: timeTouched ? hour : when.getHours(), minute: timeTouched ? minute : when.getMinutes() }
        : null;
    }
    if (Object.keys(changes).length === 0) return router.back();

    setError('');
    submissionRef.current = true;
    setSaving(true);
    try {
      await updateEvent(event.id, changes);
      router.back();
    } catch (e) {
      console.warn('updateEvent failed', e);
      setError(friendlyError(e, 'Could not save your changes. Please try again.'));
    } finally {
      submissionRef.current = false;
      setSaving(false);
    }
  }

  function confirmCancel() {
    if (!event || submissionRef.current) return;
    Alert.alert('Cancel this event?', 'It will disappear from the map and everyone in its group chat will be told. This cannot be undone.', [
      { text: 'Keep event', style: 'cancel' },
      {
        text: 'Cancel event',
        style: 'destructive',
        onPress: async () => {
          if (submissionRef.current) return;
          submissionRef.current = true;
          setSaving(true);
          try {
            await cancelEvent(event.id);
            router.replace('/map');
          } catch (e) {
            console.warn('cancelEvent failed', e);
            setError(friendlyError(e, 'Could not cancel the event. Please try again.'));
          } finally {
            submissionRef.current = false;
            setSaving(false);
          }
        },
      },
    ]);
  }

  const disabled = saving || imageBusy;

  if (!event) {
    return (
      <FormPage headerTitle="Edit event" onBack={() => router.back()}>
        <Notice icon="location-outline">This event is no longer available.</Notice>
        <ActionButton label="Back" onPress={() => router.back()} />
      </FormPage>
    );
  }

  return (
    <FormPage headerTitle="Edit event" onBack={() => router.back()} disabled={saving}>
      <View style={{ marginBottom: 24 }}>
        <Notice icon="notifications-outline">People in the group chat are told if you change the time, place or name.</Notice>
      </View>

      <Section title="Event details">
        <Field label="Event name" icon="calendar-outline" value={name} onChangeText={setName} editable={!saving} />
        <Field label="Public place" icon="location-outline" value={venue} onChangeText={setVenue} editable={!saving} />
      </Section>

      <EventOptions price={price} setPrice={setPrice} setting={setting} setSetting={setSetting} disabled={saving} />

      <Section title="Topic">
        <View style={s.wrap}>
          {CATEGORIES.map((item) => (
            <Chip key={item.key} label={item.label} selected={category === item.key} disabled={saving} onPress={() => setCategory(item.key)} />
          ))}
        </View>
      </Section>

      <Section title="Cover photo">
        <View style={[s.coverWrap, { backgroundColor: c.soft, borderColor: c.border }]}>
          <Image source={imageData ? { uri: imageData } : defaultImage(category)} style={s.cover} resizeMode="cover" accessibilityLabel="Event cover photo" />
        </View>
        <ActionButton label={imageData ? 'Change photo' : 'Add your own photo'} icon="camera-outline" secondary onPress={pickImage} loading={imageBusy} disabled={saving} />
        {!!imageData && (
          <Pressable accessibilityRole="button" disabled={disabled} onPress={() => setImageData(null)} style={s.reset}>
            <Text style={{ color: c.accent, fontWeight: '700', fontSize: 13 }}>Use default cover</Text>
          </Pressable>
        )}
      </Section>

      <Section title="Date & time">
        <Text style={[s.label, { color: c.muted }]}>
          {timeTouched
            ? 'Day'
            : `Now: ${start.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })}, ${formatClock(start.getHours(), start.getMinutes())}. Tap below to change it.`}
        </Text>
        <View style={s.wrap}>
          {days.map((d) => (
            <Chip
              key={d.offset}
              label={d.label}
              selected={timeTouched && d.offset === dayOffset}
              disabled={saving}
              onPress={() => {
                touchTime();
                setDayOffset(d.offset);
              }}
            />
          ))}
        </View>
        <Text style={[s.label, { color: c.muted }]}>Time</Text>
        <View style={[s.timeCard, { backgroundColor: c.surface, borderColor: c.border }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="One hour earlier"
            disabled={saving}
            onPress={() => {
              touchTime();
              setHour((h) => (h + 23) % 24);
            }}
            style={[s.stepper, { backgroundColor: c.soft }]}
          >
            <Ionicons name="remove" size={24} color={c.accent} />
          </Pressable>
          <Text style={[s.clock, { color: c.text }]}>{formatClock(hour, minute)}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="One hour later"
            disabled={saving}
            onPress={() => {
              touchTime();
              setHour((h) => (h + 1) % 24);
            }}
            style={[s.stepper, { backgroundColor: c.soft }]}
          >
            <Ionicons name="add" size={24} color={c.accent} />
          </Pressable>
        </View>
        <View style={s.wrap}>
          {MINUTES.map((m) => (
            <Chip
              key={m}
              label={`:${String(m).padStart(2, '0')}`}
              selected={minute === m}
              disabled={saving}
              onPress={() => {
                touchTime();
                setMinute(m);
              }}
            />
          ))}
        </View>
        <View style={[s.switchCard, { backgroundColor: c.surface, borderColor: c.border }]}>
          <Ionicons name="repeat-outline" size={23} color={c.accent} />
          <View style={s.switchCopy}>
            <Text style={[s.switchTitle, { color: c.text }]}>Repeats weekly</Text>
            <Text style={[s.support, { color: c.muted }]}>For regular meetups and weekly clubs.</Text>
          </View>
          <Switch accessibilityLabel="Repeat weekly" value={weekly} onValueChange={setWeekly} disabled={saving} trackColor={{ false: c.border, true: c.primary }} />
        </View>
      </Section>

      {!!error && (
        <View style={{ marginBottom: 16 }}>
          <Notice danger icon="alert-circle-outline">{error}</Notice>
        </View>
      )}
      <ActionButton label="Save changes" icon="checkmark" onPress={handleSave} loading={saving} disabled={imageBusy} />
      <Pressable accessibilityRole="button" disabled={disabled} onPress={confirmCancel} style={s.cancelLink}>
        <Text style={{ color: c.danger, fontWeight: '800', fontSize: 15 }}>Cancel this event</Text>
      </Pressable>
    </FormPage>
  );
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
  cancelLink: { alignSelf: 'center', paddingVertical: 18, marginTop: 8 },
});
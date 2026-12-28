import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { ActionButton, FormPage, Heading, Notice, Section, TextLink, useMeetEmColors } from '@/components/MeetEmUI';
import { CATEGORIES } from '@/data/categories';
import { auth } from '@/services/firebase';
import { BUDGETS, DAYS, defaults, DISTANCES, loadPreferences, savePreferences, TIMES } from '@/services/preferences';

const steps = [
  ["What are you into?", "Pick as many as you like. We'll show matching events first, and you can still explore everything."],
  ["When are you free?", "Pick the days and times that usually work. Leave either section empty to stay flexible."],
  ["How far would you go?", "Save a travel range and budget for future filters. These won't hide any events."],
];

export default function Onboarding() {
  const c = useMeetEmColors();
  const router = useRouter();
  const editing = useLocalSearchParams<{ edit?: string }>().edit === '1';
  const [uid] = useState(() => auth?.currentUser?.uid);
  const [prefs, setPrefs] = useState(defaults);
  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(editing);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!editing || !uid) { setLoading(false); return; }
    let active = true;
    loadPreferences(uid).then(value => {
      if (active) setPrefs(value);
    }).catch(() => {
      if (active) setError("Couldn't load your choices. Saving will replace them.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [editing, uid]);

  function exit() {
    if (!editing) router.replace('/success');
    else if (router.canGoBack()) router.back();
    else router.replace('/profile');
  }

  async function submit() {
    if (saving) return;
    if (step < 2) { setStep(step + 1); return; }
    if (!uid || uid !== auth?.currentUser?.uid) {
      setError('Sign in to save preferences. You can also set them later in Profile.');
      return;
    }
    setSaving(true);
    try {
      await savePreferences(uid, prefs);
      exit();
    } catch {
      setError("Couldn't save on this device. Try again or come back later.");
      setSaving(false);
    }
  }

  function choice(field: keyof typeof prefs, value: string, label = value, emoji?: string) {
    const current = prefs[field];
    const multiple = Array.isArray(current);
    const selected = multiple ? current.includes(value) : current === value;
    function select() {
      const next = multiple
        ? selected ? current.filter(item => item !== value) : [...current, value]
        : value;
      setPrefs({ ...prefs, [field]: next });
    }
    return <Pressable key={value} accessibilityLabel={label} accessibilityRole={multiple ? 'checkbox' : 'radio'}
      aria-checked={selected} accessibilityState={{ checked: selected }} disabled={saving} onPress={select}
      style={({ pressed }) => [s.choice, emoji && s.topic, {
        borderColor: selected ? c.accent : c.border, backgroundColor: selected ? c.soft : c.surface,
        opacity: pressed ? 0.7 : 1,
      }]}>
      {emoji && <Text style={s.emoji}>{emoji}</Text>}
      <Text style={[s.label, { color: selected ? c.accent : c.text }]}>{label}</Text>
      {selected && <Ionicons name="checkmark-circle" size={18} color={c.accent} />}
    </Pressable>;
  }

  if (loading) return <FormPage><ActivityIndicator accessibilityLabel="Loading preferences" color={c.accent} /></FormPage>;
  return <FormPage key={step} headerTitle={editing ? 'Event preferences' : 'Personalize MeetEm'}
    disabled={saving} onBack={step ? () => setStep(step - 1) : editing ? exit : undefined}>
    <View style={s.progress}>
      {steps.map(([title], index) => <View key={title} style={[s.bar, { backgroundColor: index <= step ? c.accent : c.border }]} />)}
    </View>
    <Text style={[s.count, { color: c.accent }]}>STEP {step + 1} OF 3</Text>
    <Heading title={steps[step][0]} subtitle={steps[step][1]} />
    {step === 0 && <View style={s.grid}>
      {CATEGORIES.map(item => choice('topics', item.key, item.label, item.emoji))}
    </View>}
    {step === 1 && <>
      <Section title="Days"><View style={s.grid}>{DAYS.map(day => choice('days', day))}</View></Section>
      <Section title="Time of day"><View style={s.grid}>{TIMES.map(time => choice('times', time))}</View></Section>
    </>}
    {step === 2 && <>
      <Section title="Travel distance"><View style={s.grid}>{DISTANCES.map(d => choice('distance', d))}</View></Section>
      <Section title="Budget per event (CAD)"><View style={s.grid}>{BUDGETS.map(b => choice('budget', b))}</View></Section>
    </>}
    <View style={s.footer}>
      <View style={s.privacy}>
        <Ionicons name="lock-closed-outline" size={16} color={c.muted} />
        <Text style={[s.note, { color: c.muted }]}>Private to this account on this device. Change anytime in Profile.</Text>
      </View>
      {!!error && <Notice danger>{error}</Notice>}
      <ActionButton label={step < 2 ? 'Continue' : 'Save preferences'} onPress={submit}
        icon={step < 2 ? 'arrow-forward' : 'checkmark'} loading={saving} />
      {!saving && <TextLink onPress={exit}>{editing ? 'Cancel' : 'Skip for now'}</TextLink>}
    </View>
  </FormPage>;
}

const s = StyleSheet.create({
  progress: { flexDirection: 'row', gap: 6, marginBottom: 20 },
  bar: { flex: 1, height: 4, borderRadius: 2 },
  count: { fontSize: 12, fontWeight: '700', letterSpacing: 1.3, marginBottom: 10 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  choice: { borderRadius: 16, minHeight: 48, borderWidth: 1, flexDirection: 'row',
    alignItems: 'center', paddingHorizontal: 13, paddingVertical: 10, gap: 6 },
  topic: { flexBasis: '46%', flexGrow: 1, minHeight: 68 },
  emoji: { fontSize: 22 },
  label: { flexShrink: 1, fontSize: 15, fontWeight: '600' },
  footer: { marginTop: 'auto', paddingTop: 24 },
  privacy: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 18 },
  note: { flex: 1, fontSize: 13, lineHeight: 18 },
});

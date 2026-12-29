import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActionButton, Chip, Field, Notice, ScreenHeader, Section, useMeetEmColors } from '@/components/MeetEmUI';
import { CATEGORIES } from '@/data/categories';
import { Centre, ExploreFilters, filterCount, filterError, initialFilters } from '@/data/exploreFilters';
import { BUDGETS, DAYS, DISTANCES, Preferences, TIMES } from '@/services/preferences';

type Props = {
  draft: ExploreFilters; change: (value: ExploreFilters) => void;
  centre?: Centre; count: number; preferences: Preferences; groupStatus: string;
  onCancel: () => void; onApply: () => void;
  onSave: (value: Preferences) => Promise<void>;
};

export function FilterPage({ draft: f, change, centre, count, preferences, groupStatus, onCancel, onApply, onSave }: Props) {
  const c = useMeetEmColors();
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  function update(patch: Partial<ExploreFilters>) {
    setMessage('');
    change({ ...f, ...patch });
  }
  function options(key: 'topics' | 'days' | 'times' | 'date' | 'source' | 'distance' | 'budget' | 'size' | 'setting', values: string[]) {
    const current = f[key];
    return <View style={s.row}>{values.map(value => {
      const selected = Array.isArray(current) ? current.includes(value) : current === value;
      const label = key === 'topics' ? CATEGORIES.find(t => t.key === value)?.label ?? value : value;
      return <Chip key={value} label={label} selected={selected} onPress={() => {
        const next = Array.isArray(current)
          ? selected ? current.filter(x => x !== value) : [...current, value] : value;
        update({ [key]: next,
          ...(key === 'distance' ? { centre } : {}),
          ...(key === 'times' ? { from: '', to: '' } : {}),
          ...(key === 'date' ? { days: [] } : {}),
          ...(key === 'days' ? { date: 'Any day' } : {}),
        });
      }} />;
    })}</View>;
  }

  async function save() {
    setSaving(true);
    try {
      await onSave({ topics: f.topics, days: f.days, times: f.times, distance: f.distance, budget: f.budget });
      setMessage('Preferences saved on this device.');
    } catch {
      setMessage('Could not save preferences. You can still apply these filters.');
    } finally { setSaving(false); }
  }

  const groupFilter = f.open || f.size !== 'Any size';
  const pending = groupFilter && groupStatus === 'loading';
  const error = filterError(f) || (groupFilter && groupStatus === 'error' ? 'Group data unavailable. Clear the group filters to continue.' : '');
  return <Modal visible animationType="slide" onRequestClose={onCancel}>
    <SafeAreaView style={{ flex: 1, backgroundColor: c.background }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={s.header}>
          <View style={{ flex: 1 }}><ScreenHeader title="Filters" onBack={onCancel} /></View>
          <Pressable accessibilityRole="button" onPress={() => update({ ...initialFilters, centre })} hitSlop={10}>
            <Text style={{ color: c.accent, fontWeight: '700', fontSize: 16 }}>Reset</Text>
          </Pressable>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.body}>
          <View style={s.row}>
            <Chip label="Use my preferences" icon="options-outline" selected={false}
              onPress={() => update({ ...initialFilters, ...preferences, centre })} />
            <Chip label="Popular" selected={f.popular} onPress={() => update({ popular: !f.popular })} />
          </View>
          <Section title="Date">
            {options('date', ['Any day', 'Soon', 'Today', 'Tomorrow', 'This weekend', 'Custom'])}
            {f.date === 'Custom' && <Field label="Date" placeholder="YYYY-MM-DD" icon="calendar-outline"
              maxLength={10} value={f.customDate} onChangeText={customDate => update({ customDate })} />}
            {options('days', DAYS)}
          </Section>
          <Section title="Start time">
            {options('times', TIMES)}
            <View style={s.row}>
              {(['from','to'] as const).map(key => <View key={key} style={{ flex: 1 }}>
                <Field icon="time-outline" label={key === 'from' ? 'From' : 'Until'} value={f[key]}
                  placeholder={key === 'from' ? '00:00' : '23:59'} maxLength={5}
                  onChangeText={text => update({ [key]: text, times: [] })} />
              </View>)}
            </View>
          </Section>
          <Section title="Topics">{options('topics', CATEGORIES.map(t => t.key))}</Section>
          <Section title="Distance from map centre">
            {options('distance', DISTANCES)}
            <Text style={{ color: c.muted }}>Pan the map before choosing a radius. Your location stays private.</Text>
          </Section>
          <Section title="Price per person (CAD)">{options('budget', [...BUDGETS, 'Custom'])}
            {f.budget === 'Custom' && <Field label="Maximum price" icon="pricetag-outline" keyboardType="decimal-pad"
              placeholder="20.00" value={f.maxPrice} onChangeText={maxPrice => update({ maxPrice })} />}
          </Section>
          <Section title="Setting">
            {options('setting', ['Any', 'Indoor', 'Outdoor'])}
            <Text style={{ color: c.muted }}>Choosing a price or setting excludes events missing that detail.</Text>
          </Section>
          <Section title="Group capacity">
            {options('size', ['Any size', '2–5', '6–10', '11–20'])}
            <View style={s.row}><Chip label="Open spots only" selected={f.open} onPress={() => update({ open: !f.open })} /></View>
          </Section>
          <Section title="Event source">{options('source', ['All', 'Community', 'Curated'])}</Section>
          <Text style={{ color: c.muted }}>Save your topics, usual days, time periods, distance and budget for next time. Custom prices apply to this search only.</Text>
          <ActionButton secondary label="Save preferences" disabled={f.budget === 'Custom'} loading={saving} onPress={save} />
          {!!message && <Notice>{message}</Notice>}
        </ScrollView>
        <View style={[s.footer, { borderColor: c.border }]}>
          {!!error && <Notice danger>{error}</Notice>}
          <ActionButton label={pending ? 'Checking groups…' : error ? 'Review filters' : 'Show ' + count + (count === 1 ? ' event' : ' events')}
            disabled={pending || !!error || saving || (!count && !!filterCount(f))} onPress={onApply} />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  </Modal>;
}

const s = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingRight: 22 },
  body: { padding: 20, gap: 14, width: '100%', maxWidth: 620, alignSelf: 'center' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  footer: { paddingHorizontal: 20, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth },
});

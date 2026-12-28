import { View } from 'react-native';
import { Chip, Field, Section } from './MeetEmUI';

export type Setting = 'Indoor' | 'Outdoor' | 'Both';
export function parsePrice(value: string) {
  const text = value.trim().replace(',', '.');
  if (!text) return undefined;
  return /^\d{1,5}(\.\d{1,2})?$/.test(text) ? Math.round(Number(text) * 100) : NaN;
}

export function EventOptions({ price, setPrice, setting, setSetting, disabled }: {
  price: string; setPrice: (value: string) => void;
  setting?: Setting; setSetting: (value?: Setting) => void; disabled: boolean;
}) {
  return <Section title="Cost and setting (optional)">
    <Field label="Price per person (CAD)" placeholder="0 for free, blank if unknown"
      icon="pricetag-outline" keyboardType="decimal-pad" value={price} onChangeText={setPrice} editable={!disabled} />
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {(['Indoor', 'Outdoor', 'Both'] as const).map(item =>
        <Chip key={item} label={item} selected={item === setting} disabled={disabled}
          onPress={() => setSetting(item === setting ? undefined : item)} />)}
    </View>
  </Section>;
}

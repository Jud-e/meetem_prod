import { StyleSheet, View } from 'react-native';
import { MeetIcon } from './MeetIcon';
import { useMeetEmColors } from './MeetEmUI';

const enamel = {
  first: '#12634e',
  topics: '#884575',
  morning: '#a34816',
  night: '#443f86',
  weekend: '#225e82',
  social: '#9c3850',
  legend: '#543315',
};

export type MedalName = keyof typeof enamel;

export function PassportMedal({ name, earned }: { name: MedalName; earned: boolean }) {
  const c = useMeetEmColors();
  const face = earned ? enamel[name] : c.soft;
  const rim = earned ? '#ffdc87' : c.border;
  return (
    <View style={s.frame} accessible={false}>
      {earned && [-1, 1].map(side => (
        <View key={side} style={[s.ribbon, {
          left: 18 + side * 9, backgroundColor: face, transform: [{ rotate: side * -22 + 'deg' }],
        }]}>
          <View style={s.stripe} />
        </View>
      ))}
      <View style={[s.rim, { backgroundColor: rim, borderColor: earned ? '#aa722d' : c.border }]}>
        <View style={[s.face, { backgroundColor: face }]}>
          <MeetIcon name={earned ? name : 'locked'} size={earned ? 23 : 18}
            color={earned ? (name === 'legend' ? rim : '#fff7dc') : c.muted} />
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  frame: { width: 52, height: 56, alignItems: 'center' },
  ribbon: { position: 'absolute', bottom: 2, width: 16, height: 25, alignItems: 'center', borderRadius: 1 },
  stripe: { width: 3, flex: 1, backgroundColor: '#ffdc87' },
  rim: { width: 46, height: 46, borderRadius: 23, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  face: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
});

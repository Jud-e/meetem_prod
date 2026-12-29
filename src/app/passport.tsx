import { PassportMedal, type MedalName } from '@/components/PassportMedal';
import { useCallback, useState } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import { Text, View, StyleSheet } from 'react-native';
import { apiFetch, friendlyError } from '@/services/api';
import { ActionButton, FormPage, Notice, Section, useMeetEmColors } from '@/components/MeetEmUI';
import { Pop, Reveal, Skeleton } from '@/components/Motion';

type Stats = Record<'visits' | 'topics' | 'month' | 'mornings' | 'nights' | 'weekends' | 'xp', number>;
const badges: [MedalName, string, keyof Stats, number, string][] = [
  ['first', 'First steps', 'visits', 1, 'check-in'],
  ['topics', 'Something new', 'topics', 3, 'different topics'],
  ['morning', 'Early bird', 'mornings', 3, 'morning events'],
  ['night', 'Night owl', 'nights', 3, 'late events'],
  ['weekend', 'Weekend explorer', 'weekends', 5, 'weekend events'],
  ['social', 'Social butterfly', 'visits', 10, 'check-ins'],
  ['legend', 'Local legend', 'visits', 50, 'check-ins'],
];

export default function Passport() {
  const c = useMeetEmColors();
  const router = useRouter();
  const [stats, setStats] = useState<Stats>();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      setStats(undefined);
      setError('');
      apiFetch<Stats>('/me/passport')
        .then((result) => {
          if (active) setStats(result);
        })
        .catch((e) => {
          if (active) setError(friendlyError(e));
        });
      return () => {
        active = false;
      };
    }, [retry]),
  );
  const xp = stats?.xp ?? 0;
  const level = 1 + Math.floor(xp / 100);
  const unlocked = stats ? badges.filter(([, , key, goal]) => stats[key] >= goal).length : 0;
  return (
    <FormPage headerTitle="Adventure Passport" onBack={() => router.back()}>
      {error ? (
        <>
          <Notice danger>{error}</Notice>
          <ActionButton label="Try again" onPress={() => setRetry((n) => n + 1)} />
        </>
      ) : !stats ? (
        <Skeleton kind="feed" rows={2} />
      ) : (
        <Reveal>
          <View style={[s.panel, { backgroundColor: c.primary }]}>
            <Text style={[s.caption, { color: c.onPrimary }]}>PRIVATE · LEVEL {level}</Text>
            <Text style={[s.total, { color: c.onPrimary }]}>{xp} XP</Text>
            <View style={[s.track, { backgroundColor: c.onPrimary + '40' }]}>
              <View
                style={{ height: 8, width: ((xp % 100) + '%') as `${number}%`, backgroundColor: c.onPrimary }}
              />
            </View>
            <Text style={{ color: c.onPrimary }}>
              {100 - (xp % 100)} XP to level {level + 1}
            </Text>
            <Text style={{ color: c.onPrimary, fontWeight: '700' }}>
              {stats.visits} check-ins · {stats.topics} topics
            </Text>
          </View>
          <Section title="This month">
            <Notice icon="calendar-outline">
              {stats.month >= 3 ? 'Challenge complete!' : Math.min(stats.month, 3) + ' of 3 check-ins'} ·
              Check in at three different event sessions this month.
            </Notice>
          </Section>
          <Section title={'Badges · ' + unlocked + ' of ' + badges.length}>
            {badges.map(([icon, name, key, goal, unit]) => {
              const earned = stats[key] >= goal;
              return (
                <View
                  key={name}
                  style={[s.badge, { backgroundColor: c.surface, borderColor: c.border }]}
                >
                  <Pop active={earned}>
                    <PassportMedal name={icon} earned={earned} />
                  </Pop>
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text style={{ color: c.text, fontWeight: '700', fontSize: 16 }}>{name}</Text>
                    <Text style={{ color: c.muted }}>
                      {goal} {unit} · {earned ? 'Unlocked' : stats[key] + ' / ' + goal}
                    </Text>
                  </View>
                </View>
              );
            })}
          </Section>
          <Text style={{ color: c.muted, lineHeight: 20, marginBottom: 20 }}>
            Only you can see this. Choose “I’ve arrived” in your group to earn 25 XP once the event starts,
            plus 10 XP per new topic. Check-ins are voluntary and use Vancouver time.
          </Text>
          <ActionButton
            label="Discover events"
            icon="arrow-forward"
            onPress={() => router.navigate('/discover')}
          />
        </Reveal>
      )}
    </FormPage>
  );
}
const s = StyleSheet.create({
  panel: { padding: 22, gap: 12, borderRadius: 24, marginBottom: 22 },
  total: { fontWeight: '800', fontSize: 38, letterSpacing: -1 },
  caption: { fontWeight: '700', letterSpacing: 1.4, fontSize: 12 },
  track: { height: 8, overflow: 'hidden', borderRadius: 8 },
  badge: {
    flexDirection: 'row',
    gap: 16,
    alignItems: 'center',
    padding: 12,
    borderRadius: 18,
    borderWidth: 1,
    marginBottom: 8,
  },
});

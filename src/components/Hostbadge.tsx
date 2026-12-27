import { StyleSheet, Text, View } from 'react-native';
import { HostTier } from '@/types/models';

const LOOK: Record<HostTier, { label: string; color: string }> = {
  new: { label: 'New host', color: '#64748B' },
  trusted: { label: 'Trusted host', color: '#16A34A' },
  verified: { label: '✓ Verified host', color: '#1D4ED8' },
};

/** Small pill showing a community event host's standing. Renders nothing for events without a tier. */
export function HostBadge({ tier }: { tier?: HostTier }) {
  if (!tier) return null;
  const { label, color } = LOOK[tier];
  return (
    <View style={[styles.pill, { backgroundColor: color + '26', borderColor: color + '66' }]} accessibilityLabel={label}>
      <Text style={[styles.text, { color }]}>{label}</Text>
    </View>
  );
}

/** One-line advice for attendees of a first-time host's event. */
export const NEW_HOST_NOTE = 'First-time host. Meet in the public place listed and tell a friend where you are going.';

const styles = StyleSheet.create({
  pill: { alignSelf: 'flex-start', borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  text: { fontSize: 12, fontWeight: '700' },
});
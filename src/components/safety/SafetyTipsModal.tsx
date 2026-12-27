import AsyncStorage from '@react-native-async-storage/async-storage';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { PrimaryButton } from '@/components/PrimaryButton';
import { useTheme } from '@/theme/ThemeProvider';

const ACK_KEY = 'meetem.safetyTipsAck.v1';

export const SAFETY_TIPS: { icon: string; title: string; body: string }[] = [
  { icon: '📍', title: 'Meet in public', body: 'Choose busy, well-lit places. Never meet at a private home for a first meetup.' },
  { icon: '👥', title: 'Tell someone', body: 'Let a friend know where you are going and when you expect to be back.' },
  { icon: '🔒', title: 'Keep details private', body: 'Don’t share your home address, workplace, or financial details in chat.' },
  { icon: '🚪', title: 'Trust your instincts', body: 'You can leave any group or meetup at any time. If something feels off, go.' },
  { icon: '🚩', title: 'Report problems', body: 'Press and hold any message to report or block someone. 3 reports remove a member.' },
];

export async function hasAcknowledgedSafetyTips(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(ACK_KEY)) === 'yes';
  } catch {
    return false;
  }
}

async function acknowledge(): Promise<void> {
  try {
    await AsyncStorage.setItem(ACK_KEY, 'yes');
  } catch {
    // Not remembering is fine: they'll just see the tips again.
  }
}

type Props = {
  visible: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  /** Draw over the current screen instead of in a native Modal (use inside screens that are themselves modals). */
  inline?: boolean;
  /** Remember that the tips were seen so the join/create gate stops showing. Pass false when just re-reading them. Default true. */
  remember?: boolean;
};

export function SafetyTipsModal({ visible, onConfirm, onCancel, inline, remember = true }: Props) {
  const theme = useTheme();
  const body = (
      <View style={[styles.root, inline && styles.inline]}>
        <View style={[styles.card, { backgroundColor: theme.surface }]}>
          <ScrollView contentContainerStyle={{ padding: 22 }}>
            <Text style={{ fontSize: 28 }}>🛡️</Text>
            <Text style={[styles.title, { color: theme.text }]}>Meeting people safely</Text>
            <Text style={{ color: theme.textMuted, marginTop: 4, marginBottom: 14 }}>
              A few things to keep in mind before you join a group.
            </Text>
            {SAFETY_TIPS.map((t) => (
              <View key={t.title} style={styles.tip}>
                <Text style={{ fontSize: 22 }}>{t.icon}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: theme.text, fontWeight: '700' }}>{t.title}</Text>
                  <Text style={{ color: theme.textMuted, fontSize: 13, marginTop: 1 }}>{t.body}</Text>
                </View>
              </View>
            ))}
            <View style={{ height: 14 }} />
            <PrimaryButton
              label="I understand"
              onPress={async () => {
                if (remember) await acknowledge();
                onConfirm();
              }}
            />
            <Pressable onPress={onCancel} style={{ alignItems: 'center', padding: 14 }}>
              <Text style={{ color: theme.textMuted }}>Not now</Text>
            </Pressable>
          </ScrollView>
        </View>
      </View>
  );
  if (inline) return visible ? body : null;
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      {body}
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'center', padding: 20, backgroundColor: 'rgba(0,0,0,0.5)' },
  inline: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 50, elevation: 50 },
  card: { maxHeight: '90%', borderRadius: 24 },
  title: { fontSize: 22, fontWeight: '700', marginTop: 6 },
  tip: { flexDirection: 'row', gap: 12, marginBottom: 12 },
});
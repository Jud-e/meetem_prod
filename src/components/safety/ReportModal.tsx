import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { PrimaryButton } from '@/components/PrimaryButton';
import { REMOVAL_THRESHOLD, REPORT_REASONS, ReportReason } from '@/services/safetyService';
import { useTheme } from '@/theme/ThemeProvider';

type Props = {
  visible: boolean;
  name: string;
  /** What is being reported, e.g. the message text. */
  excerpt?: string;
  onCancel: () => void;
  onSubmit: (reason: ReportReason) => Promise<void>;
};

export function ReportModal({ visible, name, excerpt, onCancel, onSubmit }: Props) {
  const theme = useTheme();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (visible) {
      setReason(null);
      setBusy(false);
    }
  }, [visible]);

  async function submit() {
    if (!reason || busy) return;
    setBusy(true);
    try {
      await onSubmit(reason);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onCancel}>
      <View style={styles.root}>
        <Pressable style={styles.backdrop} onPress={onCancel} />
        <View style={[styles.sheet, { backgroundColor: theme.surface }]}>
          <View style={[styles.handle, { backgroundColor: theme.border }]} />
          <ScrollView contentContainerStyle={{ padding: 20 }}>
            <Text style={[styles.title, { color: theme.text }]}>Report {name}</Text>
            {excerpt ? (
              <Text style={{ color: theme.textMuted, marginTop: 6 }} numberOfLines={3}>
                “{excerpt}”
              </Text>
            ) : null}
            <Text style={{ color: theme.textMuted, fontSize: 13, marginTop: 10 }}>
              Reports are private. If {REMOVAL_THRESHOLD} different members report someone, they're removed from the
              group automatically.
            </Text>

            <View style={{ marginTop: 14 }}>
              {REPORT_REASONS.map((r) => {
                const selected = reason === r.key;
                return (
                  <Pressable
                    key={r.key}
                    onPress={() => setReason(r.key)}
                    style={[styles.row, { borderColor: selected ? theme.primary : theme.border }]}
                  >
                    <View style={[styles.radio, { borderColor: selected ? theme.primary : theme.border }]}>
                      {selected ? <View style={[styles.radioDot, { backgroundColor: theme.primary }]} /> : null}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: theme.text, fontWeight: '600' }}>{r.label}</Text>
                      <Text style={{ color: theme.textMuted, fontSize: 12 }}>{r.hint}</Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>

            <View style={{ height: 16 }} />
            {busy ? (
              <ActivityIndicator color={theme.primary} />
            ) : (
              <PrimaryButton label="Submit report" onPress={submit} disabled={!reason} />
            )}
            <Pressable onPress={onCancel} style={{ alignItems: 'center', padding: 14 }}>
              <Text style={{ color: theme.textMuted }}>Cancel</Text>
            </Pressable>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: { maxHeight: '85%', borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  handle: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, marginTop: 10 },
  title: { fontSize: 20, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1.5, borderRadius: 12, padding: 12, marginBottom: 8 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
});

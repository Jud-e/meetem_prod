import { Ionicons } from '@expo/vector-icons';
import { useState, type ComponentProps, type ReactNode } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView,
  StyleSheet, Text, TextInput, View, type TextInputProps, type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '@/theme/ThemeProvider';
import { eventAvatarColors, type Theme } from '@/theme/theme';

export type MeetEmIcon = ComponentProps<typeof Ionicons>['name'];

// Compatibility adapter: existing redesigned routes can keep using
// c.muted, c.danger and c.dangerSoft. They are aliases, not a second palette.
export function useMeetEmColors() {
  const theme = useTheme();
  return {
    ...theme,
    muted: theme.textMuted,
    danger: theme.error,
    dangerSoft: theme.errorBackground,
  };
}

type EventAvatarMetadata = {
  eventName?: string;
  eventCategory?: string;
  category?: string;
};

export function getEventAvatarStyle(
  group: EventAvatarMetadata | null,
  theme: Theme,
): { icon: MeetEmIcon; bg: string; fg: string } {
  const tag = `${group?.eventCategory ?? group?.category ?? ''} ${group?.eventName ?? ''}`.toLowerCase();

  if (/volleyball|beach|sunset/.test(tag))
    return { icon: 'sunny-outline', ...eventAvatarColors.beach };
  if (/tech|code|developer|hackathon/.test(tag))
    return { icon: 'code-slash-outline', ...eventAvatarColors.technology };
  if (/walk|hike|outdoor|nature/.test(tag))
    return { icon: 'walk-outline', ...eventAvatarColors.outdoors };
  if (/trivia|quiz|game/.test(tag))
    return { icon: 'bulb-outline', ...eventAvatarColors.games };
  if (/market|shop|food|restaurant/.test(tag))
    return { icon: 'storefront-outline', ...eventAvatarColors.market };
  if (/music|concert/.test(tag))
    return { icon: 'musical-notes-outline', ...eventAvatarColors.music };
  if (/sport|soccer|football/.test(tag))
    return { icon: 'football-outline', ...eventAvatarColors.sports };

  return { icon: 'chatbubbles-outline', bg: theme.soft, fg: theme.accent };
}

export function BackButton({ onPress, disabled = false }: { onPress: () => void; disabled?: boolean }) {
  const c = useMeetEmColors();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={onPress}
      disabled={disabled} style={({ pressed }) => [s.back, { backgroundColor: pressed ? c.pressed : c.soft }, disabled && { opacity: 0.5 }]}>
      <Ionicons name="chevron-back" size={24} color={c.accent} />
    </Pressable>
  );
}

export function ScreenHeader({ title, onBack, disabled = false }: { title: string; onBack?: () => void; disabled?: boolean }) {
  const c = useMeetEmColors();
  return <View style={s.header}>
    {onBack && <BackButton onPress={onBack} disabled={disabled} />}
    <Text accessibilityRole="header" style={[s.headerTitle, { color: c.text }]}>{title}</Text>
  </View>;
}

export function Heading({ title, subtitle }: { title: string; subtitle?: string }) {
  const c = useMeetEmColors();
  return <View style={s.heading}>
    <Text accessibilityRole="header" style={[s.title, { color: c.text }]}>{title}</Text>
    {!!subtitle && <Text style={[s.subtitle, { color: c.muted }]}>{subtitle}</Text>}
  </View>;
}

export function FormPage({ children, onBack, headerTitle, disabled = false }: {
  children: ReactNode; onBack?: () => void; headerTitle?: string; disabled?: boolean;
}) {
  const c = useMeetEmColors();
  return <SafeAreaView style={[s.screen, { backgroundColor: c.background }]}>
    {headerTitle ? <ScreenHeader title={headerTitle} onBack={onBack} disabled={disabled} /> :
      onBack ? <View style={s.backWrap}><BackButton onPress={onBack} disabled={disabled} /></View> : null}
    <KeyboardAvoidingView style={s.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}
        contentContainerStyle={s.scroll}>
        <View style={s.content}>{children}</View>
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

export function Field({ label, error, icon, secureTextEntry, onFocus, onBlur, style, ...props }:
  TextInputProps & { label: string; error?: string; icon?: MeetEmIcon }) {
  const c = useMeetEmColors();
  const [focused, setFocused] = useState(false);
  const [show, setShow] = useState(false);
  const borderColor = error ? c.danger : focused ? c.accent : c.border;
  return <View style={s.field}>
    <Text style={[s.label, { color: c.text }]}>{label}</Text>
    <View style={[s.fieldBox, { backgroundColor: c.surface, borderColor }]}>
      {!!icon && <Ionicons name={icon} size={20} color={c.muted} />}
      <TextInput {...props} accessibilityLabel={props.accessibilityLabel ?? label}
        secureTextEntry={secureTextEntry && !show}
        placeholderTextColor={c.muted}
        onFocus={event => { setFocused(true); onFocus?.(event); }}
        onBlur={event => { setFocused(false); onBlur?.(event); }}
        style={[s.input, { color: c.text }, style]} />
      {secureTextEntry && <Pressable accessibilityRole="button"
        accessibilityLabel={show ? 'Hide password' : 'Show password'}
        onPress={() => setShow(v => !v)} hitSlop={8} style={s.eye}>
        <Ionicons name={show ? 'eye-off-outline' : 'eye-outline'} size={22} color={c.muted} />
      </Pressable>}
    </View>
    {!!error && <Text accessibilityLiveRegion="polite" style={[s.error, { color: c.danger }]}>{error}</Text>}
  </View>;
}

export function ActionButton({ label, onPress, loading = false, disabled = false, icon, secondary = false }:
  { label: string; onPress: () => void; loading?: boolean; disabled?: boolean; icon?: MeetEmIcon; secondary?: boolean }) {
  const c = useMeetEmColors();
  const unavailable = loading || disabled;
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled: unavailable, busy: loading }}
    disabled={unavailable} onPress={onPress}
    style={({ pressed }) => [s.button, { backgroundColor: secondary ? c.surface : c.primary,
      borderColor: secondary ? c.border : c.primary },
      (pressed || disabled) && { opacity: 0.6 }]}>
    {loading ? <ActivityIndicator color={secondary ? c.accent : c.onPrimary} /> :
      <><Text style={[s.buttonText, { color: secondary ? c.accent : c.onPrimary }]}>{label}</Text>
        {icon && <Ionicons name={icon} size={20} color={secondary ? c.accent : c.onPrimary} />}</>}
  </Pressable>;
}

export function TextLink({ children, onPress }: { children: ReactNode; onPress: () => void }) {
  const c = useMeetEmColors();
  return <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [s.link, pressed && { opacity: 0.6 }]}>
    <Text style={[s.linkText, { color: c.accent }]}>{children}</Text>
  </Pressable>;
}

export function Chip({ label, selected, onPress, disabled = false, icon }: {
  label: string; selected: boolean; onPress: () => void; disabled?: boolean; icon?: MeetEmIcon;
}) {
  const c = useMeetEmColors();
  return <Pressable accessibilityRole="button" accessibilityState={{ selected, disabled }} disabled={disabled}
    onPress={onPress} style={({ pressed }) => [s.chip,
      { backgroundColor: selected ? c.primary : pressed ? c.pressed : c.surface,
        borderColor: selected ? c.primary : c.border }, disabled && { opacity: 0.6 }]}>
    {icon && <Ionicons name={icon} size={16} color={selected ? c.onPrimary : c.accent} />}
    <Text style={[s.chipText, { color: selected ? c.onPrimary : c.text }]}>{label}</Text>
  </Pressable>;
}

export function Notice({ children, icon = 'information-circle-outline', danger = false }: {
  children: ReactNode; icon?: MeetEmIcon; danger?: boolean;
}) {
  const c = useMeetEmColors();
  return <View style={[s.notice, { backgroundColor: danger ? c.dangerSoft : c.soft }]}>
    <Ionicons name={icon} size={21} color={danger ? c.danger : c.accent} />
    <Text style={[s.noticeText, { color: danger ? c.danger : c.text }]}>{children}</Text>
  </View>;
}

export function Section({ title, children, style }: { title: string; children: ReactNode; style?: ViewStyle }) {
  const c = useMeetEmColors();
  return <View style={[s.section, style]}>
    <Text accessibilityRole="header" style={[s.sectionTitle, { color: c.text }]}>{title}</Text>
    {children}
  </View>;
}

export function IconMedallion({ icon, size = 88 }: { icon: MeetEmIcon; size?: number }) {
  const c = useMeetEmColors();
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.soft,
    alignItems: 'center', justifyContent: 'center', alignSelf: 'center' }}>
    <Ionicons name={icon} color={c.accent} size={Math.round(size * 0.49)} />
  </View>;
}

export function EmptyState({ icon, title, description }: { icon: MeetEmIcon; title: string; description: string }) {
  const c = useMeetEmColors();
  return <View style={s.empty}>
    <IconMedallion icon={icon} />
    <Text style={[s.emptyTitle, { color: c.text }]}>{title}</Text>
    <Text style={[s.emptyText, { color: c.muted }]}>{description}</Text>
  </View>;
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, paddingTop: 14, paddingBottom: 12, gap: 14 },
  headerTitle: { flex: 1, fontSize: 30, letterSpacing: -0.9, fontWeight: '800' },
  backWrap: { paddingHorizontal: 20, paddingTop: 14 },
  back: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  scroll: { flexGrow: 1, paddingBottom: 28 },
  content: { width: '100%', maxWidth: 560, flexGrow: 1, alignSelf: 'center', paddingHorizontal: 24, paddingTop: 22 },
  heading: { marginBottom: 28 },
  title: { fontSize: 36, fontWeight: '800', letterSpacing: -1.1, lineHeight: 43 },
  subtitle: { fontSize: 15, lineHeight: 23, marginTop: 9 },
  field: { marginBottom: 18, gap: 7 },
  label: { fontSize: 14, fontWeight: '700' },
  fieldBox: { minHeight: 54, borderWidth: 1.2, borderRadius: 16, gap: 9, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center' },
  input: { flex: 1, minWidth: 0, fontSize: 16, paddingVertical: 14 },
  eye: { padding: 5 },
  error: { fontSize: 13, lineHeight: 18 },
  button: { minHeight: 54, paddingVertical: 14, borderWidth: 1, borderRadius: 27, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 10 },
  buttonText: { fontSize: 16, fontWeight: '700' },
  link: { paddingVertical: 13, justifyContent: 'center', alignItems: 'center' },
  linkText: { fontSize: 14, fontWeight: '700', textAlign: 'center' },
  chip: { flexDirection: 'row', gap: 5, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 13, paddingVertical: 9, minHeight: 42, borderWidth: 1, borderRadius: 22 },
  chipText: { fontSize: 13, fontWeight: '600' },
  notice: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 14, borderRadius: 15 },
  noticeText: { flex: 1, fontSize: 13, lineHeight: 20 },
  section: { marginBottom: 25, gap: 12 },
  sectionTitle: { fontSize: 17, fontWeight: '700' },
  empty: { alignItems: 'center', paddingTop: 46, paddingHorizontal: 20, gap: 12 },
  emptyTitle: { fontSize: 22, fontWeight: '800', textAlign: 'center', marginTop: 7 },
  emptyText: { fontSize: 14, lineHeight: 22, textAlign: 'center', maxWidth: 290 },
});

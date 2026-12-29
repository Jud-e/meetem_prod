import { RecognitionSetting } from '@/components/FamiliarFaces';
import { BottomNav } from '@/components/map/BottomNav';
import { clearPreferences } from '@/services/preferences';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { signOut } from 'firebase/auth';
import { useCallback, useRef, useState, type ComponentProps } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SafetyTipsModal } from '@/components/safety/SafetyTipsModal';
import { friendlyError } from '@/services/api';
import { deleteAccount } from '@/services/authService';
import { auth } from '@/services/firebase';
import { useTheme } from '@/theme/ThemeProvider';
import type { Theme } from '@/theme/theme';

type IconName = ComponentProps<typeof Ionicons>['name'];
type AccountAction = 'logout' | 'delete';

function initialsFor(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => Array.from(part)[0]?.toUpperCase() ?? '')
    .join('');
}

function ProfileAvatar({
  name,
  photoUrl,
  colors,
}: {
  name?: string | null;
  photoUrl?: string | null;
  colors: Theme;
}) {
  const [failedUri, setFailedUri] = useState<string | undefined>();
  const initials = name ? initialsFor(name) : '';

  return (
    <View style={[styles.avatarRing, { borderColor: colors.border }]}>
      <View style={[styles.avatar, { backgroundColor: colors.soft }]}>
        {photoUrl && failedUri !== photoUrl ? (
          <Image
            source={{ uri: photoUrl }}
            style={styles.avatarImage}
            resizeMode="cover"
            onError={() => setFailedUri(photoUrl)}
            accessibilityLabel="Profile photo"
          />
        ) : initials ? (
          <Text style={[styles.initials, { color: colors.accent }]}>
            {initials}
          </Text>
        ) : (
          <Ionicons name="person-outline" size={38} color={colors.accent} />
        )}
      </View>
    </View>
  );
}

function SettingsRow({
  icon,
  label,
  colors,
  onPress,
  danger = false,
  disabled = false,
  loading = false,
}: {
  icon: IconName;
  label: string;
  colors: Theme;
  onPress: () => void;
  danger?: boolean;
  disabled?: boolean;
  loading?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, busy: loading }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.settingsRow,
        pressed && { backgroundColor: colors.pressed },
        disabled && !loading && styles.disabledRow,
      ]}
    >
      <View style={[
        styles.settingIcon,
        { backgroundColor: danger ? colors.errorBackground : colors.soft },
      ]}>
        <Ionicons
          name={icon}
          size={21}
          color={danger ? colors.error : colors.accent}
        />
      </View>
      <Text style={[
        styles.settingLabel,
        { color: danger ? colors.error : colors.text },
      ]}>
        {label}
      </Text>
      {loading ? (
        <ActivityIndicator size="small" color={danger ? colors.error : colors.accent} />
      ) : (
        <Ionicons name="chevron-forward" size={19} color={colors.textMuted} />
      )}
    </Pressable>
  );
}

function Separator({ colors }: { colors: Theme }) {
  return <View style={[styles.separator, { backgroundColor: colors.border }]} />;
}

export default function ProfileScreen() {
  const colors = useTheme();
  const router = useRouter();

  // Refresh Firebase profile details when returning from Edit profile.
  const [, setTick] = useState(0);
  useFocusEffect(useCallback(() => {
    setTick((tick) => tick + 1);
  }, []));

  const user = auth?.currentUser;
  const displayName = user?.displayName || 'MeetEm user';
  const email = user?.email ?? '';

  const [tipsOpen, setTipsOpen] = useState(false);
  const [busy, setBusy] = useState<AccountAction | null>(null);
  const actionRef = useRef<AccountAction | null>(null);

  async function handleLogOut() {
    if (actionRef.current) return;

    actionRef.current = 'logout';
    setBusy('logout');

    try {
      if (auth) await signOut(auth);
      router.replace('/');
    } catch (e) {
      Alert.alert(
        'Could not log out',
        friendlyError(e, 'Please check your connection and try again.'),
      );
    } finally {
      actionRef.current = null;
      setBusy(null);
    }
  }

  async function performDelete() {
    if (actionRef.current) return;

    actionRef.current = 'delete';
    setBusy('delete');

    try {
      await deleteAccount();
      if (user) await clearPreferences(user.uid).catch(() => console.warn('Could not clear local preferences'));
      router.replace('/');
    } catch (e) {
      Alert.alert(
        'Could not delete account',
        friendlyError(e, 'Please check your connection and try again.'),
      );
    } finally {
      actionRef.current = null;
      setBusy(null);
    }
  }

  function confirmDelete() {
    if (actionRef.current) return;

    // Preserve the original disclosure and explicit destructive confirmation.
    Alert.alert(
      'Delete your account?',
      'This permanently deletes your profile, interests, events you created, and anonymises your messages. It cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete forever',
          style: 'destructive',
          onPress: () => { void performDelete(); },
        },
      ],
    );
  }

  const disabled = busy !== null;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={styles.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          disabled={disabled}
          onPress={() => router.back()}
          style={({ pressed }) => [
            styles.backButton,
            { backgroundColor: pressed ? colors.pressed : colors.soft },
          ]}
        >
          <Ionicons name="chevron-back" size={25} color={colors.accent} />
        </Pressable>
        <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
          Profile
        </Text>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        <View style={styles.content}>
          <View style={styles.identity}>
            <ProfileAvatar name={user?.displayName} photoUrl={user?.photoURL} colors={colors} />
            <Text style={[styles.name, { color: colors.text }]} numberOfLines={2}>
              {displayName}
            </Text>
            {!!email && (
              <Text style={[styles.email, { color: colors.textMuted }]}>
                {email}
              </Text>
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Edit profile"
              disabled={disabled}
              onPress={() => router.push('/edit-profile')}
              style={({ pressed }) => [
                styles.editButton,
                { backgroundColor: colors.primary },
                (pressed || disabled) && { opacity: 0.75 },
              ]}
            >
              <Ionicons name="pencil-outline" size={18} color={colors.onPrimary} />
              <Text style={[styles.editText, { color: colors.onPrimary }]}>
                Edit profile
              </Text>
            </Pressable>
          </View>

          <View style={styles.section}>
            <Text accessibilityRole="header" style={[styles.sectionTitle, { color: colors.text }]}>
              Privacy &amp; safety
            </Text>
            <View style={[styles.settingsGroup, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <RecognitionSetting key={user?.uid} />
              <Separator colors={colors} />
              <SettingsRow
                icon="ban-outline"
                label="Blocked users"
                colors={colors}
                disabled={disabled}
                onPress={() => router.push('/blocked-users')}
              />
              <Separator colors={colors} />
              <SettingsRow
                icon="shield-checkmark-outline"
                label="Meeting people safely"
                colors={colors}
                disabled={disabled}
                onPress={() => setTipsOpen(true)}
              />
            </View>
          </View>

          <View style={styles.section}>
            <Text accessibilityRole="header" style={[styles.sectionTitle, { color: colors.text }]}>
              Account
            </Text>
            <View style={[styles.settingsGroup, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <SettingsRow
                icon="ribbon-outline"
                label="Adventure Passport"
                colors={colors}
                disabled={disabled}
                onPress={() => router.push('/passport')}
              />
              <Separator colors={colors} />
              <SettingsRow
                icon="options-outline"
                label="Event preferences"
                colors={colors}
                disabled={disabled}
                onPress={() => router.push({ pathname: '/onboarding', params: { edit: '1' } })}
              />
              <Separator colors={colors} />
              <SettingsRow
                icon="log-out-outline"
                label={busy === 'logout' ? 'Logging out…' : 'Log out'}
                colors={colors}
                disabled={disabled}
                loading={busy === 'logout'}
                onPress={() => { void handleLogOut(); }}
              />
              <Separator colors={colors} />
              <SettingsRow
                icon="trash-outline"
                label={busy === 'delete' ? 'Deleting account…' : 'Delete account'}
                colors={colors}
                danger
                disabled={disabled}
                loading={busy === 'delete'}
                onPress={confirmDelete}
              />
            </View>
          </View>
        </View>
      </ScrollView>
      <View style={{ paddingVertical: 8 }}><BottomNav active="profile" /></View>

      <SafetyTipsModal
        remember={false}
        visible={tipsOpen}
        onConfirm={() => setTipsOpen(false)}
        onCancel={() => setTipsOpen(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 10,
    gap: 14,
  },
  backButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    flex: 1,
    fontSize: 32,
    fontWeight: '800',
    letterSpacing: -0.9,
  },
  scrollContent: { flexGrow: 1, paddingBottom: 32 },
  content: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    paddingHorizontal: 20,
  },
  identity: {
    alignItems: 'center',
    paddingTop: 22,
    paddingBottom: 28,
  },
  avatarRing: {
    width: 106,
    height: 106,
    borderRadius: 53,
    borderWidth: 1,
    padding: 5,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  avatar: {
    width: 94,
    height: 94,
    borderRadius: 47,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImage: { width: '100%', height: '100%' },
  initials: {
    fontSize: 34,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  name: {
    fontSize: 25,
    fontWeight: '800',
    textAlign: 'center',
    letterSpacing: -0.5,
  },
  email: {
    fontSize: 14,
    marginTop: 6,
    textAlign: 'center',
    lineHeight: 20,
  },
  editButton: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 23,
    paddingVertical: 10,
    borderRadius: 24,
    marginTop: 18,
  },
  editText: { fontSize: 14, fontWeight: '700' },
  section: { marginBottom: 24 },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 10,
    paddingLeft: 2,
  },
  settingsGroup: {
    borderWidth: 1,
    borderRadius: 19,
    overflow: 'hidden',
  },
  settingsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 70,
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  settingIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  settingLabel: { flex: 1, fontSize: 15, fontWeight: '600', lineHeight: 21 },
  separator: { marginLeft: 68, height: StyleSheet.hairlineWidth },
  disabledRow: { opacity: 0.55 },
});

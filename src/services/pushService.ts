import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { apiFetch } from './api';

const TOKEN_KEY = 'meetem.pushToken.v1';

// Show notifications that arrive while the app is open, too.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

function projectId(): string | undefined {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
  return extra?.eas?.projectId ?? Constants.easConfig?.projectId;
}

/**
 * Registers this phone for chat notifications.
 * ask=false only refreshes the token if permission was already granted (safe to run at every app start).
 * ask=true shows the system permission prompt when needed (call it at a natural moment, such as after joining a group).
 * Never throws: push is a nice-to-have and must not break the app. Returns true when this phone is registered.
 */
export async function registerForPush(ask: boolean): Promise<boolean> {
  try {
    if (Platform.OS === 'android') {
      // Android 13+ needs the channel to exist before it will show the permission prompt.
      await Notifications.setNotificationChannelAsync('chat', {
        name: 'Chat messages',
        importance: Notifications.AndroidImportance.HIGH,
      });
    }
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted' && ask) status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== 'granted') return false;

    const id = projectId();
    if (!id) {
      console.warn('Push disabled: no EAS project id yet (run `eas init`).');
      return false;
    }
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId: id });
    await apiFetch('/push-token', { method: 'POST', body: { token } });
    await AsyncStorage.setItem(TOKEN_KEY, token);
    return true;
  } catch (e) {
    console.warn('registerForPush failed', e);
    return false;
  }
}

/** Stops notifications to this phone. Call it BEFORE signing out (it needs the login). */
export async function unregisterPush(): Promise<void> {
  try {
    const token = await AsyncStorage.getItem(TOKEN_KEY);
    if (!token) return;
    await apiFetch('/push-token/remove', { method: 'POST', body: { token } });
    await AsyncStorage.removeItem(TOKEN_KEY);
  } catch (e) {
    console.warn('unregisterPush failed', e); // not fatal: the server also drops dead tokens by itself
  }
}
import { onAuthStateChanged } from 'firebase/auth';
import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { auth } from '@/services/firebase';
import { registerForPush } from '@/services/pushService';

/**
 * Call once in the root layout.
 *  - After sign-in, quietly refreshes this phone's push token if the person already allowed notifications.
 *  - Tapping a notification (including one that launched the app) opens that group's chat.
 */
export function usePushNotifications(): void {
  const router = useRouter();
  const response = Notifications.useLastNotificationResponse();

  useEffect(() => {
    if (!auth) return;
    return onAuthStateChanged(auth, (user) => {
      if (user) void registerForPush(false);
    });
  }, []);

  useEffect(() => {
    if (!response || response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
    const groupId = response.notification.request.content.data?.groupId;
    if (typeof groupId === 'string' && groupId.length > 0) {
      router.push({ pathname: '/group/[id]', params: { id: groupId } });
    }
  }, [response, router]);
}
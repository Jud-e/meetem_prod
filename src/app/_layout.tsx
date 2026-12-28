import { EventProvider } from '@/hooks/useEvents';
import { ThemeProvider } from '@/theme/ThemeProvider';
import { useMeetEmColors } from '@/components/MeetEmUI';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';

SplashScreen.preventAutoHideAsync();

function AppStack() {
  const c = useMeetEmColors();

  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.background } }}>
    {/* Preserve the event-details transparent modal and animation. */}
    <Stack.Screen
      name="event/[id]"
      options={{
        presentation: 'transparentModal',
        animation: 'slide_from_bottom',
        contentStyle: { backgroundColor: 'transparent' },
      }}
    />
  </Stack>;
}

export default function RootLayout() {
  useEffect(() => {
    SplashScreen.hideAsync();
  }, []);

  return <ThemeProvider><EventProvider><AppStack /></EventProvider></ThemeProvider>;
}

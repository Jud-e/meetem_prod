import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { Platform, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';

type Props = {
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Tints the glass (e.g. the selected chip). Pass the theme primary color. */
  tint?: string;
};

// Real "Liquid Glass" exists only on iOS 26+. On Android (and older iOS) we draw a frosted look
// ourselves: a translucent fill, a bright hairline edge and a soft highlight along the top.
const hasNativeGlass = Platform.OS === 'ios' && isLiquidGlassAvailable();

export function GlassSurface({ children, style, tint }: Props) {
  const theme = useTheme();
  const dark = theme.scheme === 'dark';

  if (hasNativeGlass) {
    return (
      <GlassView glassEffectStyle="regular" tintColor={tint} isInteractive style={[styles.clip, style]}>
        {children}
      </GlassView>
    );
  }

  const fill = tint ? tint + 'D9' : dark ? 'rgba(16, 32, 42, 0.72)' : 'rgba(255, 255, 255, 0.58)';
  const edge = dark ? 'rgba(255, 255, 255, 0.22)' : 'rgba(255, 255, 255, 0.85)';

  return (
    <View style={[styles.clip, styles.shadow, { backgroundColor: fill, borderColor: edge }, style]}>
      <View
        pointerEvents="none"
        style={[styles.sheen, { backgroundColor: dark ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.95)' }]}
      />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  shadow: {
    borderWidth: 1,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  // A thin bright line just inside the top edge: reads as light catching the glass, with no hard seam.
  sheen: { position: 'absolute', top: 1, left: 12, right: 12, height: 1, borderRadius: 1 },
});
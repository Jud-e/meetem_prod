import { ReactNode, useEffect } from 'react';
import { View, StyleSheet } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '@/theme/ThemeProvider';

export function Pop({ children, active }: { children: ReactNode; active: boolean }) {
  const scale = useSharedValue(1);
  const reduce = useReducedMotion();
  useEffect(() => {
    if (!active || reduce) {
      scale.value = 1;
      return;
    }
    scale.value = 0.75;
    scale.value = withSpring(1, { stiffness: 310, damping: 13, reduceMotion: ReduceMotion.System });
    return () => cancelAnimation(scale);
  }, [active, reduce, scale]);
  const motion = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return <Animated.View style={motion}>{children}</Animated.View>;
}

export function Reveal({ children }: { children: ReactNode }) {
  const reduce = useReducedMotion();
  const y = useSharedValue(reduce ? 0 : 12);
  useEffect(() => {
    y.value = withTiming(0, {
      duration: 240,
      easing: Easing.out(Easing.cubic),
      reduceMotion: ReduceMotion.System,
    });
    return () => cancelAnimation(y);
  }, [y]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }], opacity: 1 - y.value / 24 }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

export function Skeleton({ kind = 'list', rows = 3 }: { kind?: 'list' | 'feed' | 'chat'; rows?: number }) {
  const c = useTheme();
  const reduce = useReducedMotion();
  const alpha = useSharedValue(1);
  useEffect(() => {
    if (reduce) return;
    alpha.value = withRepeat(withTiming(0.45, { duration: 820, easing: Easing.inOut(Easing.sin) }), -1, true);
    return () => cancelAnimation(alpha);
  }, [alpha, reduce]);
  const shimmer = useAnimatedStyle(() => ({ opacity: alpha.value }));
  const fill = { backgroundColor: c.border };
  return (
    <Animated.View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Loading"
      style={[styles.root, shimmer]}
    >
      {Array.from({ length: rows }, (_, i) =>
        kind === 'chat' ? (
          <View
            key={i}
            style={[
              styles.bubble,
              fill,
              { alignSelf: i % 2 ? 'flex-end' : 'flex-start', width: i % 2 ? '55%' : '74%' },
            ]}
          />
        ) : (
          <View
            key={i}
            style={[
              styles.card,
              { backgroundColor: c.surface, flexDirection: kind === 'feed' ? 'column' : 'row' },
            ]}
          >
            <View
              style={[
                fill,
                {
                  borderRadius: 14,
                  width: kind === 'feed' ? '100%' : 64,
                  height: kind === 'feed' ? 120 : 64,
                },
              ]}
            />
            <View style={{ gap: 10, flexGrow: 1, justifyContent: 'center' }}>
              <View style={[fill, styles.line, { width: '40%' }]} />
              <View style={[fill, styles.line, { width: '86%', height: 15 }]} />
              <View style={[fill, styles.line, { width: '64%' }]} />
            </View>
          </View>
        ),
      )}
    </Animated.View>
  );
}
const styles = StyleSheet.create({
  root: { width: '100%', paddingHorizontal: 16, gap: 12, paddingVertical: 8 },
  card: { padding: 14, borderRadius: 20, gap: 14 },
  line: { height: 10, borderRadius: 6 },
  bubble: { height: 48, borderRadius: 19 },
});

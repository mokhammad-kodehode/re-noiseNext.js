import { useEffect } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  FadeOut,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { useEngine } from '@/audio';
import { getSound } from '@/domain/sounds';

import { colors, withAlpha } from '../theme';

/** Where glows sit, as fractions of the screen. One per layer, in layer order. */
const ANCHORS = [
  { x: 0.15, y: 0.08 },
  { x: 0.85, y: 0.22 },
  { x: 0.25, y: 0.55 },
  { x: 0.8, y: 0.72 },
  { x: 0.5, y: 0.38 },
  { x: 0.1, y: 0.9 },
] as const;

/**
 * The mix paints the screen: every playing sound adds a slow, soft glow in its color. Louder
 * sounds glow stronger; when paused the glows dim.
 */
export function AmbientBackground() {
  const layers = useEngine((state) => state.layers);
  const playing = useEngine((state) => state.isPlaying);
  const { width, height } = useWindowDimensions();
  const size = Math.max(width, height) * 0.9;

  return (
    <View pointerEvents="none" style={styles.root}>
      <View style={styles.base} />
      {layers.slice(0, ANCHORS.length).map((layer, index) => {
        const anchor = ANCHORS[index]!;
        return (
          <Glow
            key={layer.soundId}
            color={getSound(layer.soundId).color}
            strength={layer.volume}
            dimmed={!playing}
            size={size}
            left={anchor.x * width - size / 2}
            top={anchor.y * height - size / 2}
            period={11000 + index * 2300}
          />
        );
      })}
    </View>
  );
}

type GlowProps = {
  color: string;
  strength: number;
  dimmed: boolean;
  size: number;
  left: number;
  top: number;
  period: number;
};

function Glow({ color, strength, dimmed, size, left, top, period }: GlowProps) {
  const opacity = useSharedValue(0);
  const drift = useSharedValue(0);

  useEffect(() => {
    opacity.set(withTiming((0.35 + 0.65 * strength) * (dimmed ? 0.35 : 1), { duration: 900 }));
  }, [strength, dimmed, opacity]);

  useEffect(() => {
    drift.set(
      withRepeat(withTiming(1, { duration: period, easing: Easing.inOut(Easing.sin) }), -1, true),
    );
  }, [drift, period]);

  const style = useAnimatedStyle(() => ({
    opacity: opacity.get(),
    transform: [
      { translateX: (drift.get() - 0.5) * 60 },
      { translateY: (0.5 - drift.get()) * 40 },
      { scale: 0.92 + drift.get() * 0.16 },
    ],
  }));

  // Opacity ramps up from 0 on mount; the wrapper owns the exit fade so the two never fight.
  return (
    <Animated.View
      exiting={FadeOut.duration(900)}
      style={[styles.glow, { width: size, height: size, left, top }]}
    >
      <Animated.View
        style={[
          styles.fill,
          {
            backgroundImage: `radial-gradient(circle at center, ${withAlpha(color, 0.42)} 0%, ${withAlpha(color, 0.12)} 38%, ${withAlpha(color, 0)} 70%)`,
          },
          style,
        ]}
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, overflow: 'hidden' },
  base: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colors.bg,
    backgroundImage: 'linear-gradient(180deg, #0D1020 0%, #07080F 55%)',
  },
  glow: { position: 'absolute' },
  fill: { flex: 1, borderRadius: 9999 },
});

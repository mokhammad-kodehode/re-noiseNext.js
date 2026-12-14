import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useEffect } from 'react';
import { StyleSheet, View, type AccessibilityActionEvent } from 'react-native';
import {
  GestureDetector,
  useCompetingGestures,
  usePanGesture,
  useTapGesture,
} from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import type { Sound } from '@/domain/sounds';
import { t } from '@/i18n';

import { colors, radii, space, withAlpha } from '../theme';
import { AppText } from './text';

type Props = {
  sound: Sound;
  label: string;
  active: boolean;
  volume: number;
  width: number;
  onToggle: () => void;
  onVolume: (volume: number) => void;
};

const STEP = 0.1;

/**
 * Tap toggles the sound. A sideways swipe on an active tile sets its volume; the tile fills with
 * the sound's color to show the level. Screen readers get an adjustable control instead.
 */
export function SoundTile({ sound, label, active, volume, width, onToggle, onVolume }: Props) {
  const level = useSharedValue(active ? volume : 0);
  const dragging = useSharedValue(false);
  const dragStart = useSharedValue(0);
  const lastSent = useSharedValue(-1);

  useEffect(() => {
    if (!dragging.get()) level.set(withTiming(active ? volume : 0, { duration: 260 }));
  }, [active, volume, level, dragging]);

  const tap = useTapGesture({ runOnJS: true, onActivate: () => onToggle() });
  const pan = usePanGesture({
    enabled: active,
    activeOffsetX: [-8, 8],
    failOffsetY: [-14, 14],
    onActivate: () => {
      'worklet';
      dragging.set(true);
      dragStart.set(level.get());
    },
    onUpdate: (event) => {
      'worklet';
      // A full sweep is ~1.6 tile widths: precise without needing the whole screen.
      const next = Math.min(1, Math.max(0, dragStart.get() + event.translationX / (width * 1.6)));
      level.set(next);
      const percent = Math.round(next * 100);
      if (percent !== lastSent.get()) {
        lastSent.set(percent);
        scheduleOnRN(onVolume, percent / 100);
      }
    },
    onFinalize: () => {
      'worklet';
      dragging.set(false);
      lastSent.set(-1);
    },
  });
  const gesture = useCompetingGestures(pan, tap);

  const fillStyle = useAnimatedStyle(() => ({ width: `${level.get() * 100}%` }));

  const percent = Math.round(volume * 100);
  const onAccessibilityAction = ({ nativeEvent }: AccessibilityActionEvent) => {
    if (nativeEvent.actionName === 'activate') onToggle();
    else if (!active) onToggle();
    else if (nativeEvent.actionName === 'increment') onVolume(Math.min(1, volume + STEP));
    else if (nativeEvent.actionName === 'decrement') onVolume(Math.max(0, volume - STEP));
  };

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityState={{ selected: active }}
        accessibilityValue={{ text: active ? t.a11y.volume(percent) : t.a11y.off }}
        accessibilityActions={[
          { name: 'activate' },
          { name: 'increment', label: t.a11y.increase },
          { name: 'decrement', label: t.a11y.decrease },
        ]}
        onAccessibilityAction={onAccessibilityAction}
        testID={`sound-${sound.id}`}
        style={[
          styles.tile,
          { width, height: Math.round(width * 1.04) },
          active && {
            backgroundColor: withAlpha(sound.color, 0.08),
            borderColor: withAlpha(sound.color, 0.45),
          },
        ]}
      >
        <Animated.View
          pointerEvents="none"
          style={[styles.fill, { backgroundColor: withAlpha(sound.color, 0.24) }, fillStyle]}
        />
        {active ? (
          <AppText variant="caption" style={[styles.percent, { color: sound.color }]}>
            {percent}
          </AppText>
        ) : null}
        <View
          style={[styles.iconWrap, active && { backgroundColor: withAlpha(sound.color, 0.18) }]}
        >
          <MaterialCommunityIcons
            name={sound.icon}
            size={26}
            color={active ? sound.color : colors.textMuted}
          />
        </View>
        <AppText
          variant="label"
          tone={active ? 'default' : 'muted'}
          numberOfLines={2}
          style={styles.label}
        >
          {label}
        </AppText>
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  tile: {
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space(2),
    gap: space(2.5),
  },
  fill: { position: 'absolute', left: 0, top: 0, bottom: 0 },
  percent: {
    position: 'absolute',
    top: space(2.5),
    right: space(3.5),
    fontVariant: ['tabular-nums'],
  },
  iconWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { textAlign: 'center' },
});

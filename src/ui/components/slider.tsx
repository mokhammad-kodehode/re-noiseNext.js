import { useEffect } from 'react';
import { StyleSheet, View, type AccessibilityActionEvent } from 'react-native';
import {
  GestureDetector,
  useCompetingGestures,
  usePanGesture,
  useTapGesture,
} from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { t } from '@/i18n';

import { colors } from '../theme';

type Props = {
  value: number;
  onChange: (value: number) => void;
  color?: string;
  accessibilityLabel: string;
};

const THUMB = 22;

/** Horizontal 0..1 slider: drag or tap anywhere on the track. */
export function Slider({ value, onChange, color = colors.text, accessibilityLabel }: Props) {
  const width = useSharedValue(0);
  const position = useSharedValue(value);
  const dragging = useSharedValue(false);
  const lastSent = useSharedValue(-1);

  useEffect(() => {
    if (!dragging.get()) position.set(value);
  }, [value, position, dragging]);

  const setFromX = (x: number) => {
    'worklet';
    const w = width.get();
    if (w <= 0) return;
    const next = Math.min(1, Math.max(0, (x - THUMB / 2) / (w - THUMB)));
    position.set(next);
    const percent = Math.round(next * 100);
    if (percent !== lastSent.get()) {
      lastSent.set(percent);
      scheduleOnRN(onChange, percent / 100);
    }
  };

  const pan = usePanGesture({
    activeOffsetX: [-4, 4],
    failOffsetY: [-12, 12],
    onActivate: (event) => {
      'worklet';
      dragging.set(true);
      setFromX(event.x);
    },
    onUpdate: (event) => {
      'worklet';
      setFromX(event.x);
    },
    onFinalize: () => {
      'worklet';
      dragging.set(false);
      lastSent.set(-1);
    },
  });
  const tap = useTapGesture({
    onActivate: (event) => {
      'worklet';
      setFromX(event.x);
      lastSent.set(-1);
    },
  });
  const gesture = useCompetingGestures(pan, tap);

  const fillStyle = useAnimatedStyle(() => ({
    width: THUMB / 2 + position.get() * (width.get() - THUMB),
  }));
  const thumbStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: position.get() * (width.get() - THUMB) }],
  }));

  const percent = Math.round(value * 100);
  const onAccessibilityAction = ({ nativeEvent }: AccessibilityActionEvent) => {
    if (nativeEvent.actionName === 'increment') onChange(Math.min(1, value + 0.1));
    if (nativeEvent.actionName === 'decrement') onChange(Math.max(0, value - 0.1));
  };

  return (
    <GestureDetector gesture={gesture}>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={accessibilityLabel}
        accessibilityValue={{ min: 0, max: 100, now: percent, text: `${percent}%` }}
        accessibilityActions={[
          { name: 'increment', label: t.a11y.increase },
          { name: 'decrement', label: t.a11y.decrease },
        ]}
        onAccessibilityAction={onAccessibilityAction}
        onLayout={(event) => width.set(event.nativeEvent.layout.width)}
        style={styles.hitArea}
      >
        <View style={styles.track}>
          <Animated.View style={[styles.fill, { backgroundColor: color }, fillStyle]} />
        </View>
        <Animated.View style={[styles.thumb, thumbStyle]} />
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  hitArea: { height: 44, justifyContent: 'center' },
  track: {
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.12)',
    overflow: 'hidden',
  },
  fill: { position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: 3 },
  thumb: {
    position: 'absolute',
    left: 0,
    width: THUMB,
    height: THUMB,
    borderRadius: THUMB / 2,
    backgroundColor: colors.text,
    boxShadow: '0 2px 8px rgba(0,0,0,0.4)',
  },
});

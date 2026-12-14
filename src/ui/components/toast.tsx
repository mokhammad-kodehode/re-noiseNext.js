import { useEffect } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, radii, space } from '../theme';
import { AppText } from './text';

type Props = {
  message: string;
  action?: { label: string; onPress: () => void };
  onHide: () => void;
  durationMs?: number;
};

/** Bottom snackbar with an optional action (e.g. Undo). */
export function Toast({ message, action, onHide, durationMs = 4500 }: Props) {
  const insets = useSafeAreaInsets();
  useEffect(() => {
    const id = setTimeout(onHide, durationMs);
    return () => clearTimeout(id);
  }, [onHide, durationMs, message]);

  return (
    <Animated.View
      entering={FadeInDown.duration(220)}
      exiting={FadeOutDown.duration(180)}
      accessibilityLiveRegion="polite"
      style={[styles.toast, { bottom: insets.bottom + space(4) }]}
    >
      <AppText variant="label" style={styles.message}>
        {message}
      </AppText>
      {action ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            action.onPress();
            onHide();
          }}
          hitSlop={8}
        >
          <AppText variant="label" tone="accent">
            {action.label}
          </AppText>
        </Pressable>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  toast: {
    position: 'absolute',
    left: space(4),
    right: space(4),
    alignSelf: 'center',
    maxWidth: 560,
    minHeight: 52,
    borderRadius: radii.md,
    backgroundColor: '#1E2130',
    borderWidth: 1,
    borderColor: colors.borderStrong,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space(4),
    gap: space(3),
    boxShadow: '0 10px 30px rgba(0,0,0,0.5)',
  },
  message: { flex: 1 },
});

import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { describeMix, engine, isEdited, useEngine } from '@/audio';
import { t } from '@/i18n';

import { haptics } from '../haptics';
import { colors, radii, space } from '../theme';
import { Countdown } from './countdown';
import { IconButton } from './icon-button';
import { LayerDots } from './layer-dots';
import { AppText } from './text';

export const DOCK_HEIGHT = 76;

/** Floating mini-player. Visible whenever the mix has sounds. */
export function NowPlayingDock() {
  const insets = useSafeAreaInsets();
  const layers = useEngine((state) => state.layers);
  const origin = useEngine((state) => state.origin);
  const isPlaying = useEngine((state) => state.isPlaying);
  const timer = useEngine((state) => state.timer);

  if (layers.length === 0) return null;

  const edited = isEdited({ layers, origin });
  const title = origin
    ? `${origin.name}${edited ? ` · ${t.dock.edited}` : ''}`
    : t.dock.sounds(layers.length);
  const subtitle = isPlaying ? describeMix({ layers, origin: null }) : t.dock.paused;

  return (
    <Animated.View
      entering={FadeInDown.duration(320)}
      exiting={FadeOutDown.duration(240)}
      pointerEvents="box-none"
      style={[styles.lane, { bottom: insets.bottom + space(3) }]}
    >
      <View style={styles.dock}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${t.dock.openMix}: ${title}`}
          onPress={() => router.push('/now-playing')}
          style={({ pressed }) => [styles.info, pressed && styles.pressed]}
          testID="dock-open"
        >
          <LayerDots layers={layers} />
          <View style={styles.texts}>
            <AppText variant="label" numberOfLines={1}>
              {title}
            </AppText>
            {timer ? (
              <Countdown
                endsAt={timer.endsAt}
                format={t.dock.sleepIn}
                variant="caption"
                tone="accent"
                numberOfLines={1}
                style={styles.subtitle}
              />
            ) : (
              <AppText variant="caption" tone="muted" numberOfLines={1} style={styles.subtitle}>
                {subtitle}
              </AppText>
            )}
          </View>
          <MaterialCommunityIcons name="chevron-up" size={20} color={colors.textFaint} />
        </Pressable>
        <IconButton
          icon="moon-waning-crescent"
          label={t.dock.timer}
          tone={timer ? 'active' : 'surface'}
          onPress={() => router.push('/timer')}
          testID="dock-timer"
        />
        <IconButton
          icon={isPlaying ? 'pause' : 'play'}
          label={isPlaying ? t.dock.pause : t.dock.play}
          tone="primary"
          size={52}
          onPress={() => {
            haptics.light();
            engine.togglePlayback();
          }}
          testID="dock-play"
        />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  lane: { position: 'absolute', left: space(3), right: space(3), alignItems: 'center' },
  dock: {
    width: '100%',
    maxWidth: 680,
    height: DOCK_HEIGHT,
    borderRadius: radii.xl,
    backgroundColor: colors.dock,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: space(2),
    paddingRight: space(3),
    gap: space(2),
    boxShadow: '0 12px 32px rgba(0,0,0,0.45)',
  },
  info: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(3),
    paddingVertical: space(2),
    paddingHorizontal: space(2),
    borderRadius: radii.lg,
  },
  texts: { flex: 1, minWidth: 0 },
  subtitle: { marginTop: 2 },
  pressed: { backgroundColor: colors.surface },
});

import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useEffect } from 'react';
import { StyleSheet, View, type AccessibilityActionEvent } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { listenerPoint } from '@/domain/acoustics';
import type { MixLayer } from '@/domain/mix';
import { SCENES, type SpaceState } from '@/domain/scenes';
import { getSound, type SoundId } from '@/domain/sounds';
import { placementOf, placementToPoint, pointToPlacement, type Placement } from '@/domain/space';
import { t } from '@/i18n';

import { haptics } from '../haptics';
import { describePlacement } from '../space-text';
import { colors, fonts, withAlpha } from '../theme';
import { AppText } from './text';

const TOKEN = 46;
const LISTENER = 36;
/** The engine smooths every change; 20 updates a second is plenty while dragging. */
const SEND_EVERY_MS = 50;
const STEP_DISTANCE = 0.1;
const STEP_DEGREES = 30;

const LISTENER_ZONE = 'rgba(255,255,255,0.045)';
const OTHER_ZONE = 'rgba(0,0,0,0.42)';
const WALL = withAlpha(colors.accent, 0.55);

type Props = {
  size: number;
  layers: readonly MixLayer[];
  space: SpaceState;
  onMove: (soundId: SoundId, placement: Placement) => void;
  onDragChange: (soundId: SoundId | null) => void;
};

/**
 * Top-down map of the sounds, facing up. Distance 1 is the edge of the disc. In scenes with walls
 * the ring is the walls, and the side the listener is not on is shaded: sounds there are heard
 * through the walls. Inside, the listener is in the middle; outside, just beyond the walls.
 */
export function SpaceMap({ size, layers, space, onMove, onDragChange }: Props) {
  const center = size / 2;
  // Room above the disc for the "ahead" label.
  const radius = center - TOKEN / 2 - 10;
  const walls = SCENES[space.scene].walls;
  const wallRadius = walls ? walls.radius * radius : 0;
  const listener = listenerPoint(space);
  // The inside label goes in the middle of the walls, or under the listener when they are there,
  // if the ring is wide enough at that height to hold it.
  const labelBelowListener = LISTENER / 2 + 6;
  const insideLabelTop = !space.inside
    ? -7
    : wallRadius >= Math.hypot(labelBelowListener + 10, 40)
      ? labelBelowListener
      : null;
  const disc = (r: number) => ({
    left: center - r,
    top: center - r,
    width: r * 2,
    height: r * 2,
    borderRadius: r,
  });

  return (
    <View style={{ width: size, height: size }}>
      <View
        style={[
          styles.disc,
          disc(radius),
          { backgroundColor: walls && space.inside ? OTHER_ZONE : LISTENER_ZONE },
        ]}
      />
      {[1 / 3, 2 / 3].map((ring) => (
        <View key={ring} pointerEvents="none" style={[styles.ring, disc(radius * ring)]} />
      ))}
      {walls ? (
        <View
          pointerEvents="none"
          style={[
            styles.walls,
            disc(wallRadius),
            { backgroundColor: space.inside ? withAlpha(colors.accent, 0.07) : OTHER_ZONE },
          ]}
        />
      ) : null}

      <View pointerEvents="none" style={[styles.ahead, { top: center - radius - 20 }]}>
        <AppText variant="caption" tone="faint" style={styles.mapLabel}>
          {`↑ ${t.space.ahead}`}
        </AppText>
      </View>
      {walls ? (
        <>
          {insideLabelTop !== null ? (
            <ZoneLabel top={center + insideLabelTop} text={t.space.insideZone[space.scene]} />
          ) : null}
          <ZoneLabel top={center + radius - 22} text={t.space.outsideZone} />
        </>
      ) : null}

      <Listener center={center} offset={-listener.y * radius} />

      {layers.map((layer) => (
        <Token
          key={layer.soundId}
          layer={layer}
          space={space}
          center={center}
          radius={radius}
          wallRatio={walls?.radius ?? 0}
          onMove={onMove}
          onDragChange={onDragChange}
        />
      ))}
    </View>
  );
}

/** The listener, facing up; glides when they step in or out. */
function Listener({ center, offset }: { center: number; offset: number }) {
  const y = useSharedValue(offset);
  useEffect(() => {
    y.set(withTiming(offset, { duration: 420 }));
  }, [offset, y]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.get() }] }));

  return (
    <Animated.View
      pointerEvents="none"
      accessible
      accessibilityLabel={t.space.you}
      style={[
        styles.listenerGroup,
        { left: center - LISTENER / 2, top: center - LISTENER / 2 },
        style,
      ]}
    >
      <View style={styles.facing}>
        <MaterialCommunityIcons name="menu-up" size={22} color={colors.accent} />
      </View>
      <View style={styles.listener}>
        <MaterialCommunityIcons name="account" size={20} color={colors.text} />
      </View>
    </Animated.View>
  );
}

function ZoneLabel({ top, text }: { top: number; text: string }) {
  return (
    <View pointerEvents="none" style={[styles.zoneLabel, { top }]}>
      <AppText variant="caption" tone="faint" style={styles.mapLabel}>
        {text}
      </AppText>
    </View>
  );
}

type TokenProps = {
  layer: MixLayer;
  space: SpaceState;
  center: number;
  radius: number;
  /** Walls radius in map units, 0 without walls. */
  wallRatio: number;
  onMove: (soundId: SoundId, placement: Placement) => void;
  onDragChange: (soundId: SoundId | null) => void;
};

function Token({ layer, space, center, radius, wallRatio, onMove, onDragChange }: TokenProps) {
  const { soundId } = layer;
  const sound = getSound(soundId);
  const placement = placementOf(layer);
  const label = t.sounds[soundId];
  const listenerInside = space.inside;

  const start = placementToPoint(placement);
  const x = useSharedValue(start.x);
  const y = useSharedValue(start.y);
  const originX = useSharedValue(0);
  const originY = useSharedValue(0);
  const dragging = useSharedValue(false);
  const lastSentAt = useSharedValue(0);
  const wasIndoors = useSharedValue(false);

  // Follow the mix (reset, undo, a loaded preset) unless the user is holding this token.
  useEffect(() => {
    if (dragging.get()) return;
    const point = placementToPoint({ azimuth: placement.azimuth, distance: placement.distance });
    x.set(withTiming(point.x, { duration: 320 }));
    y.set(withTiming(point.y, { duration: 320 }));
  }, [placement.azimuth, placement.distance, x, y, dragging]);

  const send = (nx: number, ny: number) => onMove(soundId, pointToPlacement(nx, ny));
  const begin = () => {
    haptics.selection();
    onDragChange(soundId);
  };
  const finish = (nx: number, ny: number) => {
    send(nx, ny);
    // Released only after the final place is in the mix, so the token does not snap back to an
    // older one on the way.
    dragging.set(false);
    onDragChange(null);
  };
  const crossWalls = () => haptics.light();

  const pan = usePanGesture({
    minDistance: 2,
    onBegin: () => {
      'worklet';
      originX.set(x.get());
      originY.set(y.get());
      wasIndoors.set(Math.hypot(x.get(), y.get()) < wallRatio);
    },
    onActivate: () => {
      'worklet';
      dragging.set(true);
      scheduleOnRN(begin);
    },
    onUpdate: (event) => {
      'worklet';
      let nx = originX.get() + event.translationX / radius;
      let ny = originY.get() - event.translationY / radius;
      const length = Math.hypot(nx, ny);
      if (length > 1) {
        nx /= length;
        ny /= length;
      }
      x.set(nx);
      y.set(ny);
      if (wallRatio > 0) {
        const indoors = Math.min(1, length) < wallRatio;
        if (indoors !== wasIndoors.get()) {
          wasIndoors.set(indoors);
          scheduleOnRN(crossWalls);
        }
      }
      const now = Date.now();
      if (now - lastSentAt.get() >= SEND_EVERY_MS) {
        lastSentAt.set(now);
        scheduleOnRN(send, nx, ny);
      }
    },
    onFinalize: () => {
      'worklet';
      if (!dragging.get()) return;
      lastSentAt.set(0);
      scheduleOnRN(finish, x.get(), y.get());
    },
  });

  const animatedStyle = useAnimatedStyle(() => {
    const length = Math.hypot(x.get(), y.get());
    const throughWalls = wallRatio > 0 && length < wallRatio !== listenerInside;
    return {
      zIndex: dragging.get() ? 10 : 1,
      opacity: withTiming(throughWalls ? 0.6 : 1, { duration: 160 }),
      transform: [
        { translateX: x.get() * radius },
        { translateY: -y.get() * radius },
        { scale: withSpring(dragging.get() ? 1.18 : 1, { damping: 16, stiffness: 260 }) },
      ],
    };
  });

  const moveBy = (distance: number, degrees: number) => {
    haptics.selection();
    onMove(soundId, {
      azimuth: placement.azimuth + degrees,
      distance: Math.min(1, Math.max(0, placement.distance + distance)),
    });
  };
  const onAction = (event: AccessibilityActionEvent) => {
    switch (event.nativeEvent.actionName) {
      case 'increment':
        return moveBy(-STEP_DISTANCE, 0);
      case 'decrement':
        return moveBy(STEP_DISTANCE, 0);
      case 'left':
        return moveBy(0, -STEP_DEGREES);
      case 'right':
        return moveBy(0, STEP_DEGREES);
    }
  };

  const halo = TOKEN + 40 * sound.space.spread;

  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ text: describePlacement(soundId, placement, space) }}
        accessibilityActions={[
          { name: 'increment', label: t.space.closer },
          { name: 'decrement', label: t.space.farther },
          { name: 'left', label: t.space.left },
          { name: 'right', label: t.space.right },
        ]}
        onAccessibilityAction={onAction}
        testID={`token-${soundId}`}
        style={[styles.token, { left: center - TOKEN / 2, top: center - TOKEN / 2 }, animatedStyle]}
      >
        {sound.space.spread >= 0.5 ? (
          <View
            pointerEvents="none"
            style={[
              styles.halo,
              {
                width: halo,
                height: halo,
                borderRadius: halo / 2,
                left: (TOKEN - halo) / 2,
                top: (TOKEN - halo) / 2,
                backgroundColor: withAlpha(sound.color, 0.1),
              },
            ]}
          />
        ) : null}
        <View style={styles.tokenBase}>
          <View
            style={[
              styles.tokenFace,
              {
                backgroundColor: withAlpha(sound.color, 0.24),
                borderColor: withAlpha(sound.color, 0.7),
              },
            ]}
          >
            <MaterialCommunityIcons name={sound.icon} size={22} color={sound.color} />
          </View>
        </View>
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  disc: {
    position: 'absolute',
    borderWidth: 1,
    borderColor: colors.border,
  },
  ring: {
    position: 'absolute',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
  },
  walls: {
    position: 'absolute',
    borderWidth: 3,
    borderColor: WALL,
  },
  ahead: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  zoneLabel: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  mapLabel: {
    fontFamily: fonts.medium,
    fontSize: 11,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  listenerGroup: {
    position: 'absolute',
    width: LISTENER,
    height: LISTENER,
  },
  listener: {
    width: LISTENER,
    height: LISTENER,
    borderRadius: LISTENER / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  facing: {
    position: 'absolute',
    top: -17,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  token: {
    position: 'absolute',
    width: TOKEN,
    height: TOKEN,
  },
  halo: {
    position: 'absolute',
  },
  // Opaque base so the rings do not show through the tinted face.
  tokenBase: {
    width: TOKEN,
    height: TOKEN,
    borderRadius: TOKEN / 2,
    backgroundColor: colors.sheet,
  },
  tokenFace: {
    flex: 1,
    borderRadius: TOKEN / 2,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

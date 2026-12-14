import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { StyleSheet, View } from 'react-native';

import type { MixLayer } from '@/domain/mix';
import { getSound } from '@/domain/sounds';

import { colors } from '../theme';
import { AppText } from './text';

type Props = { layers: readonly MixLayer[]; size?: number; max?: number; ring?: string };

/** Overlapping sound icons: a compact picture of a mix. */
export function LayerDots({ layers, size = 30, max = 3, ring = colors.dock }: Props) {
  const shown = layers.slice(0, max);
  const extra = layers.length - shown.length;
  return (
    <View style={styles.row} accessible={false} importantForAccessibility="no-hide-descendants">
      {shown.map((layer, index) => {
        const sound = getSound(layer.soundId);
        return (
          <View
            key={layer.soundId}
            style={[
              styles.dot,
              {
                width: size,
                height: size,
                borderRadius: size / 2,
                marginLeft: index === 0 ? 0 : -size * 0.32,
                borderColor: ring,
                backgroundColor: mix(sound.color),
              },
            ]}
          >
            <MaterialCommunityIcons name={sound.icon} size={size * 0.5} color={sound.color} />
          </View>
        );
      })}
      {extra > 0 ? (
        <View
          style={[
            styles.dot,
            styles.extra,
            {
              width: size,
              height: size,
              borderRadius: size / 2,
              marginLeft: -size * 0.32,
              borderColor: ring,
            },
          ]}
        >
          <AppText variant="caption" style={styles.extraText}>
            +{extra}
          </AppText>
        </View>
      ) : null}
    </View>
  );
}

/** Opaque tint so overlapping dots don't show through each other. */
function mix(color: string) {
  return blend(color, colors.bg, 0.22);
}

function blend(top: string, bottom: string, alpha: number) {
  const parse = (hex: string) => {
    const v = Number.parseInt(hex.slice(1), 16);
    return [(v >> 16) & 255, (v >> 8) & 255, v & 255] as const;
  };
  const a = parse(top);
  const b = parse(bottom);
  const c = a.map((value, i) => Math.round(value * alpha + b[i]! * (1 - alpha)));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  dot: { alignItems: 'center', justifyContent: 'center', borderWidth: 2 },
  extra: { backgroundColor: '#1A1D2A' },
  extraText: { fontSize: 11, color: colors.textMuted },
});

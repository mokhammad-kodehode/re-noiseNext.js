import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Pressable, StyleSheet, type PressableProps } from 'react-native';

import type { IconName } from '@/domain/sounds';

import { colors } from '../theme';

type Props = Omit<PressableProps, 'children'> & {
  icon: IconName;
  label: string;
  size?: number;
  tone?: 'plain' | 'surface' | 'active' | 'primary';
};

/** Round icon button with a 44pt minimum touch target. */
export function IconButton({ icon, label, size = 44, tone = 'surface', style, ...props }: Props) {
  const iconColor =
    tone === 'primary' ? colors.accentInk : tone === 'active' ? colors.accent : colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={size < 44 ? (44 - size) / 2 : 0}
      style={(state) => [
        styles.base,
        { width: size, height: size, borderRadius: size / 2 },
        styles[tone],
        state.pressed && styles.pressed,
        typeof style === 'function' ? style(state) : style,
      ]}
      {...props}
    >
      <MaterialCommunityIcons name={icon} size={Math.round(size * 0.48)} color={iconColor} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center' },
  plain: {},
  surface: { backgroundColor: colors.surfaceRaised },
  active: { backgroundColor: 'rgba(233,184,114,0.16)' },
  primary: { backgroundColor: colors.accent },
  pressed: { opacity: 0.7, transform: [{ scale: 0.96 }] },
});

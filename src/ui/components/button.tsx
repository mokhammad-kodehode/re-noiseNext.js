import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Pressable, StyleSheet, type PressableProps } from 'react-native';

import type { IconName } from '@/domain/sounds';

import { colors, radii, space } from '../theme';
import { AppText } from './text';

type Props = Omit<PressableProps, 'children'> & {
  label: string;
  icon?: IconName;
  tone?: 'primary' | 'secondary' | 'danger';
};

export function Button({ label, icon, tone = 'secondary', disabled, style, ...props }: Props) {
  const color =
    tone === 'primary' ? colors.accentInk : tone === 'danger' ? colors.danger : colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      style={(state) => [
        styles.base,
        styles[tone],
        disabled && styles.disabled,
        state.pressed && styles.pressed,
        typeof style === 'function' ? style(state) : style,
      ]}
      {...props}
    >
      {icon ? <MaterialCommunityIcons name={icon} size={18} color={color} /> : null}
      <AppText variant="label" style={{ color }}>
        {label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 48,
    paddingHorizontal: space(5),
    borderRadius: radii.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space(2),
  },
  primary: { backgroundColor: colors.accent },
  secondary: { backgroundColor: colors.surfaceRaised },
  danger: { backgroundColor: 'rgba(255,138,122,0.12)' },
  disabled: { opacity: 0.4 },
  pressed: { opacity: 0.75, transform: [{ scale: 0.98 }] },
});

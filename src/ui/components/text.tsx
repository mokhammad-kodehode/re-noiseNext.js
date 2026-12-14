import { StyleSheet, Text, type TextProps } from 'react-native';

import { colors, fonts } from '../theme';

type Variant = 'display' | 'title' | 'heading' | 'body' | 'label' | 'caption' | 'overline';
type Tone = 'default' | 'muted' | 'faint' | 'accent' | 'danger' | 'ink';

export type AppTextProps = TextProps & { variant?: Variant; tone?: Tone };

export function AppText({ variant = 'body', tone = 'default', style, ...props }: AppTextProps) {
  return <Text {...props} style={[styles.base, styles[variant], toneStyles[tone], style]} />;
}

const styles = StyleSheet.create({
  base: { color: colors.text },
  display: { fontFamily: fonts.display, fontSize: 36, lineHeight: 42, letterSpacing: -0.6 },
  title: { fontFamily: fonts.display, fontSize: 26, lineHeight: 32, letterSpacing: -0.3 },
  heading: { fontFamily: fonts.bold, fontSize: 17, lineHeight: 22 },
  body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 21 },
  label: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 17 },
  caption: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 17 },
  overline: {
    fontFamily: fonts.bold,
    fontSize: 11.5,
    lineHeight: 14,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
  },
});

const toneStyles = StyleSheet.create({
  default: {},
  muted: { color: colors.textMuted },
  faint: { color: colors.textFaint },
  accent: { color: colors.accent },
  danger: { color: colors.danger },
  ink: { color: colors.accentInk },
});

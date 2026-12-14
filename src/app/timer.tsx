import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { engine, useEngine } from '@/audio';
import { TIMER_OPTIONS_MINUTES } from '@/domain/timer';
import { t } from '@/i18n';
import { Button } from '@/ui/components/button';
import { Countdown } from '@/ui/components/countdown';
import { SheetHeader } from '@/ui/components/sheet-header';
import { AppText } from '@/ui/components/text';
import { haptics } from '@/ui/haptics';
import { colors, fonts, radii, space } from '@/ui/theme';

export default function TimerSheet() {
  const insets = useSafeAreaInsets();
  const timer = useEngine((state) => state.timer);

  return (
    <View style={[styles.sheet, { paddingBottom: insets.bottom + space(8) }]}>
      <SheetHeader title={t.timer.title} subtitle={t.timer.subtitle} closeLabel={t.library.back} />

      {timer ? (
        <View style={styles.status}>
          <AppText variant="overline" tone="muted">
            {t.timer.remaining}
          </AppText>
          <Countdown endsAt={timer.endsAt} style={styles.remaining} />
          <Button
            label={t.timer.off}
            icon="timer-off-outline"
            tone="danger"
            onPress={() => {
              haptics.selection();
              engine.cancelTimer();
            }}
          />
        </View>
      ) : null}

      <View style={styles.grid}>
        {TIMER_OPTIONS_MINUTES.map((minutes) => {
          const selected = timer?.durationMs === minutes * 60_000;
          return (
            <Pressable
              key={minutes}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => {
                haptics.selection();
                engine.startTimer(minutes * 60_000);
                router.back();
              }}
              style={({ pressed }) => [
                styles.option,
                selected && styles.optionSelected,
                pressed && styles.pressed,
              ]}
            >
              <AppText variant="heading" style={selected ? styles.selectedText : undefined}>
                {t.timer.option(minutes)}
              </AppText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { padding: space(6), gap: space(6), backgroundColor: colors.sheet },
  status: {
    alignItems: 'center',
    gap: space(3),
    padding: space(5),
    borderRadius: radii.lg,
    backgroundColor: 'rgba(233,184,114,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(233,184,114,0.25)',
  },
  remaining: {
    fontFamily: fonts.display,
    fontSize: 52,
    lineHeight: 60,
    color: colors.accent,
    fontVariant: ['tabular-nums'],
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space(3) },
  option: {
    flexBasis: '30%',
    flexGrow: 1,
    height: 64,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionSelected: { backgroundColor: colors.accent, borderColor: colors.accent },
  selectedText: { color: colors.accentInk },
  pressed: { opacity: 0.75 },
});

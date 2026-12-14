import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { engine } from '@/audio';
import { SCENES } from '@/domain/scenes';
import { decodeMix } from '@/domain/share';
import { getSound } from '@/domain/sounds';
import { t } from '@/i18n';
import { useLibrary } from '@/state/library';
import { Button } from '@/ui/components/button';
import { LayerDots } from '@/ui/components/layer-dots';
import { SheetHeader } from '@/ui/components/sheet-header';
import { AppText } from '@/ui/components/text';
import { haptics } from '@/ui/haptics';
import { describeSpace } from '@/ui/space-text';
import { colors, radii, space, withAlpha } from '@/ui/theme';

function goHome() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

/** Opened from a share link: renoise://mix?s=rain:70,fireplace:35:-30:22&sp=house-in&n=… */
export default function SharedMixScreen() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams();
  const decoded = useMemo(() => decodeMix(params), [params]);
  const [saved, setSaved] = useState(false);

  if (!decoded) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top + space(6) }]}>
        <SheetHeader title={t.shared.title} closeLabel={t.shared.home} />
        <AppText variant="body" tone="muted">
          {t.shared.invalid}
        </AppText>
        <Button label={t.shared.home} onPress={goHome} />
      </View>
    );
  }

  const name = decoded.name ?? t.shared.untitled;

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={[
        styles.screen,
        { paddingTop: insets.top + space(6), paddingBottom: insets.bottom + space(8) },
      ]}
    >
      <SheetHeader title={name} subtitle={t.shared.title} closeLabel={t.shared.home} />
      <LayerDots layers={decoded.layers} size={44} max={5} ring={colors.bg} />
      <View style={styles.row}>
        <MaterialCommunityIcons
          name={SCENES[decoded.space.scene].icon}
          size={18}
          color={colors.textMuted}
        />
        <AppText variant="caption" tone="muted">
          {describeSpace(decoded.space)}
        </AppText>
      </View>

      <View style={styles.card}>
        {decoded.layers.map((layer) => {
          const sound = getSound(layer.soundId);
          return (
            <View key={layer.soundId} style={styles.row}>
              <View style={[styles.chip, { backgroundColor: withAlpha(sound.color, 0.18) }]}>
                <MaterialCommunityIcons name={sound.icon} size={18} color={sound.color} />
              </View>
              <AppText variant="label" style={styles.flex}>
                {t.sounds[layer.soundId]}
              </AppText>
              <AppText variant="caption" tone="muted">
                {Math.round(layer.volume * 100)}%
              </AppText>
            </View>
          );
        })}
      </View>
      {decoded.skipped > 0 ? (
        <AppText variant="caption" tone="faint">
          {t.shared.skipped(decoded.skipped)}
        </AppText>
      ) : null}

      <Button
        label={t.shared.play}
        icon="play"
        tone="primary"
        onPress={() => {
          haptics.light();
          engine.loadMix(
            decoded.layers,
            { kind: 'shared', id: null, name },
            { space: decoded.space },
          );
          goHome();
        }}
      />
      <Button
        label={saved ? t.shared.saved : t.shared.save}
        icon={saved ? 'check' : 'content-save-outline'}
        disabled={saved}
        onPress={() => {
          if (useLibrary.getState().save(name, decoded.layers, decoded.space)) {
            haptics.selection();
            setSaved(true);
          }
        }}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: colors.bg },
  screen: { flexGrow: 1, padding: space(6), gap: space(5), backgroundColor: colors.bg },
  card: {
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space(4),
    gap: space(3),
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space(3) },
  chip: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1 },
});

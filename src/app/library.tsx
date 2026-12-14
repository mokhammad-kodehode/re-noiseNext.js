import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { describeMix, engine, type MixOrigin } from '@/audio';
import type { MixLayer, SavedMix } from '@/domain/mix';
import { PRESETS, type Preset } from '@/domain/presets';
import type { SpaceState } from '@/domain/scenes';
import { getSound } from '@/domain/sounds';
import { t } from '@/i18n';
import { useLibrary } from '@/state/library';
import { IconButton } from '@/ui/components/icon-button';
import { LayerDots } from '@/ui/components/layer-dots';
import { AppText } from '@/ui/components/text';
import { Toast } from '@/ui/components/toast';
import { haptics } from '@/ui/haptics';
import { shareMix } from '@/ui/share-mix';
import { colors, radii, space, withAlpha } from '@/ui/theme';

const MAX_WIDTH = 760;
const PADDING = space(5);
const GAP = space(3);

function play(
  layers: readonly MixLayer[],
  space: SpaceState,
  origin: Omit<MixOrigin, 'layers' | 'space'>,
) {
  haptics.light();
  engine.loadMix(layers, origin, { space });
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

export default function LibraryScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const mixes = useLibrary((state) => state.mixes);
  const [removed, setRemoved] = useState<{ mix: SavedMix; index: number } | null>(null);

  const containerWidth = Math.min(width, MAX_WIDTH);
  const cardWidth = Math.floor((containerWidth - PADDING * 2 - GAP) / 2);

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={{
          paddingTop: insets.top + space(2),
          paddingBottom: insets.bottom + space(24),
        }}
      >
        <View style={[styles.container, { width: containerWidth }]}>
          <IconButton
            icon="chevron-left"
            label={t.library.back}
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          />
          <AppText variant="display" accessibilityRole="header">
            {t.library.title}
          </AppText>

          <AppText variant="overline" tone="muted" style={styles.section}>
            {t.library.yours}
          </AppText>
          {mixes.length === 0 ? (
            <View style={styles.empty}>
              <AppText variant="body" tone="muted">
                {t.library.empty}
              </AppText>
            </View>
          ) : (
            <View style={styles.list}>
              {mixes.map((mix) => (
                <SavedMixRow
                  key={mix.id}
                  mix={mix}
                  onPlay={() =>
                    play(mix.layers, mix.space, { kind: 'saved', id: mix.id, name: mix.name })
                  }
                  onShare={() => shareMix(mix.layers, mix.space, mix.name)}
                  onDelete={() => {
                    haptics.light();
                    setRemoved(useLibrary.getState().remove(mix.id));
                  }}
                />
              ))}
            </View>
          )}

          <AppText variant="overline" tone="muted" style={styles.section}>
            {t.library.curated}
          </AppText>
          <View style={[styles.grid, { gap: GAP }]}>
            {PRESETS.map((preset) => (
              <PresetCard
                key={preset.id}
                preset={preset}
                width={cardWidth}
                onPress={() =>
                  play(preset.layers, preset.space, {
                    kind: 'preset',
                    id: preset.id,
                    name: t.presets[preset.id].name,
                  })
                }
              />
            ))}
          </View>
        </View>
      </ScrollView>
      {removed ? (
        <Toast
          message={t.library.deleted}
          action={{
            label: t.library.undo,
            onPress: () => useLibrary.getState().restore(removed.mix, removed.index),
          }}
          onHide={() => setRemoved(null)}
        />
      ) : null}
    </View>
  );
}

type RowProps = { mix: SavedMix; onPlay: () => void; onShare: () => void; onDelete: () => void };

function SavedMixRow({ mix, onPlay, onShare, onDelete }: RowProps) {
  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={mix.name}
        accessibilityHint={describeMix({ layers: mix.layers, origin: null })}
        onPress={onPlay}
        style={({ pressed }) => [styles.rowMain, pressed && styles.pressed]}
      >
        <LayerDots layers={mix.layers} size={34} ring={colors.bg} />
        <View style={styles.rowText}>
          <AppText variant="heading" numberOfLines={1}>
            {mix.name}
          </AppText>
          <AppText variant="caption" tone="muted" numberOfLines={1}>
            {describeMix({ layers: mix.layers, origin: null })}
          </AppText>
        </View>
      </Pressable>
      <IconButton
        icon="share-variant"
        label={t.library.share}
        tone="plain"
        size={40}
        onPress={onShare}
      />
      <IconButton
        icon="delete-outline"
        label={t.library.delete}
        tone="plain"
        size={40}
        onPress={onDelete}
      />
    </View>
  );
}

type PresetProps = { preset: Preset; width: number; onPress: () => void };

function PresetCard({ preset, width, onPress }: PresetProps) {
  const [first, second] = preset.layers.map((layer) => getSound(layer.soundId).color);
  const copy = t.presets[preset.id];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={copy.name}
      accessibilityHint={copy.description}
      onPress={onPress}
      style={({ pressed }) => [
        styles.preset,
        {
          width,
          backgroundImage: `linear-gradient(150deg, ${withAlpha(first ?? colors.accent, 0.34)} 0%, ${withAlpha(second ?? first ?? colors.accent, 0.12)} 55%, rgba(255,255,255,0.03) 100%)`,
        },
        pressed && styles.pressed,
      ]}
    >
      <LayerDots layers={preset.layers} size={28} ring="#151726" />
      <View style={styles.presetText}>
        <AppText variant="title" style={styles.presetName}>
          {copy.name}
        </AppText>
        <AppText variant="caption" tone="muted">
          {copy.description}
        </AppText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  container: { alignSelf: 'center', paddingHorizontal: PADDING, gap: space(3) },
  section: { marginTop: space(5) },
  empty: {
    padding: space(5),
    borderRadius: radii.lg,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.borderStrong,
  },
  list: { gap: space(2) },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    paddingRight: space(2),
  },
  rowMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(3),
    padding: space(4),
    borderRadius: radii.lg,
  },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  preset: {
    minHeight: 168,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space(4),
    justifyContent: 'space-between',
    gap: space(4),
  },
  presetText: { gap: space(1) },
  presetName: { fontSize: 21, lineHeight: 26 },
  pressed: { opacity: 0.75 },
});

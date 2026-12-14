import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { engine, useEngine } from '@/audio';
import { SCENE_IDS, SCENES } from '@/domain/scenes';
import type { SoundId } from '@/domain/sounds';
import { defaultPlacement, placementOf, samePlacement } from '@/domain/space';
import { t } from '@/i18n';
import { Button } from '@/ui/components/button';
import { SheetHeader } from '@/ui/components/sheet-header';
import { SpaceMap } from '@/ui/components/space-map';
import { AppText } from '@/ui/components/text';
import { haptics } from '@/ui/haptics';
import { describePlacement } from '@/ui/space-text';
import { colors, radii, space, withAlpha } from '@/ui/theme';

const MAX_WIDTH = 560;
const MAX_MAP = 480;
/** Two lines of caption under the map. */
const CAPTION_HEIGHT = 48;

function close() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

/** Where the sounds are and what the listener is in: a house, a tent, a cave or the open air. */
export default function SpaceScreen() {
  const insets = useSafeAreaInsets();
  const layers = useEngine((state) => state.layers);
  const mixSpace = useEngine((state) => state.space);
  const [dragged, setDragged] = useState<SoundId | null>(null);
  const [lastMoved, setLastMoved] = useState<SoundId | null>(null);
  const [mapBox, setMapBox] = useState({ width: 0, height: 0 });

  const scene = SCENES[mixSpace.scene];
  const mapSize = Math.floor(Math.min(mapBox.width, mapBox.height - CAPTION_HEIGHT, MAX_MAP));
  const moved = layers.some(
    (layer) => !samePlacement(placementOf(layer), defaultPlacement(layer.soundId)),
  );
  const focus = layers.find((layer) => layer.soundId === (dragged ?? lastMoved));
  const caption = focus
    ? t.space.place(
        t.sounds[focus.soundId],
        describePlacement(focus.soundId, placementOf(focus), mixSpace),
      )
    : t.space.hint;

  return (
    <View
      style={[
        styles.screen,
        { paddingTop: insets.top + space(4), paddingBottom: insets.bottom + space(4) },
      ]}
    >
      <View style={styles.column}>
        <SheetHeader
          title={t.space.title}
          subtitle={t.space.subtitle}
          closeLabel={t.library.back}
        />

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.chipsScroll}
          contentContainerStyle={styles.chips}
          accessibilityRole="radiogroup"
        >
          {SCENE_IDS.map((id) => {
            const selected = id === mixSpace.scene;
            return (
              <Pressable
                key={id}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                onPress={() => {
                  if (selected) return;
                  haptics.selection();
                  engine.setSpace({ scene: id });
                }}
                style={({ pressed }) => [
                  styles.chip,
                  selected && styles.chipSelected,
                  pressed && styles.pressed,
                ]}
                testID={`scene-${id}`}
              >
                <MaterialCommunityIcons
                  name={SCENES[id].icon}
                  size={18}
                  color={selected ? colors.accent : colors.textMuted}
                />
                <AppText variant="label" tone={selected ? 'accent' : 'muted'}>
                  {t.space.scenes[id]}
                </AppText>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={styles.sceneRow}>
          <AppText variant="caption" tone="muted" style={styles.flex}>
            {t.space.sceneHints[mixSpace.scene]}
          </AppText>
          {scene.walls ? (
            <View style={styles.segment} accessibilityRole="radiogroup">
              {([true, false] as const).map((inside) => {
                const selected = mixSpace.inside === inside;
                const label = inside ? t.space.inside : t.space.outside;
                return (
                  <Pressable
                    key={label}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    accessibilityLabel={t.space.youAre(label)}
                    onPress={() => {
                      if (selected) return;
                      haptics.selection();
                      engine.setSpace({ inside });
                    }}
                    style={[styles.segmentItem, selected && styles.segmentSelected]}
                    testID={inside ? 'side-inside' : 'side-outside'}
                  >
                    <AppText variant="label" tone={selected ? 'default' : 'muted'}>
                      {label}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
          ) : null}
        </View>

        {layers.length === 0 ? (
          <View style={styles.empty}>
            <AppText variant="body" tone="muted" style={styles.center}>
              {t.space.empty}
            </AppText>
            <Button label={t.space.toSounds} icon="music-note-plus" onPress={close} />
          </View>
        ) : (
          <View
            style={styles.mapArea}
            onLayout={(event) => {
              const { width, height } = event.nativeEvent.layout;
              setMapBox({ width, height });
            }}
          >
            {mapSize > 120 ? (
              <SpaceMap
                size={mapSize}
                layers={layers}
                space={mixSpace}
                onMove={(soundId, placement) => {
                  engine.setLayerPlacement(soundId, placement);
                  setLastMoved(soundId);
                }}
                onDragChange={setDragged}
              />
            ) : null}
            <AppText
              variant="label"
              tone={focus ? 'default' : 'faint'}
              style={[styles.center, styles.caption]}
              numberOfLines={2}
              accessibilityLiveRegion="polite"
            >
              {caption}
            </AppText>
          </View>
        )}

        {engine.spatial ? null : (
          <View style={styles.notice}>
            <MaterialCommunityIcons name="information-outline" size={18} color={colors.accent} />
            <AppText variant="caption" tone="muted" style={styles.flex}>
              {t.space.flat}
            </AppText>
          </View>
        )}

        <View style={styles.footer}>
          <View style={styles.headphones}>
            <MaterialCommunityIcons name="headphones" size={18} color={colors.textMuted} />
            <AppText variant="caption" tone="muted">
              {t.space.headphones}
            </AppText>
          </View>
          <Button
            label={t.space.reset}
            icon="backup-restore"
            disabled={!moved}
            onPress={() => {
              haptics.light();
              engine.resetPlacements();
              setLastMoved(null);
            }}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg, paddingHorizontal: space(5) },
  column: { flex: 1, width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', gap: space(4) },
  chipsScroll: { flexGrow: 0, marginHorizontal: -space(5) },
  chips: { gap: space(2), paddingHorizontal: space(5) },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(2),
    height: 40,
    paddingHorizontal: space(4),
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipSelected: {
    backgroundColor: withAlpha(colors.accent, 0.14),
    borderColor: withAlpha(colors.accent, 0.6),
  },
  pressed: { opacity: 0.7 },
  sceneRow: { flexDirection: 'row', alignItems: 'center', gap: space(3), minHeight: 40 },
  segment: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  segmentItem: {
    height: 34,
    paddingHorizontal: space(4),
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentSelected: { backgroundColor: colors.surfaceRaised },
  mapArea: { flex: 1, minHeight: 260, alignItems: 'center', justifyContent: 'center' },
  caption: { minHeight: CAPTION_HEIGHT - space(2), marginTop: space(2), alignSelf: 'stretch' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space(5) },
  center: { textAlign: 'center' },
  flex: { flex: 1 },
  notice: {
    flexDirection: 'row',
    gap: space(3),
    alignItems: 'center',
    padding: space(3),
    borderRadius: radii.md,
    backgroundColor: withAlpha(colors.accent, 0.08),
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space(3),
  },
  headphones: { flexDirection: 'row', alignItems: 'center', gap: space(2), flexShrink: 1 },
});

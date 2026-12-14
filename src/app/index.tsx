import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { engine, useEngine } from '@/audio';
import { MAX_LAYERS } from '@/domain/mix';
import { getSound, soundsInCategory, type SoundId } from '@/domain/sounds';
import { greetingFor, t } from '@/i18n';
import { AmbientBackground } from '@/ui/components/ambient-background';
import { CategoryBar, type CategoryFilter } from '@/ui/components/category-bar';
import { IconButton } from '@/ui/components/icon-button';
import { DOCK_HEIGHT, NowPlayingDock } from '@/ui/components/now-playing-dock';
import { SoundTile } from '@/ui/components/sound-tile';
import { AppText } from '@/ui/components/text';
import { haptics } from '@/ui/haptics';
import { space } from '@/ui/theme';

const MAX_WIDTH = 760;
const PADDING = space(5);
const GAP = space(2.5);

export default function MixerScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [showLimit, setShowLimit] = useState(false);
  const layers = useEngine((state) => state.layers);

  const volumes = useMemo(
    () => new Map<SoundId, number>(layers.map((layer) => [layer.soundId, layer.volume])),
    [layers],
  );
  const activeCategories = useMemo(
    () => new Set(layers.map((layer) => getSound(layer.soundId).category)),
    [layers],
  );

  const containerWidth = Math.min(width, MAX_WIDTH);
  const contentWidth = containerWidth - PADDING * 2;
  const columns = contentWidth >= 640 ? 5 : contentWidth >= 460 ? 4 : 3;
  const tileWidth = Math.floor((contentWidth - GAP * (columns - 1)) / columns);

  const toggle = (soundId: SoundId) => {
    const result = engine.toggleSound(soundId);
    if (result === 'limit') {
      haptics.warning();
      setShowLimit(true);
    } else {
      haptics.selection();
      setShowLimit(false);
    }
  };

  return (
    <View style={styles.screen}>
      <AmbientBackground />
      <ScrollView
        contentContainerStyle={{
          paddingTop: insets.top + space(4),
          paddingBottom: insets.bottom + DOCK_HEIGHT + space(10),
        }}
      >
        <View style={[styles.container, { width: containerWidth }]}>
          <View style={styles.header}>
            <View style={styles.headerText}>
              <AppText variant="overline" tone="accent">
                re:noise
              </AppText>
              <AppText variant="display" accessibilityRole="header" style={styles.greeting}>
                {greetingFor(new Date())}
              </AppText>
              <AppText variant="body" tone="muted">
                {t.mixer.subtitle}
              </AppText>
            </View>
            <View style={styles.headerActions}>
              <IconButton
                icon="surround-sound"
                label={t.space.open}
                onPress={() => router.push('/space')}
                testID="open-space"
              />
              <IconButton
                icon="playlist-music"
                label={t.mixer.openLibrary}
                onPress={() => router.push('/library')}
                testID="open-library"
              />
            </View>
          </View>

          <CategoryBar
            value={category}
            onChange={setCategory}
            activeCategories={activeCategories}
          />

          <View style={[styles.grid, { gap: GAP }]}>
            {soundsInCategory(category).map((sound) => (
              <SoundTile
                key={sound.id}
                sound={sound}
                label={t.sounds[sound.id]}
                active={volumes.has(sound.id)}
                volume={volumes.get(sound.id) ?? 0}
                width={tileWidth}
                onToggle={() => toggle(sound.id)}
                onVolume={(volume) => engine.setLayerVolume(sound.id, volume)}
              />
            ))}
          </View>

          <AppText
            variant="caption"
            tone={showLimit ? 'accent' : 'faint'}
            style={styles.hint}
            accessibilityLiveRegion="polite"
          >
            {showLimit ? t.mixer.limit(MAX_LAYERS) : t.mixer.hint}
          </AppText>
        </View>
      </ScrollView>
      <NowPlayingDock />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  container: { alignSelf: 'center', gap: space(6) },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: PADDING,
    gap: space(3),
  },
  headerText: { flex: 1, gap: space(1.5) },
  headerActions: { flexDirection: 'row', gap: space(2) },
  greeting: { marginTop: space(1) },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: PADDING },
  hint: { textAlign: 'center', paddingHorizontal: PADDING },
});

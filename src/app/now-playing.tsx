import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Keyboard, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { engine, isEdited, useEngine } from '@/audio';
import { MIX_NAME_MAX_LENGTH, normalizeMixName } from '@/domain/mix';
import { getSound } from '@/domain/sounds';
import { t } from '@/i18n';
import { useLibrary } from '@/state/library';
import { Button } from '@/ui/components/button';
import { IconButton } from '@/ui/components/icon-button';
import { SheetHeader } from '@/ui/components/sheet-header';
import { Slider } from '@/ui/components/slider';
import { AppText } from '@/ui/components/text';
import { haptics } from '@/ui/haptics';
import { shareMix } from '@/ui/share-mix';
import { describeSpace } from '@/ui/space-text';
import { colors, fonts, radii, space, withAlpha } from '@/ui/theme';

export default function NowPlayingSheet() {
  const insets = useSafeAreaInsets();
  const layers = useEngine((state) => state.layers);
  const origin = useEngine((state) => state.origin);
  const masterVolume = useEngine((state) => state.masterVolume);
  const mixSpace = useEngine((state) => state.space);
  const [name, setName] = useState(origin?.kind === 'saved' ? '' : (origin?.name ?? ''));
  const [savedName, setSavedName] = useState<string | null>(null);

  const edited = useEngine(isEdited);
  const canSave = normalizeMixName(name) !== '' && layers.length > 0;

  const save = () => {
    const mix = useLibrary.getState().save(name, layers, mixSpace);
    if (!mix) return;
    engine.setOrigin({ kind: 'saved', id: mix.id, name: mix.name });
    setSavedName(mix.name);
    setName('');
    haptics.light();
    Keyboard.dismiss();
  };

  if (layers.length === 0) {
    return (
      <View style={[styles.sheet, { paddingBottom: insets.bottom + space(6) }]}>
        <SheetHeader title={t.nowPlaying.title} closeLabel={t.library.back} />
        <AppText variant="body" tone="muted">
          {t.nowPlaying.empty}
        </AppText>
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={[styles.sheet, { paddingBottom: insets.bottom + space(8) }]}
      keyboardShouldPersistTaps="handled"
    >
      <SheetHeader
        title={origin?.name ?? t.nowPlaying.title}
        subtitle={`${t.dock.sounds(layers.length)}${edited ? ` · ${t.dock.edited}` : ''}`}
        closeLabel={t.library.back}
      />

      <View style={styles.card}>
        <AppText variant="overline" tone="muted">
          {t.nowPlaying.master}
        </AppText>
        <View style={styles.masterRow}>
          <MaterialCommunityIcons name="volume-low" size={20} color={colors.textMuted} />
          <View style={styles.flex}>
            <Slider
              value={masterVolume}
              onChange={(value) => engine.setMasterVolume(value)}
              color={colors.accent}
              accessibilityLabel={t.nowPlaying.master}
            />
          </View>
          <MaterialCommunityIcons name="volume-high" size={20} color={colors.textMuted} />
        </View>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${t.nowPlaying.space}: ${describeSpace(mixSpace)}`}
        accessibilityHint={t.space.open}
        onPress={() => router.push('/space')}
        style={({ pressed }) => [styles.card, styles.spaceRow, pressed && styles.pressed]}
        testID="open-space-card"
      >
        <View style={[styles.chip, { backgroundColor: withAlpha(colors.accent, 0.14) }]}>
          <MaterialCommunityIcons name="surround-sound" size={20} color={colors.accent} />
        </View>
        <View style={styles.flex}>
          <AppText variant="label">{t.nowPlaying.space}</AppText>
          <AppText variant="caption" tone="muted" numberOfLines={1}>
            {describeSpace(mixSpace)}
          </AppText>
        </View>
        <MaterialCommunityIcons name="chevron-right" size={22} color={colors.textMuted} />
      </Pressable>

      <View style={styles.card}>
        {layers.map((layer) => {
          const sound = getSound(layer.soundId);
          const label = t.sounds[layer.soundId];
          return (
            <View key={layer.soundId} style={styles.layerRow}>
              <View style={[styles.chip, { backgroundColor: withAlpha(sound.color, 0.18) }]}>
                <MaterialCommunityIcons name={sound.icon} size={20} color={sound.color} />
              </View>
              <View style={styles.flex}>
                <AppText variant="label" numberOfLines={1}>
                  {label}
                </AppText>
                <Slider
                  value={layer.volume}
                  onChange={(value) => engine.setLayerVolume(layer.soundId, value)}
                  color={sound.color}
                  accessibilityLabel={t.nowPlaying.volumeOf(label)}
                />
              </View>
              <IconButton
                icon="close"
                label={t.nowPlaying.remove(label)}
                tone="plain"
                size={36}
                onPress={() => {
                  haptics.selection();
                  engine.removeSound(layer.soundId);
                }}
              />
            </View>
          );
        })}
      </View>

      <View style={styles.saveRow}>
        <TextInput
          value={name}
          onChangeText={(text) => {
            setName(text);
            setSavedName(null);
          }}
          placeholder={t.nowPlaying.namePlaceholder}
          placeholderTextColor={colors.textFaint}
          maxLength={MIX_NAME_MAX_LENGTH}
          returnKeyType="done"
          onSubmitEditing={() => canSave && save()}
          accessibilityLabel={t.nowPlaying.namePlaceholder}
          style={styles.input}
        />
        <Button label={t.nowPlaying.save} tone="primary" disabled={!canSave} onPress={save} />
      </View>
      {savedName ? (
        <AppText variant="caption" tone="accent" accessibilityLiveRegion="polite">
          {t.nowPlaying.saved}
        </AppText>
      ) : null}

      <View style={styles.actions}>
        <Button
          label={t.nowPlaying.share}
          icon="share-variant"
          onPress={() => shareMix(layers, mixSpace, origin?.name ?? null)}
          style={styles.flex}
        />
        <Button
          label={t.nowPlaying.clear}
          icon="close-circle-outline"
          tone="danger"
          onPress={() => {
            haptics.light();
            engine.clear();
            router.back();
          }}
          style={styles.flex}
        />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: colors.sheet },
  sheet: { padding: space(6), gap: space(5), backgroundColor: colors.sheet },
  card: {
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space(4),
    gap: space(2),
  },
  masterRow: { flexDirection: 'row', alignItems: 'center', gap: space(3) },
  spaceRow: { flexDirection: 'row', alignItems: 'center', gap: space(3) },
  pressed: { opacity: 0.7 },
  layerRow: { flexDirection: 'row', alignItems: 'center', gap: space(3) },
  chip: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1 },
  saveRow: { flexDirection: 'row', gap: space(2), alignItems: 'center' },
  input: {
    flex: 1,
    height: 48,
    borderRadius: radii.pill,
    paddingHorizontal: space(5),
    backgroundColor: colors.surfaceRaised,
    color: colors.text,
    fontFamily: fonts.regular,
    fontSize: 15,
  },
  actions: { flexDirection: 'row', gap: space(3) },
});

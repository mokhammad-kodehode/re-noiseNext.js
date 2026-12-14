import { Pressable, ScrollView, StyleSheet } from 'react-native';

import { CATEGORY_IDS, type CategoryId } from '@/domain/sounds';
import { t } from '@/i18n';

import { colors, radii, space } from '../theme';
import { AppText } from './text';

export type CategoryFilter = CategoryId | 'all';

type Props = {
  value: CategoryFilter;
  onChange: (value: CategoryFilter) => void;
  /** Categories with something playing get a small dot. */
  activeCategories: ReadonlySet<CategoryId>;
};

export function CategoryBar({ value, onChange, activeCategories }: Props) {
  const items: CategoryFilter[] = ['all', ...CATEGORY_IDS];
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
      accessibilityRole="tablist"
    >
      {items.map((item) => {
        const selected = item === value;
        const label = item === 'all' ? t.mixer.all : t.categories[item];
        const hasActive = item !== 'all' && activeCategories.has(item);
        return (
          <Pressable
            key={item}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => onChange(item)}
            style={({ pressed }) => [
              styles.pill,
              selected && styles.pillSelected,
              pressed && !selected && styles.pillPressed,
            ]}
          >
            <AppText variant="label" style={{ color: selected ? colors.accentInk : colors.text }}>
              {label}
            </AppText>
            {hasActive ? (
              <AppText
                variant="caption"
                style={[styles.dot, { color: selected ? colors.accentInk : colors.accent }]}
              >
                ●
              </AppText>
            ) : null}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: space(5), gap: space(2) },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space(1.5),
    height: 38,
    paddingHorizontal: space(4),
    borderRadius: radii.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pillSelected: { backgroundColor: colors.text, borderColor: colors.text },
  pillPressed: { backgroundColor: colors.surfaceRaised },
  dot: { fontSize: 7, lineHeight: 10 },
});

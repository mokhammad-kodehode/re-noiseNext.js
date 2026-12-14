import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { space } from '../theme';
import { IconButton } from './icon-button';
import { AppText } from './text';

type Props = { title: string; subtitle?: string; closeLabel: string };

export function SheetHeader({ title, subtitle, closeLabel }: Props) {
  return (
    <View style={styles.row}>
      <View style={styles.texts}>
        <AppText variant="title" accessibilityRole="header" numberOfLines={2}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="body" tone="muted" style={styles.subtitle}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      <IconButton
        icon="chevron-down"
        label={closeLabel}
        size={40}
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space(3) },
  texts: { flex: 1 },
  subtitle: { marginTop: space(1) },
});

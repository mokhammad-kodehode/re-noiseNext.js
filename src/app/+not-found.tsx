import { router, Stack } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { t } from '@/i18n';
import { Button } from '@/ui/components/button';
import { AppText } from '@/ui/components/text';
import { colors, space } from '@/ui/theme';

export default function NotFoundScreen() {
  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ headerShown: false }} />
      <AppText variant="title">{t.notFound.title}</AppText>
      <Button label={t.notFound.home} onPress={() => router.replace('/')} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space(5),
    backgroundColor: colors.bg,
  },
});

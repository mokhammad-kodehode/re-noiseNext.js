import * as Linking from 'expo-linking';
import { Share } from 'react-native';

import { describeMix } from '@/audio';
import type { MixLayer } from '@/domain/mix';
import type { SpaceState } from '@/domain/scenes';
import { encodeMix, SHARE_ROUTE } from '@/domain/share';
import { t } from '@/i18n';

/** Opens the system share sheet with a link that recreates the mix. */
export async function shareMix(
  layers: readonly MixLayer[],
  space: SpaceState,
  name: string | null,
): Promise<void> {
  const url = Linking.createURL(SHARE_ROUTE, { queryParams: encodeMix(layers, space, name) });
  const title = name || describeMix({ layers, origin: null });
  try {
    await Share.share({ message: t.shared.message(title, url) });
  } catch {
    // Dismissed, or no share sheet on this platform.
  }
}

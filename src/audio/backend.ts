import { Platform, TurboModuleRegistry } from 'react-native';

import type { AudioBackend } from './types';

/**
 * The 3D backend needs react-native-audio-api: the Web Audio API in a browser, or its native
 * module in a development or store build. Expo Go ships without that module (importing the
 * package there throws), so it gets the flat expo-audio fallback.
 */
export function createBackend(): AudioBackend {
  const spatial =
    Platform.OS === 'web'
      ? typeof globalThis.AudioContext !== 'undefined'
      : TurboModuleRegistry.get('AudioAPIModule') != null;

  // Lazy requires: only the chosen backend's package may load.
  /* eslint-disable @typescript-eslint/no-require-imports */
  if (spatial) {
    const { createGraphBackend } = require('./graph-backend') as typeof import('./graph-backend');
    return createGraphBackend();
  }
  const { createExpoBackend } = require('./expo-backend') as typeof import('./expo-backend');
  return createExpoBackend();
  /* eslint-enable @typescript-eslint/no-require-imports */
}

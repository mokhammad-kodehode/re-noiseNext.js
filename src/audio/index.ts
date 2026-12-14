import { useStore } from 'zustand';

import { sameLayers } from '@/domain/mix';
import { t } from '@/i18n';

import { MixEngine, type EngineState } from './engine';
import { createExpoBackend } from './expo-backend';

export type { EngineState, MixOrigin, SleepTimer, ToggleResult } from './engine';

export function describeMix(state: Pick<EngineState, 'layers' | 'origin'>): string {
  return state.origin?.name ?? state.layers.map((layer) => t.sounds[layer.soundId]).join(' · ');
}

/** The app's single engine. Screens read it through `useEngine` and call its methods. */
export const engine = new MixEngine({
  backend: createExpoBackend(),
  describe: (state) => ({ title: describeMix(state), artist: 're:noise' }),
});

export function useEngine<T>(selector: (state: EngineState) => T): T {
  return useStore(engine.store, selector);
}

/** True when the layers no longer match the saved mix / preset they came from. */
export function isEdited(state: Pick<EngineState, 'layers' | 'origin'>): boolean {
  return state.origin !== null && !sameLayers(state.origin.layers, state.layers);
}

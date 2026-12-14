import { useStore } from 'zustand';

import { sameLayers } from '@/domain/mix';
import { sameSpace } from '@/domain/scenes';
import { t } from '@/i18n';

import { createBackend } from './backend';
import { MixEngine, type EngineState } from './engine';

export type { EngineState, MixOrigin, SleepTimer, ToggleResult } from './engine';

export function describeMix(state: Pick<EngineState, 'layers' | 'origin'>): string {
  return state.origin?.name ?? state.layers.map((layer) => t.sounds[layer.soundId]).join(' · ');
}

/** The app's single engine. Screens read it through `useEngine` and call its methods. */
export const engine = new MixEngine({
  backend: createBackend(),
  describe: (state) => ({ title: describeMix(state), artist: 're:noise' }),
});

export function useEngine<T>(selector: (state: EngineState) => T): T {
  return useStore(engine.store, selector);
}

/** True when the mix no longer matches the saved mix / preset it came from. */
export function isEdited(state: Pick<EngineState, 'layers' | 'origin' | 'space'>): boolean {
  return (
    state.origin !== null &&
    (!sameLayers(state.origin.layers, state.layers) || !sameSpace(state.origin.space, state.space))
  );
}

import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import {
  createId,
  normalizeLayers,
  normalizeMixName,
  parseStoredMix,
  type MixLayer,
  type SavedMix,
} from '@/domain/mix';
import type { SpaceState } from '@/domain/scenes';

type LibraryState = {
  mixes: SavedMix[];
  save: (name: string, layers: readonly MixLayer[], space: SpaceState) => SavedMix | null;
  remove: (id: string) => { mix: SavedMix; index: number } | null;
  /** Puts a removed mix back where it was (undo). */
  restore: (mix: SavedMix, index: number) => void;
};

export const useLibrary = create<LibraryState>()(
  persist(
    (set, get) => ({
      mixes: [],
      save(name, layers, space) {
        const cleanName = normalizeMixName(name);
        const { layers: cleanLayers } = normalizeLayers(layers);
        if (!cleanName || cleanLayers.length === 0) return null;
        const mix: SavedMix = {
          id: createId(),
          name: cleanName,
          layers: cleanLayers,
          space,
          createdAt: Date.now(),
        };
        set({ mixes: [mix, ...get().mixes] });
        return mix;
      },
      remove(id) {
        const index = get().mixes.findIndex((mix) => mix.id === id);
        const mix = get().mixes[index];
        if (!mix) return null;
        set({ mixes: get().mixes.filter((m) => m.id !== id) });
        return { mix, index };
      },
      restore(mix, index) {
        if (get().mixes.some((m) => m.id === mix.id)) return;
        const mixes = [...get().mixes];
        mixes.splice(Math.min(index, mixes.length), 0, mix);
        set({ mixes });
      },
    }),
    {
      name: 'renoise/library',
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({ mixes: state.mixes }),
      // Storage is untrusted: keep only entries that still validate against today's catalog.
      merge: (persisted, current) => {
        const raw = (persisted as { mixes?: unknown } | undefined)?.mixes;
        const mixes = Array.isArray(raw)
          ? raw.map(parseStoredMix).filter((mix): mix is SavedMix => mix !== null)
          : [];
        return { ...current, mixes };
      },
    },
  ),
);

import AsyncStorage from '@react-native-async-storage/async-storage';
import { z } from 'zod';

import type { EngineState, MixEngine } from '@/audio/engine';
import { normalizeLayers, normalizeMixName } from '@/domain/mix';

/** The last mix is kept between launches so the app opens where the user left it (paused). */
const KEY = 'renoise/session/v1';

const layerSchema = z.object({ soundId: z.string(), volume: z.number() });
const sessionSchema = z.object({
  layers: z.array(layerSchema),
  masterVolume: z.number(),
  origin: z
    .object({
      kind: z.enum(['saved', 'preset', 'shared']),
      id: z.string().nullable(),
      name: z.string(),
      layers: z.array(layerSchema),
    })
    .nullable(),
});

type Snapshot = Pick<EngineState, 'layers' | 'masterVolume' | 'origin'>;

export async function restoreSession(engine: MixEngine): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return;
    const parsed = sessionSchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return;
    const { origin } = parsed.data;
    const name = origin ? normalizeMixName(origin.name) : '';
    engine.restore({
      layers: normalizeLayers(parsed.data.layers).layers,
      masterVolume: parsed.data.masterVolume,
      origin:
        origin && name ? { ...origin, name, layers: normalizeLayers(origin.layers).layers } : null,
    });
  } catch (error) {
    console.warn('[session] could not restore the last mix', error);
  }
}

/** Writes the mix shortly after it changes. Returns an unsubscribe function. */
export function persistSession(engine: MixEngine, delayMs = 500): () => void {
  let timeout: ReturnType<typeof setTimeout> | null = null;
  let last: Snapshot = pick(engine.store.getState());

  const unsubscribe = engine.store.subscribe((state) => {
    const next = pick(state);
    if (
      next.layers === last.layers &&
      next.masterVolume === last.masterVolume &&
      next.origin === last.origin
    ) {
      return;
    }
    last = next;
    if (timeout) clearTimeout(timeout);
    timeout = setTimeout(() => {
      AsyncStorage.setItem(KEY, JSON.stringify(last)).catch((error: unknown) =>
        console.warn('[session] could not save the mix', error),
      );
    }, delayMs);
  });

  return () => {
    if (timeout) clearTimeout(timeout);
    unsubscribe();
  };
}

function pick({ layers, masterVolume, origin }: EngineState): Snapshot {
  return { layers, masterVolume, origin };
}

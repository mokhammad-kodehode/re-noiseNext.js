import AsyncStorage from '@react-native-async-storage/async-storage';
import { z } from 'zod';

import type { EngineState, MixEngine } from '@/audio/engine';
import { normalizeLayers, normalizeMixName, parseSpace } from '@/domain/mix';

/**
 * The last mix is kept between launches so the app opens where the user left it (paused).
 * Version 1 had no 3D: its layers have no placement and it has no scene, which reads as the
 * defaults, so the key stays.
 */
const KEY = 'renoise/session/v1';

const layerSchema = z.object({
  soundId: z.string(),
  volume: z.number(),
  placement: z.object({ azimuth: z.number(), distance: z.number() }).optional().catch(undefined),
});
const sessionSchema = z.object({
  layers: z.array(layerSchema),
  masterVolume: z.number(),
  space: z.unknown().optional(),
  origin: z
    .object({
      kind: z.enum(['saved', 'preset', 'shared']),
      id: z.string().nullable(),
      name: z.string(),
      layers: z.array(layerSchema),
      space: z.unknown().optional(),
    })
    .nullable(),
});

type Snapshot = Pick<EngineState, 'layers' | 'masterVolume' | 'origin' | 'space'>;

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
      space: parseSpace(parsed.data.space),
      origin:
        origin && name
          ? {
              kind: origin.kind,
              id: origin.id,
              name,
              layers: normalizeLayers(origin.layers).layers,
              space: parseSpace(origin.space),
            }
          : null,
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
      next.origin === last.origin &&
      next.space === last.space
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

function pick({ layers, masterVolume, origin, space }: EngineState): Snapshot {
  return { layers, masterVolume, origin, space };
}

import { z } from 'zod';

import { DEFAULT_SPACE, isSceneId, type SpaceState } from './scenes';
import { isSoundId, type SoundId } from './sounds';
import { normalizePlacement, placementOf, samePlacement, type Placement } from './space';

/** How many sounds can play at once. Keeps CPU, memory and the share link in check. */
export const MAX_LAYERS = 10;
export const DEFAULT_LAYER_VOLUME = 0.7;
export const MIX_NAME_MAX_LENGTH = 40;

export type MixLayer = {
  readonly soundId: SoundId;
  /** 0..1, as the user set it. Loudness curves are applied by the audio engine. */
  readonly volume: number;
  /** Where the user put the sound in 3D. Absent: the sound's default place. */
  readonly placement?: Placement;
};

export type SavedMix = {
  readonly id: string;
  readonly name: string;
  readonly layers: readonly MixLayer[];
  readonly space: SpaceState;
  readonly createdAt: number;
};

export function clampVolume(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

/** Trims, collapses whitespace, drops control characters and caps the length. */
export function normalizeMixName(raw: string): string {
  return raw
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MIX_NAME_MAX_LENGTH)
    .trim();
}

type LayerInput = {
  readonly soundId: string;
  readonly volume: number;
  readonly placement?: Placement | undefined;
};

/**
 * Makes untrusted layers safe to play: unknown sounds are dropped (a newer app version may have
 * shared them), duplicates keep their first occurrence, volumes are clamped, and the list is
 * capped at MAX_LAYERS. `skipped` counts what was dropped.
 */
export function normalizeLayers(input: Iterable<LayerInput>): {
  layers: MixLayer[];
  skipped: number;
} {
  const layers: MixLayer[] = [];
  const seen = new Set<string>();
  let skipped = 0;
  for (const { soundId, volume, placement } of input) {
    if (!isSoundId(soundId) || seen.has(soundId) || layers.length >= MAX_LAYERS) {
      skipped++;
      continue;
    }
    seen.add(soundId);
    layers.push(
      placement
        ? { soundId, volume: clampVolume(volume), placement: normalizePlacement(placement) }
        : { soundId, volume: clampVolume(volume) },
    );
  }
  return { layers, skipped };
}

export function sameLayers(a: readonly MixLayer[], b: readonly MixLayer[]): boolean {
  return (
    a.length === b.length &&
    a.every((layer, i) => {
      const other = b[i];
      return (
        other !== undefined &&
        layer.soundId === other.soundId &&
        Math.abs(layer.volume - other.volume) < 0.005 &&
        samePlacement(placementOf(layer), placementOf(other))
      );
    })
  );
}

const storedPlacementSchema = z.object({ azimuth: z.number(), distance: z.number() });

const storedLayerSchema = z.object({
  soundId: z.string(),
  volume: z.number(),
  placement: storedPlacementSchema.optional().catch(undefined),
});

const storedSpaceSchema = z.object({ scene: z.string(), inside: z.boolean() });

/** Reads a stored or shared scene; anything unknown (e.g. from a newer version) means the default. */
export function parseSpace(value: unknown): SpaceState {
  const parsed = storedSpaceSchema.safeParse(value);
  if (!parsed.success || !isSceneId(parsed.data.scene)) return DEFAULT_SPACE;
  return { scene: parsed.data.scene, inside: parsed.data.inside };
}

const storedMixSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  layers: z.array(storedLayerSchema),
  // Saved before 3D existed: no scene.
  space: z.unknown().optional(),
  createdAt: z.number(),
});

/** Validates a mix read from storage. Returns null if nothing playable is left. */
export function parseStoredMix(value: unknown): SavedMix | null {
  const parsed = storedMixSchema.safeParse(value);
  if (!parsed.success) return null;
  const { layers } = normalizeLayers(parsed.data.layers);
  const name = normalizeMixName(parsed.data.name);
  if (layers.length === 0 || name === '') return null;
  return {
    id: parsed.data.id,
    name,
    layers,
    space: parseSpace(parsed.data.space),
    createdAt: parsed.data.createdAt,
  };
}

let counter = 0;

/** Short unique id for locally created records. */
export function createId(now: number = Date.now()): string {
  counter = (counter + 1) % 1296;
  return `${now.toString(36)}${counter.toString(36).padStart(2, '0')}${Math.random()
    .toString(36)
    .slice(2, 6)}`;
}

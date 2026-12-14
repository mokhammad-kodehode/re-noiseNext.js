import { z } from 'zod';

import { normalizeLayers, normalizeMixName, type MixLayer } from './mix';
import { DEFAULT_SPACE, isSceneId, SCENES, sameSpace, type SpaceState } from './scenes';
import { defaultPlacement, samePlacement, type Placement } from './space';

/**
 * A mix travels as a readable query string on the `/mix` route:
 *
 *   renoise://mix?s=rain:70,fireplace:35:-30:22&sp=house-in&n=Rainy%20night
 *
 * `s` lists `soundId:volume` pairs (volume 0..100), with `:azimuth:distance` (degrees, 0..100)
 * when the sound was moved from its default place. `sp` is the scene, plus `-in` or `-out` for
 * scenes with walls; no `sp` means the open air. `n` is an optional name. Everything in a link
 * is untrusted input, so decoding validates and normalizes it.
 */
export const SHARE_ROUTE = '/mix';

export type MixShareParams = { s: string; sp?: string; n?: string };

export type DecodedMix = {
  name: string | null;
  layers: MixLayer[];
  space: SpaceState;
  /** Entries that were malformed, unknown or over the limit. */
  skipped: number;
};

export function encodeMix(
  layers: readonly MixLayer[],
  space: SpaceState = DEFAULT_SPACE,
  name?: string | null,
): MixShareParams {
  const s = layers.map(encodeLayer).join(',');
  const params: MixShareParams = { s };
  if (!sameSpace(space, DEFAULT_SPACE)) params.sp = encodeSpace(space);
  const cleanName = name ? normalizeMixName(name) : '';
  if (cleanName) params.n = cleanName;
  return params;
}

function encodeLayer(layer: MixLayer): string {
  const entry = `${layer.soundId}:${Math.round(layer.volume * 100)}`;
  const { placement } = layer;
  // Default places stay implicit: shorter links, and they follow future catalog tweaks.
  if (!placement || samePlacement(placement, defaultPlacement(layer.soundId))) return entry;
  return `${entry}:${Math.round(placement.azimuth)}:${Math.round(placement.distance * 100)}`;
}

function encodeSpace(space: SpaceState): string {
  if (SCENES[space.scene].walls === null) return space.scene;
  return `${space.scene}-${space.inside ? 'in' : 'out'}`;
}

const paramsSchema = z.object({
  s: z.string().min(1).max(1000),
  sp: z.string().max(40).optional(),
  n: z.string().max(200).optional(),
});

const entryPattern = /^([a-z0-9-]{1,40}):(\d{1,3})(?::(-?\d{1,3}):(\d{1,3}))?$/;
const spacePattern = /^([a-z]{1,20})(?:-(in|out))?$/;

/** Router params can be arrays when a key repeats; only the first value counts. */
function first(value: unknown): unknown {
  return Array.isArray(value) ? value[0] : value;
}

/** An unknown scene (e.g. from a newer version) still plays, in the open air. */
function decodeSpace(raw: string | undefined): SpaceState {
  const match = raw ? spacePattern.exec(raw) : null;
  const scene = match?.[1];
  if (!scene || !isSceneId(scene)) return DEFAULT_SPACE;
  return { scene, inside: match[2] !== 'out' };
}

export function decodeMix(params: Record<string, unknown>): DecodedMix | null {
  const parsed = paramsSchema.safeParse({
    s: first(params.s),
    sp: first(params.sp),
    n: first(params.n),
  });
  if (!parsed.success) return null;

  let malformed = 0;
  const entries: { soundId: string; volume: number; placement?: Placement }[] = [];
  for (const raw of parsed.data.s.split(',')) {
    const match = entryPattern.exec(raw.trim());
    if (!match) {
      malformed++;
      continue;
    }
    const [, soundId, volume, azimuth, distance] = match;
    entries.push(
      azimuth !== undefined && distance !== undefined
        ? {
            soundId: soundId!,
            volume: Number(volume) / 100,
            placement: { azimuth: Number(azimuth), distance: Number(distance) / 100 },
          }
        : { soundId: soundId!, volume: Number(volume) / 100 },
    );
  }

  const { layers, skipped } = normalizeLayers(entries);
  if (layers.length === 0) return null;
  const name = parsed.data.n ? normalizeMixName(parsed.data.n) : '';
  return {
    name: name || null,
    layers,
    space: decodeSpace(parsed.data.sp),
    skipped: skipped + malformed,
  };
}

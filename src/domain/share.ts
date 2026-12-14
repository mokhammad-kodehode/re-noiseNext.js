import { z } from 'zod';

import { normalizeLayers, normalizeMixName, type MixLayer } from './mix';

/**
 * A mix travels as a readable query string on the `/mix` route:
 *
 *   renoise://mix?s=rain:70,fireplace:35&n=Rainy%20night
 *
 * `s` lists `soundId:volume` pairs (volume 0..100), `n` is an optional name. Everything in a
 * link is untrusted input, so decoding validates and normalizes it.
 */
export const SHARE_ROUTE = '/mix';

export type MixShareParams = { s: string; n?: string };

export type DecodedMix = {
  name: string | null;
  layers: MixLayer[];
  /** Entries that were malformed, unknown or over the limit. */
  skipped: number;
};

export function encodeMix(layers: readonly MixLayer[], name?: string | null): MixShareParams {
  const s = layers.map((layer) => `${layer.soundId}:${Math.round(layer.volume * 100)}`).join(',');
  const cleanName = name ? normalizeMixName(name) : '';
  return cleanName ? { s, n: cleanName } : { s };
}

const paramsSchema = z.object({
  s: z.string().min(1).max(1000),
  n: z.string().max(200).optional(),
});

const entryPattern = /^([a-z0-9-]{1,40}):(\d{1,3})$/;

/** Router params can be arrays when a key repeats; only the first value counts. */
function first(value: unknown): unknown {
  return Array.isArray(value) ? value[0] : value;
}

export function decodeMix(params: Record<string, unknown>): DecodedMix | null {
  const parsed = paramsSchema.safeParse({ s: first(params.s), n: first(params.n) });
  if (!parsed.success) return null;

  let malformed = 0;
  const entries: { soundId: string; volume: number }[] = [];
  for (const raw of parsed.data.s.split(',')) {
    const match = entryPattern.exec(raw.trim());
    if (!match) {
      malformed++;
      continue;
    }
    entries.push({ soundId: match[1]!, volume: Number(match[2]) / 100 });
  }

  const { layers, skipped } = normalizeLayers(entries);
  if (layers.length === 0) return null;
  const name = parsed.data.n ? normalizeMixName(parsed.data.n) : '';
  return { name: name || null, layers, skipped: skipped + malformed };
}

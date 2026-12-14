import { getSound, type SoundId } from './sounds';

/**
 * Where a sound sits around the listener, seen from above. The listener faces "up" on the map.
 * Stored in saved mixes and share links, so values are rounded to keep them short and stable.
 */
export type Placement = {
  /** Degrees clockwise from straight ahead, in (-180, 180]: 0 front, 90 right, -90 left. */
  readonly azimuth: number;
  /** 0 = right next to you, 1 = as far as the map goes. */
  readonly distance: number;
};

/** Wraps any angle in degrees into (-180, 180]. */
export function normalizeAzimuth(degrees: number): number {
  if (!Number.isFinite(degrees)) return 0;
  const wrapped = ((((degrees + 180) % 360) + 360) % 360) - 180;
  return wrapped === -180 ? 180 : wrapped;
}

export function clampDistance(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

/** Whole degrees and hundredths of the distance: precise enough to hear, short enough to share. */
export function normalizePlacement(placement: Placement): Placement {
  const azimuth = Math.round(normalizeAzimuth(placement.azimuth));
  return {
    azimuth: azimuth === -180 ? 180 : azimuth,
    distance: Math.round(clampDistance(placement.distance) * 100) / 100,
  };
}

export function defaultPlacement(soundId: SoundId): Placement {
  const { azimuth, distance } = getSound(soundId).space;
  return { azimuth, distance };
}

/** A layer's placement, falling back to where the sound sits by default. */
export function placementOf(layer: {
  readonly soundId: SoundId;
  readonly placement?: Placement;
}): Placement {
  return layer.placement ?? defaultPlacement(layer.soundId);
}

export function samePlacement(a: Placement, b: Placement): boolean {
  const turn = Math.abs(normalizeAzimuth(a.azimuth - b.azimuth));
  return turn < 1 && Math.abs(a.distance - b.distance) < 0.011;
}

/**
 * Map coordinates: x to the right, y forward, both in -1..1 with the listener at 0,0 and
 * distance 1 on the unit circle. Screens flip y, since screen y grows downwards.
 */
export function placementToPoint({ azimuth, distance }: Placement): { x: number; y: number } {
  const radians = (azimuth * Math.PI) / 180;
  return { x: Math.sin(radians) * distance, y: Math.cos(radians) * distance };
}

export function pointToPlacement(x: number, y: number): Placement {
  const distance = clampDistance(Math.hypot(x, y));
  // Right next to the listener every direction is the same; call it "ahead".
  const azimuth = distance < 1e-6 ? 0 : (Math.atan2(x, y) * 180) / Math.PI;
  return normalizePlacement({ azimuth, distance });
}

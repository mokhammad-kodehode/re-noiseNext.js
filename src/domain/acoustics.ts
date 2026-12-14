import { SCENES, type ReverbSpec, type Room, type SpaceState } from './scenes';
import { clampDistance, placementToPoint, type Placement } from './space';

/**
 * How one sound should be heard, given where it is and where the listener is. The audio backend
 * turns this into a gain, a low-pass filter, a stereo pan and a send to the room echo.
 *
 * The model is deliberately simple, the kind games use, so it sounds the same on every platform:
 * - distance: quieter, duller (air absorbs highs) and more echo;
 * - direction: left/right pan; sounds behind are slightly duller (the head and ears shade them);
 * - walls: a sound on the other side of the walls loses its highs and some level.
 */
export type VoiceAcoustics = {
  /** Linear gain multiplier, on top of the user's volume. */
  readonly gain: number;
  /** -1 (left) .. 1 (right). */
  readonly pan: number;
  /** Low-pass cutoff in Hz. MAX_CUTOFF_HZ means "unfiltered". */
  readonly cutoffHz: number;
  /** 0..1: how much of the sound feeds the room echo. */
  readonly reverbSend: number;
};

export const MAX_CUTOFF_HZ = 20000;

/** Neutral settings: what a sound gets when there is no 3D at all. */
export const FLAT_ACOUSTICS: VoiceAcoustics = {
  gain: 1,
  pan: 0,
  cutoffHz: MAX_CUTOFF_HZ,
  reverbSend: 0,
};

/** Level at the listener's ear vs at the edge of the map. */
const NEAR_DB = 4;
const FAR_DB = -8;
/** Air absorption: the cutoff at distance 1 is this fraction of the cutoff up close. */
const AIR_FAR_RATIO = 0.25;
const AIR_NEAR_HZ = 18000;
/** Sounds right behind lose this share of their cutoff, and this much level. */
const REAR_CUTOFF_LOSS = 0.45;
const REAR_DB = -1.5;
/** Through walls a sound loses most of its direction. */
const THROUGH_WALL_PAN = 0.6;
/** Outside, the listener stands this far beyond the walls, facing them. */
const OUTSIDE_GAP = 0.15;
/** Sounds on the far side of the map can be a little farther than 1 from a listener outside. */
const MAX_HEARD_DISTANCE = 1.5;

export function dbToGain(db: number): number {
  return Math.pow(10, db / 20);
}

/** The room the listener hears. */
export function roomFor(space: SpaceState): Room {
  const scene = SCENES[space.scene];
  return scene.walls && space.inside ? scene.inside : scene.outside;
}

/** Whether a placement is inside the scene's walls. False for scenes without walls. */
export function isIndoors(space: SpaceState, placement: Placement): boolean {
  const walls = SCENES[space.scene].walls;
  return walls !== null && placement.distance < walls.radius;
}

/** Whether walls stand between the listener and a sound at this placement. */
export function isBehindWalls(space: SpaceState, placement: Placement): boolean {
  const walls = SCENES[space.scene].walls;
  return walls !== null && isIndoors(space, placement) !== space.inside;
}

/**
 * Where the listener stands on the map. Placements are measured from the middle of the map, which
 * is also the middle of the scene's walls. Inside (or with no walls) the listener is there; outside
 * they stand just beyond the walls, below the middle, facing the building.
 */
export function listenerPoint(space: SpaceState): { x: number; y: number } {
  const walls = SCENES[space.scene].walls;
  if (!walls || space.inside) return { x: 0, y: 0 };
  return { x: 0, y: -(walls.radius + OUTSIDE_GAP) };
}

/**
 * A placement as the listener hears it: direction and distance from where they stand. Sounds that
 * are all around (rain, wind) surround the listener wherever they stand, so the wider a sound,
 * the more it keeps its own distance.
 */
export function heardFrom(space: SpaceState, placement: Placement, spread = 0): Placement {
  const own = clampDistance(placement.distance);
  const listener = listenerPoint(space);
  if (listener.y === 0) return { azimuth: placement.azimuth, distance: own };
  const { x, y } = placementToPoint({ azimuth: placement.azimuth, distance: own });
  const dx = x - listener.x;
  const dy = y - listener.y;
  const width = Math.min(1, Math.max(0, spread));
  const fromListener = Math.min(MAX_HEARD_DISTANCE, Math.hypot(dx, dy));
  return {
    azimuth: (Math.atan2(dx, dy) * 180) / Math.PI,
    distance: own * width + fromListener * (1 - width),
  };
}

export function voiceAcoustics(input: {
  readonly placement: Placement;
  /** 0 = point source, 1 = all around (see SpatialTraits.spread). */
  readonly spread: number;
  readonly space: SpaceState;
}): VoiceAcoustics {
  const heard = heardFrom(input.space, input.placement, input.spread);
  const distance = heard.distance;
  const point = 1 - Math.min(1, Math.max(0, input.spread));
  const radians = (heard.azimuth * Math.PI) / 180;
  const rear = Math.max(0, -Math.cos(radians)) * point;

  let gainDb = NEAR_DB + (FAR_DB - NEAR_DB) * distance + REAR_DB * rear;
  let cutoffHz = AIR_NEAR_HZ * Math.pow(AIR_FAR_RATIO, distance) * (1 - REAR_CUTOFF_LOSS * rear);
  let pan = Math.sin(radians) * point;

  const walls = SCENES[input.space.scene].walls;
  if (walls && isBehindWalls(input.space, input.placement)) {
    cutoffHz = Math.min(cutoffHz, walls.cutoffHz);
    gainDb += walls.lossDb;
    pan *= THROUGH_WALL_PAN;
  }

  const room = roomFor(input.space);
  const reverbSend = Math.min(1, Math.max(0, room.wet + room.wetPerDistance * distance));

  return {
    gain: dbToGain(gainDb),
    pan: Math.max(-1, Math.min(1, pan)),
    cutoffHz: Math.min(MAX_CUTOFF_HZ, Math.max(40, cutoffHz)),
    reverbSend,
  };
}

/** Small deterministic PRNG, so the same room always sounds the same. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A synthetic stereo impulse response: decaying noise that gets darker as it fades, like a real
 * room where highs die first. Each channel is normalized to unit energy, so a send of 0.2 means
 * "the echo is about a fifth as loud as the sound", whatever the room.
 */
export function generateImpulse(
  spec: ReverbSpec,
  sampleRate: number,
  seed = 1,
): [Float32Array, Float32Array] {
  const preDelay = Math.max(0, Math.round((spec.preDelayMs / 1000) * sampleRate));
  const tail = Math.max(1, Math.round(spec.seconds * sampleRate));
  const brightness = Math.min(1, Math.max(0, spec.brightness));
  const startHz = 2000 + 14000 * brightness;
  const endHz = 300 + 2700 * brightness;
  const random = mulberry32(seed);

  const make = (): Float32Array => {
    const samples = new Float32Array(preDelay + tail);
    let filtered = 0;
    let energy = 0;
    for (let i = 0; i < tail; i++) {
      const t = i / tail;
      // -60 dB at t = 1.
      const envelope = Math.exp(-6.9 * t);
      const cutoff = startHz * Math.pow(endHz / startHz, t);
      const alpha = 1 - Math.exp((-2 * Math.PI * cutoff) / sampleRate);
      filtered += alpha * ((random() * 2 - 1) * envelope - filtered);
      samples[preDelay + i] = filtered;
      energy += filtered * filtered;
    }
    const scale = energy > 0 ? 1 / Math.sqrt(energy) : 0;
    for (let i = preDelay; i < samples.length; i++) samples[i] = samples[i]! * scale;
    return samples;
  };

  return [make(), make()];
}

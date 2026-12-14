import type { IconName } from './sounds';

/** Parameters for a synthetic room echo (see `generateImpulse`). */
export type ReverbSpec = {
  /** Time for the echo to die away by 60 dB. */
  readonly seconds: number;
  /** Gap before the first echo: bigger spaces answer later. */
  readonly preDelayMs: number;
  /** 0..1. Soft, furnished rooms swallow highs fast (low); rock and open air keep them (high). */
  readonly brightness: number;
};

/** The acoustics around the listener. */
export type Room = {
  readonly reverb: ReverbSpec;
  /** How much of every sound reaches the echo... */
  readonly wet: number;
  /** ...plus this much more at full distance: far sounds are mostly echo. */
  readonly wetPerDistance: number;
};

/** A shelter around the listener on the map. Sounds on the other side are heard through it. */
export type Walls = {
  /** Radius on the map (same scale as `Placement.distance`). Inside it is "indoors". */
  readonly radius: number;
  /** Walls let lows through and swallow highs: everything above this is cut. */
  readonly cutoffHz: number;
  /** How much quieter a sound gets through the walls. */
  readonly lossDb: number;
};

export const SCENE_IDS = ['open', 'house', 'tent', 'cave'] as const;
export type SceneId = (typeof SCENE_IDS)[number];

export type SceneDefinition = {
  readonly id: SceneId;
  readonly icon: IconName;
  /** Acoustics when the listener is indoors. Scenes without walls only use `outside`. */
  readonly inside: Room;
  readonly outside: Room;
  readonly walls: Walls | null;
};

/** The scene and which side of its walls the listener is on. Part of a mix. */
export type SpaceState = {
  readonly scene: SceneId;
  readonly inside: boolean;
};

export const DEFAULT_SPACE: SpaceState = { scene: 'open', inside: true };

const OPEN_AIR: Room = {
  reverb: { seconds: 0.9, preDelayMs: 25, brightness: 0.55 },
  wet: 0.04,
  wetPerDistance: 0.16,
};

export const SCENES: Readonly<Record<SceneId, SceneDefinition>> = {
  open: { id: 'open', icon: 'weather-night', inside: OPEN_AIR, outside: OPEN_AIR, walls: null },
  house: {
    id: 'house',
    icon: 'home-variant',
    inside: {
      reverb: { seconds: 0.6, preDelayMs: 6, brightness: 0.4 },
      wet: 0.1,
      wetPerDistance: 0.12,
    },
    outside: OPEN_AIR,
    walls: { radius: 0.45, cutoffHz: 650, lossDb: -9 },
  },
  tent: {
    id: 'tent',
    icon: 'tent',
    inside: {
      reverb: { seconds: 0.25, preDelayMs: 2, brightness: 0.7 },
      wet: 0.04,
      wetPerDistance: 0.05,
    },
    outside: OPEN_AIR,
    // Fabric: you hear everything, a little softer and duller.
    walls: { radius: 0.28, cutoffHz: 4000, lossDb: -3 },
  },
  cave: {
    id: 'cave',
    icon: 'image-filter-hdr',
    inside: {
      reverb: { seconds: 3.2, preDelayMs: 30, brightness: 0.35 },
      wet: 0.28,
      wetPerDistance: 0.35,
    },
    outside: OPEN_AIR,
    // Rock: what is outside comes in through the mouth of the cave, dark and distant.
    walls: { radius: 0.55, cutoffHz: 900, lossDb: -8 },
  },
};

export function isSceneId(value: string): value is SceneId {
  return (SCENE_IDS as readonly string[]).includes(value);
}

export function sameSpace(a: SpaceState, b: SpaceState): boolean {
  if (a.scene !== b.scene) return false;
  // Without walls there is no inside or outside.
  return SCENES[a.scene].walls === null || a.inside === b.inside;
}

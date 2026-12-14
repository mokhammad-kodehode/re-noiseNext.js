import type { MixLayer } from './mix';

export type PresetId =
  | 'rainy-night'
  | 'cabin-fire'
  | 'deep-focus'
  | 'sea-breeze'
  | 'forest-walk'
  | 'city-rain'
  | 'campfire-stars';

export type Preset = {
  readonly id: PresetId;
  readonly layers: readonly MixLayer[];
};

/** Hand-made starting points. Names and descriptions live in the translations. */
export const PRESETS: readonly Preset[] = [
  {
    id: 'rainy-night',
    layers: [
      { soundId: 'rain', volume: 0.7 },
      { soundId: 'thunder', volume: 0.25 },
      { soundId: 'night', volume: 0.3 },
    ],
  },
  {
    id: 'cabin-fire',
    layers: [
      { soundId: 'fireplace', volume: 0.7 },
      { soundId: 'rain-umbrella', volume: 0.35 },
      { soundId: 'clock', volume: 0.2 },
    ],
  },
  {
    id: 'deep-focus',
    layers: [
      { soundId: 'brown-noise', volume: 0.55 },
      { soundId: 'rain', volume: 0.3 },
    ],
  },
  {
    id: 'sea-breeze',
    layers: [
      { soundId: 'sea', volume: 0.65 },
      { soundId: 'wind', volume: 0.2 },
      { soundId: 'birds', volume: 0.2 },
    ],
  },
  {
    id: 'forest-walk',
    layers: [
      { soundId: 'forest', volume: 0.6 },
      { soundId: 'birds', volume: 0.4 },
      { soundId: 'river', volume: 0.35 },
    ],
  },
  {
    id: 'city-rain',
    layers: [
      { soundId: 'city', volume: 0.35 },
      { soundId: 'rain', volume: 0.55 },
    ],
  },
  {
    id: 'campfire-stars',
    layers: [
      { soundId: 'campfire', volume: 0.6 },
      { soundId: 'night', volume: 0.45 },
      { soundId: 'owl', volume: 0.2 },
    ],
  },
];

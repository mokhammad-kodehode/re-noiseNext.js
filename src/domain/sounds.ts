import type MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { ComponentProps } from 'react';

export type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

export const CATEGORY_IDS = ['rain', 'fire', 'water', 'wind', 'nature', 'city', 'noise'] as const;
export type CategoryId = (typeof CATEGORY_IDS)[number];

/** Where a sound sits by default, and how it spreads, in the 3D space around the listener. */
export type SpatialTraits = {
  /**
   * Degrees clockwise from straight ahead: 0 front, 90 right, ±180 behind, -90 left. Sounds that
   * are all around barely depend on it; theirs only keeps them apart on the map.
   */
  readonly azimuth: number;
  /** 0 = right next to you, 1 = far away. */
  readonly distance: number;
  /**
   * 0 = a point you can point at (a clock, a fireplace); 1 = all around you (rain, wind).
   * Diffuse sounds keep their stereo width and barely pan.
   */
  readonly spread: number;
};

export type SoundDefinition = {
  readonly id: string;
  readonly category: CategoryId;
  readonly icon: IconName;
  /** Accent used for the tile and the ambient glow. */
  readonly color: string;
  readonly space: SpatialTraits;
};

/**
 * The catalog. Order here is the order on screen. Ids are stable: they are stored in saved
 * mixes and in share links, so never rename one (add a new id instead).
 */
export const SOUNDS = [
  {
    id: 'rain',
    category: 'rain',
    icon: 'weather-rainy',
    color: '#6FA8FF',
    space: { azimuth: 0, distance: 0.72, spread: 1 },
  },
  {
    id: 'rain-heavy',
    category: 'rain',
    icon: 'weather-pouring',
    color: '#5B8CFF',
    space: { azimuth: 20, distance: 0.7, spread: 1 },
  },
  {
    id: 'rain-umbrella',
    category: 'rain',
    icon: 'umbrella',
    color: '#8FB8FF',
    space: { azimuth: 0, distance: 0.52, spread: 0.8 },
  },
  {
    id: 'thunderstorm',
    category: 'rain',
    icon: 'weather-lightning-rainy',
    color: '#7B7CFF',
    space: { azimuth: -20, distance: 0.8, spread: 0.9 },
  },
  {
    id: 'thunder',
    category: 'rain',
    icon: 'weather-lightning',
    color: '#A78BFA',
    space: { azimuth: -35, distance: 0.95, spread: 0.6 },
  },
  {
    id: 'thunder-crack',
    category: 'rain',
    icon: 'flash',
    color: '#C4B5FD',
    space: { azimuth: 50, distance: 0.88, spread: 0.5 },
  },

  {
    id: 'fireplace',
    category: 'fire',
    icon: 'fireplace',
    color: '#FF9F5A',
    space: { azimuth: -30, distance: 0.25, spread: 0.15 },
  },
  {
    id: 'bonfire',
    category: 'fire',
    icon: 'fire',
    color: '#FF7A45',
    space: { azimuth: 25, distance: 0.6, spread: 0.25 },
  },
  {
    id: 'campfire',
    category: 'fire',
    icon: 'campfire',
    color: '#FFB86B',
    space: { azimuth: 0, distance: 0.5, spread: 0.25 },
  },
  {
    id: 'magma',
    category: 'fire',
    icon: 'heat-wave',
    color: '#FF5D3A',
    space: { azimuth: -60, distance: 0.7, spread: 0.4 },
  },
  {
    id: 'volcano',
    category: 'fire',
    icon: 'volcano',
    color: '#E8553D',
    space: { azimuth: 0, distance: 0.98, spread: 0.6 },
  },

  {
    id: 'sea',
    category: 'water',
    icon: 'waves',
    color: '#3CC6D8',
    space: { azimuth: 0, distance: 0.78, spread: 0.85 },
  },
  {
    id: 'beach',
    category: 'water',
    icon: 'beach',
    color: '#6FD9C9',
    space: { azimuth: 15, distance: 0.62, spread: 0.7 },
  },
  {
    id: 'river',
    category: 'water',
    icon: 'waves-arrow-right',
    color: '#46B4E6',
    space: { azimuth: -70, distance: 0.6, spread: 0.5 },
  },

  {
    id: 'wind',
    category: 'wind',
    icon: 'weather-windy',
    color: '#B8C4D9',
    space: { azimuth: -110, distance: 0.7, spread: 1 },
  },
  {
    id: 'wind-cold',
    category: 'wind',
    icon: 'snowflake',
    color: '#CFE3F5',
    space: { azimuth: 110, distance: 0.72, spread: 1 },
  },

  {
    id: 'forest',
    category: 'nature',
    icon: 'pine-tree',
    color: '#5FCB8A',
    space: { azimuth: 180, distance: 0.75, spread: 1 },
  },
  {
    id: 'night',
    category: 'nature',
    icon: 'weather-night',
    color: '#7F8CD9',
    space: { azimuth: 160, distance: 0.8, spread: 1 },
  },
  {
    id: 'birds',
    category: 'nature',
    icon: 'bird',
    color: '#9BDB6E',
    space: { azimuth: 40, distance: 0.66, spread: 0.45 },
  },
  {
    id: 'owl',
    category: 'nature',
    icon: 'owl',
    color: '#C9A36B',
    space: { azimuth: -125, distance: 0.85, spread: 0.1 },
  },
  {
    id: 'cat',
    category: 'nature',
    icon: 'cat',
    color: '#F2B5C9',
    space: { azimuth: 65, distance: 0.24, spread: 0.1 },
  },
  {
    id: 'dog',
    category: 'nature',
    icon: 'dog',
    color: '#D9A77F',
    space: { azimuth: 140, distance: 0.8, spread: 0.15 },
  },

  {
    id: 'city',
    category: 'city',
    icon: 'city',
    color: '#F2C46D',
    space: { azimuth: 135, distance: 0.85, spread: 0.9 },
  },
  {
    id: 'park',
    category: 'city',
    icon: 'bench',
    color: '#A6D96A',
    space: { azimuth: -135, distance: 0.7, spread: 0.8 },
  },
  {
    id: 'clock',
    category: 'city',
    icon: 'clock-outline',
    color: '#E8D5B0',
    space: { azimuth: 95, distance: 0.3, spread: 0.05 },
  },

  {
    id: 'white-noise',
    category: 'noise',
    icon: 'waveform',
    color: '#F4F1EA',
    space: { azimuth: 0, distance: 0.25, spread: 1 },
  },
  {
    id: 'pink-noise',
    category: 'noise',
    icon: 'sine-wave',
    color: '#FF9EC4',
    space: { azimuth: 120, distance: 0.25, spread: 1 },
  },
  {
    id: 'brown-noise',
    category: 'noise',
    icon: 'wave-undercurrent',
    color: '#B07A55',
    space: { azimuth: -120, distance: 0.25, spread: 1 },
  },
] as const satisfies readonly SoundDefinition[];

export type Sound = (typeof SOUNDS)[number];
export type SoundId = Sound['id'];

const byId = new Map<string, Sound>(SOUNDS.map((sound) => [sound.id, sound]));

export function isSoundId(value: string): value is SoundId {
  return byId.has(value);
}

export function getSound(id: SoundId): Sound {
  // Every SoundId is in the map by construction.
  return byId.get(id)!;
}

export function soundsInCategory(category: CategoryId | 'all'): readonly Sound[] {
  return category === 'all' ? SOUNDS : SOUNDS.filter((sound) => sound.category === category);
}

import type MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { ComponentProps } from 'react';

export type IconName = ComponentProps<typeof MaterialCommunityIcons>['name'];

export const CATEGORY_IDS = ['rain', 'fire', 'water', 'wind', 'nature', 'city', 'noise'] as const;
export type CategoryId = (typeof CATEGORY_IDS)[number];

export type SoundDefinition = {
  readonly id: string;
  readonly category: CategoryId;
  readonly icon: IconName;
  /** Accent used for the tile and the ambient glow. */
  readonly color: string;
};

/**
 * The catalog. Order here is the order on screen. Ids are stable: they are stored in saved
 * mixes and in share links, so never rename one (add a new id instead).
 */
export const SOUNDS = [
  { id: 'rain', category: 'rain', icon: 'weather-rainy', color: '#6FA8FF' },
  { id: 'rain-heavy', category: 'rain', icon: 'weather-pouring', color: '#5B8CFF' },
  { id: 'rain-umbrella', category: 'rain', icon: 'umbrella', color: '#8FB8FF' },
  { id: 'thunderstorm', category: 'rain', icon: 'weather-lightning-rainy', color: '#7B7CFF' },
  { id: 'thunder', category: 'rain', icon: 'weather-lightning', color: '#A78BFA' },
  { id: 'thunder-crack', category: 'rain', icon: 'flash', color: '#C4B5FD' },

  { id: 'fireplace', category: 'fire', icon: 'fireplace', color: '#FF9F5A' },
  { id: 'bonfire', category: 'fire', icon: 'fire', color: '#FF7A45' },
  { id: 'campfire', category: 'fire', icon: 'campfire', color: '#FFB86B' },
  { id: 'magma', category: 'fire', icon: 'heat-wave', color: '#FF5D3A' },
  { id: 'volcano', category: 'fire', icon: 'volcano', color: '#E8553D' },

  { id: 'sea', category: 'water', icon: 'waves', color: '#3CC6D8' },
  { id: 'beach', category: 'water', icon: 'beach', color: '#6FD9C9' },
  { id: 'river', category: 'water', icon: 'waves-arrow-right', color: '#46B4E6' },

  { id: 'wind', category: 'wind', icon: 'weather-windy', color: '#B8C4D9' },
  { id: 'wind-cold', category: 'wind', icon: 'snowflake', color: '#CFE3F5' },

  { id: 'forest', category: 'nature', icon: 'pine-tree', color: '#5FCB8A' },
  { id: 'night', category: 'nature', icon: 'weather-night', color: '#7F8CD9' },
  { id: 'birds', category: 'nature', icon: 'bird', color: '#9BDB6E' },
  { id: 'owl', category: 'nature', icon: 'owl', color: '#C9A36B' },
  { id: 'cat', category: 'nature', icon: 'cat', color: '#F2B5C9' },
  { id: 'dog', category: 'nature', icon: 'dog', color: '#D9A77F' },

  { id: 'city', category: 'city', icon: 'city', color: '#F2C46D' },
  { id: 'park', category: 'city', icon: 'bench', color: '#A6D96A' },
  { id: 'clock', category: 'city', icon: 'clock-outline', color: '#E8D5B0' },

  { id: 'white-noise', category: 'noise', icon: 'waveform', color: '#F4F1EA' },
  { id: 'pink-noise', category: 'noise', icon: 'sine-wave', color: '#FF9EC4' },
  { id: 'brown-noise', category: 'noise', icon: 'wave-undercurrent', color: '#B07A55' },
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

import { heardFrom, isIndoors } from '@/domain/acoustics';
import { SCENES, type SpaceState } from '@/domain/scenes';
import { getSound, type SoundId } from '@/domain/sounds';
import { normalizeAzimuth, type Placement } from '@/domain/space';
import { t, type Strings } from '@/i18n';

/** Sounds this wide have no direction worth naming. */
const ALL_AROUND_SPREAD = 0.8;

/** "House · inside", or just the scene when it has no walls. */
export function describeSpace(space: SpaceState, strings: Strings = t): string {
  const scene = strings.space.scenes[space.scene];
  if (SCENES[space.scene].walls === null) return scene;
  return strings.space.summary(scene, space.inside ? strings.space.inside : strings.space.outside);
}

/** "ahead and left, close, in the house": where a sound is, for the caption and screen readers. */
export function describePlacement(
  soundId: SoundId,
  placement: Placement,
  space: SpaceState,
  strings: Strings = t,
): string {
  const words = strings.space;
  // As the listener hears it: outside, they stand beyond the walls rather than in the middle.
  const { spread } = getSound(soundId).space;
  const heard = heardFrom(space, placement, spread);
  const direction =
    spread >= ALL_AROUND_SPREAD
      ? words.allAround
      : words.directions[Math.round(normalizeAzimuth(heard.azimuth) / 45 + 8) % 8]!;
  const distance =
    heard.distance < 0.34 ? words.near : heard.distance < 0.67 ? words.middle : words.far;
  const parts = [direction, distance];
  if (SCENES[space.scene].walls !== null) {
    parts.push(
      (isIndoors(space, placement)
        ? words.insideZone[space.scene]
        : words.outsideZone
      ).toLowerCase(),
    );
  }
  return parts.join(', ');
}

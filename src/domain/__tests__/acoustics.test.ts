import {
  dbToGain,
  FLAT_ACOUSTICS,
  generateImpulse,
  heardFrom,
  isBehindWalls,
  listenerPoint,
  MAX_CUTOFF_HZ,
  roomFor,
  voiceAcoustics,
} from '../acoustics';
import { DEFAULT_SPACE, SCENES, type SpaceState } from '../scenes';

const open: SpaceState = DEFAULT_SPACE;
const inHouse: SpaceState = { scene: 'house', inside: true };
const outsideHouse: SpaceState = { scene: 'house', inside: false };

const point = (azimuth: number, distance: number, space: SpaceState = open, spread = 0) =>
  voiceAcoustics({ placement: { azimuth, distance }, spread, space });

describe('voiceAcoustics', () => {
  it('makes far sounds quieter, duller and more echoey', () => {
    const near = point(0, 0.1);
    const far = point(0, 0.9);
    expect(far.gain).toBeLessThan(near.gain);
    expect(far.cutoffHz).toBeLessThan(near.cutoffHz);
    expect(far.reverbSend).toBeGreaterThan(near.reverbSend);
  });

  it('pans point sources and keeps diffuse ones centred', () => {
    expect(point(90, 0.5).pan).toBeCloseTo(1);
    expect(point(-90, 0.5).pan).toBeCloseTo(-1);
    expect(point(90, 0.5, open, 1).pan).toBeCloseTo(0);
    expect(point(90, 0.5, open, 0.5).pan).toBeCloseTo(0.5);
  });

  it('shades sounds behind the listener', () => {
    const front = point(0, 0.5);
    const back = point(180, 0.5);
    expect(back.cutoffHz).toBeLessThan(front.cutoffHz);
    expect(back.gain).toBeLessThan(front.gain);
    expect(back.pan).toBeCloseTo(0);
  });

  it('muffles sounds on the other side of the walls', () => {
    const walls = SCENES.house.walls!;
    // Rain outside, heard from inside the house.
    const rainInside = point(0, 0.8, inHouse, 1);
    const rainOpen = point(0, 0.8, open, 1);
    expect(rainInside.cutoffHz).toBe(walls.cutoffHz);
    expect(rainInside.gain).toBeCloseTo(rainOpen.gain * dbToGain(walls.lossDb));

    // The fireplace is in the room with you; step outside and it is behind the walls.
    expect(point(-30, 0.2, inHouse).cutoffHz).toBeGreaterThan(walls.cutoffHz);
    expect(point(-30, 0.2, outsideHouse).cutoffHz).toBe(walls.cutoffHz);
  });

  it('knows which side of the walls a sound is on', () => {
    expect(isBehindWalls(inHouse, { azimuth: 0, distance: 0.8 })).toBe(true);
    expect(isBehindWalls(inHouse, { azimuth: 0, distance: 0.2 })).toBe(false);
    expect(isBehindWalls(outsideHouse, { azimuth: 0, distance: 0.2 })).toBe(true);
    expect(isBehindWalls(open, { azimuth: 0, distance: 0.2 })).toBe(false);
  });

  it('uses the room the listener is in', () => {
    expect(roomFor(inHouse)).toBe(SCENES.house.inside);
    expect(roomFor(outsideHouse)).toBe(SCENES.house.outside);
    expect(roomFor({ scene: 'open', inside: true })).toBe(SCENES.open.outside);
    expect(point(0, 0.5, { scene: 'cave', inside: true }).reverbSend).toBeGreaterThan(
      point(0, 0.5, open).reverbSend,
    );
  });

  it('stays within range at the extremes', () => {
    for (const space of [open, inHouse, outsideHouse, { scene: 'cave', inside: true } as const]) {
      for (const distance of [0, 1]) {
        for (const azimuth of [-180, -90, 0, 90, 180]) {
          const a = point(azimuth, distance, space);
          expect(a.cutoffHz).toBeGreaterThanOrEqual(40);
          expect(a.cutoffHz).toBeLessThanOrEqual(MAX_CUTOFF_HZ);
          expect(a.reverbSend).toBeGreaterThanOrEqual(0);
          expect(a.reverbSend).toBeLessThanOrEqual(1);
          expect(a.gain).toBeGreaterThan(0);
          expect(a.gain).toBeLessThan(2);
        }
      }
    }
    expect(FLAT_ACOUSTICS.cutoffHz).toBe(MAX_CUTOFF_HZ);
  });
});

describe('generateImpulse', () => {
  const spec = { seconds: 0.5, preDelayMs: 10, brightness: 0.5 };
  const rate = 8000;

  it('has the pre-delay, the length and unit energy per channel', () => {
    const [left, right] = generateImpulse(spec, rate);
    expect(left.length).toBe(80 + 4000);
    expect(right.length).toBe(left.length);
    expect(Array.from(left.subarray(0, 80)).every((v) => v === 0)).toBe(true);
    const energy = left.reduce((sum, v) => sum + v * v, 0);
    expect(energy).toBeCloseTo(1, 5);
  });

  it('decays and is the same every time', () => {
    const [left] = generateImpulse(spec, rate);
    const rms = (from: number, to: number) =>
      Math.sqrt(left.subarray(from, to).reduce((s, v) => s + v * v, 0) / (to - from));
    expect(rms(80, 480)).toBeGreaterThan(rms(3680, 4080) * 100);
    expect(generateImpulse(spec, rate)[0]).toEqual(left);
    expect(generateImpulse(spec, rate)[1]).not.toEqual(left);
  });
});

describe('listening from outside', () => {
  it('puts the listener just beyond the walls, facing them', () => {
    expect(listenerPoint(inHouse)).toEqual({ x: 0, y: 0 });
    expect(listenerPoint({ scene: 'open', inside: false })).toEqual({ x: 0, y: 0 });
    expect(listenerPoint(outsideHouse).y).toBeCloseTo(-(SCENES.house.walls!.radius + 0.15));
  });

  it('measures direction and distance from where the listener stands', () => {
    // The middle of the house is straight ahead.
    const middle = heardFrom(outsideHouse, { azimuth: 0, distance: 0 });
    expect(middle.azimuth).toBeCloseTo(0);
    expect(middle.distance).toBeCloseTo(0.6);
    // Something at the bottom edge of the map is behind them.
    expect(Math.abs(heardFrom(outsideHouse, { azimuth: 180, distance: 1 }).azimuth)).toBeCloseTo(
      180,
    );
    // Something to the right of the house is ahead and to the right.
    const right = heardFrom(outsideHouse, { azimuth: 90, distance: 0.8 });
    expect(right.azimuth).toBeGreaterThan(45);
    expect(right.azimuth).toBeLessThan(90);
    expect(heardFrom(inHouse, { azimuth: 90, distance: 0.8 })).toEqual({
      azimuth: 90,
      distance: 0.8,
    });
  });

  it('hears a fire inside the house ahead and muffled', () => {
    const fire = point(-30, 0.25, outsideHouse, 0.15);
    expect(Math.abs(fire.pan)).toBeLessThan(0.2);
    expect(fire.cutoffHz).toBe(SCENES.house.walls!.cutoffHz);
  });

  it('keeps rain all around a listener who steps outside', () => {
    const rain = (space: SpaceState) => point(0, 0.72, space, 1);
    expect(rain(outsideHouse).gain).toBeCloseTo(rain(open).gain);
    expect(rain(outsideHouse).cutoffHz).toBeCloseTo(rain(open).cutoffHz);
  });
});

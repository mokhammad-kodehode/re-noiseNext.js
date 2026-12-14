import {
  defaultPlacement,
  normalizeAzimuth,
  normalizePlacement,
  placementOf,
  placementToPoint,
  pointToPlacement,
  samePlacement,
} from '../space';

describe('placements', () => {
  it('wraps angles into (-180, 180]', () => {
    expect([0, 90, 180, -180, 270, -270, 540].map(normalizeAzimuth)).toEqual([
      0, 90, 180, 180, -90, 90, 180,
    ]);
    expect(normalizeAzimuth(359.6)).toBeCloseTo(-0.4);
    expect(normalizeAzimuth(Number.NaN)).toBe(0);
  });

  it('rounds to whole degrees and hundredths and clamps the distance', () => {
    expect(normalizePlacement({ azimuth: -179.6, distance: 1.7 })).toEqual({
      azimuth: 180,
      distance: 1,
    });
    expect(normalizePlacement({ azimuth: 12.4, distance: 0.333 })).toEqual({
      azimuth: 12,
      distance: 0.33,
    });
  });

  it('converts between map points and placements', () => {
    const right = placementToPoint({ azimuth: 90, distance: 0.5 });
    expect(right.x).toBeCloseTo(0.5);
    expect(right.y).toBeCloseTo(0);
    expect(pointToPlacement(0, -0.8)).toEqual({ azimuth: 180, distance: 0.8 });
    expect(pointToPlacement(-0.3, 0.3).azimuth).toBe(-45);
    expect(pointToPlacement(0, 0)).toEqual({ azimuth: 0, distance: 0 });
    expect(pointToPlacement(3, 4).distance).toBe(1);
  });

  it('falls back to the default placement of the sound', () => {
    expect(placementOf({ soundId: 'fireplace' })).toEqual(defaultPlacement('fireplace'));
    expect(
      placementOf({ soundId: 'fireplace', placement: { azimuth: 10, distance: 0.1 } }),
    ).toEqual({ azimuth: 10, distance: 0.1 });
  });

  it('compares placements across the ±180 seam', () => {
    expect(samePlacement({ azimuth: 180, distance: 0.5 }, { azimuth: -179.5, distance: 0.5 })).toBe(
      true,
    );
    expect(samePlacement({ azimuth: 0, distance: 0.5 }, { azimuth: 5, distance: 0.5 })).toBe(false);
  });
});

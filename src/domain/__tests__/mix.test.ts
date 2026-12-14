import { clampVolume, createId, normalizeMixName, parseStoredMix, sameLayers } from '../mix';
import { DEFAULT_SPACE } from '../scenes';

describe('mix helpers', () => {
  it('clamps volumes and treats NaN as silence', () => {
    expect(clampVolume(-1)).toBe(0);
    expect(clampVolume(2)).toBe(1);
    expect(clampVolume(Number.NaN)).toBe(0);
    expect(clampVolume(0.4)).toBe(0.4);
  });

  it('normalizes names', () => {
    expect(normalizeMixName('  a\n\tb  ')).toBe('a b');
    expect(normalizeMixName('x'.repeat(100))).toHaveLength(40);
  });

  it('compares layers with a small tolerance', () => {
    expect(
      sameLayers([{ soundId: 'rain', volume: 0.5 }], [{ soundId: 'rain', volume: 0.501 }]),
    ).toBe(true);
    expect(sameLayers([{ soundId: 'rain', volume: 0.5 }], [{ soundId: 'sea', volume: 0.5 }])).toBe(
      false,
    );
    expect(sameLayers([], [{ soundId: 'sea', volume: 0.5 }])).toBe(false);
  });

  it('validates stored mixes', () => {
    const good = {
      id: 'a1',
      name: ' Night ',
      layers: [{ soundId: 'rain', volume: 0.5 }],
      createdAt: 1,
    };
    // Saved before 3D: no scene, so the open air.
    expect(parseStoredMix(good)).toEqual({ ...good, name: 'Night', space: DEFAULT_SPACE });
    expect(parseStoredMix({ ...good, layers: [{ soundId: 'gone', volume: 1 }] })).toBeNull();
    expect(parseStoredMix({ ...good, name: '   ' })).toBeNull();
    expect(parseStoredMix({ id: 'x' })).toBeNull();
    expect(parseStoredMix(null)).toBeNull();
  });

  it('keeps placements and the scene of stored mixes', () => {
    const mix = parseStoredMix({
      id: 'a2',
      name: 'Cabin',
      layers: [
        { soundId: 'fireplace', volume: 0.6, placement: { azimuth: 540.4, distance: 0.104 } },
        { soundId: 'rain', volume: 0.5, placement: 'broken' },
      ],
      space: { scene: 'house', inside: false },
      createdAt: 2,
    });
    expect(mix?.layers).toEqual([
      { soundId: 'fireplace', volume: 0.6, placement: { azimuth: 180, distance: 0.1 } },
      { soundId: 'rain', volume: 0.5 },
    ]);
    expect(mix?.space).toEqual({ scene: 'house', inside: false });
    expect(parseStoredMix({ ...mix, space: { scene: 'moon', inside: true } })?.space).toEqual(
      DEFAULT_SPACE,
    );
  });

  it('notices moved sounds when comparing layers', () => {
    const rain = { soundId: 'rain', volume: 0.5 } as const;
    // Rain's default place, spelled out, is the same as no place.
    expect(sameLayers([rain], [{ ...rain, placement: { azimuth: 0, distance: 0.72 } }])).toBe(true);
    expect(sameLayers([rain], [{ ...rain, placement: { azimuth: 90, distance: 0.72 } }])).toBe(
      false,
    );
  });

  it('creates unique ids', () => {
    const ids = new Set(Array.from({ length: 500 }, () => createId(1_700_000_000_000)));
    expect(ids.size).toBe(500);
  });
});

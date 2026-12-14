import { clampVolume, createId, normalizeMixName, parseStoredMix, sameLayers } from '../mix';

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
    expect(parseStoredMix(good)).toEqual({ ...good, name: 'Night' });
    expect(parseStoredMix({ ...good, layers: [{ soundId: 'gone', volume: 1 }] })).toBeNull();
    expect(parseStoredMix({ ...good, name: '   ' })).toBeNull();
    expect(parseStoredMix({ id: 'x' })).toBeNull();
    expect(parseStoredMix(null)).toBeNull();
  });

  it('creates unique ids', () => {
    const ids = new Set(Array.from({ length: 500 }, () => createId(1_700_000_000_000)));
    expect(ids.size).toBe(500);
  });
});

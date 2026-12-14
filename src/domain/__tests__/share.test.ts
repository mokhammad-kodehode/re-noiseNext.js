import { MAX_LAYERS } from '../mix';
import { DEFAULT_SPACE } from '../scenes';
import { decodeMix, encodeMix } from '../share';
import { defaultPlacement } from '../space';

describe('share links', () => {
  it('round-trips a mix with a name', () => {
    const params = encodeMix(
      [
        { soundId: 'rain', volume: 0.7 },
        { soundId: 'fireplace', volume: 0.355 },
      ],
      DEFAULT_SPACE,
      '  Rainy   night ',
    );
    expect(params).toEqual({ s: 'rain:70,fireplace:36', n: 'Rainy night' });
    expect(decodeMix(params)).toEqual({
      name: 'Rainy night',
      layers: [
        { soundId: 'rain', volume: 0.7 },
        { soundId: 'fireplace', volume: 0.36 },
      ],
      space: DEFAULT_SPACE,
      skipped: 0,
    });
  });

  it('omits an empty name', () => {
    expect(encodeMix([{ soundId: 'sea', volume: 1 }], DEFAULT_SPACE, '   ')).toEqual({
      s: 'sea:100',
    });
  });

  it('skips unknown sounds, malformed entries and duplicates but keeps the rest', () => {
    const decoded = decodeMix({ s: 'rain:50,future-sound:40,<script>,rain:10,sea:999' });
    expect(decoded).toEqual({
      name: null,
      layers: [
        { soundId: 'rain', volume: 0.5 },
        { soundId: 'sea', volume: 1 },
      ],
      space: DEFAULT_SPACE,
      skipped: 3,
    });
  });

  it('rejects links with nothing playable', () => {
    expect(decodeMix({})).toBeNull();
    expect(decodeMix({ s: '' })).toBeNull();
    expect(decodeMix({ s: 'nope:10' })).toBeNull();
    expect(decodeMix({ s: 'rain:50'.repeat(200) })).toBeNull();
  });

  it('uses the first value when router params repeat', () => {
    expect(decodeMix({ s: ['rain:20', 'sea:20'], n: ['A', 'B'] })?.name).toBe('A');
  });

  it(`caps the mix at ${MAX_LAYERS} sounds`, () => {
    const s = [
      'rain',
      'rain-heavy',
      'rain-umbrella',
      'thunderstorm',
      'thunder',
      'thunder-crack',
      'fireplace',
      'bonfire',
      'campfire',
      'magma',
      'volcano',
      'sea',
    ]
      .map((id) => `${id}:50`)
      .join(',');
    const decoded = decodeMix({ s });
    expect(decoded?.layers).toHaveLength(MAX_LAYERS);
    expect(decoded?.skipped).toBe(2);
  });

  it('carries moved sounds and the scene', () => {
    const params = encodeMix(
      [
        { soundId: 'rain', volume: 0.7 },
        { soundId: 'fireplace', volume: 0.5, placement: { azimuth: 120, distance: 0.1 } },
        { soundId: 'cat', volume: 0.3, placement: { azimuth: -135, distance: 0.42 } },
      ],
      { scene: 'house', inside: true },
    );
    expect(params).toEqual({ s: 'rain:70,fireplace:50:120:10,cat:30:-135:42', sp: 'house-in' });
    expect(decodeMix(params)).toEqual({
      name: null,
      layers: [
        { soundId: 'rain', volume: 0.7 },
        { soundId: 'fireplace', volume: 0.5, placement: { azimuth: 120, distance: 0.1 } },
        { soundId: 'cat', volume: 0.3, placement: { azimuth: -135, distance: 0.42 } },
      ],
      space: { scene: 'house', inside: true },
      skipped: 0,
    });
  });

  it('leaves sounds in their default place out of the link', () => {
    const fireplace = { soundId: 'fireplace', volume: 0.5 } as const;
    const home = defaultPlacement('fireplace');
    expect(encodeMix([{ ...fireplace, placement: home }]).s).toBe('fireplace:50');
  });

  it('writes inside and outside only for scenes with walls', () => {
    const layers = [{ soundId: 'rain', volume: 0.5 }] as const;
    expect(encodeMix(layers, { scene: 'cave', inside: false }).sp).toBe('cave-out');
    expect(encodeMix(layers, { scene: 'open', inside: false }).sp).toBeUndefined();
    expect(decodeMix({ s: 'rain:50', sp: 'tent' })?.space).toEqual({ scene: 'tent', inside: true });
  });

  it('plays links from newer versions with what it understands', () => {
    const decoded = decodeMix({ s: 'rain:50:400:250,sea:40:x:1', sp: 'spaceship-in' });
    expect(decoded).toEqual({
      name: null,
      // Out-of-range places are wrapped and clamped rather than rejected.
      layers: [{ soundId: 'rain', volume: 0.5, placement: { azimuth: 40, distance: 1 } }],
      space: DEFAULT_SPACE,
      skipped: 1,
    });
  });
});

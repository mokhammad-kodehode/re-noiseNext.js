import { MAX_LAYERS } from '../mix';
import { decodeMix, encodeMix } from '../share';

describe('share links', () => {
  it('round-trips a mix with a name', () => {
    const params = encodeMix(
      [
        { soundId: 'rain', volume: 0.7 },
        { soundId: 'fireplace', volume: 0.355 },
      ],
      '  Rainy   night ',
    );
    expect(params).toEqual({ s: 'rain:70,fireplace:36', n: 'Rainy night' });
    expect(decodeMix(params)).toEqual({
      name: 'Rainy night',
      layers: [
        { soundId: 'rain', volume: 0.7 },
        { soundId: 'fireplace', volume: 0.36 },
      ],
      skipped: 0,
    });
  });

  it('omits an empty name', () => {
    expect(encodeMix([{ soundId: 'sea', volume: 1 }], '   ')).toEqual({ s: 'sea:100' });
  });

  it('skips unknown sounds, malformed entries and duplicates but keeps the rest', () => {
    const decoded = decodeMix({ s: 'rain:50,future-sound:40,<script>,rain:10,sea:999' });
    expect(decoded).toEqual({
      name: null,
      layers: [
        { soundId: 'rain', volume: 0.5 },
        { soundId: 'sea', volume: 1 },
      ],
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
});

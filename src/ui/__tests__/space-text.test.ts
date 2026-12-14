import { en } from '@/i18n/en';
import { ru } from '@/i18n/ru';

import { describePlacement, describeSpace } from '../space-text';

const house = { scene: 'house', inside: true } as const;

describe('space descriptions', () => {
  it('names the scene and the side of the walls', () => {
    expect(describeSpace({ scene: 'open', inside: false }, en)).toBe('Open air');
    expect(describeSpace(house, en)).toBe('House · inside');
    expect(describeSpace({ scene: 'cave', inside: false }, ru)).toBe('Пещера · снаружи');
  });

  it('describes where a sound is', () => {
    expect(describePlacement('fireplace', { azimuth: -40, distance: 0.2 }, house, en)).toBe(
      'ahead and left, close, in the house',
    );
    expect(describePlacement('owl', { azimuth: 170, distance: 0.9 }, house, ru)).toBe(
      'сзади, далеко, снаружи',
    );
    expect(
      describePlacement(
        'clock',
        { azimuth: 95, distance: 0.5 },
        { scene: 'open', inside: true },
        en,
      ),
    ).toBe('to the right, not far');
  });

  it('does not give a direction to sounds that are all around', () => {
    expect(describePlacement('rain', { azimuth: 90, distance: 0.7 }, house, en)).toBe(
      'all around, far away, outside',
    );
  });

  it('describes places from where a listener outside stands', () => {
    // The fire is in the middle of the house, straight ahead of someone in the yard.
    expect(
      describePlacement(
        'fireplace',
        { azimuth: 0, distance: 0 },
        { scene: 'house', inside: false },
        en,
      ),
    ).toBe('ahead, not far, in the house');
  });
});

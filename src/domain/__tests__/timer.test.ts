import { fadeOutDuration, formatDuration } from '../timer';

describe('timer helpers', () => {
  it('fades over 10% of the timer within 10 s .. 60 s', () => {
    expect(fadeOutDuration(15 * 60_000)).toBe(60_000);
    expect(fadeOutDuration(5 * 60_000)).toBe(30_000);
    expect(fadeOutDuration(60_000)).toBe(10_000);
    expect(fadeOutDuration(5_000)).toBe(5_000);
  });

  it('formats remaining time', () => {
    expect(formatDuration(754_000)).toBe('12:34');
    expect(formatDuration(4_354_000)).toBe('1:12:34');
    expect(formatDuration(500)).toBe('0:01');
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(-5)).toBe('0:00');
  });
});

import { isPlaybackIntended } from '../status';

describe('isPlaybackIntended', () => {
  it('keeps a buffering native player counted as playing', () => {
    expect(isPlaybackIntended({ playing: false, isBuffering: true, paused: true }, 'ios')).toBe(
      true,
    );
    expect(
      isPlaybackIntended({ playing: true, isBuffering: false, paused: false }, 'android'),
    ).toBe(true);
  });

  it('reports a real native pause', () => {
    expect(isPlaybackIntended({ playing: false, isBuffering: false, paused: true }, 'ios')).toBe(
      false,
    );
  });

  it('uses the media element flag on web, where playing lags behind play()', () => {
    expect(isPlaybackIntended({ playing: false, isBuffering: false, paused: false }, 'web')).toBe(
      true,
    );
    expect(isPlaybackIntended({ playing: false, isBuffering: false, paused: true }, 'web')).toBe(
      false,
    );
  });
});

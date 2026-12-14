import { MAX_LAYERS } from '@/domain/mix';
import { SOUNDS, type SoundId } from '@/domain/sounds';

import { FADE, loudness, MixEngine } from '../engine';
import type { AudioBackend, NowPlayingInfo, PlayerHandle } from '../types';

class FakePlayer implements PlayerHandle {
  volume = 0;
  playing = false;
  released = false;
  nowPlaying: NowPlayingInfo | null = null;
  private listeners = new Set<(playing: boolean) => void>();

  constructor(readonly soundId: SoundId) {}

  setVolume(volume: number) {
    this.volume = volume;
  }
  play() {
    this.setPlaying(true);
  }
  pause() {
    this.setPlaying(false);
  }
  release() {
    this.released = true;
  }
  onPlayingChange(listener: (playing: boolean) => void) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  setNowPlaying(info: NowPlayingInfo | null) {
    this.nowPlaying = info;
  }
  /** What the OS does when the lock-screen button or an interruption hits this player. */
  setPlaying(playing: boolean) {
    this.playing = playing;
    for (const listener of this.listeners) listener(playing);
  }
}

function setup() {
  const players: FakePlayer[] = [];
  const backend: AudioBackend = {
    prepareSession: jest.fn(() => Promise.resolve()),
    createPlayer: (soundId) => {
      const player = new FakePlayer(soundId);
      players.push(player);
      return player;
    },
  };
  const engine = new MixEngine({
    backend,
    describe: (state) => ({
      title: state.layers.map((l) => l.soundId).join(' + '),
      artist: 'test',
    }),
  });
  const live = (soundId: SoundId) => players.filter((p) => p.soundId === soundId && !p.released);
  const only = (soundId: SoundId) => {
    const found = live(soundId);
    expect(found).toHaveLength(1);
    return found[0]!;
  };
  return { engine, backend, players, live, only };
}

const settle = (ms = 2000) => jest.advanceTimersByTime(ms);

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('MixEngine', () => {
  it('starts playing when the first sound is added and fades it in', () => {
    const { engine, only, backend } = setup();
    expect(engine.toggleSound('rain')).toBe('added');
    const rain = only('rain');

    expect(engine.state.isPlaying).toBe(true);
    expect(rain.playing).toBe(true);
    expect(rain.volume).toBe(0);
    expect(backend.prepareSession).toHaveBeenCalled();

    settle(FADE.play / 2);
    expect(rain.volume).toBeGreaterThan(0);
    expect(rain.volume).toBeLessThan(loudness(0.7));
    settle();
    expect(rain.volume).toBeCloseTo(loudness(0.7));
  });

  it('scales the whole mix by the master volume instead of overwriting it', () => {
    const { engine, only } = setup();
    engine.addSound('rain', 0.8);
    engine.addSound('sea', 0.4);
    settle();
    engine.setMasterVolume(0.5);
    expect(only('rain').volume).toBeCloseTo(loudness(0.4));
    expect(only('sea').volume).toBeCloseTo(loudness(0.2));
    expect(engine.state.layers.map((l) => l.volume)).toEqual([0.8, 0.4]);
  });

  it('fades out before pausing and fades back in on play', () => {
    const { engine, only } = setup();
    engine.addSound('rain');
    settle();
    const rain = only('rain');

    engine.pause();
    expect(engine.state.isPlaying).toBe(false);
    expect(rain.playing).toBe(true);
    settle();
    expect(rain.playing).toBe(false);
    expect(rain.volume).toBe(0);

    engine.play();
    expect(rain.playing).toBe(true);
    settle();
    expect(rain.volume).toBeCloseTo(loudness(0.7));
  });

  it('resumes smoothly when play is pressed during the pause fade', () => {
    const { engine, only } = setup();
    engine.addSound('rain');
    settle();
    engine.pause();
    settle(FADE.pause / 2);
    engine.play();
    settle();
    expect(only('rain').playing).toBe(true);
    expect(only('rain').volume).toBeCloseTo(loudness(0.7));
  });

  it('fades a removed sound out, releases it, and stops when the mix is empty', () => {
    const { engine, players, live } = setup();
    engine.addSound('rain');
    engine.addSound('sea');
    settle();

    expect(engine.toggleSound('rain')).toBe('removed');
    expect(live('rain')[0]?.released).toBe(false);
    settle();
    expect(live('rain')).toHaveLength(0);
    expect(engine.state.isPlaying).toBe(true);

    engine.removeSound('sea');
    settle();
    expect(engine.state).toMatchObject({ layers: [], isPlaying: false, origin: null });
    expect(players.every((p) => p.released)).toBe(true);
  });

  it('refuses sounds over the limit', () => {
    const { engine } = setup();
    for (const sound of SOUNDS.slice(0, MAX_LAYERS)) engine.addSound(sound.id);
    expect(engine.toggleSound(SOUNDS[MAX_LAYERS]!.id)).toBe('limit');
    expect(engine.state.layers).toHaveLength(MAX_LAYERS);
  });

  it('crossfades into a loaded mix and keeps its origin', () => {
    const { engine, only, live } = setup();
    engine.addSound('rain');
    settle();
    const oldRain = only('rain');

    engine.loadMix(
      [
        { soundId: 'rain', volume: 0.3 },
        { soundId: 'fireplace', volume: 0.6 },
      ],
      { kind: 'preset', id: 'cabin', name: 'Cabin', layers: [] },
    );
    expect(engine.state.origin).toMatchObject({ kind: 'preset', name: 'Cabin' });
    expect(engine.state.origin?.layers).toHaveLength(2);
    expect(live('rain')).toHaveLength(2);

    settle(FADE.mixSwap + 100);
    expect(oldRain.released).toBe(true);
    expect(only('rain').volume).toBeCloseTo(loudness(0.3));
    expect(only('fireplace').volume).toBeCloseTo(loudness(0.6));
  });

  it('restores a session silently and creates players only on play', () => {
    const { engine, players, only } = setup();
    engine.restore({
      layers: [{ soundId: 'river', volume: 0.5 }],
      masterVolume: 0.8,
      origin: null,
    });
    expect(players).toHaveLength(0);
    expect(engine.state.isPlaying).toBe(false);

    engine.play();
    settle();
    expect(only('river').volume).toBeCloseTo(loudness(0.4));
  });

  describe('sleep timer', () => {
    it('fades out over the last part and pauses at the end', () => {
      const { engine, only } = setup();
      engine.addSound('rain');
      settle();
      engine.startTimer(10 * 60_000);
      const { fadeMs, endsAt } = engine.state.timer!;
      expect(fadeMs).toBe(60_000);

      jest.advanceTimersByTime(10 * 60_000 - fadeMs - 1000);
      expect(only('rain').volume).toBeCloseTo(loudness(0.7));
      jest.advanceTimersByTime(1000 + fadeMs / 2);
      expect(only('rain').volume).toBeLessThan(loudness(0.7) * 0.6);
      expect(Date.now()).toBeLessThan(endsAt);

      jest.advanceTimersByTime(fadeMs / 2 + 100);
      expect(engine.state.isPlaying).toBe(false);
      expect(engine.state.timer).toBeNull();
      expect(only('rain').playing).toBe(false);
    });

    it('treats play during the fade-out as "keep going"', () => {
      const { engine, only } = setup();
      engine.addSound('rain');
      engine.startTimer(60_000);
      jest.advanceTimersByTime(55_000);
      engine.play();
      expect(engine.state.timer).toBeNull();
      settle();
      expect(only('rain').volume).toBeCloseTo(loudness(0.7));
      jest.advanceTimersByTime(60_000);
      expect(engine.state.isPlaying).toBe(true);
    });

    it('restores the volume when cancelled mid-fade', () => {
      const { engine, only } = setup();
      engine.addSound('rain');
      engine.startTimer(60_000);
      jest.advanceTimersByTime(55_000);
      engine.cancelTimer();
      settle();
      expect(only('rain').volume).toBeCloseTo(loudness(0.7));
      expect(engine.state.isPlaying).toBe(true);
    });
  });

  describe('lock screen', () => {
    it('gives the controls to the first sound and hands them over when it is removed', () => {
      const { engine, only } = setup();
      engine.addSound('rain');
      engine.addSound('sea');
      expect(only('rain').nowPlaying?.title).toBe('rain + sea');
      expect(only('sea').nowPlaying).toBeNull();

      engine.removeSound('rain');
      expect(only('sea').nowPlaying?.title).toBe('sea');
    });

    it('mirrors a pause and a play from the lock screen onto the whole mix', () => {
      const { engine, only } = setup();
      engine.addSound('rain');
      engine.addSound('sea');
      settle();

      only('rain').setPlaying(false); // lock-screen pause acts on the leader only
      expect(engine.state.isPlaying).toBe(false);
      expect(only('sea').playing).toBe(false);

      only('rain').setPlaying(true);
      expect(engine.state.isPlaying).toBe(true);
      expect(only('sea').playing).toBe(true);
      settle();
      expect(only('sea').volume).toBeCloseTo(loudness(0.7));
    });

    it('ignores reports from players that are not the leader', () => {
      const { engine, only } = setup();
      engine.addSound('rain');
      engine.addSound('sea');
      settle();
      only('sea').setPlaying(false);
      expect(engine.state.isPlaying).toBe(true);
    });
  });
});

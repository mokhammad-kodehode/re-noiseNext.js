import { roomFor, voiceAcoustics, type VoiceAcoustics } from '@/domain/acoustics';
import { MAX_LAYERS } from '@/domain/mix';
import { SCENES, type Room } from '@/domain/scenes';
import { getSound, SOUNDS, type SoundId } from '@/domain/sounds';
import { defaultPlacement, type Placement } from '@/domain/space';

import { FADE, loudness, MixEngine } from '../engine';
import type { AudioBackend, NowPlayingInfo, TransportRequest, VoiceHandle } from '../types';

class FakeVoice implements VoiceHandle {
  gain = 0;
  acoustics: VoiceAcoustics | null = null;
  lastRampMs = -1;
  released = false;

  constructor(readonly soundId: SoundId) {}

  setGain(gain: number) {
    this.gain = gain;
  }
  setAcoustics(acoustics: VoiceAcoustics, rampMs: number) {
    this.acoustics = acoustics;
    this.lastRampMs = rampMs;
  }
  release() {
    this.released = true;
  }
}

class FakeBackend implements AudioBackend {
  readonly spatial = true;
  voices: FakeVoice[] = [];
  running = false;
  room: Room | null = null;
  roomRampMs = -1;
  nowPlaying: NowPlayingInfo | null = null;
  nowPlayingState = false;
  prepareSession = jest.fn(() => Promise.resolve());
  private listeners = new Set<(request: TransportRequest) => void>();

  createVoice(soundId: SoundId) {
    const voice = new FakeVoice(soundId);
    this.voices.push(voice);
    return voice;
  }
  setRunning(running: boolean) {
    this.running = running;
  }
  setRoom(room: Room, rampMs: number) {
    this.room = room;
    this.roomRampMs = rampMs;
  }
  setNowPlaying(info: NowPlayingInfo | null, playing: boolean) {
    this.nowPlaying = info;
    this.nowPlayingState = playing;
  }
  onTransportRequest(listener: (request: TransportRequest) => void) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  /** What the OS does on a lock-screen button, a headphone click or a phone call. */
  request(request: TransportRequest) {
    for (const listener of this.listeners) listener(request);
  }
}

function setup() {
  const backend = new FakeBackend();
  const engine = new MixEngine({
    backend,
    describe: (state) => ({
      title: state.layers.map((l) => l.soundId).join(' + '),
      artist: 'test',
    }),
  });
  const live = (soundId: SoundId) =>
    backend.voices.filter((v) => v.soundId === soundId && !v.released);
  const only = (soundId: SoundId) => {
    const found = live(soundId);
    expect(found).toHaveLength(1);
    return found[0]!;
  };
  return { engine, backend, live, only };
}

const settle = (ms = 2000) => jest.advanceTimersByTime(ms);

const heardAt = (
  soundId: SoundId,
  placement: Placement,
  space = { scene: 'open', inside: true } as const,
) => voiceAcoustics({ placement, spread: getSound(soundId).space.spread, space });

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('MixEngine', () => {
  it('starts playing when the first sound is added and fades it in', () => {
    const { engine, only, backend } = setup();
    expect(engine.toggleSound('rain')).toBe('added');
    const rain = only('rain');

    expect(engine.state.isPlaying).toBe(true);
    expect(backend.running).toBe(true);
    expect(rain.gain).toBe(0);
    expect(backend.prepareSession).toHaveBeenCalled();

    settle(FADE.play / 2);
    expect(rain.gain).toBeGreaterThan(0);
    expect(rain.gain).toBeLessThan(loudness(0.7));
    settle();
    expect(rain.gain).toBeCloseTo(loudness(0.7));
  });

  it('scales the whole mix by the master volume instead of overwriting it', () => {
    const { engine, only } = setup();
    engine.addSound('rain', 0.8);
    engine.addSound('sea', 0.4);
    settle();
    engine.setMasterVolume(0.5);
    expect(only('rain').gain).toBeCloseTo(loudness(0.4));
    expect(only('sea').gain).toBeCloseTo(loudness(0.2));
    expect(engine.state.layers.map((l) => l.volume)).toEqual([0.8, 0.4]);
  });

  it('fades out before freezing the output, and fades back in on play', () => {
    const { engine, only, backend } = setup();
    engine.addSound('rain');
    settle();
    const rain = only('rain');

    engine.pause();
    expect(engine.state.isPlaying).toBe(false);
    expect(backend.running).toBe(true);
    settle();
    expect(backend.running).toBe(false);
    expect(rain.gain).toBe(0);

    engine.play();
    expect(backend.running).toBe(true);
    settle();
    expect(rain.gain).toBeCloseTo(loudness(0.7));
  });

  it('resumes smoothly when play is pressed during the pause fade', () => {
    const { engine, only, backend } = setup();
    engine.addSound('rain');
    settle();
    engine.pause();
    settle(FADE.pause / 2);
    engine.play();
    settle();
    expect(backend.running).toBe(true);
    expect(only('rain').gain).toBeCloseTo(loudness(0.7));
  });

  it('fades a removed sound out, releases it, and stops when the mix is empty', () => {
    const { engine, backend, live } = setup();
    engine.addSound('rain');
    engine.addSound('sea');
    settle();

    expect(engine.toggleSound('rain')).toBe('removed');
    expect(live('rain')[0]?.released).toBe(false);
    settle();
    expect(live('rain')).toHaveLength(0);
    expect(engine.state.isPlaying).toBe(true);

    engine.removeSound('sea');
    expect(backend.running).toBe(true);
    settle();
    expect(engine.state).toMatchObject({ layers: [], isPlaying: false, origin: null });
    expect(backend.voices.every((v) => v.released)).toBe(true);
    expect(backend.running).toBe(false);
  });

  it('refuses sounds over the limit', () => {
    const { engine } = setup();
    for (const sound of SOUNDS.slice(0, MAX_LAYERS)) engine.addSound(sound.id);
    expect(engine.toggleSound(SOUNDS[MAX_LAYERS]!.id)).toBe('limit');
    expect(engine.state.layers).toHaveLength(MAX_LAYERS);
  });

  it('crossfades into a loaded mix and keeps its origin and scene', () => {
    const { engine, only, live, backend } = setup();
    engine.addSound('rain');
    settle();
    const oldRain = only('rain');

    engine.loadMix(
      [
        { soundId: 'rain', volume: 0.3 },
        { soundId: 'fireplace', volume: 0.6 },
      ],
      { kind: 'preset', id: 'cabin', name: 'Cabin' },
      { space: { scene: 'house', inside: true } },
    );
    expect(engine.state.origin).toMatchObject({
      kind: 'preset',
      name: 'Cabin',
      space: { scene: 'house', inside: true },
    });
    expect(engine.state.origin?.layers).toHaveLength(2);
    expect(live('rain')).toHaveLength(2);
    expect(backend.room).toBe(SCENES.house.inside);

    settle(FADE.mixSwap + 100);
    expect(oldRain.released).toBe(true);
    expect(only('rain').gain).toBeCloseTo(loudness(0.3));
    expect(only('fireplace').gain).toBeCloseTo(loudness(0.6));
  });

  it('restores a session silently and creates voices only on play', () => {
    const { engine, backend, only } = setup();
    engine.restore({
      layers: [{ soundId: 'river', volume: 0.5 }],
      masterVolume: 0.8,
      origin: null,
      space: { scene: 'tent', inside: true },
    });
    expect(backend.voices).toHaveLength(0);
    expect(engine.state.isPlaying).toBe(false);
    expect(engine.state.space.scene).toBe('tent');

    engine.play();
    settle();
    expect(only('river').gain).toBeCloseTo(loudness(0.4));
    expect(backend.room).toBe(SCENES.tent.inside);
  });

  it('clears with a short fade and then freezes the output', () => {
    const { engine, backend } = setup();
    engine.addSound('rain');
    settle();
    engine.clear();
    expect(backend.running).toBe(true);
    settle();
    expect(backend.running).toBe(false);
    expect(backend.voices.every((v) => v.released)).toBe(true);
    expect(backend.nowPlaying).toBeNull();
  });

  describe('space', () => {
    it('places a new sound where it sits by default', () => {
      const { engine, only } = setup();
      engine.addSound('fireplace');
      expect(only('fireplace').acoustics).toEqual(
        heardAt('fireplace', defaultPlacement('fireplace')),
      );
      expect(only('fireplace').lastRampMs).toBe(0);
    });

    it('moves a sound and remembers where it was put', () => {
      const { engine, only } = setup();
      engine.addSound('clock');
      engine.setLayerPlacement('clock', { azimuth: -90.4, distance: 0.333 });

      expect(engine.state.layers[0]?.placement).toEqual({ azimuth: -90, distance: 0.33 });
      expect(only('clock').acoustics).toEqual(heardAt('clock', { azimuth: -90, distance: 0.33 }));
      expect(only('clock').acoustics!.pan).toBeLessThan(-0.9);
      expect(only('clock').lastRampMs).toBe(FADE.move);

      engine.resetPlacements();
      expect(engine.state.layers[0]?.placement).toBeUndefined();
      expect(only('clock').acoustics).toEqual(heardAt('clock', defaultPlacement('clock')));
    });

    it('re-renders every sound and the echo when the listener steps inside', () => {
      const { engine, only, backend } = setup();
      engine.addSound('rain');
      engine.addSound('fireplace');
      expect(backend.room).toBe(SCENES.open.outside);
      const openRain = only('rain').acoustics!;

      engine.setSpace({ scene: 'house' });
      expect(engine.state.space).toEqual({ scene: 'house', inside: true });
      expect(backend.room).toBe(roomFor({ scene: 'house', inside: true }));
      expect(backend.roomRampMs).toBe(FADE.space);
      expect(only('rain').lastRampMs).toBe(FADE.space);
      // Rain is outside the walls now: muffled.
      expect(only('rain').acoustics!.cutoffHz).toBe(SCENES.house.walls!.cutoffHz);
      expect(only('rain').acoustics!.gain).toBeLessThan(openRain.gain);

      engine.setSpace({ inside: false });
      // Out in the rain; the fireplace is behind the walls.
      expect(only('rain').acoustics!.cutoffHz).toBeGreaterThan(SCENES.house.walls!.cutoffHz);
      expect(only('fireplace').acoustics!.cutoffHz).toBe(SCENES.house.walls!.cutoffHz);
    });
  });

  describe('sleep timer', () => {
    it('fades out over the last part and pauses at the end', () => {
      const { engine, only, backend } = setup();
      engine.addSound('rain');
      settle();
      engine.startTimer(10 * 60_000);
      const { fadeMs, endsAt } = engine.state.timer!;
      expect(fadeMs).toBe(60_000);

      jest.advanceTimersByTime(10 * 60_000 - fadeMs - 1000);
      expect(only('rain').gain).toBeCloseTo(loudness(0.7));
      jest.advanceTimersByTime(1000 + fadeMs / 2);
      expect(only('rain').gain).toBeLessThan(loudness(0.7) * 0.6);
      expect(Date.now()).toBeLessThan(endsAt);

      jest.advanceTimersByTime(fadeMs / 2 + 100);
      expect(engine.state.isPlaying).toBe(false);
      expect(engine.state.timer).toBeNull();
      expect(backend.running).toBe(false);
    });

    it('treats play during the fade-out as "keep going"', () => {
      const { engine, only } = setup();
      engine.addSound('rain');
      engine.startTimer(60_000);
      jest.advanceTimersByTime(55_000);
      engine.play();
      expect(engine.state.timer).toBeNull();
      settle();
      expect(only('rain').gain).toBeCloseTo(loudness(0.7));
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
      expect(only('rain').gain).toBeCloseTo(loudness(0.7));
      expect(engine.state.isPlaying).toBe(true);
    });
  });

  describe('lock screen', () => {
    it('shows the mix and its state, and hides when the mix is empty', () => {
      const { engine, backend } = setup();
      engine.addSound('rain');
      engine.addSound('sea');
      expect(backend.nowPlaying?.title).toBe('rain + sea');
      expect(backend.nowPlayingState).toBe(true);

      engine.pause();
      expect(backend.nowPlaying?.title).toBe('rain + sea');
      expect(backend.nowPlayingState).toBe(false);

      engine.clear();
      expect(backend.nowPlaying).toBeNull();
    });

    it('follows play and pause from the lock screen, headphones or a call', () => {
      const { engine, backend, only } = setup();
      engine.addSound('rain');
      settle();

      backend.request('pause');
      expect(engine.state.isPlaying).toBe(false);
      settle();
      expect(backend.running).toBe(false);

      backend.request('play');
      expect(engine.state.isPlaying).toBe(true);
      expect(backend.running).toBe(true);
      settle();
      expect(only('rain').gain).toBeCloseTo(loudness(0.7));
    });

    it('stops listening after dispose', () => {
      const { engine, backend } = setup();
      engine.addSound('rain');
      engine.dispose();
      backend.request('play');
      expect(backend.running).toBe(false);
    });
  });
});

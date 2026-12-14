import { roomFor, voiceAcoustics } from '@/domain/acoustics';

import { createGraphBackend, loopWindow } from '../graph-backend';

type Recorded = { kind: string; node: any };

jest.mock('react-native-audio-api', () => {
  const mock = jest.requireActual('react-native-audio-api/mock');
  const contexts: any[] = [];
  class RecordingContext extends mock.AudioContext {
    nodes: { kind: string; node: unknown }[] = [];
    decoded: unknown[] = [];
    constructor(options: unknown) {
      super(options);
      contexts.push(this);
    }
    private record<T>(kind: string, node: T): T {
      this.nodes.push({ kind, node });
      return node;
    }
    createGain() {
      return this.record('gain', super.createGain());
    }
    createBiquadFilter() {
      return this.record('biquad', super.createBiquadFilter());
    }
    createStereoPanner() {
      return this.record('panner', super.createStereoPanner());
    }
    createConvolver() {
      return this.record('convolver', super.createConvolver());
    }
    createBufferSource() {
      return this.record('source', super.createBufferSource());
    }
    decodeAudioData(input: unknown) {
      this.decoded.push(input);
      return super.decodeAudioData(input);
    }
  }
  const listeners = new Map<string, (mockEvent: any) => void>();
  const listen = (name: string, callback: (mockEvent: any) => void) => {
    listeners.set(name, callback);
    return { remove: () => listeners.delete(name) };
  };
  return {
    ...mock,
    AudioContext: RecordingContext,
    AudioManager: {
      setSystemOptions: jest.fn(),
      setAudioSessionActivity: jest.fn(() => Promise.resolve(true)),
      observeAudioInterruptions: jest.fn(),
      addSystemEventListener: listen,
    },
    PlaybackNotificationManager: {
      show: jest.fn(() => Promise.resolve()),
      hide: jest.fn(() => Promise.resolve()),
      enableControl: jest.fn(() => Promise.resolve()),
      addEventListener: listen,
    },
    __contexts: contexts,
    __listeners: listeners,
  };
});

const audioApi = jest.requireMock('react-native-audio-api');
const lastContext = () => audioApi.__contexts.at(-1);
const fire = (name: string, event: unknown = {}) => audioApi.__listeners.get(name)?.(event);
const flush = () => new Promise((resolve) => setImmediate(resolve));

describe('loopWindow', () => {
  it('loops the whole buffer when the decoder honoured the edit list', () => {
    expect(loopWindow(1_701_888 / 44100, 1_701_888)).toBeNull();
  });

  it('skips the AAC priming samples when the decoder kept them', () => {
    const loop = loopWindow((1_701_888 + 1024) / 44100, 1_701_888);
    expect(loop?.start).toBeCloseTo(1024 / 44100, 9);
    expect(loop?.end).toBeCloseTo((1024 + 1_701_888) / 44100, 9);
  });
});

describe('graph backend', () => {
  it('shapes each voice from its acoustics', async () => {
    const backend = createGraphBackend();
    const voice = backend.createVoice('fireplace');
    await flush();
    const ctx = lastContext();
    const filters = ctx.nodes
      .filter((n: Recorded) => n.kind === 'biquad')
      .map((n: Recorded) => n.node);
    const panner = ctx.nodes.find((n: Recorded) => n.kind === 'panner').node;
    const source = ctx.nodes.find((n: Recorded) => n.kind === 'source').node;

    const acoustics = voiceAcoustics({
      placement: { azimuth: 90, distance: 0.6 },
      spread: 0.15,
      space: { scene: 'house', inside: false },
    });
    voice.setAcoustics(acoustics, 0);

    expect(filters).toHaveLength(2);
    for (const filter of filters) {
      expect(filter.type).toBe('lowpass');
      expect(filter.frequency.value).toBeCloseTo(acoustics.cutoffHz);
    }
    expect(panner.pan.value).toBeCloseTo(acoustics.pan);
    expect(source.loop).toBe(true);
    // A fireplace is a point source: folded to mono before it is placed.
    // The graph's own six nodes come first (master, reverb bus, two convolver slots).
    const input = ctx.nodes[6].node;
    expect(input.channelCount).toBe(1);
    expect(input.channelCountMode).toBe('explicit');
  });

  it('decodes a loop once for voices that share it, and lets it go later', async () => {
    jest.useFakeTimers({ doNotFake: ['setImmediate'] });
    try {
      const backend = createGraphBackend();
      const a = backend.createVoice('rain');
      const b = backend.createVoice('rain');
      await flush();
      const ctx = lastContext();
      expect(ctx.decoded).toHaveLength(1);

      a.release();
      b.release();
      jest.advanceTimersByTime(5_000);
      backend.createVoice('rain').release();
      expect(ctx.decoded).toHaveLength(1);

      jest.advanceTimersByTime(30_000);
      backend.createVoice('rain').release();
      expect(ctx.decoded).toHaveLength(2);
    } finally {
      jest.runOnlyPendingTimers();
      jest.useRealTimers();
    }
  });

  it('crossfades the echo when the room changes', () => {
    const backend = createGraphBackend();
    backend.setRoom(roomFor({ scene: 'cave', inside: true }), 0);
    const ctx = lastContext();
    const nodes: Recorded[] = ctx.nodes;
    // Each convolver feeds the gain created right after it.
    const slots = nodes.flatMap((entry, index) =>
      entry.kind === 'convolver' ? [{ convolver: entry.node, level: nodes[index + 1]!.node }] : [],
    );
    expect(slots).toHaveLength(2);
    expect(slots.every((slot) => slot.convolver.normalize === false)).toBe(true);
    const levels = () => slots.map((slot) => slot.level.gain.value);
    expect(levels()).toEqual([0, 1]);
    const caveImpulse = slots[1]!.convolver.buffer;
    expect(caveImpulse.duration).toBeCloseTo(3.2 + 0.03, 1);

    backend.setRoom(roomFor({ scene: 'house', inside: true }), 0);
    expect(levels()).toEqual([1, 0]);
    expect(slots[0]!.convolver.buffer.duration).toBeLessThan(caveImpulse.duration);
  });

  it('suspends the whole graph while paused', async () => {
    const backend = createGraphBackend();
    backend.setRunning(true);
    await flush();
    expect(lastContext().state).toBe('running');
    backend.setRunning(false);
    await flush();
    expect(lastContext().state).toBe('suspended');
  });

  it('turns lock-screen buttons, interruptions and unplugged headphones into requests', async () => {
    const backend = createGraphBackend();
    const requests: string[] = [];
    backend.onTransportRequest((request) => requests.push(request));
    await backend.prepareSession();

    fire('playbackNotificationPause');
    fire('playbackNotificationPlay');
    fire('interruption', { type: 'began' });
    fire('interruption', { type: 'ended', shouldResume: false });
    fire('interruption', { type: 'ended', shouldResume: true });
    fire('routeChange', { reason: 'OldDeviceUnavailable' });
    fire('routeChange', { reason: 'NewDeviceAvailable' });

    expect(requests).toEqual(['pause', 'play', 'pause', 'play', 'pause']);
  });

  it('shows the mix on the lock screen with only play and pause', async () => {
    const backend = createGraphBackend();
    const { PlaybackNotificationManager: manager } = audioApi;
    backend.setNowPlaying({ title: 'Rain · Fireplace', artist: 're:noise' }, true);
    backend.setNowPlaying({ title: 'Rain · Fireplace', artist: 're:noise' }, false);
    backend.setNowPlaying(null, false);
    await flush();
    await flush();

    expect(manager.show).toHaveBeenLastCalledWith(
      expect.objectContaining({ title: 'Rain · Fireplace', state: 'paused', isLiveStream: true }),
    );
    expect(manager.enableControl).toHaveBeenCalledWith('play', true);
    expect(manager.enableControl).toHaveBeenCalledWith('seekTo', false);
    expect(manager.hide).toHaveBeenCalledTimes(1);
  });
});

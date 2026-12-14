import { Asset } from 'expo-asset';
import { Platform } from 'react-native';
import {
  AudioContext,
  AudioManager,
  PlaybackNotificationManager,
  type AudioBuffer,
  type AudioParam,
  type BiquadFilterNode,
  type ConvolverNode,
  type GainNode,
  type StereoPannerNode,
} from 'react-native-audio-api';

import { generateImpulse, type VoiceAcoustics } from '@/domain/acoustics';
import type { ReverbSpec, Room } from '@/domain/scenes';
import { getSound, type SoundId } from '@/domain/sounds';

import { LOOP_FRAMES, LOOP_SAMPLE_RATE, SOUND_SOURCES } from './sources';
import type { AudioBackend, NowPlayingInfo, TransportRequest, VoiceHandle } from './types';

const ARTWORK = require('@/assets/images/icon.png');

/** AAC encoder delay that some decoders leave at the start of a file (see writeSourcesModule). */
const AAC_PRIMING = 1024;
/** Point sources are folded to mono before panning, so they come from one place. */
const MONO_BELOW_SPREAD = 0.3;
/** Smoothing for the engine's level updates (it sends them every 40 ms). */
const LEVEL_SMOOTHING_S = 0.012;
/** Butterworth: no bump at the cutoff (the Web Audio lowpass Q is in dB). */
const FLAT_Q_DB = -3.01;
/** Decoded loops are big (~20 MB a minute); keep one only briefly after its last voice is gone. */
const BUFFER_GRACE_MS = 20_000;

/** Moves a parameter to a value, smoothly unless `rampMs` is 0. */
function glide(param: AudioParam, value: number, now: number, rampMs: number): void {
  if (rampMs <= 0) param.setValueAtTime(value, now);
  // A time constant of a third of the ramp gets ~95% of the way there in `rampMs`.
  else param.setTargetAtTime(value, now, rampMs / 3000);
}

/**
 * 3D backend on react-native-audio-api: the Web Audio API on iOS, Android and the web.
 *
 *   loop ─► level ─► distance ─► low-pass ×2 ─► pan ─┬─► master ─► speakers
 *                                                    └─► send ─► room echo ─► master
 *
 * level is the engine's volume and fades; distance, low-pass, pan and send come from
 * `voiceAcoustics`. Two convolvers crossfade when the room changes. The whole context is
 * suspended while paused, so a paused mix costs nothing.
 */
export function createGraphBackend(): AudioBackend {
  let graph: Graph | null = null;
  let sessionReady: Promise<void> | null = null;
  const listeners = new Set<(request: TransportRequest) => void>();
  const emit = (request: TransportRequest) => listeners.forEach((listener) => listener(request));
  const system = new SystemBridge(emit);

  const ensureGraph = (): Graph => (graph ??= new Graph());

  return {
    spatial: true,
    prepareSession() {
      sessionReady ??= system.prepare().catch((error: unknown) => {
        sessionReady = null;
        throw error;
      });
      return sessionReady;
    },
    createVoice(soundId) {
      return ensureGraph().createVoice(soundId);
    },
    setRunning(running) {
      if (running) void ensureGraph().resume();
      else if (graph) void graph.suspend();
    },
    setRoom(room, rampMs) {
      ensureGraph().setRoom(room, rampMs);
    },
    setNowPlaying(info, playing) {
      system.setNowPlaying(info, playing);
    },
    onTransportRequest(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

class Graph {
  readonly context = new AudioContext({ sampleRate: LOOP_SAMPLE_RATE });
  readonly master: GainNode;
  readonly reverbBus: GainNode;
  private readonly rooms: { convolver: ConvolverNode; level: GainNode }[];
  private activeRoom = 0;
  private room: Room | null = null;
  private readonly impulses = new Map<string, AudioBuffer>();
  private readonly buffers = new Map<SoundId, CachedBuffer>();

  constructor() {
    const ctx = this.context;
    this.master = ctx.createGain();
    this.master.connect(ctx.destination);
    this.reverbBus = ctx.createGain();
    this.rooms = [0, 1].map(() => {
      const convolver = ctx.createConvolver();
      // Impulses are already normalized (see generateImpulse); keep sends meaningful.
      convolver.normalize = false;
      const level = ctx.createGain();
      level.gain.value = 0;
      this.reverbBus.connect(convolver);
      convolver.connect(level);
      level.connect(this.master);
      return { convolver, level };
    });
  }

  async resume(): Promise<void> {
    if (this.context.state !== 'running') await this.context.resume();
  }

  async suspend(): Promise<void> {
    if (this.context.state === 'running') await this.context.suspend();
  }

  /** Crossfades the echo into a new room on the idle convolver. */
  setRoom(room: Room, rampMs: number): void {
    if (room === this.room) return;
    this.room = room;
    const now = this.context.currentTime;
    const previous = this.rooms[this.activeRoom]!;
    this.activeRoom = 1 - this.activeRoom;
    const next = this.rooms[this.activeRoom]!;
    next.convolver.buffer = this.impulse(room.reverb);
    glide(previous.level.gain, 0, now, rampMs);
    glide(next.level.gain, 1, now, rampMs);
  }

  createVoice(soundId: SoundId): VoiceHandle {
    return new GraphVoice(this, soundId);
  }

  /** Decoded loops are shared between voices and dropped a little after the last one is gone. */
  acquireBuffer(soundId: SoundId): Promise<AudioBuffer> {
    let cached = this.buffers.get(soundId);
    if (!cached) {
      cached = { users: 0, evict: null, buffer: this.context.decodeAudioData(loopInput(soundId)) };
      // A failed decode must not stick: the next voice tries again.
      cached.buffer.catch(() => this.buffers.delete(soundId));
      this.buffers.set(soundId, cached);
    }
    if (cached.evict) clearTimeout(cached.evict);
    cached.evict = null;
    cached.users++;
    return cached.buffer;
  }

  releaseBuffer(soundId: SoundId): void {
    const cached = this.buffers.get(soundId);
    if (!cached) return;
    cached.users = Math.max(0, cached.users - 1);
    if (cached.users === 0) {
      cached.evict = setTimeout(() => {
        if (this.buffers.get(soundId) === cached && cached.users === 0)
          this.buffers.delete(soundId);
      }, BUFFER_GRACE_MS);
    }
  }

  private impulse(spec: ReverbSpec): AudioBuffer {
    const key = `${spec.seconds}/${spec.preDelayMs}/${spec.brightness}`;
    let buffer = this.impulses.get(key);
    if (!buffer) {
      const channels = generateImpulse(spec, this.context.sampleRate);
      buffer = this.context.createBuffer(2, channels[0].length, this.context.sampleRate);
      channels.forEach((samples, channel) => buffer!.getChannelData(channel).set(samples));
      this.impulses.set(key, buffer);
    }
    return buffer;
  }
}

type CachedBuffer = {
  users: number;
  evict: ReturnType<typeof setTimeout> | null;
  buffer: Promise<AudioBuffer>;
};

class GraphVoice implements VoiceHandle {
  private readonly input: GainNode;
  private readonly level: GainNode;
  private readonly distance: GainNode;
  private readonly lowpass: [BiquadFilterNode, BiquadFilterNode];
  private readonly pan: StereoPannerNode;
  private readonly send: GainNode;
  private readonly nodes: { disconnect(): void }[];
  private stopSource: (() => void) | null = null;
  private released = false;

  constructor(
    private readonly graph: Graph,
    private readonly soundId: SoundId,
  ) {
    const ctx = graph.context;
    this.input = ctx.createGain();
    if (getSound(soundId).space.spread < MONO_BELOW_SPREAD) {
      this.input.channelCount = 1;
      this.input.channelCountMode = 'explicit';
    }
    this.level = ctx.createGain();
    this.level.gain.value = 0;
    this.distance = ctx.createGain();
    const lowpass = () => {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.value = FLAT_Q_DB;
      return filter;
    };
    this.lowpass = [lowpass(), lowpass()];
    const pan = (this.pan = ctx.createStereoPanner());
    this.send = ctx.createGain();
    this.send.gain.value = 0;

    this.input.connect(this.level);
    this.level.connect(this.distance);
    this.distance.connect(this.lowpass[0]);
    this.lowpass[0].connect(this.lowpass[1]);
    this.lowpass[1].connect(pan);
    pan.connect(graph.master);
    pan.connect(this.send);
    this.send.connect(graph.reverbBus);
    this.nodes = [this.input, this.level, this.distance, ...this.lowpass, pan, this.send];

    void graph.acquireBuffer(soundId).then(
      (buffer) => this.start(buffer),
      () => undefined,
    );
  }

  setGain(gain: number): void {
    if (this.released) return;
    this.level.gain.setTargetAtTime(gain, this.graph.context.currentTime, LEVEL_SMOOTHING_S);
  }

  setAcoustics(acoustics: VoiceAcoustics, rampMs: number): void {
    if (this.released) return;
    const now = this.graph.context.currentTime;
    glide(this.distance.gain, acoustics.gain, now, rampMs);
    for (const filter of this.lowpass) glide(filter.frequency, acoustics.cutoffHz, now, rampMs);
    glide(this.pan.pan, acoustics.pan, now, rampMs);
    glide(this.send.gain, acoustics.reverbSend, now, rampMs);
  }

  release(): void {
    if (this.released) return;
    this.released = true;
    this.stopSource?.();
    for (const node of this.nodes) node.disconnect();
    this.graph.releaseBuffer(this.soundId);
  }

  private start(buffer: AudioBuffer): void {
    if (this.released) return;
    const source = this.graph.context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const loopAt = loopWindow(buffer.duration, LOOP_FRAMES[this.soundId]);
    if (loopAt) {
      source.loopStart = loopAt.start;
      source.loopEnd = loopAt.end;
    }
    source.connect(this.input);
    source.start(0, loopAt?.start ?? 0);
    this.stopSource = () => {
      source.stop();
      source.disconnect();
    };
  }
}

/**
 * Where to loop a decoded file. Decoders that ignore the file's edit list (Android's) keep the
 * AAC encoder's 1024 priming samples at the start; looping the whole buffer would then click
 * once a cycle. Returns null when the buffer is exactly the loop.
 */
export function loopWindow(
  durationSeconds: number,
  frames: number,
  sampleRate = LOOP_SAMPLE_RATE,
): { start: number; end: number } | null {
  const loopSeconds = frames / sampleRate;
  const primingSeconds = AAC_PRIMING / sampleRate;
  if (durationSeconds - loopSeconds <= primingSeconds / 2) return null;
  return { start: primingSeconds, end: primingSeconds + loopSeconds };
}

/** Native assets resolve themselves; the web decoder needs a URL. */
function loopInput(soundId: SoundId): number | string {
  const module = SOUND_SOURCES[soundId];
  return Platform.OS === 'web' ? Asset.fromModule(module).uri : module;
}

/**
 * The OS side: audio session, lock-screen controls, interruptions and headphones. These are
 * no-ops on the web, where the browser handles the tab's audio.
 */
class SystemBridge {
  private notificationQueue: Promise<unknown> = Promise.resolve();
  private notificationShown = false;
  private subscribed = false;

  constructor(private readonly emit: (request: TransportRequest) => void) {}

  async prepare(): Promise<void> {
    // Playback category without mixing: the app owns the lock screen and keeps playing when the
    // phone is locked or the silent switch is on.
    AudioManager.setSystemOptions({ ios: { category: 'playback', mode: 'default', options: [] } });
    this.subscribe();
    await AudioManager.setAudioSessionActivity(true);
  }

  setNowPlaying(info: NowPlayingInfo | null, playing: boolean): void {
    this.subscribe();
    this.enqueue(async () => {
      if (!info) {
        if (this.notificationShown) await PlaybackNotificationManager.hide();
        this.notificationShown = false;
        return;
      }
      await PlaybackNotificationManager.show({
        title: info.title,
        artist: info.artist,
        artwork: Asset.fromModule(ARTWORK).uri,
        state: playing ? 'playing' : 'paused',
        isLiveStream: true,
      });
      if (!this.notificationShown) {
        this.notificationShown = true;
        await PlaybackNotificationManager.enableControl('play', true);
        await PlaybackNotificationManager.enableControl('pause', true);
        for (const control of [
          'nextTrack',
          'previousTrack',
          'skipForward',
          'skipBackward',
          'seekTo',
        ] as const) {
          await PlaybackNotificationManager.enableControl(control, false);
        }
      }
    });
  }

  private subscribe(): void {
    if (this.subscribed) return;
    this.subscribed = true;
    PlaybackNotificationManager.addEventListener('playbackNotificationPlay', () =>
      this.emit('play'),
    );
    PlaybackNotificationManager.addEventListener('playbackNotificationPause', () =>
      this.emit('pause'),
    );
    AudioManager.observeAudioInterruptions(true);
    AudioManager.addSystemEventListener('interruption', (event) => {
      if (event.type === 'began') this.emit('pause');
      else if (event.shouldResume) this.emit('play');
    });
    // Unplugged headphones: stop rather than blast the room through the speaker.
    AudioManager.addSystemEventListener('routeChange', (event) => {
      if (event.reason === 'OldDeviceUnavailable') this.emit('pause');
    });
  }

  /** Notification calls are async and must not overtake each other. */
  private enqueue(task: () => Promise<void>): void {
    this.notificationQueue = this.notificationQueue.then(task).catch((error: unknown) => {
      if (__DEV__) console.warn('[audio] lock screen', error);
    });
  }
}

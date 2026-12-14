import { createStore, type StoreApi } from 'zustand/vanilla';

import {
  clampVolume,
  DEFAULT_LAYER_VOLUME,
  MAX_LAYERS,
  normalizeLayers,
  type MixLayer,
} from '@/domain/mix';
import type { SoundId } from '@/domain/sounds';
import { fadeOutDuration } from '@/domain/timer';

import type { AudioBackend, NowPlayingInfo, PlayerHandle } from './types';

/** Where the current layers came from. Kept while the user tweaks them. */
export type MixOrigin = {
  readonly kind: 'saved' | 'preset' | 'shared';
  readonly id: string | null;
  readonly name: string;
  readonly layers: readonly MixLayer[];
};

export type SleepTimer = {
  readonly endsAt: number;
  readonly durationMs: number;
  readonly fadeMs: number;
};

export type EngineState = {
  readonly layers: readonly MixLayer[];
  readonly masterVolume: number;
  readonly isPlaying: boolean;
  readonly origin: MixOrigin | null;
  readonly timer: SleepTimer | null;
};

export type ToggleResult = 'added' | 'removed' | 'limit';

export type EngineOptions = {
  backend: AudioBackend;
  /** Text for the lock screen. Injected so the engine stays free of i18n. */
  describe: (state: EngineState) => NowPlayingInfo;
};

/** Fade lengths, ms. */
export const FADE = {
  play: 500,
  pause: 400,
  add: 800,
  remove: 600,
  mixSwap: 1200,
  clear: 300,
} as const;

const TICK_MS = 40;

/** Slider position → linear gain. Squaring makes the slider feel even across its range. */
export function loudness(position: number): number {
  const p = clampVolume(position);
  return p * p;
}

type Voice = {
  readonly id: number;
  readonly soundId: SoundId;
  readonly handle: PlayerHandle;
  /** Per-voice fade multiplier, 0..1. */
  fade: number;
  /** Set when the layer was removed: the voice fades out and is released. */
  dying: boolean;
  /** The user volume frozen when the voice started dying. */
  frozenVolume: number;
  /** Last playing state the platform reported, to react to transitions only. */
  reportedPlaying: boolean;
  unsubscribe: () => void;
};

type Ramp = {
  from: number;
  to: number;
  startedAt: number;
  duration: number;
  apply: (value: number) => void;
  done?: () => void;
};

const INITIAL_STATE: EngineState = {
  layers: [],
  masterVolume: 1,
  isPlaying: false,
  origin: null,
  timer: null,
};

/**
 * Plays a mix of looping sounds. Framework-free: React subscribes to `store`.
 *
 * Model: `state.layers` is the source of truth. Voices (platform players) are created lazily when
 * something has to sound, and reconciled to the layers. Effective gain of a voice is
 * loudness(layer × master) × voiceFade × globalFade, so the master volume scales a mix instead of
 * overwriting it, and every start/stop is a short fade instead of a click.
 *
 * The first layer's voice is the "leader": it owns the lock-screen controls. Those controls act on
 * that single native player, so the engine watches the leader and mirrors any play/pause it did not
 * ask for (lock screen, headphones, a phone call) onto the whole mix.
 */
export class MixEngine {
  readonly store: StoreApi<EngineState>;

  private readonly backend: AudioBackend;
  private readonly describe: (state: EngineState) => NowPlayingInfo;
  private voices: Voice[] = [];
  private nextVoiceId = 1;
  private globalFade = 0;
  private leader: Voice | null = null;
  private ramps = new Map<string, Ramp>();
  private ticker: ReturnType<typeof setInterval> | null = null;
  private timerFadeHandle: ReturnType<typeof setTimeout> | null = null;
  private timerEndHandle: ReturnType<typeof setTimeout> | null = null;
  private timerFading = false;

  constructor({ backend, describe }: EngineOptions) {
    this.backend = backend;
    this.describe = describe;
    this.store = createStore<EngineState>(() => INITIAL_STATE);
  }

  get state(): EngineState {
    return this.store.getState();
  }

  // --- layers ------------------------------------------------------------------------------

  toggleSound(soundId: SoundId): ToggleResult {
    if (this.hasLayer(soundId)) {
      this.removeSound(soundId);
      return 'removed';
    }
    return this.addSound(soundId) ? 'added' : 'limit';
  }

  /** Adds a sound and makes sure the mix is playing. Returns false at the layer limit. */
  addSound(soundId: SoundId, volume: number = DEFAULT_LAYER_VOLUME): boolean {
    if (this.hasLayer(soundId)) return true;
    if (this.state.layers.length >= MAX_LAYERS) return false;
    this.setState({ layers: [...this.state.layers, { soundId, volume: clampVolume(volume) }] });

    if (this.state.isPlaying) {
      const voice = this.spawnVoice(soundId, 0);
      voice.handle.play();
      this.rampVoice(voice, 1, FADE.add);
      this.syncLeader();
    } else {
      this.play();
    }
    return true;
  }

  removeSound(soundId: SoundId): void {
    if (!this.hasLayer(soundId)) return;
    const removed = this.state.layers.find((layer) => layer.soundId === soundId);
    const layers = this.state.layers.filter((layer) => layer.soundId !== soundId);
    const voice = this.liveVoice(soundId);
    if (voice) this.killVoice(voice, removed?.volume ?? 0, this.state.isPlaying ? FADE.remove : 0);

    if (layers.length === 0) {
      this.cancelTimer();
      this.setState({ layers, isPlaying: false, origin: null });
    } else {
      this.setState({ layers });
    }
    this.syncLeader();
  }

  setLayerVolume(soundId: SoundId, volume: number): void {
    if (!this.hasLayer(soundId)) return;
    const value = clampVolume(volume);
    this.setState({
      layers: this.state.layers.map((layer) =>
        layer.soundId === soundId ? { ...layer, volume: value } : layer,
      ),
    });
    const voice = this.liveVoice(soundId);
    if (voice) this.applyVoice(voice);
  }

  setMasterVolume(volume: number): void {
    this.setState({ masterVolume: clampVolume(volume) });
    this.applyAll();
  }

  /**
   * Replaces the mix. While playing, the old and new mixes crossfade; otherwise the new mix starts
   * if `autoplay` is set.
   */
  loadMix(
    layers: readonly MixLayer[],
    origin: MixOrigin | null,
    { autoplay = true }: { autoplay?: boolean } = {},
  ): void {
    const next = normalizeLayers(layers).layers;
    const wasPlaying = this.state.isPlaying;
    const fadeOut = wasPlaying ? FADE.mixSwap : 0;
    for (const voice of this.voices.filter((v) => !v.dying)) {
      this.killVoice(voice, this.layerVolume(voice.soundId), fadeOut);
    }
    this.setState({ layers: next, origin: origin && { ...origin, layers: next } });

    if (next.length === 0) {
      this.cancelTimer();
      this.setState({ isPlaying: false, origin: null });
    } else if (wasPlaying) {
      for (const layer of next) {
        const voice = this.spawnVoice(layer.soundId, 0);
        voice.handle.play();
        this.rampVoice(voice, 1, FADE.mixSwap);
      }
    } else if (autoplay) {
      this.play();
    }
    this.syncLeader();
  }

  /** Restores a previous session without making a sound. */
  restore(snapshot: Pick<EngineState, 'layers' | 'masterVolume' | 'origin'>): void {
    if (this.voices.length > 0 || this.state.layers.length > 0) return;
    const layers = normalizeLayers(snapshot.layers).layers;
    this.setState({
      layers,
      masterVolume: clampVolume(snapshot.masterVolume),
      origin: layers.length > 0 ? snapshot.origin : null,
    });
  }

  /** Names the current layers (e.g. right after saving them) without touching playback. */
  setOrigin(origin: Omit<MixOrigin, 'layers'> | null): void {
    if (this.state.layers.length === 0) return;
    this.setState({ origin: origin && { ...origin, layers: this.state.layers } });
    this.syncLeader();
  }

  clear(): void {
    this.cancelTimer();
    for (const voice of this.voices.filter((v) => !v.dying)) {
      this.killVoice(voice, this.layerVolume(voice.soundId), this.state.isPlaying ? FADE.clear : 0);
    }
    this.setState({ layers: [], origin: null, isPlaying: false });
    this.syncLeader();
  }

  // --- transport ---------------------------------------------------------------------------

  play(): void {
    if (this.state.layers.length === 0) return;
    // Pressing play while the sleep timer fades out means "keep going".
    if (this.timerFading) this.cancelTimer();
    void this.backend.prepareSession().catch(() => undefined);

    this.reconcileVoices();
    this.setState({ isPlaying: true });
    for (const voice of this.voices) {
      if (!voice.dying) voice.handle.play();
    }
    this.rampGlobal(1, FADE.play);
    this.syncLeader();
  }

  pause(): void {
    if (!this.state.isPlaying) return;
    this.setState({ isPlaying: false });
    this.rampGlobal(0, FADE.pause, () => this.pauseVoices());
  }

  togglePlayback(): void {
    if (this.state.isPlaying) this.pause();
    else this.play();
  }

  // --- sleep timer -------------------------------------------------------------------------

  startTimer(durationMs: number): void {
    this.cancelTimer();
    const duration = Math.max(1000, durationMs);
    const fadeMs = fadeOutDuration(duration);
    const timer: SleepTimer = { endsAt: Date.now() + duration, durationMs: duration, fadeMs };
    this.setState({ timer });
    this.timerFadeHandle = setTimeout(() => this.beginTimerFade(), duration - fadeMs);
    this.timerEndHandle = setTimeout(() => this.finishTimer(), duration);
  }

  cancelTimer(): void {
    if (this.timerFadeHandle) clearTimeout(this.timerFadeHandle);
    if (this.timerEndHandle) clearTimeout(this.timerEndHandle);
    this.timerFadeHandle = null;
    this.timerEndHandle = null;
    if (this.timerFading) {
      this.timerFading = false;
      if (this.state.isPlaying) this.rampGlobal(1, FADE.play);
    }
    if (this.state.timer) this.setState({ timer: null });
  }

  private beginTimerFade(): void {
    const timer = this.state.timer;
    if (!timer || !this.state.isPlaying) return;
    this.timerFading = true;
    this.rampGlobal(0, Math.max(0, timer.endsAt - Date.now()));
  }

  private finishTimer(): void {
    this.timerFadeHandle = null;
    this.timerEndHandle = null;
    this.timerFading = false;
    this.setState({ timer: null });
    if (this.state.isPlaying) {
      this.setState({ isPlaying: false });
      this.rampGlobal(0, 0, () => this.pauseVoices());
    }
  }

  // --- lifecycle ---------------------------------------------------------------------------

  /** Stops everything and frees players. For tests and hot reload. */
  dispose(): void {
    this.cancelTimer();
    if (this.ticker) clearInterval(this.ticker);
    this.ticker = null;
    this.ramps.clear();
    for (const voice of this.voices) this.releaseVoice(voice);
    this.voices = [];
    this.leader = null;
  }

  // --- internals ---------------------------------------------------------------------------

  private setState(patch: Partial<EngineState>): void {
    this.store.setState(patch);
  }

  private hasLayer(soundId: SoundId): boolean {
    return this.state.layers.some((layer) => layer.soundId === soundId);
  }

  private layerVolume(soundId: SoundId): number {
    return this.state.layers.find((layer) => layer.soundId === soundId)?.volume ?? 0;
  }

  private liveVoice(soundId: SoundId): Voice | undefined {
    return this.voices.find((voice) => voice.soundId === soundId && !voice.dying);
  }

  /** Creates voices for layers that have none (layers can exist without voices after restore). */
  private reconcileVoices(): void {
    for (const layer of this.state.layers) {
      if (!this.liveVoice(layer.soundId)) this.spawnVoice(layer.soundId, 1);
    }
  }

  private spawnVoice(soundId: SoundId, fade: number): Voice {
    const handle = this.backend.createPlayer(soundId);
    const voice: Voice = {
      id: this.nextVoiceId++,
      soundId,
      handle,
      fade,
      dying: false,
      frozenVolume: 0,
      reportedPlaying: false,
      unsubscribe: () => undefined,
    };
    voice.unsubscribe = handle.onPlayingChange((playing) => this.onReport(voice, playing));
    this.voices.push(voice);
    this.applyVoice(voice);
    return voice;
  }

  private killVoice(voice: Voice, volume: number, fadeMs: number): void {
    voice.dying = true;
    voice.frozenVolume = volume;
    if (voice === this.leader) {
      voice.handle.setNowPlaying(null);
      this.leader = null;
    }
    this.rampVoice(voice, 0, fadeMs, () => this.releaseVoice(voice));
  }

  private releaseVoice(voice: Voice): void {
    this.ramps.delete(`voice:${voice.id}`);
    voice.unsubscribe();
    voice.handle.release();
    this.voices = this.voices.filter((v) => v !== voice);
  }

  private pauseVoices(): void {
    for (const voice of this.voices) voice.handle.pause();
  }

  private gainOf(voice: Voice): number {
    const user = voice.dying ? voice.frozenVolume : this.layerVolume(voice.soundId);
    return loudness(user * this.state.masterVolume) * voice.fade * this.globalFade;
  }

  private applyVoice(voice: Voice): void {
    voice.handle.setVolume(this.gainOf(voice));
  }

  private applyAll(): void {
    for (const voice of this.voices) this.applyVoice(voice);
  }

  private rampVoice(voice: Voice, to: number, duration: number, done?: () => void): void {
    // One key per voice: a fade-out replaces a fade-in that is still running.
    this.startRamp(
      `voice:${voice.id}`,
      voice.fade,
      to,
      duration,
      (value) => {
        voice.fade = value;
        this.applyVoice(voice);
      },
      done,
    );
  }

  private rampGlobal(to: number, duration: number, done?: () => void): void {
    this.startRamp(
      'global',
      this.globalFade,
      to,
      duration,
      (value) => {
        this.globalFade = value;
        this.applyAll();
      },
      done,
    );
  }

  /** Starting a ramp under an existing key replaces it; the old `done` never runs. */
  private startRamp(
    key: string,
    from: number,
    to: number,
    duration: number,
    apply: (value: number) => void,
    done?: () => void,
  ): void {
    this.ramps.delete(key);
    if (duration <= 0 || from === to) {
      apply(to);
      done?.();
      return;
    }
    this.ramps.set(key, { from, to, startedAt: Date.now(), duration, apply, done });
    apply(from);
    if (!this.ticker) this.ticker = setInterval(() => this.tick(), TICK_MS);
  }

  private tick(): void {
    const now = Date.now();
    for (const [key, ramp] of [...this.ramps]) {
      const t = Math.min(1, (now - ramp.startedAt) / ramp.duration);
      ramp.apply(ramp.from + (ramp.to - ramp.from) * t);
      if (t >= 1 && this.ramps.get(key) === ramp) {
        this.ramps.delete(key);
        ramp.done?.();
      }
    }
    if (this.ramps.size === 0 && this.ticker) {
      clearInterval(this.ticker);
      this.ticker = null;
    }
  }

  /** Gives the lock-screen controls to the first layer's voice and keeps its text current. */
  private syncLeader(): void {
    const first = this.state.layers[0];
    const next = first ? (this.liveVoice(first.soundId) ?? null) : null;
    if (next !== this.leader) this.leader?.handle.setNowPlaying(null);
    this.leader = next;
    next?.handle.setNowPlaying(this.describe(this.state));
  }

  private onReport(voice: Voice, playing: boolean): void {
    if (voice.reportedPlaying === playing) return;
    voice.reportedPlaying = playing;
    if (voice !== this.leader || voice.dying) return;

    if (!playing && this.state.isPlaying) {
      // Paused from outside (lock screen, headphones, interruption): follow with the whole mix.
      this.ramps.delete('global');
      this.globalFade = 0;
      this.setState({ isPlaying: false });
      this.applyAll();
      this.pauseVoices();
    } else if (playing && !this.state.isPlaying) {
      this.play();
    }
  }
}

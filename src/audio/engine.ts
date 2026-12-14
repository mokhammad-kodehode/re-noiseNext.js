import { createStore, type StoreApi } from 'zustand/vanilla';

import { roomFor, voiceAcoustics, type VoiceAcoustics } from '@/domain/acoustics';
import {
  clampVolume,
  DEFAULT_LAYER_VOLUME,
  MAX_LAYERS,
  normalizeLayers,
  type MixLayer,
} from '@/domain/mix';
import { DEFAULT_SPACE, type Room, type SpaceState } from '@/domain/scenes';
import { getSound, type SoundId } from '@/domain/sounds';
import { normalizePlacement, placementOf, type Placement } from '@/domain/space';
import { fadeOutDuration } from '@/domain/timer';

import type { AudioBackend, NowPlayingInfo, TransportRequest, VoiceHandle } from './types';

/** Where the current mix came from. Kept while the user tweaks it. */
export type MixOrigin = {
  readonly kind: 'saved' | 'preset' | 'shared';
  readonly id: string | null;
  readonly name: string;
  readonly layers: readonly MixLayer[];
  readonly space: SpaceState;
};

export type SleepTimer = {
  readonly endsAt: number;
  readonly durationMs: number;
  readonly fadeMs: number;
};

export type EngineState = {
  readonly layers: readonly MixLayer[];
  readonly masterVolume: number;
  /** The scene and whether the listener is inside its walls. */
  readonly space: SpaceState;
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
  /** Dragging a sound around: short enough to follow the finger. */
  move: 80,
  /** Changing scene or stepping in/out: the walls close in gently. */
  space: 900,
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
  readonly handle: VoiceHandle;
  /** Per-voice fade multiplier, 0..1. */
  fade: number;
  /** Set when the layer was removed: the voice fades out and is released. */
  dying: boolean;
  /** The user volume frozen when the voice started dying. */
  frozenVolume: number;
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
  space: DEFAULT_SPACE,
  isPlaying: false,
  origin: null,
  timer: null,
};

/**
 * Plays a mix of looping sounds placed around the listener. Framework-free: React subscribes to
 * `store`.
 *
 * Model: `state.layers` is the source of truth. Voices are created lazily when something has to
 * sound, and reconciled to the layers. A voice's level is
 * loudness(layer × master) × voiceFade × globalFade, so the master volume scales a mix instead of
 * overwriting it, and every start/stop is a short fade instead of a click. Where it is heard
 * (pan, distance, walls, echo) comes from `voiceAcoustics` and is rendered by the backend.
 */
export class MixEngine {
  readonly store: StoreApi<EngineState>;

  private readonly backend: AudioBackend;
  private readonly describe: (state: EngineState) => NowPlayingInfo;
  private voices: Voice[] = [];
  private nextVoiceId = 1;
  private globalFade = 0;
  private room: Room | null = null;
  private ramps = new Map<string, Ramp>();
  private ticker: ReturnType<typeof setInterval> | null = null;
  private timerFadeHandle: ReturnType<typeof setTimeout> | null = null;
  private timerEndHandle: ReturnType<typeof setTimeout> | null = null;
  private timerFading = false;
  private readonly unsubscribeTransport: () => void;

  constructor({ backend, describe }: EngineOptions) {
    this.backend = backend;
    this.describe = describe;
    this.store = createStore<EngineState>(() => INITIAL_STATE);
    this.unsubscribeTransport = backend.onTransportRequest((request) =>
      this.onTransportRequest(request),
    );
  }

  get state(): EngineState {
    return this.store.getState();
  }

  /** Whether the platform renders 3D. Screens use it to explain what the user will hear. */
  get spatial(): boolean {
    return this.backend.spatial;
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
      this.rampVoice(voice, 1, FADE.add);
      this.syncNowPlaying();
    } else {
      this.play();
    }
    return true;
  }

  removeSound(soundId: SoundId): void {
    if (!this.hasLayer(soundId)) return;
    const removed = this.state.layers.find((layer) => layer.soundId === soundId);
    const layers = this.state.layers.filter((layer) => layer.soundId !== soundId);
    const fadeMs = this.state.isPlaying ? FADE.remove : 0;
    const voice = this.liveVoice(soundId);
    if (voice) this.killVoice(voice, removed?.volume ?? 0, fadeMs);

    if (layers.length === 0) {
      this.cancelTimer();
      this.setState({ layers, isPlaying: false, origin: null });
      this.stopOutput(fadeMs);
    } else {
      this.setState({ layers });
    }
    this.syncNowPlaying();
  }

  setLayerVolume(soundId: SoundId, volume: number): void {
    if (!this.hasLayer(soundId)) return;
    const value = clampVolume(volume);
    this.updateLayer(soundId, (layer) => ({ ...layer, volume: value }));
    const voice = this.liveVoice(soundId);
    if (voice) this.applyGain(voice);
  }

  /** Moves a sound around the listener. */
  setLayerPlacement(soundId: SoundId, placement: Placement): void {
    if (!this.hasLayer(soundId)) return;
    const value = normalizePlacement(placement);
    this.updateLayer(soundId, (layer) => ({ ...layer, placement: value }));
    const voice = this.liveVoice(soundId);
    if (voice) voice.handle.setAcoustics(this.acousticsOf(soundId), FADE.move);
  }

  /** Puts every sound back where it sits by default. */
  resetPlacements(): void {
    this.setState({
      layers: this.state.layers.map(({ soundId, volume }) => ({ soundId, volume })),
    });
    this.applyAcoustics(FADE.space);
  }

  setMasterVolume(volume: number): void {
    this.setState({ masterVolume: clampVolume(volume) });
    this.applyAllGains();
  }

  /** Changes the scene and/or which side of its walls the listener is on. */
  setSpace(patch: Partial<SpaceState>): void {
    const space = { ...this.state.space, ...patch };
    if (space.scene === this.state.space.scene && space.inside === this.state.space.inside) return;
    this.setState({ space });
    this.applyRoom(FADE.space);
    this.applyAcoustics(FADE.space);
  }

  /**
   * Replaces the mix. While playing, the old and new mixes crossfade; otherwise the new mix starts
   * if `autoplay` is set. A mix without a scene keeps the current one.
   */
  loadMix(
    layers: readonly MixLayer[],
    origin: Omit<MixOrigin, 'layers' | 'space'> | null,
    { autoplay = true, space }: { autoplay?: boolean; space?: SpaceState } = {},
  ): void {
    const next = normalizeLayers(layers).layers;
    const wasPlaying = this.state.isPlaying;
    const fadeOut = wasPlaying ? FADE.mixSwap : 0;
    for (const voice of this.voices.filter((v) => !v.dying)) {
      this.killVoice(voice, this.layerVolume(voice.soundId), fadeOut);
    }
    const nextSpace = space ?? this.state.space;
    this.setState({
      layers: next,
      space: nextSpace,
      origin: origin && { ...origin, layers: next, space: nextSpace },
    });
    this.applyRoom(FADE.mixSwap);

    if (next.length === 0) {
      this.cancelTimer();
      this.setState({ isPlaying: false, origin: null });
      this.stopOutput(fadeOut);
    } else if (wasPlaying) {
      for (const layer of next) {
        const voice = this.spawnVoice(layer.soundId, 0);
        this.rampVoice(voice, 1, FADE.mixSwap);
      }
    } else if (autoplay) {
      this.play();
    }
    this.syncNowPlaying();
  }

  /** Restores a previous session without making a sound. */
  restore(snapshot: Pick<EngineState, 'layers' | 'masterVolume' | 'origin' | 'space'>): void {
    if (this.voices.length > 0 || this.state.layers.length > 0) return;
    const layers = normalizeLayers(snapshot.layers).layers;
    this.setState({
      layers,
      masterVolume: clampVolume(snapshot.masterVolume),
      space: snapshot.space,
      origin: layers.length > 0 ? snapshot.origin : null,
    });
  }

  /** Names the current mix (e.g. right after saving it) without touching playback. */
  setOrigin(origin: Omit<MixOrigin, 'layers' | 'space'> | null): void {
    if (this.state.layers.length === 0) return;
    this.setState({
      origin: origin && { ...origin, layers: this.state.layers, space: this.state.space },
    });
    this.syncNowPlaying();
  }

  clear(): void {
    this.cancelTimer();
    const fadeMs = this.state.isPlaying ? FADE.clear : 0;
    for (const voice of this.voices.filter((v) => !v.dying)) {
      this.killVoice(voice, this.layerVolume(voice.soundId), fadeMs);
    }
    this.setState({ layers: [], origin: null, isPlaying: false });
    this.stopOutput(fadeMs);
    this.syncNowPlaying();
  }

  // --- transport ---------------------------------------------------------------------------

  play(): void {
    if (this.state.layers.length === 0) return;
    // Pressing play while the sleep timer fades out means "keep going".
    if (this.timerFading) this.cancelTimer();
    void this.backend.prepareSession().catch(() => undefined);

    this.applyRoom(0);
    this.reconcileVoices();
    this.setState({ isPlaying: true });
    this.backend.setRunning(true);
    this.rampGlobal(1, FADE.play);
    this.syncNowPlaying();
  }

  pause(): void {
    if (!this.state.isPlaying) return;
    this.setState({ isPlaying: false });
    this.stopOutput(FADE.pause);
    this.syncNowPlaying();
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
      this.stopOutput(0);
      this.syncNowPlaying();
    }
  }

  // --- lifecycle ---------------------------------------------------------------------------

  /** Stops everything and frees voices. For tests and hot reload. */
  dispose(): void {
    this.cancelTimer();
    if (this.ticker) clearInterval(this.ticker);
    this.ticker = null;
    this.ramps.clear();
    for (const voice of this.voices) this.releaseVoice(voice);
    this.voices = [];
    this.unsubscribeTransport();
    this.backend.setRunning(false);
    this.backend.setNowPlaying(null, false);
  }

  // --- internals ---------------------------------------------------------------------------

  private setState(patch: Partial<EngineState>): void {
    this.store.setState(patch);
  }

  /** Fades everything out, then freezes the output so nothing runs while silent. */
  private stopOutput(fadeMs: number): void {
    this.rampGlobal(0, fadeMs, () => this.backend.setRunning(false));
  }

  private onTransportRequest(request: TransportRequest): void {
    if (request === 'play') this.play();
    else this.pause();
  }

  private hasLayer(soundId: SoundId): boolean {
    return this.state.layers.some((layer) => layer.soundId === soundId);
  }

  private updateLayer(soundId: SoundId, update: (layer: MixLayer) => MixLayer): void {
    this.setState({
      layers: this.state.layers.map((layer) => (layer.soundId === soundId ? update(layer) : layer)),
    });
  }

  private layerVolume(soundId: SoundId): number {
    return this.state.layers.find((layer) => layer.soundId === soundId)?.volume ?? 0;
  }

  private liveVoice(soundId: SoundId): Voice | undefined {
    return this.voices.find((voice) => voice.soundId === soundId && !voice.dying);
  }

  private acousticsOf(soundId: SoundId): VoiceAcoustics {
    const layer = this.state.layers.find((l) => l.soundId === soundId);
    return voiceAcoustics({
      placement: placementOf(layer ?? { soundId }),
      spread: getSound(soundId).space.spread,
      space: this.state.space,
    });
  }

  /** Creates voices for layers that have none (layers can exist without voices after restore). */
  private reconcileVoices(): void {
    for (const layer of this.state.layers) {
      if (!this.liveVoice(layer.soundId)) this.spawnVoice(layer.soundId, 1);
    }
  }

  private spawnVoice(soundId: SoundId, fade: number): Voice {
    const handle = this.backend.createVoice(soundId);
    const voice: Voice = {
      id: this.nextVoiceId++,
      soundId,
      handle,
      fade,
      dying: false,
      frozenVolume: 0,
    };
    this.voices.push(voice);
    handle.setAcoustics(this.acousticsOf(soundId), 0);
    this.applyGain(voice);
    return voice;
  }

  private killVoice(voice: Voice, volume: number, fadeMs: number): void {
    voice.dying = true;
    voice.frozenVolume = volume;
    this.rampVoice(voice, 0, fadeMs, () => this.releaseVoice(voice));
  }

  private releaseVoice(voice: Voice): void {
    this.ramps.delete(`voice:${voice.id}`);
    voice.handle.release();
    this.voices = this.voices.filter((v) => v !== voice);
  }

  private gainOf(voice: Voice): number {
    const user = voice.dying ? voice.frozenVolume : this.layerVolume(voice.soundId);
    return loudness(user * this.state.masterVolume) * voice.fade * this.globalFade;
  }

  private applyGain(voice: Voice): void {
    voice.handle.setGain(this.gainOf(voice));
  }

  private applyAllGains(): void {
    for (const voice of this.voices) this.applyGain(voice);
  }

  /** Re-renders where every live sound is heard. Dying voices keep their last place. */
  private applyAcoustics(rampMs: number): void {
    for (const voice of this.voices) {
      if (!voice.dying) voice.handle.setAcoustics(this.acousticsOf(voice.soundId), rampMs);
    }
  }

  private applyRoom(rampMs: number): void {
    const room = roomFor(this.state.space);
    if (room === this.room) return;
    this.room = room;
    this.backend.setRoom(room, rampMs);
  }

  private syncNowPlaying(): void {
    if (this.state.layers.length === 0) this.backend.setNowPlaying(null, false);
    else this.backend.setNowPlaying(this.describe(this.state), this.state.isPlaying);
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
        this.applyGain(voice);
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
        this.applyAllGains();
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
}

import type { VoiceAcoustics } from '@/domain/acoustics';
import type { Room } from '@/domain/scenes';
import type { SoundId } from '@/domain/sounds';

/** What the lock screen / notification shows for the current mix. */
export type NowPlayingInfo = {
  readonly title: string;
  readonly artist: string;
};

/** Play or pause asked for outside the app: lock screen, headphones, a phone call. */
export type TransportRequest = 'play' | 'pause';

/** One looping sound. The engine owns its level; the backend owns how it is rendered. */
export interface VoiceHandle {
  /** Final linear gain 0..1 from the engine: user volume, curves and fades. */
  setGain(gain: number): void;
  /** Where and how the sound is heard. `rampMs` smooths the change so nothing clicks. */
  setAcoustics(acoustics: VoiceAcoustics, rampMs: number): void;
  /** Frees the voice. The handle must not be used afterwards. */
  release(): void;
}

/**
 * The platform's audio stack. The engine only talks to this interface, which keeps it testable
 * and lets the app fall back to a simpler stack where the 3D one is not available (Expo Go).
 */
export interface AudioBackend {
  /** True when placements, walls and rooms are rendered; false plays a flat mix. */
  readonly spatial: boolean;
  /** Configures the OS audio session (background playback, silent switch). Idempotent. */
  prepareSession(): Promise<void>;
  createVoice(soundId: SoundId): VoiceHandle;
  /** Starts or freezes all output. Voices keep their position in the loop while frozen. */
  setRunning(running: boolean): void;
  /** The echo of the space the listener is in. */
  setRoom(room: Room, rampMs: number): void;
  /** Lock screen / notification. `null` hides it. */
  setNowPlaying(info: NowPlayingInfo | null, playing: boolean): void;
  onTransportRequest(listener: (request: TransportRequest) => void): () => void;
}

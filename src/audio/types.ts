import type { SoundId } from '@/domain/sounds';

/** What the lock screen / notification shows for the current mix. */
export type NowPlayingInfo = {
  readonly title: string;
  readonly artist: string;
};

/**
 * One looping sound on the platform's audio stack. The engine only talks to this interface,
 * which keeps it testable and lets the backend be swapped (e.g. for a Web Audio based one).
 */
export interface PlayerHandle {
  /** Final linear gain 0..1, already including every curve and fade. */
  setVolume(volume: number): void;
  play(): void;
  pause(): void;
  /** Frees native resources. The handle must not be used afterwards. */
  release(): void;
  /**
   * Reports the native playing state. Fires for changes the engine did not ask for too, such as
   * lock-screen buttons or a phone call interrupting playback.
   */
  onPlayingChange(listener: (playing: boolean) => void): () => void;
  /** Shows (info) or hides (null) the lock-screen controls for this player. */
  setNowPlaying(info: NowPlayingInfo | null): void;
}

export interface AudioBackend {
  /** Configures the OS audio session (background playback, silent switch). Idempotent. */
  prepareSession(): Promise<void>;
  createPlayer(soundId: SoundId): PlayerHandle;
}

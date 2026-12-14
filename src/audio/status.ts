/** The parts of an expo-audio status the engine cares about. */
export type PlaybackSnapshot = { playing: boolean; isBuffering: boolean; paused: boolean };

/**
 * Whether a player is meant to be playing, as opposed to audible right now.
 *
 * The engine treats "stopped playing" as a pause from outside (lock screen, headphones, a call)
 * and pauses the whole mix, so a player that is only waiting for data must still count as playing:
 * - iOS reports `playing: false, isBuffering: true` while waiting to play.
 * - Android already reports the intended state while buffering.
 * - Web never sets `isBuffering`, and `playing` stays false until data arrives; `paused` (the
 *   media element's own flag) is the intent there.
 */
export function isPlaybackIntended(status: PlaybackSnapshot, platform: string): boolean {
  if (platform === 'web') return !status.paused;
  return status.playing || status.isBuffering;
}

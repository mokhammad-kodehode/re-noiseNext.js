export const TIMER_OPTIONS_MINUTES = [15, 30, 45, 60, 90, 120] as const;

const MIN_FADE_MS = 10_000;
const MAX_FADE_MS = 60_000;

/** The sound fades out over the last 10% of the timer, between 10 s and 1 min. */
export function fadeOutDuration(totalMs: number): number {
  const fade = Math.min(MAX_FADE_MS, Math.max(MIN_FADE_MS, totalMs * 0.1));
  return Math.min(fade, Math.max(0, totalMs));
}

/** 754_000 → "12:34", 4_354_000 → "1:12:34". Rounds up so "0:00" only shows at the end. */
export function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const ss = String(seconds).padStart(2, '0');
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${ss}` : `${minutes}:${ss}`;
}

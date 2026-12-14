import { useEffect, useState } from 'react';

import { formatDuration } from '@/domain/timer';

import { AppText, type AppTextProps } from './text';

type Props = Omit<AppTextProps, 'children'> & {
  endsAt: number;
  /** Wraps the formatted time, e.g. "Sleep in 12:04". */
  format?: (clock: string) => string;
};

/**
 * Live time-left label. Mount it only while a timer runs: the clock starts fresh on mount,
 * so it never shows a stale value from before the timer existed.
 */
export function Countdown({ endsAt, format = (clock) => clock, ...textProps }: Props) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  return <AppText {...textProps}>{format(formatDuration(endsAt - now))}</AppText>;
}

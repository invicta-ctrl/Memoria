// The one timer, for the rest timer (Body) and the mental reset (Rhythm). It counts to a clock time, so a
// phone that slept or a throttled tab still shows the right number.
import { useEffect, useRef, useState } from 'react';

/** Whole seconds until `end`, never below zero. Both are milliseconds. */
export const secondsLeft = (end: number, now: number): number => Math.max(0, Math.ceil((end - now) / 1000));

/** 90 is "1:30". */
export const formatClock = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

export function useCountdown(onDone?: () => void) {
  const [end, setEnd] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });

  useEffect(() => {
    if (end === null) return;
    const id = setInterval(() => {
      setNow(Date.now());
      if (Date.now() < end) return;
      clearInterval(id);
      setEnd(null);
      done.current?.();
    }, 250);
    return () => clearInterval(id);
  }, [end]);

  return {
    /** Seconds left, 0 when idle. */
    remaining: end === null ? 0 : secondsLeft(end, now),
    running: end !== null,
    start: (seconds: number) => {
      const from = Date.now();
      setNow(from);
      setEnd(from + seconds * 1000);
    },
    stop: () => setEnd(null),
  };
}

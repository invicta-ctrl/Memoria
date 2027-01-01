// The counts of Mind and Notes outside their own screens: of what is saved, then of everything once that has loaded.
import { useEffect, useState } from 'react';
import { syncChosen } from './sync-choice';
import type { Totals } from './totals';
import type { AppData } from './types';

/** The first screen comes first. */
const AFTER_MS = 1500;

/** null where this device has nothing but what is saved, or does not know yet. */
export function useTotals(data: AppData | null): Totals | null {
  const [count, setCount] = useState<((data: AppData) => Totals | null) | null>(null);
  const [totals, setTotals] = useState<Totals | null>(null);
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (!syncChosen()) return;
    let stop: (() => void) | undefined;
    const wait = setTimeout(() => void import('./totals').then((made) => {
      if (stop) return;
      stop = made.watchTotals(() => setTurn((t) => t + 1));
      setCount(() => made.totalsOf);
    }, () => undefined), AFTER_MS);
    return () => {
      clearTimeout(wait);
      stop?.();
      stop = () => undefined;
    };
  }, []);
  useEffect(() => { if (data && count) setTotals(count(data)); }, [data, count, turn]);
  return totals;
}

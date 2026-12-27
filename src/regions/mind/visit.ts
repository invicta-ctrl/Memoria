// What Mind remembers, in memory only: never saved and never sent. Where its dots were, for as long as the app is
// open; and where you were, for one visit, so that Back from a record finds Mind as you left it.
import { useEffect, useState } from 'react';
import type { Pillar } from '../../core/types';
import type { Point } from './graph-layout';
import type { Camera } from './graph-view';

/** So that the map holds still between visits. */
export const places = new Map<string, Point>();

export interface Visit {
  id: number;
  query: string;
  onlyLoose: boolean;
  selected: string | null;
  only: boolean;
  hidden: ReadonlySet<Pillar | 'tags'>;
  suggest: boolean;
  /** Where the graph was zoomed and moved to by hand, or null while it fits itself. */
  camera: Camera | null;
  open: Pillar[];
  tile: Pillar | null;
  brain: string | null;
  /** Rows shown in each long list. */
  limits: Record<string, number>;
  scroll: number;
  /** The link that was followed out, as the which-th of the links to that address. */
  row: { href: string; at: number } | null;
}

const fresh = (): Visit => ({ id: Math.random(), query: '', onlyLoose: false, selected: null, only: false, hidden: new Set(), suggest: false, camera: null, open: [], tile: null, brain: null, limits: {}, scroll: 0, row: null });

export let visit = fresh();

/** Each of Mind's history entries carries the visit's number. Back to one goes on; any other way in starts clean. */
export function enterVisit(): Visit {
  if ((window.history.state as { mind?: number } | null)?.mind !== visit.id) visit = fresh();
  return visit;
}

export function markEntry(): void {
  window.history.replaceState({ ...(window.history.state as object | null), mind: visit.id }, '');
}

/** State that is still there after Back. */
export function useKept<K extends keyof Visit>(key: K) {
  const [value, set] = useState<Visit[K]>(() => visit[key]);
  useEffect(() => {
    visit[key] = value;
  }, [key, value]);
  return [value, set] as const;
}

/** Rows drawn at once, as in Notes: thousands of them would freeze the screen. */
export const PAGE = 60;

/** How many rows of a long list are shown, and the way to show a page more. */
export function usePaged(name: string): [number, () => void] {
  const [limit, set] = useState(() => visit.limits[name] ?? PAGE);
  return [limit, () => {
    visit.limits[name] = limit + PAGE;
    set(limit + PAGE);
  }];
}

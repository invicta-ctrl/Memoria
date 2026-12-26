// A hash router: every screen has a link, and the browser's back button works. No server rules needed.
import { useSyncExternalStore } from 'react';
import { REGION_IDS } from './neural-bus';
import type { RegionId } from './types';

export interface Route {
  /** null on the launcher home. */
  region: RegionId | null;
  /** What follows the region, for a region's own tabs and detail screens: #/body/3d gives ['3d']. */
  path: string[];
  /** The Core sheet is open over the current screen. */
  core: boolean;
  notFound: boolean;
  /** The owner's profile, #/me. */
  me: boolean;
  /** The first-time setup, which covers the whole app: #/setup, or #/setup/profile for the profile alone. */
  setup?: 'all' | 'profile';
}

/** Home and the profile, which are drawn as a dark stage. */
export const onStage = (route: Route): boolean => !route.region && !route.notFound && !route.core && !route.setup;

export function parseHash(hash: string): Route {
  const [pathname = '', query = ''] = hash.replace(/^#/, '').split('?');
  const [first, ...path] = pathname.split('/').filter(Boolean).map(safeDecode);
  const region = REGION_IDS.find((id) => id === first) ?? null;
  if (first === 'setup') return { region: null, path: [], core: false, notFound: false, me: false, setup: path[0] === 'profile' ? 'profile' : 'all' };
  const me = first === 'me';
  return { region, path: region || me ? path : [], core: query === 'core', notFound: first !== undefined && region === null && !me, me };
}

function safeDecode(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

/** The link to a screen: href('focus', 'calendar') is "#/focus/calendar". */
export const href = (region: RegionId | null = null, ...path: string[]): string => (region ? `#/${[region, ...path.map(encodeURIComponent)].join('/')}` : '#/');

export const ME = '#/me';

export function navigate(to: string, { replace = false } = {}): void {
  if (replace) window.location.replace(to);
  else window.location.hash = to;
}

const subscribe = (onChange: () => void) => {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
};

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash);
  return parseHash(hash);
}

const base = () => window.location.hash.split('?')[0] || '#/';

export function openCore(): void {
  window.location.hash = `${base()}?core`;
  // Marks the entry as one this app added, so closing can step back over it.
  window.history.replaceState({ core: true }, '');
}

/** Closing steps back when opening added an entry, so back never reopens the sheet. A deep link is replaced instead. */
export function closeCore(): void {
  if ((window.history.state as { core?: boolean } | null)?.core) window.history.back();
  else navigate(base(), { replace: true });
}

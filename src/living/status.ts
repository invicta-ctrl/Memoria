// What the screens and the updater say to each other. Small, so a screen can use it without loading the updater.
import { useSyncExternalStore } from 'react';

/** Why the last update stopped short. */
export type Problem = 'offline' | 'signed-out' | 'full' | 'busy' | 'off' | 'failed';

export interface Status {
  /** The page being updated now. */
  running?: string;
  problem?: Problem;
}

let status: Status = {};
const listeners = new Set<() => void>();
const asked = new Set<(pageId: string) => void>();

export function setStatus(next: Status): void {
  status = next;
  for (const listener of listeners) listener();
}

export const getStatus = () => status;

export const useStatus = (): Status =>
  useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, getStatus);

/** "Update now". */
export const askUpdate = (pageId: string) => {
  for (const listener of asked) listener(pageId);
};

export const onAsked = (listener: (pageId: string) => void) => {
  asked.add(listener);
  return () => void asked.delete(listener);
};

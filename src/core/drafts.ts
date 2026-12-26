// Words typed but not sent yet. They are kept on the device, because a phone closes a web app it is not showing.
// They are not app data: nothing reads them but the box they were typed in, and sending or a reset removes them.
import { useSyncExternalStore } from 'react';
import { browserStorage } from './data-adapter';

export const DRAFTS_KEY = 'memoria:drafts';

let drafts: Record<string, string> | null = null;
const listeners = new Set<() => void>();

function stored(): Record<string, string> {
  try {
    const value: unknown = JSON.parse(browserStorage()?.getItem(DRAFTS_KEY) ?? '{}');
    if (typeof value !== 'object' || value === null) return {};
    return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === 'string'));
  } catch {
    return {};
  }
}

const all = () => (drafts ??= stored());

function keep(next: Record<string, string>) {
  drafts = next;
  try {
    if (Object.keys(next).length) browserStorage()?.setItem(DRAFTS_KEY, JSON.stringify(next));
    else browserStorage()?.removeItem(DRAFTS_KEY);
  } catch {
    // Storage is full or blocked. The words stay in memory, as before.
  }
  for (const listener of listeners) listener();
}

export const readDraft = (key: string): string => all()[key] ?? '';

export function writeDraft(key: string, text: string): void {
  const { [key]: _, ...others } = all();
  keep(text ? { ...others, [key]: text } : others);
}

/** Puts words back in their box, above anything typed there since. */
export const returnToDraft = (key: string, text: string): void => writeDraft(key, [text, readDraft(key)].filter(Boolean).join('\n'));

export const clearDrafts = (): void => keep({});

/** Forgets what is in memory and reads the device again. For tests. */
export const reloadDrafts = (): void => { drafts = null; };

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

// Another tab of the app wrote: read the device again, so that neither writes over the other's words.
globalThis.window?.addEventListener('storage', (event) => {
  if (event.key !== DRAFTS_KEY && event.key !== null) return;
  drafts = null;
  for (const listener of listeners) listener();
});

/** A text box's words. Two boxes with the same key show the same words. */
export function useDraft(key: string): [string, (text: string) => void] {
  return [useSyncExternalStore(subscribe, () => readDraft(key)), (text) => writeDraft(key, text)];
}

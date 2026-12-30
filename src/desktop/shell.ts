// What the Windows shell tells the page (src-tauri/src/shell.rs), as events of the page's own.

export const SHELL = { shown: 'memoria:shown', monitor: 'memoria:monitor', capture: 'memoria:capture' } as const;

export interface ShellPage {
  /** The window came into sight or went to the tray. */
  shown(on: boolean): void;
  monitor(on: boolean): void;
  capture(): void;
}

export function listenToShell(target: EventTarget, page: ShellPage): () => void {
  const flag = (event: Event) => (event as CustomEvent<boolean>).detail === true;
  const heard: [string, (event: Event) => void][] = [
    [SHELL.shown, (event) => page.shown(flag(event))],
    [SHELL.monitor, (event) => page.monitor(flag(event))],
    [SHELL.capture, () => page.capture()],
  ];
  for (const [name, listener] of heard) target.addEventListener(name, listener);
  return () => {
    for (const [name, listener] of heard) target.removeEventListener(name, listener);
  };
}

/** Escape leaves monitor mode, unless an open sheet or a field has a use for it first. */
export const leavesMonitor = (event: { key: string; defaultPrevented: boolean }, sheetOpen: boolean): boolean =>
  event.key === 'Escape' && !event.defaultPrevented && !sheetOpen;

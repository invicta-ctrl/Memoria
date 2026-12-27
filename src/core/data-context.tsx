import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Command } from './commands';
import type { DataAdapter, DispatchResult, StorageStatus } from './data-adapter';
import { clearDrafts } from './drafts';
import type { AppData, MemoryEvent } from './types';
import { visible } from './visible';

interface DataValue {
  /** null until the first load finishes. */
  data: AppData | null;
  status: StorageStatus;
  /** True when loading failed outright. */
  failed: boolean;
  dispatch: (command: Command) => Promise<DispatchResult>;
  reset: () => Promise<void>;
  /** Everything saved, as it is at this moment, for work that outlives a render. null until the first load. */
  read: () => AppData | null;
  subscribe: DataAdapter['subscribe'];
  backup: DataAdapter['backup'];
  restore: DataAdapter['restore'];
  space: DataAdapter['space'];
}

const DataContext = createContext<DataValue | null>(null);
const SavedContext = createContext<AppData | null>(null);

export function DataProvider({ adapter, children }: { adapter: DataAdapter; children: ReactNode }) {
  const [data, setData] = useState<AppData | null>(null);
  const [status, setStatus] = useState<StorageStatus>({ state: 'ok' });
  const [failed, setFailed] = useState(false);
  // Set as soon as a change is saved, ahead of the render that shows it.
  const latest = useRef<AppData | null>(null);

  useEffect(() => {
    let live = true;
    const unsubscribe = adapter.subscribe((state) => {
      latest.current = state.data;
      setData(state.data);
      setStatus(state.status);
    });
    adapter.load().then(
      (state) => {
        if (!live) return;
        latest.current ??= state.data;
        setData(state.data);
        setStatus(state.status);
      },
      () => live && setFailed(true),
    );
    return () => {
      live = false;
      unsubscribe();
    };
  }, [adapter]);

  const dispatch = useCallback(
    (command: Command): Promise<DispatchResult> => adapter.dispatch(command).catch(() => ({ ok: false, error: { code: 'unavailable', message: 'That could not be saved. Try again.' } })),
    [adapter],
  );
  // Stable across data changes, so effects that subscribe do not restart on every change.
  const reset = useCallback(() => adapter.reset().then(clearDrafts), [adapter]);
  const read = useCallback(() => latest.current, []);
  const subscribe = useCallback<DataAdapter['subscribe']>((listener) => adapter.subscribe(listener), [adapter]);
  const files = useMemo<Pick<DataValue, 'backup' | 'restore' | 'space'>>(() => ({ backup: () => adapter.backup(), restore: (text) => adapter.restore(text), space: () => adapter.space() }), [adapter]);
  const value = useMemo<DataValue>(() => ({ data: data && visible(data), status, failed, dispatch, reset, read, subscribe, ...files }), [data, status, failed, dispatch, reset, read, subscribe, files]);

  return <SavedContext.Provider value={data}><DataContext.Provider value={value}>{children}</DataContext.Provider></SavedContext.Provider>;
}

/**
 * Reads something out of everything that is saved, the set-aside included: only for Focus's sample thesis row
 * (core/focus.ts). Screens take `data` from useAppData.
 */
export function useSaved<T>(read: (data: AppData) => T): T | null {
  const saved = useContext(SavedContext);
  return useMemo(() => saved && read(saved), [saved, read]);
}

export function useAppData(): DataValue {
  const value = useContext(DataContext);
  if (!value) throw new Error('useAppData needs a DataProvider above it.');
  return value;
}

/** Calls back with each batch of new memory events, for live effects such as Mind lighting a region up. Pass a stable function. */
export function useMemoryEvents(onEvents: (events: MemoryEvent[]) => void): void {
  const { subscribe } = useAppData();
  useEffect(() => subscribe((_, events) => { if (events.length) onEvents(events); }), [subscribe, onEvents]);
}

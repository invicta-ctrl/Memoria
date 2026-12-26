import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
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
  subscribe: DataAdapter['subscribe'];
}

const DataContext = createContext<DataValue | null>(null);

export function DataProvider({ adapter, children }: { adapter: DataAdapter; children: ReactNode }) {
  const [data, setData] = useState<AppData | null>(null);
  const [status, setStatus] = useState<StorageStatus>({ state: 'ok' });
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    const unsubscribe = adapter.subscribe((state) => {
      setData(state.data);
      setStatus(state.status);
    });
    adapter.load().then(
      (state) => {
        if (!live) return;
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
  const subscribe = useCallback<DataAdapter['subscribe']>((listener) => adapter.subscribe(listener), [adapter]);
  const value = useMemo<DataValue>(() => ({ data: data && visible(data), status, failed, dispatch, reset, subscribe }), [data, status, failed, dispatch, reset, subscribe]);

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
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

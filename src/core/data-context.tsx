import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Command } from './commands';
import type { DataAdapter, DispatchResult, StorageStatus } from './data-adapter';
import { clearDrafts } from './drafts';
import { setSync } from './sync-choice';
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
  backup: DataAdapter['backup'];
  restore: DataAdapter['restore'];
  space: DataAdapter['space'];
  damaged: DataAdapter['damaged'];
  copies: DataAdapter['copies'];
  dropCopy: DataAdapter['dropCopy'];
  keepCopy: DataAdapter['keepCopy'];
}

/** The notes are other notes now, so what was learned from the old ones goes. */
const forget = () => import('./learned').then(({ forgetLearned }) => forgetLearned(), () => undefined);

const DataContext = createContext<DataValue | null>(null);
const SavedContext = createContext<AppData | null>(null);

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
  // A reset and a restore are for this device alone, so sync goes off before the data is replaced.
  const reset = useCallback(() => {
    setSync(false);
    return adapter.reset().then(clearDrafts).then(forget);
  }, [adapter]);
  const subscribe = useCallback<DataAdapter['subscribe']>((listener) => adapter.subscribe(listener), [adapter]);
  const files = useMemo<Pick<DataValue, 'backup' | 'restore' | 'space' | 'damaged' | 'copies' | 'dropCopy' | 'keepCopy'>>(() => ({ backup: () => adapter.backup(), restore: (text) => (setSync(false), adapter.restore(text).then((result) => (result.ok ? forget().then(() => result) : result))), space: () => adapter.space(), damaged: () => adapter.damaged(), copies: () => adapter.copies(), dropCopy: (key) => adapter.dropCopy(key), keepCopy: (aside) => adapter.keepCopy(aside) }), [adapter]);
  const value = useMemo<DataValue>(() => ({ data: data && visible(data), status, failed, dispatch, reset, subscribe, ...files }), [data, status, failed, dispatch, reset, subscribe, files]);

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

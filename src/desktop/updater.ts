// Prompt-before-download updater. Checks silently on launch and reconnect, downloads only when the owner presses
// "Install…" and says yes in Windows' own box, and recovers from 410 Gone. Rust does the work and keeps the token.

import { invokeDesktop, isDesktopRuntime } from './runtime';

export interface UpdateDownloadEvent {
  event: 'Started' | 'Progress' | 'Finished';
  data?: {
    contentLength?: number;
    chunkLength?: number;
  };
}

export interface UpdateHandle {
  version: string;
  currentVersion?: string;
  date?: string;
  body?: string;
  downloadAndInstall(onEvent?: (event: UpdateDownloadEvent) => void): Promise<void>;
  close(): Promise<void>;
}

export interface UpdaterState {
  status: 'idle' | 'available' | 'downloading' | 'installing' | 'error';
  version: string | null;
  notes: string | null;
  progressPercent: number | null;
  errorMessage: string | null;
}

export type CheckForUpdateFn = () => Promise<UpdateHandle | null>;

async function defaultCheckForUpdate(): Promise<UpdateHandle | null> {
  if (!isDesktopRuntime()) return null;
  const found = await invokeDesktop<{ version: string; body: string | null } | null>('update_check');
  if (!found) return null;

  return {
    version: found.version,
    body: found.body ?? undefined,
    async downloadAndInstall(onEvent) {
      // A Tauri channel: each message arrives wrapped, with its place in the order.
      const id = window.__TAURI_INTERNALS__?.transformCallback?.((raw) => {
        const { message } = raw as { message?: UpdateDownloadEvent };
        if (message) onEvent?.(message);
      });
      // The version shown: Rust installs no other.
      await invokeDesktop<void>('update_install', { version: found.version, onEvent: `__CHANNEL__:${id}` });
    },
    async close() {},
  };
}

function isSupersededError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? '');
  return /\b410\b|superseded|\bgone\b/i.test(message);
}

export interface UpdaterControllerOptions {
  checkForUpdate?: CheckForUpdateFn;
  isOnline?: () => boolean;
}

export function createDesktopUpdater(options: UpdaterControllerOptions = {}) {
  const checkForUpdate = options.checkForUpdate ?? defaultCheckForUpdate;
  const isOnline = options.isOnline ?? (() => (typeof navigator === 'undefined' ? true : navigator.onLine));

  let activeHandle: UpdateHandle | null = null;
  let deferredVersion: string | null = null;
  let state: UpdaterState = {
    status: 'idle',
    version: null,
    notes: null,
    progressPercent: null,
    errorMessage: null,
  };

  const listeners = new Set<(next: UpdaterState) => void>();

  function emit(next: UpdaterState) {
    state = next;
    for (const listener of listeners) listener(state);
  }

  async function releaseHandle() {
    const handle = activeHandle;
    activeHandle = null;
    if (handle) await handle.close().catch(() => undefined);
  }

  async function checkSilently(force = false): Promise<UpdaterState> {
    if (!isOnline()) return state;

    try {
      const next = await checkForUpdate();
      if (!next) {
        await releaseHandle();
        emit({ status: 'idle', version: null, notes: null, progressPercent: null, errorMessage: null });
        return state;
      }
      if (!force && deferredVersion === next.version) {
        await next.close().catch(() => undefined);
        return state;
      }
      await releaseHandle();
      activeHandle = next;
      emit({
        status: 'available',
        version: next.version,
        notes: next.body ?? null,
        progressPercent: null,
        errorMessage: null,
      });
      return state;
    } catch {
      // Silent background check: skip cleanly when offline or unreachable.
      return state;
    }
  }

  async function deferUpdate(): Promise<void> {
    if (activeHandle) deferredVersion = activeHandle.version;
    await releaseHandle();
    emit({ status: 'idle', version: null, notes: null, progressPercent: null, errorMessage: null });
  }

  let asking = false;

  async function downloadAndInstall(): Promise<void> {
    const handle = activeHandle;
    if (!handle || asking) return;
    asking = true;

    let totalBytes = 0;
    let downloadedBytes = 0;
    // Rust asks first, in Windows' own box: nothing shows as downloading until it has begun.
    const offered = state;

    try {
      await handle.downloadAndInstall((event) => {
        if (event.event === 'Started') {
          totalBytes = event.data?.contentLength ?? 0;
          downloadedBytes = 0;
          emit({ ...state, status: 'downloading', progressPercent: 0 });
        } else if (event.event === 'Progress') {
          downloadedBytes += event.data?.chunkLength ?? 0;
          const percent = totalBytes > 0 ? Math.min(100, Math.round((downloadedBytes / totalBytes) * 100)) : null;
          emit({ ...state, status: 'downloading', progressPercent: percent });
        } else if (event.event === 'Finished') {
          emit({ ...state, status: 'installing', progressPercent: 100 });
        }
      });
      emit({ ...state, status: 'installing', progressPercent: 100 });
    } catch (error) {
      if (String(error).includes('CANCELLED')) {
        emit(offered);
        return;
      }
      if (isSupersededError(error)) {
        // Release was superseded (410 Gone): close stale handle and re-check automatically.
        deferredVersion = null;
        await releaseHandle();
        await checkSilently(true);
        return;
      }
      emit({
        status: 'error',
        version: handle.version,
        notes: handle.body ?? null,
        progressPercent: null,
        errorMessage: error instanceof Error ? error.message : typeof error === 'string' && error ? error : 'Update download failed.',
      });
    } finally {
      asking = false;
    }
  }

  return {
    getState: () => state,
    subscribe(listener: (next: UpdaterState) => void) {
      listeners.add(listener);
      listener(state);
      return () => {
        listeners.delete(listener);
      };
    },
    checkSilently,
    deferUpdate,
    downloadAndInstall,
  };
}

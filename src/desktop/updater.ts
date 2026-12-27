// Prompt-before-download Tauri v2 updater controller.
// Checks silently on launch/reconnect with Bearer auth from Windows Credential Manager,
// downloads only when the owner clicks "Download & Install", and recovers cleanly from 410 Gone.

import { authGetToken, invokeDesktop, isDesktopRuntime } from './runtime';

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

export type CheckForUpdateFn = (options: { headers: Record<string, string> }) => Promise<UpdateHandle | null>;

interface RawTauriUpdateMetadata {
  rid: number;
  currentVersion: string;
  version: string;
  date?: string;
  body?: string;
}

async function defaultCheckForUpdate(options: { headers: Record<string, string> }): Promise<UpdateHandle | null> {
  if (!isDesktopRuntime()) return null;
  const meta = await invokeDesktop<RawTauriUpdateMetadata | null>('plugin:updater|check', {
    headers: options.headers,
  });
  if (!meta) return null;

  return {
    version: meta.version,
    currentVersion: meta.currentVersion,
    date: meta.date,
    body: meta.body,
    async downloadAndInstall(onEvent) {
      let channelId: number | undefined;
      if (onEvent && window.__TAURI_INTERNALS__?.transformCallback) {
        channelId = window.__TAURI_INTERNALS__.transformCallback((payload) => {
          onEvent(payload as UpdateDownloadEvent);
        });
      }
      await invokeDesktop<void>('plugin:updater|download_and_install', {
        rid: meta.rid,
        headers: options.headers,
        ...(channelId !== undefined ? { onEvent: `__CHANNEL__:${channelId}` } : {}),
      });
    },
    async close() {
      await invokeDesktop<void>('plugin:resources|close', { rid: meta.rid }).catch(() => undefined);
    },
  };
}

function isSupersededError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? '');
  return /\b410\b|superseded|\bgone\b/i.test(message);
}

export interface UpdaterControllerOptions {
  getToken?: () => Promise<string | null>;
  checkForUpdate?: CheckForUpdateFn;
  isOnline?: () => boolean;
}

export function createDesktopUpdater(options: UpdaterControllerOptions = {}) {
  const getToken = options.getToken ?? authGetToken;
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
    const token = await getToken();
    if (!token) return state;

    try {
      const next = await checkForUpdate({ headers: { Authorization: `Bearer ${token}` } });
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

  async function downloadAndInstall(): Promise<void> {
    const handle = activeHandle;
    if (!handle) return;

    let totalBytes = 0;
    let downloadedBytes = 0;
    emit({
      status: 'downloading',
      version: handle.version,
      notes: handle.body ?? null,
      progressPercent: 0,
      errorMessage: null,
    });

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
        errorMessage: error instanceof Error ? error.message : 'Update download failed.',
      });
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

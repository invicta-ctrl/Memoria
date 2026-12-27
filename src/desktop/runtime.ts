// Runtime detection and low-level Tauri v2 IPC helpers.
// Strictly lazy-loaded behind isDesktopRuntime() so web/iPhone first-load JS stays 0 B heavier.

export interface TauriInternals {
  invoke<T = unknown>(cmd: string, args?: Record<string, unknown>): Promise<T>;
  transformCallback?: (callback?: (response: unknown) => void, once?: boolean) => number;
}

declare global {
  interface Window {
    __TAURI_INTERNALS__?: TauriInternals;
  }
}

export function isDesktopRuntime(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.__TAURI_INTERNALS__ === 'object' &&
    window.__TAURI_INTERNALS__ !== null &&
    typeof window.__TAURI_INTERNALS__.invoke === 'function'
  );
}

export async function invokeDesktop<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (!isDesktopRuntime() || !window.__TAURI_INTERNALS__) {
    throw new Error('Memoria desktop runtime is not available');
  }
  return window.__TAURI_INTERNALS__.invoke<T>(cmd, args);
}

/** Reads the Memoria session Bearer token from Windows Credential Manager (never localStorage). */
export function authGetToken(): Promise<string | null> {
  return invokeDesktop<string | null>('auth_get_token');
}

/** Persists the Memoria session Bearer token into Windows Credential Manager. */
export function authSetToken(token: string): Promise<void> {
  return invokeDesktop<void>('auth_set_token', { token });
}

/** Removes the Memoria session Bearer token from Windows Credential Manager. */
export function authClearToken(): Promise<void> {
  return invokeDesktop<void>('auth_clear_token');
}

/** Updates the system tray status line (e.g. "PC: Connected"). */
export function setTrayStatus(label: string): Promise<void> {
  return invokeDesktop<void>('set_tray_status', { label });
}

/** Dynamically loads the desktop bridge modules only inside the Tauri Windows shell. */
export async function loadDesktopBridge() {
  if (!isDesktopRuntime()) return null;
  const [cortex, heartbeat, updater] = await Promise.all([
    import('./cortex-client'),
    import('./pc-heartbeat'),
    import('./updater'),
  ]);
  return { cortex, heartbeat, updater };
}

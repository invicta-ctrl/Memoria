// Runtime detection and the Tauri commands the page may call. The session token is not among them: Rust keeps it.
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

/** Updates the system tray status line (e.g. "PC: Connected"). */
export function setTrayStatus(label: string): Promise<void> {
  return invokeDesktop<void>('set_tray_status', { label });
}

// Authenticated outbound HTTPS heartbeat from Memoria Desktop to Cloudflare Worker.
// Uses Windows Credential Manager Bearer token (never localStorage) so the web/mobile
// "Set up your PC first" gate detects when this PC is linked and online.

import { authGetToken, setTrayStatus } from './runtime';

export interface HeartbeatOptions {
  workerOrigin: string;
  appVersion: string;
  cortexAvailable?: () => Promise<boolean>;
  intervalMs?: number;
  fetchImpl?: typeof fetch;
  getToken?: () => Promise<string | null>;
  onTrayStatus?: (label: string) => Promise<void> | void;
}

export interface HeartbeatResult {
  ok: boolean;
  status: 'connected' | 'unauthenticated' | 'offline' | 'error';
  lastSeenAt?: string;
}

const DEFAULT_INTERVAL_MS = 60_000;

export async function sendPcHeartbeat(options: HeartbeatOptions): Promise<HeartbeatResult> {
  const getToken = options.getToken ?? authGetToken;
  const fetchFn = options.fetchImpl ?? fetch;
  const updateTray = options.onTrayStatus ?? setTrayStatus;

  const token = await getToken();
  if (!token) {
    await updateTray('PC: Sign in required');
    return { ok: false, status: 'unauthenticated' };
  }

  const origin = options.workerOrigin.replace(/\/+$/, '');
  const cortexReady = options.cortexAvailable ? await options.cortexAvailable().catch(() => false) : false;

  try {
    const response = await fetchFn(`${origin}/api/desktop/heartbeat`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        platform: 'windows',
        appVersion: options.appVersion,
        cortexReady,
      }),
    });

    if (response.status === 401 || response.status === 403) {
      await updateTray('PC: Sign in required');
      return { ok: false, status: 'unauthenticated' };
    }
    if (!response.ok) {
      await updateTray('PC: Sync error');
      return { ok: false, status: 'error' };
    }

    const data = (await response.json().catch(() => ({}))) as { lastSeenAt?: string };
    await updateTray(cortexReady ? 'PC: Connected (Cortex ready)' : 'PC: Connected');
    return { ok: true, status: 'connected', lastSeenAt: data.lastSeenAt };
  } catch {
    await updateTray('PC: Offline');
    return { ok: false, status: 'offline' };
  }
}

export function startPcHeartbeat(options: HeartbeatOptions): { triggerNow: () => Promise<HeartbeatResult>; stop: () => void } {
  const intervalMs = options.intervalMs ?? DEFAULT_INTERVAL_MS;
  let stopped = false;

  const triggerNow = () => (stopped ? Promise.resolve({ ok: false, status: 'offline' as const }) : sendPcHeartbeat(options));
  void triggerNow();

  const timer = setInterval(() => {
    if (!stopped) void triggerNow();
  }, intervalMs);

  const onOnline = () => {
    if (!stopped) void triggerNow();
  };
  if (typeof window !== 'undefined') window.addEventListener('online', onOnline);

  return {
    triggerNow,
    stop() {
      stopped = true;
      clearInterval(timer);
      if (typeof window !== 'undefined') window.removeEventListener('online', onOnline);
    },
  };
}

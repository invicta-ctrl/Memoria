// Lazy-loaded desktop runtime host. Only fetched when window.__TAURI_INTERNALS__ exists.
import { useEffect, useMemo, useState } from 'react';
import { createCortexClient } from './cortex-client';
import { startPcHeartbeat } from './pc-heartbeat';
import { createDesktopUpdater, type UpdaterState } from './updater';
import { UpdateBanner } from './UpdateBanner';

const WORKER_ORIGIN = 'https://memoria.earllawrence-adriano-ce.workers.dev';
const APP_VERSION = '0.1.0';

export default function DesktopHost() {
  const updater = useMemo(() => createDesktopUpdater(), []);
  const [updateState, setUpdateState] = useState<UpdaterState>(() => updater.getState());

  useEffect(() => {
    const cortex = createCortexClient();
    const hb = startPcHeartbeat({
      workerOrigin: WORKER_ORIGIN,
      appVersion: APP_VERSION,
      cortexAvailable: async () => (await cortex.status()).available,
    });

    const unsub = updater.subscribe(setUpdateState);
    void updater.checkSilently();

    const onOnline = () => void updater.checkSilently();
    window.addEventListener('online', onOnline);

    return () => {
      window.removeEventListener('online', onOnline);
      unsub();
      hb.stop();
    };
  }, [updater]);

  return (
    <UpdateBanner
      state={updateState}
      onInstall={() => void updater.downloadAndInstall()}
      onLater={() => void updater.deferUpdate()}
    />
  );
}

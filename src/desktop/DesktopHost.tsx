// The desktop app's own part: the heartbeat, the tray line and the update banner. Only a desktop build has it.
import { useEffect, useMemo, useState } from 'react';
import { createCortexClient } from './cortex-client';
import { startPcHeartbeat } from './pc-heartbeat';
import { createDesktopUpdater, type UpdaterState } from './updater';
import { UpdateBanner } from './UpdateBanner';

const APP_VERSION = import.meta.env.DESKTOP_VERSION as string;

export default function DesktopHost() {
  const updater = useMemo(() => createDesktopUpdater(), []);
  const [updateState, setUpdateState] = useState<UpdaterState>(() => updater.getState());

  useEffect(() => {
    const cortex = createCortexClient();
    const hb = startPcHeartbeat({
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

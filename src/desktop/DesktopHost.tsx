// The desktop app's own part: the heartbeat, the tray line, the update banner, monitor mode and quick capture. Only a
// desktop build has it.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '../components';
import { setAppShown } from '../core/frames';
import { href, navigate } from '../core/router';
import { createCortexClient } from './cortex-client';
import { startPcHeartbeat } from './pc-heartbeat';
import { invokeDesktop } from './runtime';
import { leavesMonitor, listenToShell } from './shell';
import { createDesktopUpdater, type UpdaterState } from './updater';
import { UpdateBanner } from './UpdateBanner';
import './desktop.css';

const APP_VERSION = import.meta.env.DESKTOP_VERSION as string;

const setMonitor = (on: boolean) => void invokeDesktop('set_monitor', { on }).catch(() => undefined);

export default function DesktopHost({ onCapture }: { onCapture: () => void }) {
  const [monitor, showMonitor] = useState(false);
  const capture = useRef(onCapture);
  capture.current = onCapture;

  useEffect(() => {
    const stop = listenToShell(window, { shown: setAppShown, monitor: showMonitor, capture: () => capture.current() });
    // A page that was reloaded starts outside monitor mode, and the window with it.
    setMonitor(false);
    return stop;
  }, []);

  useEffect(() => {
    if (!monitor) return;
    const root = document.documentElement;
    root.dataset.monitor = '';
    navigate(href('pulse'));
    const press = (event: KeyboardEvent) => {
      if (leavesMonitor(event, document.querySelector('[role="dialog"]') !== null)) setMonitor(false);
    };
    window.addEventListener('keydown', press);
    return () => {
      window.removeEventListener('keydown', press);
      delete root.dataset.monitor;
    };
  }, [monitor]);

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
    <>
      {monitor && <Button className="monitor-exit" onClick={() => setMonitor(false)}>Exit monitor mode (Esc)</Button>}
      <UpdateBanner
        state={updateState}
        onInstall={() => void updater.downloadAndInstall()}
        onLater={() => void updater.deferUpdate()}
      />
    </>
  );
}

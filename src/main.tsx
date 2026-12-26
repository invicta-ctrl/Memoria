import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { DeviceAdapter, peekTheme } from './core/data-adapter';
import { DataProvider } from './core/data-context';
import { deviceStore } from './core/device-store';
import { onStage, parseHash } from './core/router';
import { goToSignIn, isSignedOut } from './core/signed-out';
import { applyScreenTheme } from './core/theme';
import { startPwa } from './pwa';
import { startSession } from './session';
import './styles/theme.css';
import './components/components.css';
import './styles/shell.css';

// The sample data is loaded only when it is needed.
const adapter = new DeviceAdapter({ store: deviceStore(), seed: async (now) => (await import('./core/seed-data')).createSeed(now) });

applyScreenTheme(onStage(parseHash(window.location.hash)), peekTheme());
startPwa();
startSession();

if (isSignedOut()) goToSignIn();
else createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <DataProvider adapter={adapter}>
      <App />
    </DataProvider>
  </StrictMode>,
);

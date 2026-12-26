import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { LocalMockAdapter, peekTheme } from './core/data-adapter';
import { DataProvider } from './core/data-context';
import { onStage, parseHash } from './core/router';
import { applyScreenTheme } from './core/theme';
import { startPwa } from './pwa';
import { startSession } from './session';
import './styles/theme.css';
import './components/components.css';
import './styles/shell.css';

// Phase 1 swaps this one line for the Worker API adapter. The sample data is loaded only when it is needed.
const adapter = new LocalMockAdapter({ seed: async (now) => (await import('./core/seed-data')).createSeed(now) });

applyScreenTheme(onStage(parseHash(window.location.hash)), peekTheme());
startPwa();
startSession();

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <DataProvider adapter={adapter}>
      <App />
    </DataProvider>
  </StrictMode>,
);

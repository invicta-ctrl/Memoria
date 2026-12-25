import { BrainCircuit, House } from 'lucide-react';
import { lazy, Suspense, useEffect, useRef, useState, type ComponentType } from 'react';
import { Button, EmptyState, Pill, ScreenHeader } from './components';
import { useAppData } from './core/data-context';
import { REGIONS, type RegionProps } from './core/regions.manifest';
import { closeCore, href, openCore, useRoute } from './core/router';
import { applyTheme } from './core/theme';
import type { AppData, RegionId } from './core/types';
import { useToday } from './core/use-today';
import { watchKeyboard } from './core/viewport';
import { ErrorBoundary } from './ErrorBoundary';
import { applyUpdate, useUpdateReady } from './pwa';

const SCREENS = Object.fromEntries(REGIONS.map((r) => [r.id, lazy(r.load)])) as unknown as Record<RegionId, ComponentType<RegionProps>>;
const CoreSheet = lazy(() => import('./regions/core-hub'));

const loading = <p className="loading" role="status">Loading</p>;

function Banners() {
  const { status, failed } = useAppData();
  const update = useUpdateReady();
  const message = failed
    ? 'Your data could not be loaded. Reload to try again.'
    : status.state === 'recovered'
      ? 'Saved data could not be read. A copy was kept and sample data was loaded.'
      : status.state === 'volatile'
        ? 'Changes are not being saved on this device and will be lost when the app closes.'
        : null;
  return (
    <>
      {message && <div className="banner banner-warning" role="alert"><p>{message}</p>{failed && <Button onClick={() => window.location.reload()}>Reload</Button>}</div>}
      {update && <div className="banner" role="status"><p>A new version is ready.</p><Button variant="primary" onClick={applyUpdate}>Update</Button></div>}
    </>
  );
}

function Home({ data }: { data: AppData | null }) {
  const now = new Date();
  return (
    <div className="screen">
      <ScreenHeader title="Memoria" subtitle="Your second brain" />
      <ul className="home-grid">
        {REGIONS.map(({ id, name, brain, icon: Icon, badge }) => {
          const value = data && badge(data, now);
          return (
            <li key={id}>
              <a className="tile" href={href(id)}>
                <span className={`tile-icon accent-${id}`}><Icon aria-hidden size={24} strokeWidth={1.5} /></span>
                <span className="tile-name">{name}</span>
                <span className="tile-brain">{brain}</span>
                <span className="tile-badge">{value && <Pill>{value}</Pill>}</span>
              </a>
            </li>
          );
        })}
      </ul>
      <p className="home-note">Early preview. It starts with sample data and saves on this device only.</p>
    </div>
  );
}

function Nav({ active, data, kind }: { active: RegionId | null | undefined; data: AppData | null; kind: 'dock' | 'sidebar' }) {
  const now = new Date();
  return (
    <nav className={kind} aria-label="Regions">
      {kind === 'sidebar' && <p className="brand">Memoria</p>}
      <ul>
        <li>
          <a className="nav-link" href={href()} aria-current={active === null ? 'page' : undefined}>
            <House aria-hidden size={20} strokeWidth={1.5} />
            <span className="nav-name">Home</span>
          </a>
        </li>
        {REGIONS.map(({ id, name, brain, icon: Icon, badge }) => {
          const value = kind === 'sidebar' && data ? badge(data, now) : null;
          return (
            <li key={id}>
              <a className="nav-link" href={href(id)} aria-current={active === id ? 'page' : undefined}>
                <Icon aria-hidden size={20} strokeWidth={1.5} />
                {kind === 'dock' ? <span className="nav-name">{name}</span> : (
                  <span className="nav-text"><span className="nav-name">{name}</span><span className="nav-brain">{brain}</span></span>
                )}
                {value && <span className="nav-badge num">{value}</span>}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function App() {
  const route = useRoute();
  const { data } = useAppData();
  const main = useRef<HTMLElement>(null);
  // Re-renders at midnight, so the date and every "today" below it move on.
  useToday();
  const screen = `${route.region ?? ''}/${route.path.join('/')}/${route.notFound}`;
  const previous = useRef(screen);
  const [coreMounted, setCoreMounted] = useState(route.core);
  if (route.core && !coreMounted) setCoreMounted(true);

  const theme = data?.settings.theme;
  useEffect(() => (theme ? applyTheme(theme) : undefined), [theme]);
  useEffect(watchKeyboard, []);

  useEffect(() => {
    const region = REGIONS.find((r) => r.id === route.region);
    document.title = region ? `${region.name} · Memoria` : 'Memoria';
    if (previous.current === screen) return;
    previous.current = screen;
    // A tab or a list that stays on screen keeps the focus and the scroll position.
    const focused = document.activeElement;
    if (focused !== main.current && main.current?.contains(focused)) return;
    // Moving to another screen starts at its top, and screen readers follow.
    window.scrollTo(0, 0);
    main.current?.focus({ preventScroll: true });
  }, [screen, route.region]);

  const active = route.notFound ? undefined : route.region;
  const Screen = route.region && SCREENS[route.region];

  return (
    <div className="app" data-ready={data ? '' : undefined}>
      <Nav kind="sidebar" active={active} data={data} />
      <div className="column">
        <header className="topbar">
          <p className="topbar-date">{new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date())}</p>
          <Button className="core-pill" icon={BrainCircuit} onClick={openCore} aria-haspopup="dialog">Core</Button>
        </header>
        <main id="main" ref={main} tabIndex={-1}>
          <Banners />
          <ErrorBoundary key={route.region ?? 'home'}>
            <Suspense fallback={loading}>
              {route.notFound ? (
                <div className="screen">
                  <ScreenHeader title="Page not found" />
                  <EmptyState title="Nothing lives at this address" action={<a className="btn btn-primary" href={href()}>Go home</a>} />
                </div>
              ) : Screen ? <Screen path={route.path} /> : <Home data={data} />}
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>
      <Nav kind="dock" active={active} data={data} />
      {coreMounted && (
        <ErrorBoundary>
          <Suspense fallback={null}>
            <CoreSheet open={route.core} onOpenChange={(open) => { if (!open) closeCore(); }} />
          </Suspense>
        </ErrorBoundary>
      )}
    </div>
  );
}

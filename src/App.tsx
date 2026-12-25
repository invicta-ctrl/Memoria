import { PlusIcon } from './components/icons';
import { lazy, Suspense, useEffect, useRef, useState, type ComponentType } from 'react';
import { Button, EmptyState, Pill, ScreenHeader } from './components';
import { useAppData } from './core/data-context';
import { REGIONS, type RegionProps } from './core/regions.manifest';
import { closeCore, href, useRoute } from './core/router';
import { applyTheme } from './core/theme';
import type { AppData, RegionId } from './core/types';
import { useToday } from './core/use-today';
import { watchKeyboard } from './core/viewport';
import { ErrorBoundary } from './ErrorBoundary';
import { applyUpdate, useUpdateReady } from './pwa';
import { Dock, Sidebar } from './shell/Nav';
import { TopBar } from './shell/TopBar';

const SCREENS = Object.fromEntries(REGIONS.map((r) => [r.id, lazy(r.load)])) as unknown as Record<RegionId, ComponentType<RegionProps>>;
const CoreSheet = lazy(() => import('./regions/core-hub'));
const AddSheet = lazy(() => import('./shell/AddSheet'));
const MoreSheet = lazy(() => import('./shell/MoreSheet'));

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
        {REGIONS.map(({ id, name, icon: Icon, badge }) => {
          const value = data && badge(data, now);
          return (
            <li key={id}>
              <a className="tile" href={href(id)}>
                <span className={`tile-icon accent-${id}`}><Icon size={24} /></span>
                <span className="tile-name">{name}</span>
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

  // Which of the two shell sheets is showing, and which have been asked for at least once.
  const [sheet, setSheet] = useState<'add' | 'more' | null>(null);
  const [mounted, setMounted] = useState<{ add?: true; more?: true }>({});
  const [saved, setSaved] = useState(false);
  const open = (which: 'add' | 'more') => {
    setMounted((m) => ({ ...m, [which]: true }));
    setSaved(false);
    setSheet(which);
  };
  // Back and links leave the sheets behind.
  useEffect(() => setSheet(null), [screen]);
  useEffect(() => {
    if (!saved) return;
    const timeout = window.setTimeout(() => setSaved(false), 2400);
    return () => window.clearTimeout(timeout);
  }, [saved]);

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
    <div className="app" data-ready={data ? '' : undefined} data-area={active ?? undefined}>
      <Sidebar active={active} data={data} />
      <div className="column">
        <TopBar />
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
      <Dock active={active} onMore={() => open('more')} />
      <button type="button" className="fab" aria-label="Add" aria-haspopup="dialog" onClick={() => open('add')}>
        <PlusIcon size={28} />
      </button>
      <p className="toast" role="status">{saved && 'Saved to Notes'}</p>
      <Suspense fallback={null}>
        {mounted.add && <AddSheet open={sheet === 'add'} onClose={() => setSheet(null)} onSaved={() => { setSheet(null); setSaved(true); }} />}
        {mounted.more && <MoreSheet open={sheet === 'more'} onClose={() => setSheet(null)} />}
      </Suspense>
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

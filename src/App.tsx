import { PlusIcon } from './components/icons';
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type ComponentType } from 'react';
import { Button, buttonVariants, EmptyState, ScreenHeader } from './components';
import { useAppData } from './core/data-context';
import { REGIONS, type RegionProps } from './core/regions.manifest';
import { closeCore, href, useRoute } from './core/router';
import { SIGN_IN_PATH } from './core/session';
import { applyTheme } from './core/theme';
import type { RegionId } from './core/types';
import { useToday } from './core/use-today';
import { holdKeyboard, watchKeyboard } from './core/viewport';
import { returnToDraft } from './core/drafts';
import { ErrorBoundary } from './ErrorBoundary';
import { applyUpdate, useUpdateReady } from './pwa';
import { useSignedOut } from './session';
import { Dock, Sidebar } from './shell/Nav';
import { TopBar } from './shell/TopBar';

const SCREENS = Object.fromEntries(REGIONS.map((r) => [r.id, lazy(r.load)])) as unknown as Record<RegionId, ComponentType<RegionProps>>;
const Home = lazy(() => import('./shell/Home'));
const Me = lazy(() => import('./me/Me'));
const CoreSheet = lazy(() => import('./regions/core-hub'));
// It stands outside the screens' own error boundary, so a file that cannot be loaded must not take the app with it.
const Erased = lazy(() => import('./shell/Erased').catch(() => ({ default: () => null })));
const loadAdd = () => import('./shell/AddSheet');
const AddSheet = lazy(loadAdd);
const SearchSheet = lazy(() => import('./shell/SearchSheet'));
const MoreSheet = lazy(() => import('./shell/MoreSheet'));
const Setup = lazy(() => import('./setup/Setup'));
// Only the desktop app's build has it: the web build drops the whole import.
const DesktopHost = import.meta.env.DESKTOP_VERSION ? lazy(() => import('./desktop/DesktopHost')) : null;

const loading = <p className="loading" role="status">Loading</p>;

function Banners({ onCapture }: { onCapture: () => void }) {
  const { status, failed, damaged } = useAppData();
  const update = useUpdateReady();
  const signedOut = useSignedOut();
  const saveKept = async () => {
    const text = await damaged();
    if (text !== null) await (await import('./core/save-file')).saveDamaged(text);
  };
  const message = failed
    ? 'Your data could not be loaded. Reload to try again.'
    : status.state === 'recovered'
      ? 'Saved data could not be read. A copy was kept, and Memoria started empty.'
      : status.state === 'volatile' && status.reason === 'newer'
        ? 'Your data was saved by a newer version of Memoria and is safe. Update or reload to see it.'
      : status.state === 'volatile'
        ? 'Changes are not being saved on this device and will be lost when the app closes.'
        : null;
  return (
    <>
      {DesktopHost && <Suspense fallback={null}><DesktopHost onCapture={onCapture} /></Suspense>}
      {message && <div className="banner banner-warning" role="alert"><p>{message}</p>{failed && <Button onClick={() => window.location.reload()}>Reload</Button>}{status.state === 'recovered' && <Button onClick={() => void saveKept().catch(() => undefined)}>Save the copy</Button>}</div>}
      <Suspense fallback={null}><Erased /></Suspense>
      {update && <div className="banner" role="status"><p>A new version is ready.</p><Button variant="primary" onClick={applyUpdate}>Update</Button></div>}
      {signedOut && (
        <div className="banner" role="status">
          <p>Sign in to get updates.</p>
          {/* Leaving without a connection would end on an error page with no way back in an installed app. */}
          <a className={buttonVariants({ variant: 'secondary' })} href={SIGN_IN_PATH} onClick={(event) => { if (!navigator.onLine) event.preventDefault(); }}>Sign in</a>
        </div>
      )}
    </>
  );
}

/** The sheets of the shell. Core has its own, because its address can be linked to. */
type Shown = 'add' | 'more' | 'search';

export function App() {
  const route = useRoute();
  const { data, dispatch } = useAppData();
  const main = useRef<HTMLElement>(null);
  // Re-renders at midnight, so the date and every "today" below it move on.
  useToday();
  const screen = `${route.me ? 'me' : route.region ?? ''}/${route.path.join('/')}/${route.notFound}`;
  const previous = useRef(screen);
  const [coreMounted, setCoreMounted] = useState(route.core);
  if (route.core && !coreMounted) setCoreMounted(true);

  const theme = data?.settings.theme;
  // Before the paint, so a screen is never seen in the other theme's colors.
  useLayoutEffect(() => (theme ? applyTheme(theme) : undefined), [theme]);
  useEffect(watchKeyboard, []);

  const checked = useRef(false);
  useEffect(() => {
    if (!data || checked.current) return;
    checked.current = true;
    void import('./core/owner-check').then(({ checkOwner }) => checkOwner(data, dispatch), () => undefined);
  }, [data, dispatch]);

  // Which of the two shell sheets is showing, and which have been asked for at least once.
  const [sheet, setSheet] = useState<Shown | null>(null);
  const [mounted, setMounted] = useState<Partial<Record<Shown, true>>>({});
  const [saved, setSaved] = useState<{ id: string; text: string } | null>(null);
  const open = (which: Shown) => {
    setMounted((m) => ({ ...m, [which]: true }));
    setSaved(null);
    setSheet(which);
    if (which !== 'more') holdKeyboard();
  };
  // Ready before the first tap on Add, and out of the way of opening the app.
  const ready = data !== null;
  useEffect(() => {
    if (!ready) return;
    const timeout = window.setTimeout(() => void loadAdd().catch(() => undefined), 800);
    return () => window.clearTimeout(timeout);
  }, [ready]);
  const undo = async () => {
    if (!saved) return;
    holdKeyboard();
    const result = await dispatch({ type: 'note.undoCapture', noteId: saved.id });
    setSaved(null);
    if (!result.ok) return;
    // The words go back where they were typed, so nothing is lost by taking a note back.
    returnToDraft('note', saved.text);
    setSheet('add');
  };
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'k' || !(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
      event.preventDefault();
      // Another sheet that is open keeps its place and its unsaved words.
      if (!document.querySelector('[role="dialog"]')) open('search');
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, []);
  // Back and links leave the sheets behind.
  useEffect(() => setSheet(null), [screen]);
  useEffect(() => {
    if (!saved) return;
    const timeout = window.setTimeout(() => setSaved(null), 8000);
    return () => window.clearTimeout(timeout);
  }, [saved]);

  useEffect(() => {
    const region = REGIONS.find((r) => r.id === route.region);
    document.title = region ? `${region.name} · Memoria` : route.me ? 'Profile · Memoria' : 'Memoria';
    if (previous.current === screen) return;
    previous.current = screen;
    // A tab or a list that stays on screen keeps the focus and the scroll position.
    const focused = document.activeElement;
    if (focused !== main.current && main.current?.contains(focused)) return;
    // Moving to another screen starts at its top, and screen readers follow.
    window.scrollTo(0, 0);
    main.current?.focus({ preventScroll: true });
  }, [screen, route.region, route.me]);

  if (route.setup) {
    return (
      <ErrorBoundary><Suspense fallback={loading}>{data ? <Setup key={route.setup} only={route.setup} data={data} /> : loading}</Suspense></ErrorBoundary>
    );
  }

  const active = route.notFound || route.me ? undefined : route.region;
  const Screen = route.region && SCREENS[route.region];

  return (
    <div className="app" data-ready={data ? '' : undefined} data-area={active ?? undefined}>
      <Sidebar active={active} data={data} />
      <div className="column">
        <TopBar onSearch={() => open('search')} />
        <main id="main" ref={main} tabIndex={-1}>
          {/* A sheet that is open keeps its place and its unsaved words, as with the search shortcut. */}
          <Banners onCapture={() => { if (!document.querySelector('[role="dialog"]')) open('add'); }} />
          <ErrorBoundary key={route.me ? 'me' : route.region ?? 'home'}>
            <Suspense fallback={loading}>
              {route.notFound ? (
                <div className="screen">
                  <ScreenHeader title="Page not found" />
                  <EmptyState title="Nothing lives at this address" action={<a className={buttonVariants({ variant: 'primary' })} href={href()}>Go home</a>} />
                </div>
              ) : Screen ? <Screen path={route.path} /> : route.me ? <Me /> : <Home onSearch={() => open('search')} />}
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>
      <Dock active={active} onMore={() => open('more')} />
      <button type="button" className="fab" aria-label="Add" aria-haspopup="dialog" onClick={() => open('add')}>
        <PlusIcon size={28} />
      </button>
      <div className="toast" data-open={saved ? '' : undefined}>
        <p role="status">{saved && 'Saved to Notes'}</p>
        {saved && <button type="button" onClick={() => void undo()}>Undo</button>}
      </div>
      <Suspense fallback={null}>
        {mounted.add && <AddSheet open={sheet === 'add'} onClose={() => setSheet(null)} onSaved={(id, text) => { setSheet(null); setSaved({ id, text }); }} />}
        {mounted.search && <SearchSheet open={sheet === 'search'} onClose={() => setSheet(null)} />}
        {mounted.more && <MoreSheet open={sheet === 'more'} onClose={() => setSheet(null)} onSearch={() => open('search')} />}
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

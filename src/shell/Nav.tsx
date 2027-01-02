import type { MouseEvent } from 'react';
import { AppsIcon, SearchIcon } from '../components/icons';
import { screenAt, type RegionDefinition } from '../core/regions.manifest';
import { href, navigate } from '../core/router';

/** Moves between an app's screens without piling up history, so Back leaves the app. A press for a new tab stays a link. */
function swap(event: MouseEvent<HTMLAnchorElement>) {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  navigate(event.currentTarget.getAttribute('href')!, { replace: true });
}

/**
 * The bar of an open app: always the way back to the launcher, then that app's own screens, if it has more than one.
 * It floats at the bottom of a phone and stands at the top of a wide screen.
 */
export function AppBar({ app, path }: { app?: RegionDefinition | undefined; path: string[] }) {
  const screens = app?.screens;
  const current = screens && screenAt(screens, path);
  return (
    <nav className="dock" aria-label={app ? app.name : 'Memoria'}>
      <a className="dock-apps" href={href()} aria-label="All apps"><AppsIcon size={24} /><span>Apps</span></a>
      {app && screens && (
        <ul>
          {screens.map((screen) => {
            const { name, icon: Icon, path: to } = screen;
            return (
              <li key={name}>
                <a className="nav-link" href={to ? href(app.id, to) : href(app.id)} aria-current={screen === current ? 'page' : undefined} onClick={swap}>
                  <Icon size={22} filled={screen === current} />
                  <span>{name}</span>
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </nav>
  );
}

/** The launcher's own bar: one wide search. */
export function SearchBar({ onSearch }: { onSearch: () => void }) {
  return (
    <div className="dock dock-home">
      <button type="button" className="dock-search" aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K" onClick={onSearch}><SearchIcon size={22} />Search</button>
    </div>
  );
}

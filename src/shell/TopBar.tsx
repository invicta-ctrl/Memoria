import { useEffect, useState } from 'react';
import { CoreIcon, SearchIcon } from '../components/icons';
import { openCore } from '../core/router';

/** The screen's large title, once it has scrolled under the bar. */
function useCompactTitle(): string {
  const [title, setTitle] = useState('');
  useEffect(() => {
    const read = () => {
      const heading = document.querySelector('main h1');
      const bar = document.querySelector('.topbar');
      setTitle(heading && bar && window.scrollY > 0 && heading.getBoundingClientRect().bottom <= bar.getBoundingClientRect().bottom ? (heading.textContent ?? '') : '');
    };
    window.addEventListener('scroll', read, { passive: true });
    window.addEventListener('hashchange', read);
    return () => {
      window.removeEventListener('scroll', read);
      window.removeEventListener('hashchange', read);
    };
  }, []);
  return title;
}

/** An open app's top row: its title once the page has scrolled under it, then search and Core. Glass while it holds the title. */
export function TopBar({ onSearch }: { onSearch: () => void }) {
  const title = useCompactTitle();
  return (
    <header className="topbar" data-scrolled={title ? '' : undefined}>
      {title && <p className="topbar-title" aria-hidden>{title}</p>}
      <button type="button" className="round search-button" aria-label="Search" aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K" onClick={onSearch}>
        <SearchIcon size={22} />
      </button>
      <button type="button" className="round core-button" aria-label="Core" aria-haspopup="dialog" onClick={openCore}>
        <CoreIcon size={22} />
      </button>
    </header>
  );
}

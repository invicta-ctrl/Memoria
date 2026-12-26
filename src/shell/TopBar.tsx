import { useEffect, useState } from 'react';
import { CoreIcon, SearchIcon } from '../components/icons';
import { href, openCore } from '../core/router';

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

/** Glass once content scrolls under it. The mark and the Core button are for phones; the sidebar holds both on wide screens. */
export function TopBar({ onSearch }: { onSearch: () => void }) {
  const title = useCompactTitle();
  return (
    <header className="topbar" data-scrolled={title ? '' : undefined}>
      <a className="topbar-mark" href={href()} aria-label="Memoria home">
        <svg aria-hidden viewBox="56 56 400 400" width="30" height="30">
          <path d="M136 348 176 168 256 280 336 168 376 348" fill="none" stroke="currentColor" strokeWidth="28" strokeLinecap="round" strokeLinejoin="round" />
          <g fill="currentColor"><circle cx="136" cy="348" r="30" /><circle cx="176" cy="168" r="30" /><circle cx="336" cy="168" r="30" /><circle cx="376" cy="348" r="30" /><circle cx="256" cy="280" r="42" /></g>
        </svg>
      </a>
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

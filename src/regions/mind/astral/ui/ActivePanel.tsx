import { useEffect, useRef, useState } from 'react';
import { does, freshness, NOW_MS, since, type Living, type LivingProject } from '../data/living';
import { Icon } from './icons';

/** The time now, said again twice a minute, so that "5 min" stays true. */
export function useNow(every = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(timer);
  }, [every]);
  return Math.max(now, Date.now());
}

/** How many of what agents did last are listed. */
const LATEST = 10;

/** Projects that are being worked on, as folders with their files, and what agents do as it happens. */
export function ActivePanel({ living, has, onProject, onClose }: { living: Living | null; /** whether the map has notes of it */ has: (p: LivingProject) => boolean; onProject: (p: LivingProject) => void; onClose: () => void }) {
  const title = useRef<HTMLHeadingElement>(null);
  const now = useNow();
  const [turned, setTurned] = useState<ReadonlySet<string>>(new Set()); // folders folded the other way than by themselves
  useEffect(() => {
    const opener = document.activeElement;
    title.current?.focus({ preventScroll: true });
    return () => {
      if (opener instanceof HTMLElement && opener !== document.body) setTimeout(() => document.activeElement === document.body && opener.focus({ preventScroll: true }));
    };
  }, []);
  const latest = living?.recent.slice(0, LATEST) ?? [];
  return (
    <aside className="panel glass active-panel" aria-labelledby="active-title">
      <div className="panel-head">
        <h2 id="active-title" ref={title} tabIndex={-1}>Active</h2>
        <button className="icon-button" onClick={onClose} aria-label="Close active projects">
          <Icon name="close" />
        </button>
      </div>
      {!living?.projects.length && !latest.length && <p className="body">Nothing has been worked on in the last 7 days. Projects show here by themselves when you or an agent use their files.</p>}
      {!!latest.length && (
        <>
          <h3>Agents</h3>
          <ul className="touches">
            {latest.map((t) => (
              <li key={`${t.agent}|${t.action}|${t.name}|${t.project}`} className={now - t.at < NOW_MS ? 'now' : undefined}>
                <span className="beat" aria-hidden="true" />
                <span className="name">{t.agent} {now - t.at < NOW_MS ? 'is' : 'was'} {does(t)}{t.project && <small>{t.project}</small>}</span>
                <span className="count">{since(t.at, now)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {!!living?.projects.length && (
        <>
          <h3>Projects</h3>
          <ul className="folders">
            {living.projects.map((p, i) => {
              const id = `${p.space}|${p.project}`;
              // the ones worked on last stand open
              const open = (i < 3) !== turned.has(id);
              return (
                <li key={id} style={{ opacity: freshness(p.last, now) }}>
                  <div className="folder">
                    <button className="fold" aria-expanded={open} aria-label={`Files in ${p.project}`} onClick={() => setTurned((s) => new Set(s.has(id) ? [...s].filter((x) => x !== id) : [...s, id]))}>
                      <Icon name="folder" />
                    </button>
                    <button className="group-row" disabled={!has(p)} title={has(p) ? 'Show its notes on the map' : undefined} onClick={() => onProject(p)}>
                      <span className="name">{p.project}</span>
                      <span className="count">{since(p.last, now)}</span>
                    </button>
                  </div>
                  {open && (
                    <ul aria-label={`Files in ${p.project}`}>
                      {p.files.map((f) => (
                        <li key={f.name} className={now - f.last < NOW_MS ? 'now' : undefined}>
                          <Icon name="file" />
                          <span className="name">{f.name}</span>
                          {f.edited && <span className="edited">edited</span>}
                          <span className="count">{since(f.last, now)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
      <p className="meta">Read from what your agents write down on your PC: names and times only, never what is in a file. A project fades when it is quiet and leaves after 7 days.</p>
    </aside>
  );
}

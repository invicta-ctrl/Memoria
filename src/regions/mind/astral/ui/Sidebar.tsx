import { useMemo, useState } from 'react';
import { PEOPLE, type Graph } from '../data/graph';
import { NOW_MS, since, type Living, type LivingProject } from '../data/living';
import { useNow } from './ActivePanel';
import { Icon } from './icons';

export type View = 'galaxies' | 'brain' | 'shapes' | 'arrange';
const VIEWS: { id: View; name: string }[] = [{ id: 'galaxies', name: 'Galaxies' }, { id: 'brain', name: 'Brain' }, { id: 'shapes', name: 'Shapes' }, { id: 'arrange', name: 'Arrange' }];

/** How many of a space's projects the list shows before it is asked for the rest: the largest. */
const SHOWN = 10;
/** How many active projects it shows; the panel has the rest. */
const ACTIVE = 4;

interface Props { graph: Graph; view: View; focus: number; /** how the PC stands, in words */ from: string; on: boolean; onView: (v: View) => void; onPeople: () => void; onSearch: () => void; living: Living | null; onActive: () => void; onLiving: (p: LivingProject) => void; onGroup: (id: string) => void; onList: () => void; /** the project being looked at */ part?: { id: string; sub: string }; onPart: (id: string, sub: string) => void; /** absent when the map already shows only the chosen group */ onOnly?: () => void; /** on a phone, where the list lies over the map */ onClose?: () => void }

export function Sidebar({ graph, view, focus, from, on, onView, onPeople, onSearch, onGroup, onList, onOnly, part, onPart, living, onActive, onLiving, onClose }: Props) {
  const now = useNow();
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set()); // the spaces whose projects are folded open
  // for each group, its projects and how many notes each holds, the largest first
  const projects = useMemo(() => {
    const found = graph.groups.map(() => new Map<string, number>());
    graph.notes.forEach((n, i) => n.sub && found[graph.groupOf[i]!]!.set(n.sub, (found[graph.groupOf[i]!]!.get(n.sub) ?? 0) + 1));
    return found.map((m) => [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])));
  }, [graph]);
  const [all, setAll] = useState<ReadonlySet<string>>(new Set()); // the spaces showing more than their largest projects
  const fold = (id: string) => setOpen((now) => new Set(now.has(id) ? [...now].filter((x) => x !== id) : [...now, id]));
  return (
    <aside className="side-list glass">
      <header>
        {/* the app this map is from; the screen's own heading is Mind */}
        <p className="app-name">Astral Brain</p>
        <p className="pc"><span className={`beat ${on ? 'on' : ''}`} aria-hidden="true" />{from}</p>
        {onClose && <button className="icon-button" onClick={onClose} aria-label="Close the list"><Icon name="close" /></button>}
      </header>
      <nav aria-label="Views">
        {VIEWS.map((v) => (
          <button key={v.id} className="item" aria-current={view === v.id ? 'page' : undefined} onClick={() => onView(v.id)}>
            <Icon name={v.id} />
            {v.name}
          </button>
        ))}
        <button className="item" onClick={onActive}>
          <Icon name="active" />
          Active
          {living?.recent.some((t) => now - t.at < NOW_MS) && <span className="beat on" role="img" aria-label="Agents are working" />}
        </button>
        <button className="item" onClick={onPeople}>
          <Icon name="people" />
          People
        </button>
        <button className="item" onClick={onSearch}>
          <Icon name="search" />
          Search
          {!onClose && <kbd>/</kbd>}
        </button>
      </nav>
      {!!living?.projects.length && (
        <>
          <h2 id="living-title">Active projects</h2>
          <ul aria-labelledby="living-title" className="living">
            {living.projects.slice(0, ACTIVE).map((p) => (
              <li key={`${p.space}|${p.project}`}>
                <button className="group-row" onClick={() => onLiving(p)}>
                  <span className={`beat ${now - p.last < NOW_MS ? 'on' : ''}`} aria-hidden="true" />
                  <span className="name">{p.project}</span>
                  <span className="count">{since(p.last, now)}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <h2 id="groups-title">Groups</h2>
      <ul aria-labelledby="groups-title" className="groups">
        {/* people have their own way in, above */}
        {graph.groups.map((f, i) => f.id !== PEOPLE && (
          <li key={f.id}>
            {projects[i]!.length > 0 && (
              <button className="fold" aria-expanded={open.has(f.id)} aria-label={`Projects in ${f.name}`} onClick={() => fold(f.id)}>
                <Icon name="back" />
              </button>
            )}
            <button className="group-row" aria-pressed={focus === i} onClick={() => onGroup(f.id)}>
              <span className="dot" style={{ background: f.color }} />
              <span className="name">{f.name}</span>
              <span className="count">{graph.counts[i]!.toLocaleString('en-US')}</span>
            </button>
            {/* the next stop after the group, so that the keyboard reaches its notes */}
            {focus === i && <button className="group-row list-notes" onClick={onList}>List its notes</button>}
            {focus === i && onOnly && <button className="group-row list-notes" onClick={onOnly}>Show only it</button>}
            {open.has(f.id) && (
              <ul className="subs" aria-label={`Projects in ${f.name}`}>
                {(all.has(f.id) ? projects[i]! : projects[i]!.slice(0, SHOWN)).map(([sub, count]) => (
                  <li key={sub}>
                    <button className="group-row" aria-pressed={part?.id === f.id && part.sub === sub} onClick={() => onPart(f.id, sub)}>
                      <span className="name">{sub}</span>
                      <span className="count">{count.toLocaleString('en-US')}</span>
                    </button>
                  </li>
                ))}
                {!all.has(f.id) && projects[i]!.length > SHOWN && (
                  <li>
                    <button className="group-row list-notes" onClick={() => setAll((now) => new Set([...now, f.id]))}>{projects[i]!.length - SHOWN} more</button>
                  </li>
                )}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </aside>
  );
}

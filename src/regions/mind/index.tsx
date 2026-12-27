// Mind: search, then the graph, the brain or one of the list lenses. It only reads: the Neural Bus feeds it.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { Button, EmptyState, ScreenHeader, SegmentedControl, SegmentedTabs, TextField } from '../../components';
import { useAppData } from '../../core/data-context';
import type { RegionProps } from '../../core/regions.manifest';
import { href, navigate } from '../../core/router';
import { memoryNodes } from '../../core/rules';
import { searchMemories } from '../../core/search';
import { unlinkedNotes } from '../../core/topics';
import { useToday } from '../../core/use-today';
import { Brainfield } from './Brainfield';
import { AllNodes, Days, OpenLoops, Treemap } from './Lenses';
import { isBrain, lensOf } from './logic';
import { MindGraph } from './MindGraph';
import { NodeList } from './NodeRow';
import { enterVisit, markEntry, useKept, visit } from './visit';
import './mind.css';

export default function MindRegion({ path }: RegionProps) {
  const { data } = useAppData();
  const today = useToday();
  // First, so that everything below starts from this visit, or from nothing.
  const [{ scroll, row }] = useState(() => {
    const { scroll, row } = enterVisit();
    return { scroll, row };
  });
  const [query, setQuery] = useKept('query');
  const screen = useRef<HTMLDivElement>(null);
  const at = path.join('/');
  useEffect(markEntry, [at]);
  const results = useRef<HTMLDivElement>(null);
  const found = useMemo(() => (data ? searchMemories(data, query, new Date()) : []), [data, query]);
  const [onlyLoose, setOnlyLoose] = useKept('onlyLoose');
  const loose = useMemo(() => (data ? new Set([...unlinkedNotes(data)].map((id) => `note:${id}`)) : new Set<string>()), [data]);
  // The same filter as in Notes: the notes that nothing is linked to, on their own.
  const mapped = useMemo(() => data && (onlyLoose && loose.size ? { nodes: data.mind.nodes.filter((n) => loose.has(n.id)), edges: [] } : data.mind), [data, loose, onlyLoose]);
  // Searching from far down a lens: bring the answer up under the pinned box. Instant, so no motion to reduce.
  const reveal = () => {
    const box = results.current;
    if (box && box.getBoundingClientRect().top < parseFloat(getComputedStyle(box).scrollMarginTop)) box.scrollIntoView();
  };
  useLayoutEffect(reveal, [query]);
  // Leaving: where the page was scrolled to.
  useLayoutEffect(() => () => void (visit.scroll = window.scrollY), []);
  // Coming back: the same place, with the keyboard on the link that was followed out.
  const ready = data !== null;
  useEffect(() => {
    if (!ready || (!scroll && !row)) return;
    // A frame later, after the app has started the new screen at its top.
    const frame = requestAnimationFrame(() => {
      if (row) screen.current?.querySelectorAll<HTMLElement>(`a[href="${row.href}"]`)[row.at]?.focus({ preventScroll: true });
      window.scrollTo({ top: scroll, behavior: 'instant' });
      visit.row = null;
    });
    return () => cancelAnimationFrame(frame);
  }, [ready, scroll, row]);
  const followed = (event: MouseEvent<HTMLDivElement>) => {
    const link = (event.target as Element).closest('a[href^="#/"]');
    if (!link) return;
    const to = link.getAttribute('href')!;
    visit.row = { href: to, at: [...event.currentTarget.querySelectorAll(`a[href="${to}"]`)].indexOf(link) };
  };
  const header = <ScreenHeader title="Mind" />;
  if (!data) return <div className="screen" data-area="mind">{header}<p className="loading">Loading your nodes.</p></div>;

  const { mind } = data;
  const searching = query.trim() !== '';
  const tag = (label: string) => {
    setQuery(label);
    document.getElementById('mind-search')?.focus();
    // The same search again changes nothing for the effect to see.
    if (label === query) reveal();
  };
  const tags = mind.nodes.filter((n) => n.kind === 'tag').slice(0, 3);
  const lit = searching ? new Set(found.map((n) => n.id)) : null;
  const brain = isBrain(path);
  const Field = brain ? Brainfield : MindGraph;

  return (
    <div className="screen mind-screen" data-area="mind" ref={screen} onClickCapture={followed}>
      {header}
      <section className="hero mind-total num" aria-label="Mind size">
        <p className="hero-number">{memoryNodes(mind).length}<small> nodes</small></p>
        <p className="hero-note">{mind.edges.length} links between them</p>
      </section>
      <div className="mind-search" role="search">
        <TextField id="mind-search" label="Search Mind" type="search" autoComplete="off" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      <p className="visually-hidden" role="status">{searching ? `${found.length} ${found.length === 1 ? 'match' : 'matches'}` : ''}</p>
      {searching && (
        <div className="mind-results" ref={results}>
          {found.length ? (
            // A new search starts from the first page.
            <NodeList key={query} name={`search:${query}`} header={`${found.length} ${found.length === 1 ? 'match' : 'matches'}`} nodes={found} mind={mind} onTag={tag} />
          ) : (
            <EmptyState
              title="No matches"
              description="Try fewer words, or a tag."
              action={tags.length ? <div className="mind-try">{tags.map((n) => <Button key={n.id} onClick={() => tag(n.label)}>{n.label}</Button>)}</div> : undefined}
            />
          )}
        </div>
      )}
      <SegmentedTabs
        label="Lens"
        value={lensOf(path)}
        onChange={(next) => navigate(next === 'field' ? href('mind') : href('mind', next))}
        tabs={[
          { value: 'field', label: 'Map', content: (
            <div className="mind-stack">
              <SegmentedControl
                label="View"
                options={[{ value: 'graph', label: 'Graph' }, { value: 'brain', label: 'Brain' }]}
                value={brain ? 'brain' : 'graph'}
                onChange={(next) => navigate(next === 'brain' ? href('mind', 'brain') : href('mind'))}
              />
              {/* In a box of its own, so that a wide window sizes the box and not the button. */}
              {loose.size > 0 && (
                <div><Button className="mind-loose" aria-pressed={onlyLoose} onClick={() => setOnlyLoose(!onlyLoose)}>No links yet <span className="num">{loose.size}</span></Button></div>
              )}
              <Field mind={mapped!} lit={lit} onTag={tag} />
              <AllNodes mind={mapped!} onTag={tag} />
            </div>
          ) },
          { value: 'loops', label: 'Open Loops', content: <OpenLoops data={data} today={today} /> },
          { value: 'treemap', label: 'Treemap', content: <div className="mind-stack"><Treemap mind={mind} onTag={tag} /></div> },
          { value: 'days', label: 'Days', content: <div className="mind-stack"><Days mind={mind} onTag={tag} /></div> },
        ]}
      />
    </div>
  );
}

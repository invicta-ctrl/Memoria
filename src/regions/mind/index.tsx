// Mind: search, then the graph, the brain or one of the list lenses. It only reads: the Neural Bus feeds it.
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Button, EmptyState, GroupedList, ScreenHeader, SegmentedControl, SegmentedTabs, TextField } from '../../components';
import { useCards } from '../../core/card-store';
import { CARDS_ON_MAP, withCards } from '../../core/card-view';
import { useAppData } from '../../core/data-context';
import { searchMemories } from '../../core/recall';
import type { RegionProps } from '../../core/regions.manifest';
import { href, navigate } from '../../core/router';
import { memoryNodes, mindIsEmpty, openLoops } from '../../core/rules';
import { unlinkedNotes } from '../../core/topics';
import { useToday } from '../../core/use-today';
import { aiRecords, brainPlaces } from './brain';
import { Brainfield } from './Brainfield';
import { EmptyMind } from './Empty';
import { AllNodes, Days, OpenLoops, Treemap } from './Lenses';
import { isBrain, lensOf } from './logic';
import { MindGraph } from './MindGraph';
import { NodeRow } from './NodeRow';
import { AllOnPc, PcBrain } from './Pc';
import './mind.css';

export default function MindRegion({ path }: RegionProps) {
  const { data } = useAppData();
  const brain = isBrain(path);
  const today = useToday();
  const [query, setQuery] = useState('');
  const results = useRef<HTMLDivElement>(null);
  const [onlyLoose, setOnlyLoose] = useState(false);
  // Off until asked for: hundreds more dots are drawn only for someone who wants them.
  const [fromPc, setFromPc] = useState(false);
  const cards = useCards();
  const loose = useMemo(() => (data ? new Set([...unlinkedNotes(data)].map((id) => `note:${id}`)) : new Set<string>()), [data]);
  // The same filter as in Notes: the notes that nothing is linked to, on their own.
  const mapped = useMemo(() => data && (onlyLoose && loose.size ? { nodes: data.mind.nodes.filter((n) => loose.has(n.id)), edges: [] } : data.mind), [data, loose, onlyLoose]);
  /** The graph alone takes the cards: the brain's places are of saved records. */
  const graph = useMemo(() => mapped && (fromPc && !brain ? withCards(mapped, cards) : mapped), [mapped, cards, fromPc, brain]);
  // Searching from far down a lens: bring the answer up under the pinned box. Instant, so no motion to reduce.
  const reveal = () => {
    const box = results.current;
    if (box && box.getBoundingClientRect().top < parseFloat(getComputedStyle(box).scrollMarginTop)) box.scrollIntoView();
  };
  useLayoutEffect(reveal, [query]);
  // From everything saved, whatever is filtered out of the drawing: a filter must not change how a record stands.
  const places = useMemo(() => (data && brain ? brainPlaces(data.mind, today, aiRecords(data.notes)) : undefined), [data, brain, today]);
  const count = data && memoryNodes(data.mind).length;
  const header = <ScreenHeader title="Mind" say={data && !mindIsEmpty(data) && <span className="mind-total num">{count} {count === 1 ? 'node' : 'nodes'}, {data.mind.edges.length} {data.mind.edges.length === 1 ? 'link' : 'links'}</span>} />;
  if (!data) return <div className="screen" data-area="mind">{header}<p className="loading">Loading your nodes.</p></div>;
  if (path[0] === 'all') return <div className="screen" data-area="mind"><ScreenHeader title="Mind" /><PcBrain path={path.slice(1)} /></div>;
  // Nothing saved and nothing open: no empty map, lists or zeros.
  if (mindIsEmpty(data) && !openLoops(data, today).length) return <div className="screen" data-area="mind">{header}<AllOnPc /><EmptyMind /></div>;

  const { mind } = data;
  const searching = query.trim() !== '';
  const found = searchMemories(data, query);
  const tag = (label: string) => {
    setQuery(label);
    document.getElementById('mind-search')?.focus();
    // The same search again changes nothing for the effect to see.
    if (label === query) reveal();
  };
  const tags = mind.nodes.filter((n) => n.kind === 'tag').slice(0, 3);
  const lit = searching ? new Set(found.map((n) => n.id)) : null;

  return (
    <div className="screen mind-screen" data-area="mind">
      {header}
      <div className="mind-search" role="search">
        <TextField id="mind-search" label="Search Mind" type="search" autoComplete="off" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      <p className="visually-hidden" role="status">{searching ? `${found.length} ${found.length === 1 ? 'match' : 'matches'}` : ''}</p>
      {searching && (
        <div className="mind-results" ref={results}>
          {found.length ? (
            <GroupedList header={`${found.length} ${found.length === 1 ? 'match' : 'matches'}`}>
              {found.map((node) => <NodeRow key={node.id} node={node} mind={mind} state={places?.get(node.id)?.standing} onTag={tag} />)}
            </GroupedList>
          ) : (
            <EmptyState
              title="No matches"
              description="Try fewer words, or a tag."
              action={tags.length ? <div className="mind-try">{tags.map((n) => <Button key={n.id} onClick={() => tag(n.label)}>{n.label}</Button>)}</div> : undefined}
            />
          )}
        </div>
      )}
      {!searching && <AllOnPc />}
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
              {!brain && cards.length > 0 && (
                <div><Button className="mind-loose" aria-pressed={fromPc} onClick={() => setFromPc(!fromPc)}>{cards.length > CARDS_ON_MAP ? 'Newest on your PC' : 'On your PC'} <span className="num">{Math.min(cards.length, CARDS_ON_MAP)}</span></Button></div>
              )}
              {places ? <Brainfield mind={mapped!} places={places} events={data.events} partly={mapped !== data.mind} lit={lit} onTag={tag} /> : <MindGraph mind={graph!} lit={lit} onTag={tag} />}
              <AllNodes mind={graph!} places={places} onTag={tag} />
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

// Mind: search, then the graph, the brain or one of the list lenses. It only reads: the Neural Bus feeds it.
import { NotePencilIcon } from '../../components/icons';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Button, EmptyState, GroupedList, GroupedRow, ScreenHeader, SegmentedControl, SegmentedTabs, TextField } from '../../components';
import { searchCards } from '../../core/card-view';
import { useAppData } from '../../core/data-context';
import { allNotesHref, drawnPart, findTopics, heldHere, many, type OneNode } from '../../core/one-mind';
import { usePcSearch } from '../../core/pc-store';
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
import { PcNoteRow } from '../notes/all';
import { ActiveList, MindPage, PAGES, useOne } from './Pc';
import './mind.css';

/** Matches shown at once. */
const FOUND = 60;

export default function MindRegion({ path }: RegionProps) {
  const { data } = useAppData();
  const brain = isBrain(path);
  const today = useToday();
  const [query, setQuery] = useState('');
  const results = useRef<HTMLDivElement>(null);
  const [onlyLoose, setOnlyLoose] = useState(false);
  const [limit, setLimit] = useState(FOUND);
  const { one, map, cards } = useOne(data);
  const pc = usePcSearch(query, !!map?.topics.length);
  const loose = useMemo(() => (data ? new Set([...unlinkedNotes(data)].map((id) => `note:${id}`)) : new Set<string>()), [data]);
  // The same filter as in Notes: the notes that nothing is linked to, on their own.
  const mapped = useMemo(() => one && (onlyLoose && loose.size ? { nodes: one.nodes.filter((n) => loose.has(n.id)), edges: [] } : one), [one, loose, onlyLoose]);
  const graph = useMemo(() => (one && mapped ? (mapped === one ? drawnPart(one) : { ...mapped, cards: 0 }) : null), [one, mapped]);
  // Searching from far down a lens: bring the answer up under the pinned box. Instant, so no motion to reduce.
  const reveal = () => {
    const box = results.current;
    if (box && box.getBoundingClientRect().top < parseFloat(getComputedStyle(box).scrollMarginTop)) box.scrollIntoView();
  };
  useLayoutEffect(reveal, [query]);
  // From everything saved, whatever is filtered out of the drawing: a filter must not change how a record stands.
  const places = useMemo(() => (data && one && brain ? brainPlaces(one, today, new Set([...aiRecords(data.notes), ...cards.flatMap((card) => (card.author === 'ai' ? [`card:${card.id}`] : []))])) : undefined), [data, one, cards, brain, today]);
  const count = one && memoryNodes(one).length;
  const empty = !!data && mindIsEmpty(data) && !map?.topics.length && !cards.length;
  const header = <ScreenHeader title="Mind" say={one && !empty && <span className="mind-total num">{many(count!, 'node')}, {many(one.edges.length, 'link')}</span>} />;
  if (!data || !one) return <div className="screen" data-area="mind">{header}<p className="loading">Loading your nodes.</p></div>;
  if (PAGES.includes(path[0] ?? '')) return <div className="screen" data-area="mind"><ScreenHeader title="Mind" /><MindPage path={path} /></div>;
  // Nothing saved and nothing open: no empty map, lists or zeros.
  if (empty && !openLoops(data, today).length) return <div className="screen" data-area="mind">{header}<EmptyMind /></div>;

  const searching = query.trim() !== '';
  const byId = new Map(one.nodes.map((node) => [node.id, node]));
  // A topic by its name, then what is saved here, then the light cards, then what only the PC could find.
  const found: OneNode[] = !searching ? [] : [...findTopics(one, query), ...searchMemories(data, query).map((node) => byId.get(node.id) ?? node), ...searchCards(cards, query, new Date()).flatMap((card) => byId.get(`card:${card.id}`) ?? [])];
  const here = new Set(found.map((node) => node.id));
  // What is here already opens as that, whether or not its light part holds the words.
  const fromPc = pc.notes.map((note) => ({ note, held: heldHere(note, data, cards) })).filter(({ held }) => !held || !here.has(held));
  const matches = found.length + fromPc.length;
  const matchWords = `${matches.toLocaleString('en-US')} ${matches === 1 ? 'match' : 'matches'}`;
  const tag = (label: string) => {
    setQuery(label);
    document.getElementById('mind-search')?.focus();
    // The same search again changes nothing for the effect to see.
    if (label === query) reveal();
  };
  const tags = one.nodes.filter((n) => n.kind === 'tag').slice(0, 3);
  const lit = searching ? new Set(found.map((n) => n.id)) : null;

  return (
    <div className="screen mind-screen" data-area="mind">
      {header}
      <div className="mind-search" role="search">
        <TextField id="mind-search" label="Search Mind" type="search" autoComplete="off" value={query} onChange={(e) => { setQuery(e.target.value); setLimit(FOUND); }} />
      </div>
      <p className="visually-hidden" role="status">{searching && pc.done ? matchWords : ''}</p>
      {searching && (
        <div className="mind-results" ref={results}>
          {matches ? (
            <>
              <GroupedList header={matchWords}>
                {found.slice(0, limit).map((node) => <NodeRow key={node.id} node={node} mind={one} state={places?.get(node.id)?.standing} onTag={tag} />)}
                {found.length <= limit && fromPc.map(({ note, held }) => (held && byId.has(held) ? <NodeRow key={held} node={byId.get(held)!} mind={one} onTag={tag} /> : <PcNoteRow key={note.id} note={note} />))}
              </GroupedList>
              {found.length > limit && <Button block onClick={() => setLimit(limit + FOUND)}>Show more</Button>}
            </>
          ) : pc.done && (
            <EmptyState
              title="No matches"
              description="Try fewer words, or a tag."
              action={tags.length ? <div className="mind-try">{tags.map((n) => <Button key={n.id} onClick={() => tag(n.label)}>{n.label}</Button>)}</div> : undefined}
            />
          )}
          {/* Said once, and only where there is more to search. */}
          {map && map.topics.length > 0 && (pc.on !== true || !pc.done || pc.problem) && <p className="group-footer" role="status">{pc.on !== true ? 'Full texts are searched too when your PC is back.' : pc.problem || 'Searching full texts.'}</p>}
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
              {places ? <Brainfield mind={mapped!} places={places} events={data.events} partly={mapped !== one} elsewhere={!!map?.topics.length || cards.length > 0} lit={lit} onTag={tag} /> : <MindGraph mind={graph!} lit={lit} onTag={tag} />}
              {!brain && graph!.cards > 0 && graph!.cards < cards.length && <p className="group-footer num">The newest {graph!.cards} of {cards.length.toLocaleString('en-US')} chats and long notes are drawn. All nodes has every one.</p>}
              <ActiveList />
              {(map?.topics.length ?? 0) + cards.length > 0 && <GroupedList><GroupedRow href={allNotesHref} leading={<NotePencilIcon size={20} />} title="All notes, newest first" /></GroupedList>}
              <AllNodes mind={mapped!} places={places} onTag={tag} />
            </div>
          ) },
          { value: 'loops', label: 'Open Loops', content: <OpenLoops data={data} today={today} /> },
          { value: 'treemap', label: 'Treemap', content: <div className="mind-stack"><Treemap mind={one} onTag={tag} /></div> },
          { value: 'days', label: 'Days', content: <div className="mind-stack"><Days mind={one} onTag={tag} /></div> },
        ]}
      />
    </div>
  );
}

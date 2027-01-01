// The pages of Mind: a topic, every note, a note that is read from the PC, and what is being worked on. They show one
// database: what is saved here, the light cards and the map of topics, with the PC adding whole texts while it is on
// (docs/sync/hub.md, sections 6 to 8).
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Button, buttonVariants, EmptyState, GroupedList, GroupedRow, Pill } from '../../components';
import { BackIcon, LockIcon, NetworkIcon, NotePencilIcon } from '../../components/icons';
import { useCards } from '../../core/card-store';
import type { Card } from '../../core/cards';
import { useAppData } from '../../core/data-context';
import { allNotesHref, beside, cardIn, joinMind, KIND, many, topicHref, topicOf, type One, type OneNode } from '../../core/one-mind';
import type { ActiveProject, PcTopic, Touch } from '../../core/pc-map';
import { usePcActive, usePcMap, usePcOn, type KeptMap } from '../../core/pc-store';
import { href, navigate } from '../../core/router';
import type { AppData, Note } from '../../core/types';
import { AllNotes, heads, pcLine, useFullText, usePlace } from '../notes/all';
import { subjectHref } from '../notes/logic';
import { NodeRow } from './NodeRow';
import { activeHref, ago, dayOf, doing, topicsOf } from './pc-view';
import '../notes/notes.css';
import './pc.css';

/** The Mind as one, worked out when any part of it changes. */
export function useOne(data: AppData | null): { one: One | null; map: KeptMap | null; cards: Card[] } {
  const map = usePcMap();
  const cards = useCards();
  const one = useMemo(() => (data ? joinMind(data.mind, map, cards) : null), [data, map, cards]);
  return { one, map, cards };
}

const Back = ({ to, children }: { to: string; children: ReactNode }) => <a className={buttonVariants({ variant: 'plain', className: 'pc-back' })} href={to}><BackIcon size={18} />{children}</a>;
const ToMind = () => <Back to="#/mind">Mind</Back>;
const noTag = () => undefined;

function Nodes({ header, nodes, one }: { header: string; nodes: OneNode[]; one: One }) {
  return nodes.length ? <GroupedList header={header}>{nodes.map((node) => <NodeRow key={node.id} node={node} mind={one} onTag={noTag} />)}</GroupedList> : null;
}

/** What a saved topic, tag or project also goes with. */
export function GoesWith({ of }: { of: string }) {
  const { data } = useAppData();
  const { one, map } = useOne(data);
  const topic = one && topicOf(one, map, of);
  return topic && map ? <Nodes header="Goes with" nodes={beside(one, map, topic.id)} one={one} /> : null;
}

/** What is worked on: as the PC tells it while it is on, else as it last told. */
interface Active { projects: ActiveProject[]; recent: Touch[] }
function useActive(): Active {
  const map = usePcMap();
  // No map, no PC that could tell.
  const { on } = usePcOn(!!map?.topics.length);
  return usePcActive(on) ?? { projects: map?.living ?? [], recent: [] };
}

const FEW = 3;
export function ActiveList() {
  const active = useActive();
  const [all, setAll] = useState(false);
  const now = Date.now();
  if (!active.projects.length) return null;
  const shown = all ? active.projects : active.projects.slice(0, FEW);
  return (
    <div className="pc-area">
      <GroupedList header="Active projects">
        {shown.map((one) => {
          const does = doing(one, active.recent, now);
          return <GroupedRow key={activeHref(one)} href={activeHref(one)} title={one.project} subtitle={<span className="num">{does || [one.files[0]?.name, ago(one.last, now)].filter(Boolean).join(', ')}</span>} trailing={does ? <Pill>Live</Pill> : undefined} />;
        })}
      </GroupedList>
      {shown.length < active.projects.length && <Button block onClick={() => setAll(true)}>Show all {active.projects.length}</Button>}
    </div>
  );
}

function ActivePage({ one: mind, map, space, project }: { one: One; map: KeptMap; space: string; project: string }) {
  const active = useActive();
  const one = active.projects.find((p) => p.space === space && p.project === project);
  const now = Date.now();
  if (!one) return <EmptyState icon={NetworkIcon} title="Not active now" description="A project leaves this list after a week without a change." />;
  const id = `project:${space}/${project}`;
  const topic = mind.nodes.find((node) => node.id === (mind.alias.get(id) ?? id)) ?? mind.nodes.find((node) => node.kind === 'project' && node.label === project);
  const does = doing(one, active.recent, now);
  return (
    <>
      <div>
        <h2 className="pc-title">{one.project}</h2>
        <p className="pc-quiet num">{one.space}, last touched {ago(one.last, now)}</p>
      </div>
      {does && <p className="pc-state" role="status"><span className="pc-light" aria-hidden />{does}</p>}
      {one.files.length > 0 && <GroupedList header="Recent files">{one.files.map((file) => <GroupedRow key={file.name} title={<span className="pc-clamp">{file.name}</span>} subtitle={<span className="num">{file.edited ? 'Changed' : 'Opened'} {ago(file.last, now)}</span>} />)}</GroupedList>}
      {topic && map.topics.length > 0 && <Nodes header="Its notes" nodes={[topic]} one={mind} />}
    </>
  );
}

/** The notes saved here that the Mind joins to a topic, or to anything in it. */
function savedIn(data: AppData, one: One, map: KeptMap, topic: PcTopic): Note[] {
  const ids = new Set([topic.id, ...map.topics.filter((t) => t.in === topic.id).map((t) => t.id)].map((id) => one.alias.get(id) ?? id));
  const near = new Set(one.edges.flatMap(({ source, target }) => (ids.has(target) ? [source] : ids.has(source) ? [target] : [])));
  return data.notes.filter((note) => near.has(`note:${note.id}`));
}

function TopicPage({ data, one, map, cards, id }: { data: AppData; one: One; map: KeptMap; cards: Card[]; id: string }) {
  const topic = map.topics.find((t) => t.id === id);
  const same = one.alias.get(id);
  // A topic that is saved here too has one page, its own.
  useEffect(() => {
    if (same) navigate(subjectHref(same), { replace: true });
  }, [same]);
  const saved = useMemo(() => (topic ? savedIn(data, one, map, topic) : []), [data, one, map, topic]);
  const light = useMemo(() => (topic ? cards.filter((card) => cardIn(card, topic)) : []), [cards, topic]);
  if (same) return null;
  if (!topic) return <EmptyState icon={NetworkIcon} title="Not on the map now" description="It may have been given another name." />;
  const area = topic.in && map.topics.find((t) => t.id === topic.in);
  const inside = topic.kind === 'area' ? one.nodes.filter((node) => map.topics.some((t) => t.in === id && (one.alias.get(t.id) ?? t.id) === node.id)) : [];
  return (
    <>
      <div>
        <h2 className="pc-title">{topic.kind === 'tag' && '#'}{topic.name}</h2>
        <p className="pc-quiet num">{KIND[topic.kind]}{area && ` in ${area.name}`} · {many(topic.notes, 'note')} · last on {dayOf(topic.last)}</p>
      </div>
      <Nodes header="Goes with" nodes={[...one.nodes.filter((node) => area && node.id === (one.alias.get(area.id) ?? area.id)), ...beside(one, map, id)]} one={one} />
      <Inside nodes={inside} one={one} />
      <AllNotes key={id} saved={saved} cards={light} topic={id} count={topic.notes} />
    </>
  );
}

const SOME = 8;
function Inside({ nodes, one }: { nodes: OneNode[]; one: One }) {
  const [all, setAll] = useState(false);
  return (
    <>
      <Nodes header="In it" nodes={all ? nodes : nodes.slice(0, SOME)} one={one} />
      {nodes.length > SOME && !all && <Button block onClick={() => setAll(true)}>Show all {nodes.length}</Button>}
    </>
  );
}

function Chips({ label, topics }: { label: string; topics: { id: string; name: string }[] }) {
  return (
    <nav className="pc-chips" aria-label={label}>
      <h2 className="group-header">{label}</h2>
      <ul>{topics.map((topic) => <li key={topic.id}><a className="pc-chip" href={topicHref(topic.id)}>{topic.name}</a></li>)}</ul>
    </nav>
  );
}

function NotePage({ map, id }: { map: KeptMap; id: string }) {
  const { text, say } = useFullText(id);
  const place = usePlace();
  const note = text ?? heads.get(id);
  // What is here already has its own page, and that is the one it opens on.
  const other = text && place(text);
  const moved = other?.here ? other.to : '';
  useEffect(() => {
    if (moved) navigate(moved, { replace: true });
  }, [moved]);
  if (!note) return <EmptyState icon={NotePencilIcon} title="A note" description={say} />;
  const topics = topicsOf(map, note).map((t) => ({ id: t.id, name: t.kind === 'tag' ? `#${t.name}` : t.name }));
  return (
    <>
      <div>
        <h2 className="pc-title">{note.title}</h2>
        <p className="pc-quiet num">{pcLine(note)} {note.private && <Pill><LockIcon size={14} />Private</Pill>}</p>
      </div>
      {text ? <section className="card pc-words" aria-label="Text"><p>{text.text || 'This note has no words.'}</p></section> : note.snippet && <section className="card pc-words" aria-label="First words"><p>{note.snippet}</p></section>}
      {say && <p className="pc-quiet" role="status">{say}</p>}
      {text?.cut && <p className="pc-quiet">The rest is too long to show here. Astral Brain has all of it.</p>}
      {topics.length > 0 && <Chips label="Topics and tags" topics={topics} />}
      {text && text.links.length > 0 && <GroupedList header="Linked notes">{text.links.map((one, i) => <GroupedRow key={`${one.id}-${i}`} href={place(one).to} title={<span className="pc-clamp">{one.title}</span>} />)}</GroupedList>}
    </>
  );
}

export const PAGES = ['topic', 'notes', 'note', 'active', 'all'];
/** #/mind/topic/<id>, /notes, /note/<id> and /active/<area>/<project>. */
export function MindPage({ path }: { path: string[] }) {
  const { data } = useAppData();
  const { one, map, cards } = useOne(data);
  const [page, id = '', more = ''] = path;
  // Where these pages were while they stood apart.
  const old = page === 'all';
  useEffect(() => {
    if (old) navigate(href('mind', ...path.slice(1)), { replace: true });
  }, [old, path]);
  if (old) return null;
  if (!data || !one || !map) return <p className="loading">Loading your nodes.</p>;
  return (
    <div className="pc">
      {page === 'note' ? <Back to={allNotesHref}>All notes</Back> : <ToMind />}
      {page === 'topic' ? <TopicPage key={id} data={data} one={one} map={map} cards={cards} id={id} />
        : page === 'note' ? <NotePage key={id} map={map} id={id} />
          : page === 'active' ? <ActivePage one={one} map={map} space={id} project={more} />
            : (
              <>
                <h2 className="pc-title">All notes</h2>
                <AllNotes saved={data.notes} cards={cards} topic="" count={map.topics.filter((t) => t.kind === 'area').reduce((sum, t) => sum + t.notes, 0)} />
              </>
            )}
    </div>
  );
}

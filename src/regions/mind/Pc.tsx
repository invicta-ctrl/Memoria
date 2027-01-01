// Everything on the PC, from the phone. The topics and how they go together are kept on this device and open with the
// PC off; the notes themselves are read from the PC while it is on, and are not kept here (docs/sync/hub.md, 7 and 8).
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Button, buttonVariants, EmptyState, GroupedList, GroupedRow, Pill, TextField } from '../../components';
import { BackIcon, DesktopIcon, LockIcon } from '../../components/icons';
import type { ActiveProject, PcNote, PcText, PcTopic, Touch } from '../../core/pc-map';
import { PcSilent, pcNotes, pcSearch, pcText, usePcActive, usePcMap, usePcOn, type KeptMap } from '../../core/pc-store';
import { pillarToken } from '../../core/rules';
import { useThemeName } from '../../core/theme';
import { createGraph, type GraphView } from './graph-view';
import { activeHref, ago, areas, beside, dayOf, doing, drawn, findTopics, KIND, many, mapHref, noteHref, notesHref, tags, timeOf, topicHref, topicsOf, within } from './pc-view';
import './pc.css';

const FEW = 6;
const TYPED_MS = 350;

/** The way in from Mind, where the PC has sent a map. */
export function AllOnPc() {
  const map = usePcMap();
  if (!map?.topics.length) return null;
  return (
    <GroupedList>
      <GroupedRow href={mapHref} leading={<DesktopIcon size={22} />} title="Everything on your PC" subtitle={<span className="num">{many(map.topics.length, 'topic')}, {many(map.links.length, 'link')}</span>} />
    </GroupedList>
  );
}

const Back = ({ to, children }: { to: string; children: ReactNode }) => <a className={buttonVariants({ variant: 'plain', className: 'pc-back' })} href={to}><BackIcon size={18} />{children}</a>;

const lineOf = (note: PcNote) => [note.project || note.space, note.at && dayOf(new Date(note.at).toLocaleDateString('en-CA')), note.by === 'ai' && 'AI'].filter(Boolean).join(' · ');
const NoteRow = ({ note }: { note: PcNote }) => (
  <GroupedRow
    href={noteHref(note.id)}
    title={<span className="pc-clamp">{note.title}</span>}
    subtitle={<><span className="num">{lineOf(note)}</span>{note.snippet && <span className="pc-clamp">{note.snippet}</span>}</>}
    trailing={note.private ? <LockIcon size={16} aria-label="Private" /> : undefined}
  />
);
const TopicRow = ({ topic }: { topic: PcTopic }) => <GroupedRow href={topicHref(topic.id)} title={topic.name} subtitle={<span className="num">{KIND[topic.kind]} · {many(topic.notes, 'note')}</span>} />;

function Chips({ label, topics }: { label: string; topics: PcTopic[] }) {
  return (
    <nav className="pc-chips" aria-label={label}>
      <h2 className="group-header">{label}</h2>
      <ul>{topics.map((topic) => <li key={topic.id}><a className="pc-chip" href={topicHref(topic.id)}>{topic.kind === 'tag' ? `#${topic.name}` : topic.name}</a></li>)}</ul>
    </nav>
  );
}

function PcState({ on }: { on: boolean | null }) {
  return (
    <p className="pc-state" role="status" data-on={on === true}>
      <span className="pc-light" aria-hidden />
      {on === true ? 'Your PC is on. Every note opens.' : on === false ? 'Your PC is off. Topics only.' : 'Topics only until your PC can be reached.'}
    </p>
  );
}

const reason = (error: unknown) => (error instanceof PcSilent ? error.message : 'Your PC could not read that now.');

/** Records from the PC, page by page. */
function Notes({ topic, count, on, onSilent }: { topic: string; count?: number; on: boolean | null; onSilent: () => void }) {
  const [notes, setNotes] = useState<PcNote[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const turn = useRef(0);
  const more = async (from: number) => {
    const mine = (turn.current += 1);
    setBusy(true);
    setProblem('');
    try {
      const page = await pcNotes(topic, from);
      if (mine !== turn.current) return;
      setNotes((was) => (from ? [...was, ...page.notes] : page.notes));
      setTotal(page.total);
    } catch (error) {
      if (mine !== turn.current) return;
      setProblem(reason(error));
      onSilent();
    }
    setBusy(false);
  };
  useEffect(() => {
    if (on && total === null) void more(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- asked once for each topic and each time the PC comes on
  }, [on, topic]);
  useEffect(() => () => void (turn.current += 1), []);
  if (on !== true && !notes.length) return <EmptyState icon={DesktopIcon} title={on === false ? 'Your PC is off' : 'Your PC cannot be reached'} description={`Turn it on to open ${count ? `these ${many(count, 'note')}` : 'the notes'}. They are only on your PC.`} />;
  return (
    <>
      {notes.length > 0 && <GroupedList header={<>Notes <span className="num">{total?.toLocaleString('en-US')}</span></>}>{notes.map((note) => <NoteRow key={note.id} note={note} />)}</GroupedList>}
      {!busy && !problem && total === 0 && <p className="pc-quiet">No notes here now.</p>}
      {busy && <p className="loading" role="status">Reading from your PC.</p>}
      {problem && <p className="pc-quiet" role="alert">{problem}</p>}
      {problem ? <Button block onClick={() => void more(notes.length)}>Try again</Button> : !busy && total !== null && notes.length < total && <Button block onClick={() => void more(notes.length)}>Show more</Button>}
    </>
  );
}

const places = new Map<string, { x: number; y: number }>();
function Drawing({ map }: { map: KeptMap }) {
  const theme = useThemeName();
  const [host, setHost] = useState<(HTMLDivElement & { graph?: GraphView }) | null>(null);
  const [view, setView] = useState<GraphView | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const mind = useMemo(() => drawn(map), [map]);
  const chosen = map.topics.find((t) => t.id === selected);
  useEffect(() => {
    if (!host) return;
    const made = createGraph(host, setSelected, places);
    host.graph = made;
    setView(made);
    return () => {
      made.dispose();
      delete host.graph;
      setView(null);
    };
  }, [host]);
  useEffect(() => {
    view?.set({ ...mind, lit: null, named: new Set(areas(map).map((a) => a.id)), selected: chosen?.id ?? null, still: matchMedia('(prefers-reduced-motion: reduce)').matches, onePan: false });
  }, [view, mind, map, chosen, theme]);
  return (
    <div className="pc-map">
      <div className="pc-stage">
        <div className="pc-canvas" ref={setHost} role="img" aria-label={`Map of ${many(map.topics.length, 'topic')} and ${many(map.links.length, 'link')}. Every topic is also in the lists below.`} />
        <div className="pc-controls">
          <Button variant="plain" aria-label="Zoom in" onClick={() => view?.zoom(1.4)}><span aria-hidden>+</span></Button>
          <Button variant="plain" aria-label="Zoom out" onClick={() => view?.zoom(1 / 1.4)}><span aria-hidden>−</span></Button>
          <Button variant="plain" onClick={() => view?.fit()}>Fit</Button>
        </div>
      </div>
      {chosen && <GroupedList header="Selected topic"><TopicRow topic={chosen} /></GroupedList>}
    </div>
  );
}

/** What is worked on: from the PC while it is on, else as it last told. */
interface Active { projects: ActiveProject[]; recent: Touch[] }
function ActiveList({ active, few }: { active: Active; few?: number }) {
  const [all, setAll] = useState(false);
  const now = Date.now();
  if (!active.projects.length) return null;
  const shown = all || !few ? active.projects : active.projects.slice(0, few);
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

function ActivePage({ map, active, space, project }: { map: KeptMap; active: Active; space: string; project: string }) {
  const one = active.projects.find((p) => p.space === space && p.project === project);
  const now = Date.now();
  if (!one) return <EmptyState icon={DesktopIcon} title="Not active now" description="A project leaves this list after a week without a change." />;
  const topic = map.topics.find((t) => t.id === `project:${space}/${project}`);
  const does = doing(one, active.recent, now);
  return (
    <>
      <div>
        <h2 className="pc-title">{one.project}</h2>
        <p className="pc-quiet num">{one.space}, last touched {ago(one.last, now)}</p>
      </div>
      {does && <p className="pc-state" role="status" data-on><span className="pc-light" aria-hidden />{does}</p>}
      {one.files.length > 0 && <GroupedList header="Recent files">{one.files.map((file) => <GroupedRow key={file.name} title={<span className="pc-clamp">{file.name}</span>} subtitle={<span className="num">{file.edited ? 'Changed' : 'Opened'} {ago(file.last, now)}</span>} />)}</GroupedList>}
      {topic && <GroupedList header="Its notes"><TopicRow topic={topic} /></GroupedList>}
    </>
  );
}

function Area({ map, area, color }: { map: KeptMap; area: PcTopic; color: string }) {
  const [all, setAll] = useState(false);
  const inside = within(map, area.id);
  return (
    <div className="pc-area">
      <GroupedList header={<><span className="pc-dot" style={{ background: color }} aria-hidden />{area.name}</>}>
        <GroupedRow href={topicHref(area.id)} title={`All of ${area.name}`} subtitle={<span className="num">{many(area.notes, 'note')}, last on {dayOf(area.last)}</span>} />
        {(all ? inside : inside.slice(0, FEW)).map((topic) => <TopicRow key={topic.id} topic={topic} />)}
      </GroupedList>
      {inside.length > FEW && !all && <Button block onClick={() => setAll(true)}>Show all {inside.length}</Button>}
    </div>
  );
}

function Everything({ map, active, on, look }: { map: KeptMap; active: Active; on: boolean | null; look: () => void }) {
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<{ of: string; notes: PcNote[]; problem: string } | null>(null);
  const words = query.trim();
  useEffect(() => {
    if (!words || !on) return;
    let open = true;
    const wait = setTimeout(() => void pcSearch(words).then((notes) => ({ of: words, notes, problem: '' }), (error) => ({ of: words, notes: [], problem: reason(error) })).then((found) => {
      if (!open) return;
      setHits(found);
      if (found.problem) look();
    }), TYPED_MS);
    return () => {
      open = false;
      clearTimeout(wait);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `look` is made anew on every render
  }, [words, on]);
  const topics = useMemo(() => findTopics(map, words), [map, words]);
  const found = on && hits?.of === words ? hits : null;
  const nodes = useMemo(() => new Map(drawn(map).nodes.map((n) => [n.id, n.pillar])), [map]);
  return (
    <>
      <TextField label="Search everything" type="search" autoComplete="off" value={query} onChange={(e) => setQuery(e.target.value)} />
      {words ? (
        <>
          {topics.length > 0 && <GroupedList header="Topics">{topics.slice(0, 20).map((topic) => <TopicRow key={topic.id} topic={topic} />)}</GroupedList>}
          {on !== true ? <p className="pc-quiet">{topics.length ? '' : 'No topic has that name. '}Notes can be searched while your PC is on.</p>
            : !found ? <p className="loading" role="status">Searching your PC.</p>
              : found.problem ? <p className="pc-quiet" role="alert">{found.problem}</p>
                : found.notes.length ? <GroupedList header="Notes">{found.notes.map((note) => <NoteRow key={note.id} note={note} />)}</GroupedList>
                  : <EmptyState title="No notes match" description="Try fewer words." />}
        </>
      ) : (
        <>
          <ActiveList active={active} few={3} />
          <Drawing map={map} />
          {on && <GroupedList><GroupedRow href={notesHref} leading={<DesktopIcon size={22} />} title="All notes, newest first" /></GroupedList>}
          {areas(map).map((area) => <Area key={area.id} map={map} area={area} color={`var(${pillarToken(nodes.get(area.id) ?? 'none')})`} />)}
          {tags(map).length > 0 && <Chips label="Tags" topics={tags(map)} />}
          <p className="group-footer num">Topics as of {timeOf(map.at)}.</p>
        </>
      )}
    </>
  );
}

function TopicPage({ map, id, on, look }: { map: KeptMap; id: string; on: boolean | null; look: () => void }) {
  const topic = map.topics.find((t) => t.id === id);
  if (!topic) return <EmptyState icon={DesktopIcon} title="Not on the map now" description="Your PC may have given this topic another name." />;
  const inside = topic.kind === 'area' ? within(map, id) : [];
  const area = topic.in && map.topics.find((t) => t.id === topic.in);
  const links = beside(map, id);
  return (
    <>
      <div>
        <h2 className="pc-title">{topic.name}</h2>
        <p className="pc-quiet num">{KIND[topic.kind]}{area && <> in <a href={topicHref(area.id)}>{area.name}</a></>} · {many(topic.notes, 'note')} · last on {dayOf(topic.last)}</p>
      </div>
      {links.length > 0 && <GroupedList header="Goes with">{links.map((one) => <TopicRow key={one.id} topic={one} />)}</GroupedList>}
      {inside.length > 0 && <GroupedList header="In it">{inside.map((one) => <TopicRow key={one.id} topic={one} />)}</GroupedList>}
      <Notes topic={id} count={topic.notes} on={on} onSilent={look} />
    </>
  );
}

function NotePage({ map, id, on, look }: { map: KeptMap; id: string; on: boolean | null; look: () => void }) {
  const [note, setNote] = useState<PcText | null>(null);
  const [problem, setProblem] = useState('');
  useEffect(() => {
    if (!on || note) return;
    let open = true;
    setProblem('');
    void pcText(id).then((text) => { if (open) setNote(text); }, (error) => {
      if (!open) return;
      setProblem(reason(error));
      look();
    });
    return () => { open = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- read once, when the PC is on
  }, [id, on]);
  if (!note) {
    if (problem) return <EmptyState icon={DesktopIcon} title={problem} />;
    return on === true ? <p className="loading" role="status">Reading from your PC.</p> : <EmptyState icon={DesktopIcon} title={on === false ? 'Your PC is off' : 'Your PC cannot be reached'} description="This note is only on your PC." />;
  }
  const topics = topicsOf(map, note);
  return (
    <>
      <div>
        <h2 className="pc-title">{note.title}</h2>
        <p className="pc-quiet num">{lineOf(note)} {note.private && <Pill><LockIcon size={14} />Private</Pill>}</p>
      </div>
      <section className="card pc-words" aria-label="Text"><p>{note.text || 'This note has no words.'}</p></section>
      {note.cut && <p className="pc-quiet">The rest is too long to show here. It is whole on your PC.</p>}
      {topics.length > 0 && <Chips label="Topics and tags" topics={topics} />}
      {note.links.length > 0 && <GroupedList header="Linked notes">{note.links.map((one, i) => <GroupedRow key={`${one.id}-${i}`} href={noteHref(one.id)} title={<span className="pc-clamp">{one.title}</span>} />)}</GroupedList>}
    </>
  );
}

/** #/mind/all, and under it topic/<id>, notes, note/<id> and active/<area>/<project>. */
export function PcBrain({ path: [page, id = '', more = ''] }: { path: string[] }) {
  const map = usePcMap();
  const { on, look } = usePcOn();
  const now = usePcActive(on);
  if (!map) return <p className="loading">Loading your topics.</p>;
  if (!map.topics.length) return <div className="pc"><Back to="#/mind">Mind</Back><EmptyState icon={DesktopIcon} title="No map from your PC yet" description="Your topics and how they link show here once your PC has sent them." /></div>;
  const active = now ?? { projects: map.living, recent: [] };
  return (
    <div className="pc">
      {page ? <Back to={mapHref}>All topics</Back> : <Back to="#/mind">Mind</Back>}
      {!page && <h2 className="pc-title">Everything on your PC</h2>}
      <PcState on={on} />
      {page === 'topic' ? <TopicPage key={id} map={map} id={id} on={on} look={look} />
        : page === 'note' ? <NotePage key={id} map={map} id={id} on={on} look={look} />
          : page === 'active' ? <ActivePage map={map} active={active} space={id} project={more} />
          : page === 'notes' ? <Notes topic="" on={on} onSilent={look} />
            : <Everything map={map} active={active} on={on} look={look} />}
    </div>
  );
}

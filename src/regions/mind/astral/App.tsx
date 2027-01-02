// Astral Brain's map, as the app on the PC draws it, over what Memoria has. The look, the views and the panels are that
// app's own; on a phone its list folds away behind a button and its panels rise from below.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useCards } from '../../../core/card-store';
import { useAppData } from '../../../core/data-context';
import { usePcActive, usePcMap, usePcOn } from '../../../core/pc-store';
import { useWhole } from '../../../core/pc-whole';
import { href } from '../../../core/router';
import { Loader, type Built, type Port } from './build/loader';
import { prepare } from './build/prepare';
import { EMPTY_GRAPH, PEOPLE } from './data/graph';
import { does, NOW_MS, notesOf, type Living, type LivingProject, type Touch } from './data/living';
import type { Period } from './data/months';
import { tied, type Only } from './data/only';
import { loadSettings, saveSettings, type ViewSettings } from './data/settings';
import type { MapData, NoteSource } from './data/types';
import type { ClusterBy } from './layout/clusters';
import { LAYOUT_KINDS, type LayoutKind } from './layout/layouts';
import { groupColors } from './look';
import { Scene } from './scene/Scene';
import { mapOf, memoriaSource } from './source';
import { ActivePanel } from './ui/ActivePanel';
import { GroupPanel } from './ui/GroupPanel';
import { Icon } from './ui/icons';
import { NotePanel } from './ui/NotePanel';
import { SearchDialog } from './ui/SearchDialog';
import { arrangements, ClusterChoice, ShapePanel, SHAPES, type Arrangement, type Shape } from './ui/ShapePanel';
import { Sidebar, type View } from './ui/Sidebar';
import { TimeStrip } from './ui/TimeStrip';
import { ViewPanel } from './ui/ViewPanel';
import './astral.css';

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)');
const num = (n: number) => n.toLocaleString('en-US');
const EMPTY = EMPTY_GRAPH();
const newLoader = () => new Loader(new Worker(new URL('./build/worker.ts', import.meta.url), { type: 'module' }) as unknown as Port);
const CLOCK = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

/** Too narrow for the list and a panel beside the map, or worked with a finger, for which that list is too small. */
const NARROW = '(max-width: 1099.98px), (pointer: coarse)';
function useNarrow() {
  const [narrow, setNarrow] = useState(() => window.matchMedia(NARROW).matches);
  useEffect(() => {
    const query = window.matchMedia(NARROW);
    const follow = () => setNarrow(query.matches);
    query.addEventListener('change', follow);
    return () => query.removeEventListener('change', follow);
  }, []);
  return narrow;
}

const word = (text: string) => ` ${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;

export function App({ path }: { path: string[] }) {
  const { data } = useAppData();
  const { on } = usePcOn();
  const { whole, reading } = useWhole(on);
  const cards = useCards();
  const pcMap = usePcMap();
  const active = usePcActive(on);
  const living = useMemo((): Living | null => (active || pcMap?.living.length ? {
    projects: (active?.projects ?? pcMap!.living).map((p) => ({ ...p, agents: [] })),
    recent: (active?.recent ?? []).map((t) => ({ ...t, name: t.name || null, space: t.space || null, project: t.project || null })),
  } : null), [active, pcMap]);

  // everything to draw, once what is kept here was read; worked out again when any of it changes
  const ready = !!data && whole !== undefined && pcMap !== null;
  const onNow = useRef(on);
  onNow.current = on;
  const [source, drawn] = useMemo((): [NoteSource | null, MapData | null] => {
    if (!ready) return [null, null];
    const given = { data, whole: whole ?? null, cards: whole ? [] : cards, map: pcMap };
    const all = mapOf(given, groupColors());
    return [memoriaSource(given, all, () => onNow.current === true), all];
    // only these parts of what is saved are on the map, and the map of topics only where the names are not here
  }, [ready, data?.notes, data?.people, data?.mind, whole, whole ? null : cards, whole ? null : pcMap]);

  if (!source || !drawn) return <div className="astral"><h1 className="visually-hidden">Mind</h1></div>;
  // nothing at all: no empty map, lists or zeros
  if (!drawn.notes.length && !living?.projects.length) {
    return (
      <div className="astral" data-empty="">
        <h1 className="visually-hidden">Mind</h1>
        <section className="state glass" aria-labelledby="state-title">
          <h2 id="state-title">No notes yet</h2>
          <p className="body" role="status">{reading ? 'Reading the map from your PC.' : 'Your notes become a map here.'}</p>
          <div className="state-actions"><a className="primary" href={href('notes', 'new')}>Write a note</a></div>
        </section>
      </div>
    );
  }
  return <MapApp path={path} source={source} on={on} living={living} at={whole?.at ?? 0} reading={reading} />;
}

/** `at`: when the PC's names were read, or 0 where only its light cards are here. */
function MapApp({ path, source, on, living, at, reading }: { path: string[]; source: NoteSource; on: boolean | null; living: Living | null; at: number; reading: boolean }) {
  const narrow = useNarrow();
  const [map, setMap] = useState<Built | null>(null);
  const [loading, setLoading] = useState<'yes' | 'no' | 'failed'>('yes');
  const graph = map?.graph ?? EMPTY;
  const loader = useRef<Loader | null>(null);

  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const tooltip = useRef<HTMLDivElement>(null);
  const [scene, setScene] = useState<Scene | null>(null);
  const [view, setView] = useState<View>('galaxies');
  const [shape, setShape] = useState<Shape>('planet');
  const [arrangement, setArrangement] = useState<Arrangement>('timeline');
  const [clusterBy, setClusterBy] = useState<ClusterBy>('month');
  const [shapesOpen, setShapesOpen] = useState(true);
  const [focusId, setFocus] = useState<string | null>(null);
  const [noteId, setNote] = useState<string | null>(null);
  const [listedId, setListed] = useState<string | null>(null); // the group whose notes are listed
  const [period, setPeriod] = useState<Period | null>(null);
  const [only, setOnly] = useState<Only | null>(null); // the map narrowed to one note or group and what is tied to it
  const [searching, setSearching] = useState<string | null>(null); // the words search opens with
  const [motion, setMotion] = useState(() => !calm().matches);
  const [settings, setSettings] = useState<ViewSettings>(() => loadSettings());
  const [setting, setSetting] = useState(false); // the view panel is open
  const [watching, setWatching] = useState(false); // the active panel is open
  const [menu, setMenu] = useState(false); // on a phone, the list is out
  const [tall, setTall] = useState(false); // and the panel takes the whole height
  const [happening, setHappening] = useState<Touch | null>(null); // the last thing an agent did, for a moment
  const [status, setStatus] = useState<'ok' | 'lost' | 'none'>('ok');
  const shownKeep = useRef(false); // the camera stays put once a map with notes is on screen

  // a group or note that is gone or hidden is simply not shown as chosen
  const focus = graph.groups.findIndex((g) => g.id === focusId);
  const note = noteId === null ? undefined : graph.index.get(noteId);
  const onlyIds = useMemo(() => (only ? tied(graph, only) : null), [graph, only]);
  const live = useRef({ graph, onlyIds });
  live.current = { graph, onlyIds };

  const openNote = useCallback((id: string | null) => {
    const { graph, onlyIds } = live.current;
    setNote(id);
    setMenu(false);
    if (id !== null) {
      setSetting(false);
      setWatching(false);
    }
    // a note from outside the focus cannot be shown in it
    if (id !== null && onlyIds && !onlyIds.includes(id)) setOnly(null);
    const at = id === null ? undefined : graph.index.get(id);
    if (at !== undefined) setFocus((f) => (f === graph.groups[graph.groupOf[at]!]!.id ? f : null));
  }, []);
  const openGroup = useCallback((id: string) => {
    setNote(null);
    setListed(null);
    setMenu(false);
    setFocus(id);
    setOnly((o) => (o?.kind === 'group' && o.id === id ? o : null));
  }, []);
  // closing a note goes back the way it came: to the list it was picked from, and its group
  const closeNote = () => {
    setNote(null);
    if (listedId !== null) setFocus(listedId);
  };
  const listing = note === undefined && focus >= 0 && listedId === focusId;
  const nobody = note === undefined && listedId === PEOPLE && !graph.people; // asked for people, and there are none
  // people stand after the notes in every list, and are not counted as notes
  const noteCount = graph.notes.length - graph.people;
  const onlyNotes = useMemo(() => onlyIds?.filter((id) => !graph.notes[graph.index.get(id)!]!.person).length ?? 0, [graph, onlyIds]);
  const months = useMemo(() => map?.prepared.notes.month.subarray(0, noteCount), [map, noteCount]);

  const kind: LayoutKind = view === 'shapes' ? shape : view !== 'arrange' ? view : arrangement === 'clusters' ? `clusters-${clusterBy}` : arrangement;
  const want = useRef({ kind, others: false });
  want.current = { kind, others: false };

  // declared before the scene: asking for the records does not wait for the drawing to be set up
  const loads = useRef(0);
  useEffect(() => {
    const stop = new AbortController();
    loader.current ??= newLoader();
    // reading again because something changed is quiet: the map stays, and every note that is still there keeps its place
    const again = loads.current > 0;
    if (!again) setLoading('yes');
    void (async () => {
      try {
        await loader.current!.load(source, { ...want.current, keep: again }, (built) => setMap(built), stop.signal);
        if (stop.signal.aborted) return;
        loads.current++;
        setLoading('no');
        // one at a time: each arrives by itself, so none of them holds up a frame
        for (const one of LAYOUT_KINDS) loader.current!.layouts([one]);
      } catch (error) {
        if (stop.signal.aborted) return;
        setLoading('failed');
        console.error(error);
      }
    })();
    return () => stop.abort();
  }, [source]);
  useEffect(() => () => {
    loader.current?.end();
    loader.current = null;
  }, []);

  useEffect(() => {
    let made: Scene;
    try {
      made = new Scene(canvas.current!, labels.current!, tooltip.current!, { pickNote: openNote, pickGroup: openGroup, status: setStatus }, calm().matches);
    } catch {
      setStatus('none');
      return;
    }
    setScene(made);
    return () => {
      made.dispose();
      setScene(null);
    };
  }, [openNote, openGroup]);

  useEffect(() => {
    const query = calm();
    const follow = () => setMotion(!query.matches);
    query.addEventListener('change', follow);
    return () => query.removeEventListener('change', follow);
  }, []);

  const picking = (view === 'shapes' || view === 'arrange') && shapesOpen; // the panel that chooses one
  const panel = watching || setting || note !== undefined || listing || nobody || picking;
  const beside = panel ? 'beside-panel' : '';
  useEffect(() => setTall(false), [panel]);
  // order matters: the records, the shape, what is looked at, then the room left for it
  useEffect(() => scene?.setReducedMotion(!motion), [scene, motion]);
  useEffect(() => {
    if (!scene) return;
    // the camera is placed for the first picture and as a map grows; a map read again never moves it
    const keep = shownKeep.current;
    shownKeep.current = graph.notes.length > 0 && !!map?.done;
    void scene.setGraph(graph, map?.prepared ?? prepare(EMPTY, ['galaxies']), keep);
  }, [scene, map]);
  useEffect(() => {
    if (!scene || !loader.current) return;
    loader.current.onLayouts = (layouts) => scene.addLayouts(layouts);
  }, [scene, map]);
  useEffect(() => scene?.setShape(kind), [scene, kind]);
  useEffect(() => scene?.setFocus(focusId), [scene, focusId]);
  useEffect(() => scene?.setSelected(noteId), [scene, noteId]);
  useEffect(() => scene?.setOnly(onlyIds, only?.kind === 'part'), [scene, onlyIds]);
  // a period chosen in months means nothing once the records are counted in weeks, or the other way round
  useEffect(() => setPeriod(null), [map?.prepared.unit]);
  useEffect(() => scene?.setPeriod(period), [scene, period]);
  useEffect(() => {
    if (!scene) return;
    if (!narrow) return scene.setInsets({ left: 224, right: panel ? 370 : 0, top: 52, bottom: 64 });
    // on a phone: what the buttons above, and the panel or the strip below, leave of the screen
    const box = root.current!.getBoundingClientRect();
    const top = root.current!.querySelector('.tools')!.getBoundingClientRect().bottom - box.top + 4;
    const below = [...root.current!.querySelectorAll(panel ? '.panel' : '.strip, .counts')].map((el) => el.getBoundingClientRect().top).filter((y) => y > 0);
    scene.setInsets({ left: 0, right: 0, top, bottom: below.length ? Math.min(box.height * 0.6, box.bottom - Math.min(...below) + 4) : 96 });
  }, [scene, panel, narrow, !!months]);
  useEffect(() => scene?.setSettings(settings), [scene, settings]);
  useEffect(() => saveSettings(settings), [settings]);

  // active projects and agents at work: the picture comes whole each time, and only what is new in it is lit
  const lastTouch = useRef(Date.now());
  useEffect(() => {
    const fresh = living?.recent.filter((t) => t.at > lastTouch.current && Date.now() - t.at < NOW_MS) ?? [];
    if (!fresh.length) return;
    lastTouch.current = Math.max(...fresh.map((t) => t.at));
    setHappening(fresh[0]!);
    const places = new Map(fresh.filter((t) => t.project).map((t) => [`${t.space}|${t.project}`, t]));
    for (const t of places.values()) scene?.fire(notesOf(live.current.graph, t.space ?? '', t.project!));
  }, [scene, living]);
  useEffect(() => {
    if (!happening) return;
    const timer = setTimeout(() => setHappening(null), 8000);
    return () => clearTimeout(timer);
  }, [happening]);

  const showPart = (id: string, sub: string) => {
    if (id === sub) return openGroup(id);
    setNote(null);
    setListed(null);
    setFocus(null);
    setMenu(false);
    setOnly((o) => (o?.kind === 'part' && o.id === id && o.sub === sub ? null : { kind: 'part', id, sub }));
  };
  const hasLiving = (p: LivingProject) => notesOf(graph, p.space, p.project, 1).length > 0;
  const openSearch = (words = '') => {
    setMenu(false);
    setSearching(words);
  };
  const watch = (open: boolean) => {
    setSetting(false);
    setMenu(false);
    setWatching(open);
  };

  // an address from another screen: a note, a topic of the map, or what is worked on
  const asked = path.join('/');
  const arrived = useRef('');
  useEffect(() => {
    if (!map?.done || arrived.current === asked) return;
    arrived.current = asked;
    const [page, id = ''] = path;
    if (page === 'brain') setView('brain');
    else if (page === 'active') watch(true);
    else if (page === 'note') openNote(id);
    else if (page === 'topic') {
      const [, what = '', name = ''] = /^(\w+):(.*)$/s.exec(id) ?? [];
      const [space = '', sub = ''] = name.split(/\/(.*)/s);
      const part = what === 'project' ? graph.notes.find((n) => n.group_id === space && n.sub?.toLowerCase() === sub.toLowerCase())?.sub : undefined;
      if (what === 'area' && graph.groups.some((g) => g.id === name)) openGroup(name);
      else if (part) setOnly({ kind: 'part', id: space, sub: part });
      else {
        const of = what === 'subject' ? graph.notes.filter((n) => word(n.title).includes(word(name))).map((n) => n.id) : [];
        if (of.length) setOnly({ kind: 'some', id: name, notes: of });
        else if (name) setSearching(what === 'project' ? sub : name);
      }
    }
  }, [map, asked]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (searching !== null || document.querySelector('[role="dialog"]')) return;
      const typing = e.target instanceof HTMLInputElement && e.target.type === 'text';
      if (e.key === '/' && !typing) {
        e.preventDefault();
        setSearching('');
      } else if (e.key === 'Escape') {
        if (menu) setMenu(false);
        else if (watching) setWatching(false);
        else if (setting) setSetting(false);
        else if (onlyIds) setOnly(null);
        else if (noteId !== null) closeNote();
        else if (listing || nobody) setListed(null);
        else if (focusId !== null) setFocus(null);
        else setPeriod(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [searching, menu, setting, watching, onlyIds, noteId, listing, nobody, listedId, focusId]);

  const goTo = (v: View) => {
    setNote(null);
    setListed(null);
    setFocus(null);
    setSetting(false);
    setWatching(false);
    setMenu(false);
    setView(v);
    if (v === 'shapes' || v === 'arrange') setShapesOpen(true);
  };

  const pc = on ? (reading ? 'Reading the map from your PC' : 'Your PC is on') : at ? `PC off, map of ${CLOCK.format(at)}` : 'PC off';
  const brief = on ? 'PC on' : 'PC off';
  const close = panel && narrow && (
    <button className="grip" onClick={() => setTall((t) => !t)} aria-expanded={tall} aria-label={tall ? 'Make the panel smaller' : 'Make the panel taller'} />
  );

  return (
    <div ref={root} className="astral" data-narrow={narrow ? '' : undefined} data-tall={tall ? '' : undefined}>
      <h1 className="visually-hidden">Mind</h1>
      <div className="stage">
        <canvas ref={canvas} role="img" aria-label={`Map of ${num(noteCount)} notes in ${graph.groups.length} groups. Use search or the group list to move around it.`} />
        <div ref={labels} className="labels" aria-hidden="true" />
        <div ref={tooltip} className="tooltip" hidden />
      </div>

      {narrow && menu && <div className="behind" onClick={() => setMenu(false)} aria-hidden="true" />}
      {(!narrow || menu) && (
        <Sidebar graph={graph} view={view} focus={focus} from={pc} on={on === true} onView={goTo} living={living} onActive={() => watch(!watching)} onLiving={(p) => (hasLiving(p) ? showPart(p.space, p.project) : watch(true))} onPeople={() => {
          // with no one to go to there is no group to choose, only the list that says so
          if (graph.people) openGroup(PEOPLE);
          else {
            setNote(null);
            setFocus(null);
          }
          setMenu(false);
          setSetting(false);
          setWatching(false);
          setListed(PEOPLE);
        }} onSearch={() => openSearch()} onGroup={openGroup} onList={() => { setMenu(false); setListed(focusId); }} part={only?.kind === 'part' ? { id: only.id, sub: only.sub! } : undefined} onPart={showPart} onOnly={onlyIds && only?.id === focusId ? undefined : () => { setMenu(false); setNote(null); setListed(null); setOnly({ kind: 'group', id: focusId! }); }} onClose={narrow ? () => setMenu(false) : undefined} />
      )}

      {only && onlyIds ? (
        <nav className={`crumbs glass ${beside}`} aria-label="Focus">
          <button onClick={() => setOnly(null)}>
            <Icon name="back" />
            Show all
          </button>
          <span aria-current="location">
            <Icon name="only" />
            <span className="name">{only.kind === 'note' ? graph.notes[graph.index.get(only.id)!]!.title : only.kind === 'part' ? only.sub : only.kind === 'some' ? only.id : graph.groups.find((g) => g.id === only.id)!.name}</span>
            <span className="count">{num(onlyNotes)} notes</span>
          </span>
        </nav>
      ) : focus >= 0 && (
        <nav className={`crumbs glass ${beside}`} aria-label="Location">
          <button onClick={() => { setFocus(null); setNote(null); setListed(null); }}>
            <Icon name="back" />
            All groups
          </button>
          {/* on a phone the list of its notes is one press away, since the list of groups is folded */}
          <button aria-current="location" onClick={() => { setSetting(false); setWatching(false); setNote(null); setListed(focusId); }} title="List its notes">
            <span className="dot" style={{ background: graph.groups[focus]!.color }} />
            <span className="name">{graph.groups[focus]!.name}</span>
            <span className="count">{num(graph.counts[focus]!)}{focusId === PEOPLE ? '' : ' notes'}</span>
          </button>
        </nav>
      )}

      {narrow && (
        <button className="icon-button menu-button glass" onClick={() => setMenu(true)} aria-expanded={menu} aria-label="Views and groups">
          <Icon name="menu" />
          {happening && <span className="beat on" aria-hidden="true" />}
        </button>
      )}
      <div className={`tools ${beside}`}>
        <button className="icon-button" onClick={() => openSearch()} aria-label="Search notes" title="Search ( / )">
          <Icon name="search" />
        </button>
        <button className="icon-button" onClick={() => { setNote(null); setListed(null); setFocus(null); setOnly(null); scene?.reset(); }} aria-label="Reset view" title="Reset view">
          <Icon name="reset" />
        </button>
        <button className="icon-button" onClick={() => {
          setWatching(false);
          setSetting((s) => !s);
        }} aria-expanded={setting} aria-label="View settings" title="View settings">
          <Icon name="view" />
        </button>
        <button className="icon-button" onClick={() => setMotion((m) => !m)} aria-label={motion ? 'Pause motion' : 'Resume motion'} title={motion ? 'Pause motion' : 'Resume motion'}>
          <Icon name={motion ? 'pause' : 'play'} />
        </button>
      </div>

      {watching ? (
        <ActivePanel living={living} has={hasLiving} onProject={(p) => { setWatching(false); showPart(p.space, p.project); }} onClose={() => setWatching(false)} />
      ) : setting ? (
        <ViewPanel settings={settings} onChange={setSettings} onClose={() => setSetting(false)} />
      ) : note !== undefined ? (
        <NotePanel graph={graph} source={source} pc={on} note={note} onOpen={openNote} onOnly={onlyIds && only?.id === noteId ? undefined : () => setOnly({ kind: 'note', id: noteId! })} onClose={closeNote} />
      ) : listing ? (
        <GroupPanel key={focusId} graph={graph} hubs={map!.prepared.hubs} group={focus} onOpen={openNote} onClose={() => setListed(null)} />
      ) : nobody ? (
        <aside className="panel glass" aria-labelledby="nobody-title">
          <div className="panel-head">
            <h2 id="nobody-title">People</h2>
            <button className="icon-button" onClick={() => setListed(null)} aria-label="Close list">
              <Icon name="close" />
            </button>
          </div>
          <p className="body">No one is mentioned in these notes.</p>
        </aside>
      ) : (
        picking && (view === 'shapes' ? (
          <ShapePanel title="Shape" choices={SHAPES} chosen={shape} scene={scene} graph={graph} onChoose={setShape} onClose={() => setShapesOpen(false)} />
        ) : (
          <ShapePanel title="Arrange" choices={arrangements(clusterBy)} chosen={arrangement} scene={scene} graph={graph} onChoose={setArrangement} onClose={() => setShapesOpen(false)}>
            {arrangement === 'clusters' && <ClusterChoice by={clusterBy} onBy={setClusterBy} />}
          </ShapePanel>
        ))
      )}
      {close}

      <footer className={`counts ${beside}`} role="status">
        {/* no zeros while the first ones are on their way */}
        {noteCount > 0 || loading !== 'yes' ? <span>{num(noteCount)} {noteCount === 1 ? 'note' : 'notes'} · {num(graph.linkA.length - graph.mentions)} links</span> : <span />}
        <span>{loading === 'yes' ? 'loading… · ' : loading === 'failed' ? 'nothing loaded · ' : ''}{narrow ? brief : pc}</span>
      </footer>

      {/* said on screen only: read aloud each time, it would never stop */}
      {happening && !watching && (
        <p className={`happening glass ${beside}`} aria-hidden="true">
          <span className="beat on" />
          <span className="name">{happening.agent} is {does(happening)}</span>{happening.project && <small>{happening.project}</small>}
        </p>
      )}

      {months && <TimeStrip months={months} unit={map!.prepared.unit} period={period} beside={panel} onPeriod={setPeriod} />}

      {searching !== null && <SearchDialog graph={graph} source={source} pc={on} first={searching} onPick={openNote} onClose={() => setSearching(null)} />}

      {status !== 'ok' && (
        <p className="notice glass" role="alert">
          {status === 'lost' ? 'The graphics device was reset. Drawing again in a moment.' : 'This browser could not start 3D graphics, so the map cannot be drawn. Search and the groups still work.'}
        </p>
      )}
    </div>
  );
}

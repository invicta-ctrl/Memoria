// The Mind as a linked-notes graph: the map and its buttons, the pillar filter and the selected node's row.
// graph-view.ts draws on a host div made here once, so that it can move into the full screen dialog as it is.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type MouseEvent } from 'react';
import { Button, GroupedList, Switch } from '../../components';
import { useAppData } from '../../core/data-context';
import { navigate } from '../../core/router';
import { memoryNodes, mindByPillar, PILLAR_LABELS, pillarToken } from '../../core/rules';
import { namedEverywhere } from '../../core/suggest';
import { useThemeName } from '../../core/theme';
import { PILLARS, type MindState, type Pillar } from '../../core/types';
import { LARGE, linkCounts, neighbours } from './graph-layout';
import { createGraph, type GraphView } from './graph-view';
import { NodeRow } from './NodeRow';
import { places, useKept, visit } from './visit';

type Filter = Pillar | 'tags';

/** The canvas host carries its view as `.graph`, so a browser test can ask `graph.dots()` where each node is. */
type Host = HTMLDivElement & { graph?: GraphView };

const motion = () => window.matchMedia('(prefers-reduced-motion: reduce)');
const watchMotion = (onChange: () => void) => {
  const media = motion();
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
};

/** What to draw. A region hub is in no count: it shows only while something shown links to it. */
function shownGraph(mind: MindState, hidden: ReadonlySet<Filter>, around: string | null) {
  const among = (ids: Set<string>) => mind.edges.filter((e) => ids.has(e.source) && ids.has(e.target));
  const kept = mind.nodes.filter((n) => n.kind === 'hub' || !(hidden.has(n.pillar) || (n.kind === 'tag' && hidden.has('tags'))));
  const linked = linkCounts(among(new Set(kept.map((n) => n.id))));
  let nodes = kept.filter((n) => n.kind !== 'hub' || linked.has(n.id));
  let edges = among(new Set(nodes.map((n) => n.id)));
  if (around && nodes.some((n) => n.id === around)) {
    const near = neighbours(edges, around, 2);
    nodes = nodes.filter((n) => near.has(n.id));
    edges = among(near);
  }
  return { nodes, edges };
}

export function MindGraph({ mind, lit, onTag }: { mind: MindState; lit: Set<string> | null; onTag: (label: string) => void }) {
  // Subscribing renders again on a theme change, and the view below then re-reads the token colors.
  useThemeName();
  const still = useSyncExternalStore(watchMotion, () => motion().matches);
  const [selected, setSelected] = useKept('selected');
  const [only, setOnly] = useKept('only');
  const [hidden, setHidden] = useKept('hidden');
  const [full, setFull] = useState(false);
  // Suggestions are not links: they show only when asked for, dashed.
  const [suggest, setSuggest] = useKept('suggest');
  const { data } = useAppData();
  const ghosts = useMemo(() => (suggest && data ? namedEverywhere(data) : []), [suggest, data]);
  const [view, setView] = useState<GraphView | null>(null);
  const [arranging, setArranging] = useState(false);
  const [large] = useState(() => mind.nodes.length > LARGE);
  const [host] = useState<Host>(() => {
    const el: Host = document.createElement('div');
    el.className = 'mind-graph-canvas';
    el.setAttribute('role', 'img');
    return el;
  });
  const inline = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const big = useRef<HTMLDivElement>(null);
  const picked = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const box = useRef<HTMLDivElement>(null);

  const { nodes, edges } = useMemo(() => shownGraph(mind, hidden, only ? selected : null), [mind, hidden, only, selected]);
  const chosen = nodes.find((n) => n.id === selected);
  const around = only && chosen ? chosen.id : null;
  const found = lit ? [...lit].join(' ') : '';

  // A selection dims all but its neighbours, which would hide what a new search found. A search that was already
  // there on the way back keeps it.
  const sought = useRef(found);
  useEffect(() => {
    if (found === sought.current) return;
    sought.current = found;
    if (!found) return;
    setSelected(null);
    setOnly(false);
  }, [found]);

  // A record that is gone cannot stay selected.
  const gone = selected !== null && !mind.nodes.some((n) => n.id === selected);
  useEffect(() => {
    if (!gone) return;
    setSelected(null);
    setOnly(false);
  }, [gone]);

  useLayoutEffect(() => {
    (full ? big : inline).current!.append(host);
    if (!full) box.current!.style.minHeight = '';
  }, [full, host]);

  useEffect(() => {
    let made: GraphView | undefined;
    let frame = 0;
    let timer = 0;
    const make = () => {
      made = createGraph(host, (id) => {
        setSelected(id);
        if (!id) setOnly(false);
      }, places, setArranging);
      host.graph = made;
      setView(made);
    };
    // A large graph waits until the count and the search box are on screen.
    if (large) frame = requestAnimationFrame(() => { timer = window.setTimeout(make); });
    else make();
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timer);
      if (made) visit.camera = made.camera();
      made?.dispose();
      delete host.graph;
      setView(null);
    };
  }, [host, large]);

  useEffect(() => {
    host.setAttribute('aria-label', `Graph of ${memoryNodes(mind).length} nodes and ${mind.edges.length} links. Every node is also in the lists below.`);
    view?.set({ nodes, edges, lit, selected: chosen?.id ?? null, still, onePan: full, ghosts });
  });

  // Runs after the set() above: a search and "Only its links" move the view to what they show. Full screen keeps the camera.
  const back = useRef(visit.camera);
  useEffect(() => {
    // The first view after coming back stays where it was left; every later change fits again.
    if (view && back.current) {
      view.look(back.current);
      back.current = null;
      return;
    }
    view?.fit(lit?.size ? lit : undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- lit is a new Set on every render; `found` is its content.
  }, [view, found, around]);

  // The row can start below the fold on a phone: bring up no more than it needs, which keeps the map in view.
  useEffect(() => {
    if (selected && !dialog.current?.open) picked.current?.scrollIntoView({ block: 'nearest' });
  }, [selected]);

  // Back closes the full screen: it has a history entry of its own, at the same address.
  useEffect(() => {
    if (!full) return;
    const back = () => dialog.current?.close();
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  }, [full]);

  const open = (event: MouseEvent<HTMLButtonElement>) => {
    opener.current = event.currentTarget;
    // The map and panel leave the page while it is full. Holding their height keeps the scroll where it was.
    box.current!.style.minHeight = `${box.current!.offsetHeight}px`;
    dialog.current!.showModal();
    window.history.pushState({ graph: true }, '');
    setFull(true);
  };

  const closed = () => {
    setFull(false);
    if ((window.history.state as { graph?: boolean } | null)?.graph) window.history.back();
    // Safari does not focus a pressed button, so the dialog alone would not give the focus back.
    opener.current?.focus({ preventScroll: true });
  };

  // A link pressed in full screen replaces that entry, so Back from the record returns to Mind in one step.
  const follow = (event: MouseEvent) => {
    const to = (event.target as Element).closest('a[href^="#"]')?.getAttribute('href');
    if (!to) return;
    event.preventDefault();
    navigate(to, { replace: true });
  };

  const groups = mindByPillar(mind);
  const chip = (key: Filter, label: string, count: number, color: string) => (
    <Button
      key={key}
      className="mind-graph-chip"
      aria-pressed={!hidden.has(key)}
      onClick={() => setHidden((was) => {
        const next = new Set(was);
        if (!next.delete(key)) next.add(key);
        return next;
      })}
    >
      <span className="mind-graph-swatch" style={{ borderColor: color, background: hidden.has(key) ? 'transparent' : color }} aria-hidden />
      <span className="mind-graph-name">{label}</span>
      <span className="num">{count}</span>
    </Button>
  );

  const controls = (
    <>
      <Button variant="plain" className="mind-graph-glyph" aria-label="Zoom in" onClick={() => view?.zoom(1.4)}><span aria-hidden>+</span></Button>
      <Button variant="plain" className="mind-graph-glyph" aria-label="Zoom out" onClick={() => view?.zoom(1 / 1.4)}><span aria-hidden>−</span></Button>
      <Button variant="plain" onClick={() => view?.fit()}>Fit</Button>
    </>
  );

  const panel = (
    <>
      {chosen && (
        <div className="mind-graph-picked" ref={picked}>
          <GroupedList header="Selected node">
            <NodeRow node={chosen} mind={mind} onTag={onTag} />
          </GroupedList>
          <Button aria-pressed={only} onClick={() => setOnly(!only)}>Only its links</Button>
        </div>
      )}
      <div className="mind-graph-chips" role="group" aria-label="Show in the graph">
        {PILLARS.filter((pillar) => groups[pillar].length > 0).map((pillar) => chip(pillar, PILLAR_LABELS[pillar], groups[pillar].length, `var(${pillarToken(pillar)})`))}
        {chip('tags', 'Tags', mind.nodes.filter((n) => n.kind === 'tag').length, 'var(--text-3)')}
      </div>
      <Switch label="Show suggestions" description="Dashed lines. Accept one on its note." checked={suggest} onCheckedChange={setSuggest} />
    </>
  );

  return (
    <div className="mind-graph" ref={box}>
      <div className="mind-graph-stage">
        <div ref={inline} />
        <p className="mind-graph-arranging" role="status">{arranging && 'Arranging the map…'}</p>
        <div className="mind-graph-controls">
          {controls}
          <Button variant="plain" onClick={open}>Full screen</Button>
        </div>
      </div>
      <dialog ref={dialog} className="mind-graph-full" aria-label="Graph, full screen" onClose={closed} onClick={follow}>
        <div className="mind-graph-controls">
          <Button variant="plain" onClick={() => dialog.current?.close()}>Close</Button>
          {controls}
        </div>
        <div className="mind-graph-full-map" ref={big} />
        {full && <div className="mind-graph-full-panel">{panel}</div>}
      </dialog>
      {!full && (
        <>
          {panel}
          <p className="group-footer">Tap or click a dot to see its node. With a keyboard, use All nodes below.</p>
        </>
      )}
    </div>
  );
}

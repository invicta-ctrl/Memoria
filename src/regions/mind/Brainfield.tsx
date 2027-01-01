// The brainfield: picks a tier, mounts the 3D scene or the 2D map, and keeps it in step with the data.
import { CaretRightIcon, PauseIcon, PlayIcon, TurnLeftIcon, TurnRightIcon } from '../../components/icons';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Button, GroupedList, SegmentedControl, Switch } from '../../components';
import { offerDots } from '../../core/dots';
import { isAppShown } from '../../core/frames';
import { mindByPillar, PILLAR_LABELS, pillarToken, memoryNodes } from '../../core/rules';
import { useThemeName } from '../../core/theme';
import { PILLARS, type MemoryEvent, type MindState } from '../../core/types';
import { hasWebGL } from '../../core/webgl';
import { brainDrawing, freshRecords, SHOWN, SHOWN_LABELS, stateWords } from './brain';
import { createFlat } from './flat';
import { autoTier, tierFor, type Layout, type Place, type Quality, type Tier, type View } from './logic';
import { NodeRow } from './NodeRow';

// Kept while the app is open. Regions do not write storage, and Settings has no field for these.
const kept: { quality: Quality; layout: Layout; ai: boolean } = { quality: 'auto', layout: 'cortex', ai: false };

let detected: Tier | undefined;
function detect(): Tier {
  if (detected) return detected;
  const webgl = hasWebGL();
  const probe = webgl ? document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true }) : null;
  probe?.getExtension('WEBGL_lose_context')?.loseContext();
  const device = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  detected = autoTier({ webgl, caveat: probe === null, cores: device.hardwareConcurrency, memoryGb: device.deviceMemory, saveData: device.connection?.saveData });
  return detected;
}

const motion = () => window.matchMedia('(prefers-reduced-motion: reduce)');
const watchMotion = (onChange: () => void) => {
  const media = motion();
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
};

const SHOWING: Record<Tier, string> = { full: 'Full 3D', light: 'Light 3D', flat: '2D map' };
/** How long a live signal stays lit. */
const SIGNAL_MS = 2500;
/** How long, in seconds that the app can be seen, a lost graphics context is waited for. */
const WAIT_FOR_CONTEXT = 8;

/** The records that events arriving while the brain is open are about, for a moment. What was there when it opened is
 * not live. */
function useSignal(events: MemoryEvent[]): ReadonlySet<string> | null {
  const seen = useRef<Set<string> | null>(null);
  const [signal, setSignal] = useState<ReadonlySet<string> | null>(null);
  useEffect(() => {
    const before = seen.current;
    seen.current = new Set(events.map((event) => event.id));
    if (!before) return;
    const fresh = freshRecords(before, events);
    if (fresh.length) setSignal(new Set(fresh));
  }, [events]);
  useEffect(() => {
    if (!signal) return;
    const timer = setTimeout(() => setSignal(null), SIGNAL_MS);
    return () => clearTimeout(timer);
  }, [signal]);
  return signal;
}

/** The canvas host carries its view as `.field`, so a browser test can ask `field.dots()` where each node is. */
type Host = HTMLDivElement & { field?: View };

/** `elsewhere`: there are areas that are no pillar. `partly` says that `mind` is only some of the records: the counts here are then not the header's. */
export function Brainfield({ mind, places, events, partly, elsewhere, lit, onTag }: { mind: MindState; places: Map<string, Place>; events: MemoryEvent[]; partly: boolean; elsewhere: boolean; lit: Set<string> | null; onTag: (label: string) => void }) {
  const signal = useSignal(events);
  // Subscribing renders again on a theme change, and the view below then re-reads the token colors.
  useThemeName();
  const still = useSyncExternalStore(watchMotion, () => motion().matches);
  const [quality, setQuality] = useState(kept.quality);
  const [layout, setLayout] = useState(kept.layout);
  const [ai, setAi] = useState(kept.ai);
  const [broken, setBroken] = useState(false);
  const [paused, setPaused] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [view, setView] = useState<View | null>(null);
  /** The graphics context is gone, for now. */
  const [lost, setLost] = useState(false);
  /** It did not come back: the 2D map stands in. Not a choice of quality, so it is kept nowhere else. */
  const [gaveUp, setGaveUp] = useState(false);
  /** More records than the graphics chip can draw: the 2D map stands in. */
  const [tooMany, setTooMany] = useState(false);
  const host = useRef<Host>(null);
  const press = useRef<{ x: number; last: number; moved: boolean } | null>(null);
  const picked = useRef<HTMLDivElement>(null);
  const tip = useRef<HTMLParagraphElement>(null);
  /** Counts the times the mouse left, so that an answer that comes back late says nothing. */
  const left = useRef(0);
  const records = useMemo(() => memoryNodes(mind), [mind]);
  const hubs = mind.nodes.filter((n) => n.kind === 'hub');
  const { nodes, edges, counts } = useMemo(() => brainDrawing(records, mind.edges, places, ai), [records, mind.edges, places, ai]);
  const byId = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  /** A record's name and how it stands, as the tip and the chosen row say it. */
  const named = (id: string, label: string) => `${label}, ${SHOWN_LABELS[places.get(id)!.standing]}`;

  const webgl = hasWebGL() && !broken;
  const tier = tierFor(quality, detect(), webgl && !gaveUp && !tooMany);
  const swaying = tier === 'full' && !still;

  useEffect(() => {
    const element = host.current!;
    let live = true;
    let made: View | null = null;
    const show = (next: View) => {
      made = next;
      element.field = next;
      setView(next);
    };
    setLost(false);
    if (tier === 'flat') show(createFlat(element));
    else {
      import('./scene')
        .then(({ createScene }) => {
          if (live) show(createScene(element, tier, setLost, () => setTooMany(true)));
        })
        .catch(() => live && setBroken(true));
    }
    return () => {
      live = false;
      made?.dispose();
      delete element.field;
      setView(null);
    };
  }, [tier]);

  useEffect(() => {
    view?.set({ nodes, edges, layout, places, lit, selected, signal, still });
  });

  useEffect(() => view?.sway(swaying && !paused), [view, swaying, paused]);

  useEffect(() => {
    if (!lost) return;
    let waited = 0;
    const timer = setInterval(() => {
      if (!document.hidden && isAppShown() && (waited += 1) >= WAIT_FOR_CONTEXT) setGaveUp(true);
    }, 1000);
    return () => clearInterval(timer);
  }, [lost]);

  // While 3D is on screen, a search result that has a dot is flown to instead of being opened.
  useEffect(() => {
    if (!view || tier === 'flat' || lost) return;
    return offerDots((id) => {
      if (!byId.has(id)) return null;
      setPaused(true);
      setSelected(id);
      return () => {
        host.current?.scrollIntoView({ block: 'center', behavior: 'instant' });
        view.fly(id);
        return picked.current;
      };
    });
  }, [view, tier, lost, byId]);

  const turn = (radians: number) => {
    setPaused(true);
    view?.turn(radians);
  };

  /** Where the mouse or finger is, from the drawing's corner. */
  const within = (clientX: number, clientY: number) => {
    const box = host.current!.getBoundingClientRect();
    return { x: clientX - box.left, y: clientY - box.top, width: box.width };
  };

  const hideName = () => {
    left.current += 1;
    tip.current!.hidden = true;
    host.current!.style.cursor = '';
  };

  // The name under the mouse is written straight to the page, so that moving does not render the screen again.
  const hover = (clientX: number, clientY: number) => {
    const { x, y, width } = within(clientX, clientY);
    const asked = left.current;
    view?.hover({ x, y }, (id) => {
      const node = id === null ? undefined : byId.get(id);
      const label = tip.current;
      if (asked !== left.current || !label || !host.current) return;
      host.current.style.cursor = node ? 'pointer' : '';
      label.hidden = !node;
      if (!node) return;
      label.textContent = named(node.id, node.label);
      label.style.left = `${Math.max(0, Math.min(x + 12, width - label.offsetWidth))}px`;
      label.style.top = `${Math.max(0, y - label.offsetHeight - 8)}px`;
    });
  };

  const tap = async (clientX: number, clientY: number) => {
    const { x, y } = within(clientX, clientY);
    const id = await view?.pick(x, y);
    if (id !== undefined) setSelected(id);
  };

  // An area's color is a settled dot's in the whole brain, and every dot's but an AI's where areas are grouped.
  const coloured = nodes.filter((n) => (layout === 'cortex' ? places.get(n.id)!.standing === 'settled' : places.get(n.id)!.standing !== 'ai'));
  const groups = mindByPillar({ nodes: coloured, edges });
  const chosen = nodes.find((n) => n.id === selected);
  const only = partly ? `Counting only the records shown: ${records.length}.` : '';

  return (
    <div className="mind-field">
      <SegmentedControl
        label="Shape"
        options={[{ value: 'cortex', label: 'Whole' }, { value: 'clusters', label: 'By area' }]}
        value={layout}
        onChange={(next) => {
          kept.layout = next;
          setLayout(next);
        }}
      />
      <div className="mind-stage">
        <div className="mind-view" data-lost={lost ? '' : undefined}>
          <div
            ref={host}
            className="mind-canvas"
            role="img"
            aria-label={`Brainfield, ${layout === 'cortex' ? 'brain' : 'by area'} shape: ${records.length} nodes and ${mind.edges.length} links. ${stateWords(counts, ai)}. ${only && `${only} `}Every node is also in the lists below.`}
            data-tier={tier}
            data-signal={signal ? [...signal].join(' ') : undefined}
            onPointerDown={(e) => {
              hideName();
              press.current = { x: e.clientX, last: e.clientX, moved: false };
            }}
            onPointerMove={(e) => {
              const held = press.current;
              if (!held) {
                // A finger has no hover.
                if (e.pointerType !== 'touch' && !lost) hover(e.clientX, e.clientY);
                return;
              }
              if (tier === 'flat') return;
              if (!held.moved && Math.abs(e.clientX - held.x) < 8) return;
              if (!held.moved) e.currentTarget.setPointerCapture(e.pointerId);
              held.moved = true;
              turn((e.clientX - held.last) / 120);
              held.last = e.clientX;
            }}
            onPointerUp={(e) => {
              if (press.current && !press.current.moved && !lost) void tap(e.clientX, e.clientY);
              press.current = null;
            }}
            onPointerCancel={() => (press.current = null)}
            onPointerLeave={() => {
              hideName();
              view?.hover(null);
            }}
          />
          {/* Only for the eye: a press selects the node, and the lists name every one. */}
          <p ref={tip} className="mind-tip" aria-hidden hidden />
          <p className="mind-lost" role="status">{lost && 'The 3D view is paused and comes back by itself. If it does not, choose 2D under Quality.'}</p>
        </div>
        {only && <p className="mind-only">{only}</p>}
        {/* Each state by its shape and its name, so that color is never the only sign. */}
        <ul className="mind-states" aria-label="States">
          {SHOWN.filter((standing) => standing !== 'ai' || counts.ai > 0).map((standing) => (
            <li key={standing}>
              <span className="mind-mark" data-mark={standing} aria-hidden />
              <span>{SHOWN_LABELS[standing]} <span className="num">{counts[standing]}</span>{standing === 'ai' && !ai && ' hidden'}</span>
            </li>
          ))}
        </ul>
        {coloured.length > 0 && (
          <>
          {/* Which records the areas count, so that they are not read against the states above. */}
          <p className="mind-only" id="mind-areas">{layout === 'cortex' ? 'Settled, by area' : 'By area'}</p>
          <ul className="mind-legend" aria-labelledby="mind-areas">
            {PILLARS.filter((pillar) => groups[pillar].length > 0).map((pillar) => (
              <li key={pillar}>
                <span className="mind-swatch" style={{ background: `var(${pillarToken(pillar)})` }} aria-hidden />
                <span>{pillar === 'none' && elsewhere ? 'Other areas' : PILLAR_LABELS[pillar]} <span className="num">{groups[pillar].length}</span></span>
              </li>
            ))}
          </ul>
          </>
        )}
        {tier !== 'flat' && (
          <div className="mind-controls">
            <Button variant="plain" icon={TurnLeftIcon} aria-label="Turn left" onClick={() => turn(-0.4)} />
            <Button variant="plain" icon={TurnRightIcon} aria-label="Turn right" onClick={() => turn(0.4)} />
            {swaying && (
              <Button variant="plain" icon={paused ? PlayIcon : PauseIcon} onClick={() => setPaused(!paused)}>
                {paused ? 'Play motion' : 'Pause motion'}
              </Button>
            )}
          </div>
        )}
      </div>
      {/* The regions are no dots here: each was opened by pressing its dot, and is opened from this list instead. */}
      {hubs.length > 0 && (
        <details className="mind-regions">
          <summary>Open a region<CaretRightIcon className="mind-all-caret" size={18} /></summary>
          <GroupedList>{hubs.map((hub) => <NodeRow key={hub.id} node={hub} mind={mind} onTag={onTag} />)}</GroupedList>
        </details>
      )}
      <Switch
        label="Show AI’s words"
        description={!counts.ai ? 'None yet. Words an AI wrote would sit in a pale shell outside.' : ai ? `${counts.ai} in a pale shell outside.` : `${counts.ai} hidden.`}
        checked={ai}
        onCheckedChange={(next) => {
          kept.ai = next;
          setAi(next);
        }}
      />
      {/* Takes the focus after search has flown here, and says what was chosen. */}
      <div ref={picked} tabIndex={-1} data-node={chosen?.id} {...(chosen ? { role: 'group', 'aria-label': `Selected node: ${named(chosen.id, chosen.label)}` } : {})}>
        {chosen ? (
          <GroupedList header="Selected node">
            <NodeRow node={chosen} mind={mind} state={places.get(chosen.id)!.standing} onTag={onTag} />
          </GroupedList>
        ) : <p className="group-footer">Tap or click a dot to see its node. With a keyboard, use All nodes below.</p>}
      </div>
      <SegmentedControl
        label="Quality"
        options={[{ value: 'auto', label: 'Auto' }, { value: 'full', label: 'Full' }, { value: 'light', label: 'Light' }, { value: 'flat', label: '2D' }]}
        value={quality}
        onChange={(next) => {
          kept.quality = next;
          setQuality(next);
          setBroken(false);
          setGaveUp(false);
          setTooMany(false);
        }}
      />
      <p className="group-footer" role="status">
        {quality === 'flat' || (webgl && !gaveUp && !tooMany) ? `Showing: ${SHOWING[tier]}.` : tooMany ? 'Too many records for 3D on this graphics chip, so this is the 2D map.' : gaveUp ? '3D did not come back, so this is the 2D map.' : '3D is not available here, so this is the 2D map.'}
      </p>
      {gaveUp && quality !== 'flat' && <Button onClick={() => setGaveUp(false)}>Try 3D again</Button>}
    </div>
  );
}

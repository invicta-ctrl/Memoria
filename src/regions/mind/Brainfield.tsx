// The brainfield: picks a tier, mounts the 3D scene or the 2D map, and keeps it in step with the data.
import { PauseIcon, PlayIcon, TurnLeftIcon, TurnRightIcon } from '../../components/icons';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Button, GroupedList, SegmentedControl } from '../../components';
import { mindByPillar, PILLAR_LABELS, pillarToken, memoryNodes } from '../../core/rules';
import { useThemeName } from '../../core/theme';
import { PILLARS, type MindState } from '../../core/types';
import { hasWebGL } from '../../core/webgl';
import { createFlat } from './flat';
import { autoTier, nearest, tierFor, type Layout, type Quality, type Tier, type View } from './logic';
import { NodeRow } from './NodeRow';

// Kept while the app is open. Regions do not write storage, and Settings has no field for these.
const kept: { quality: Quality; layout: Layout } = { quality: 'auto', layout: 'cortex' };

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

export function Brainfield({ mind, lit, onTag }: { mind: MindState; lit: Set<string> | null; onTag: (label: string) => void }) {
  // Subscribing renders again on a theme change, and the view below then re-reads the token colors.
  useThemeName();
  const still = useSyncExternalStore(watchMotion, () => motion().matches);
  const [quality, setQuality] = useState(kept.quality);
  const [layout, setLayout] = useState(kept.layout);
  const [broken, setBroken] = useState(false);
  const [paused, setPaused] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [view, setView] = useState<View | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const press = useRef<{ x: number; last: number; moved: boolean } | null>(null);

  const webgl = hasWebGL() && !broken;
  const tier = tierFor(quality, detect(), webgl);
  const swaying = tier === 'full' && !still;

  useEffect(() => {
    let live = true;
    let made: View | null = null;
    const show = (next: View) => {
      made = next;
      setView(next);
    };
    if (tier === 'flat') show(createFlat(host.current!));
    else {
      import('./scene')
        .then(({ createScene }) => {
          if (live) show(createScene(host.current!, tier, () => setBroken(true)));
        })
        .catch(() => live && setBroken(true));
    }
    return () => {
      live = false;
      made?.dispose();
      setView(null);
    };
  }, [tier]);

  useEffect(() => {
    view?.set({ nodes: mind.nodes, edges: mind.edges, layout, lit, selected, still });
  });

  useEffect(() => view?.sway(swaying && !paused), [view, swaying, paused]);

  const turn = (radians: number) => {
    setPaused(true);
    view?.turn(radians);
  };

  const tap = (clientX: number, clientY: number) => {
    const box = host.current!.getBoundingClientRect();
    setSelected(nearest(view?.dots() ?? [], clientX - box.left, clientY - box.top));
  };

  const groups = mindByPillar(mind);
  const chosen = mind.nodes.find((n) => n.id === selected);

  return (
    <div className="mind-field">
      <SegmentedControl
        label="Shape"
        options={[{ value: 'cortex', label: 'Cortex' }, { value: 'clusters', label: 'Pillar clusters' }]}
        value={layout}
        onChange={(next) => {
          kept.layout = next;
          setLayout(next);
        }}
      />
      <div className="mind-stage">
        <div
          ref={host}
          className="mind-canvas"
          role="img"
          aria-label={`Brainfield, ${layout === 'cortex' ? 'cortex' : 'pillar cluster'} shape: ${memoryNodes(mind).length} nodes and ${mind.edges.length} links. Every node is also in the lists below.`}
          data-tier={tier}
          onPointerDown={(e) => {
            press.current = { x: e.clientX, last: e.clientX, moved: false };
          }}
          onPointerMove={(e) => {
            const held = press.current;
            if (!held || tier === 'flat') return;
            if (!held.moved && Math.abs(e.clientX - held.x) < 8) return;
            if (!held.moved) e.currentTarget.setPointerCapture(e.pointerId);
            held.moved = true;
            turn((e.clientX - held.last) / 120);
            held.last = e.clientX;
          }}
          onPointerUp={(e) => {
            if (press.current && !press.current.moved) tap(e.clientX, e.clientY);
            press.current = null;
          }}
          onPointerCancel={() => (press.current = null)}
        />
        {layout === 'clusters' && (
          <ul className="mind-legend" aria-label="Pillar clusters">
            {PILLARS.filter((pillar) => groups[pillar].length > 0).map((pillar) => (
              <li key={pillar}>
                <span className="mind-swatch" style={{ background: `var(${pillarToken(pillar)})` }} aria-hidden />
                <span>{PILLAR_LABELS[pillar]} <span className="num">{groups[pillar].length}</span></span>
              </li>
            ))}
          </ul>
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
      {chosen ? (
        <GroupedList header="Selected node">
          <NodeRow node={chosen} mind={mind} onTag={onTag} />
        </GroupedList>
      ) : <p className="group-footer">Tap or click a dot to see its node. With a keyboard, use All nodes below.</p>}
      <SegmentedControl
        label="Quality"
        options={[{ value: 'auto', label: 'Auto' }, { value: 'full', label: 'Full' }, { value: 'light', label: 'Light' }, { value: 'flat', label: '2D' }]}
        value={quality}
        onChange={(next) => {
          kept.quality = next;
          setQuality(next);
          setBroken(false);
        }}
      />
      <p className="group-footer" role="status">
        {!webgl && quality !== 'flat' ? '3D is not available here, so this is the 2D map.' : `Showing: ${SHOWING[tier]}${quality === 'auto' ? ', chosen for this device' : ''}.`}
      </p>
    </div>
  );
}

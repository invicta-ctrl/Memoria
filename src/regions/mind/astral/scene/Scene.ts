import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { prepare, type Prepared } from '../build/prepare';
import { degree, EMPTY_GRAPH, neighbors, type Graph } from '../data/graph';
import { curvePoint, linkSeed, type Bend } from '../layout/curve';
import { buildLayout, CHARTS, type Layout, type LayoutKind } from '../layout/layouts';
import type { Particles } from '../layout/particles';
import { monthName, monthOf, within, type Period } from '../data/months';
import { USUAL, type ViewSettings } from '../data/settings';
import { LOOK, SHAPE_LOOK } from '../look';
import { flowAt } from './flow';
import { makeLabelLayer, type LabelSpec, type Placed } from './labels';
import { nextLevel, QUALITY } from './quality';
import { DUST_SHADER, HAZE_SHADER, NOTE_SHADER, THREAD_SHADER, TONE_SHADER } from './shaders';

export interface SceneEvents {
  pickNote: (id: string | null) => void;
  pickGroup: (id: string) => void;
  status: (status: 'ok' | 'lost') => void;
}


const FOV = 45;
/** Live lights shown at once, and how long each lasts. */
const MAX_FIRES = 8;
const FIRE_MS = 1400;
const TRAIL = 3;
// yaw and lift: how a shape is first seen. It then sways (amplitude as a multiple) or spins (rad/s).
const HEAD_ON = { yaw: 0, lift: 0, sway: 0, spin: 0, margin: 1.04, depth: 0 };
const VIEW: Record<LayoutKind, typeof HEAD_ON> = {
  timeline: HEAD_ON,
  areas: HEAD_ON,
  branches: HEAD_ON,
  'clusters-month': HEAD_ON,
  'clusters-group': HEAD_ON,
  'clusters-author': HEAD_ON,
  galaxies: { yaw: 0, lift: 0, sway: 1, spin: 0, margin: 1.19, depth: 0 },
  brain: { yaw: 0.3, lift: 0.08, sway: 3.3, spin: 0, margin: 1.08, depth: 0.55 },
  planet: { yaw: 0, lift: 0.22, sway: 0, spin: 0.11, margin: 1.02, depth: 0.45 },
  spiral: { yaw: 0, lift: 0.36, sway: 0, spin: 0.045, margin: 1.04, depth: 0.85 },
  tree: { yaw: 0, lift: 0.08, sway: 0, spin: 0.08, margin: 1.04, depth: 0.5 },
};

/** Milliseconds between frames behind other windows, and with nothing done for a while. */
const REST = { behind: 125, alone: 33, after: 30_000 };

export class Scene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private stage = new THREE.Group();
  private camera = new THREE.PerspectiveCamera(FOV, 1, 1, 6000);
  private controls: OrbitControls;
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private tone!: ShaderPass;
  private labels: ReturnType<typeof makeLabelLayer>;
  private particles!: Particles;
  private layouts = new Map<LayoutKind, Layout>();
  private kind: LayoutKind = 'galaxies';

  private notesGeo = new THREE.BufferGeometry();
  private dustGeo = new THREE.BufferGeometry();
  private hazeGeo = new THREE.BufferGeometry();
  private threadGeo = new THREE.BufferGeometry();
  private pickGeo = new THREE.BufferGeometry();
  private linkGeo = new THREE.BufferGeometry();
  private fireGeo = new THREE.BufferGeometry();
  private fires: { note: number; to?: number; start: number }[] = [];
  private period: Period | null = null;
  private onlyIds: string[] | null = null;
  private only: Set<number> | null = null; // the notes the map is narrowed to
  private onlyHubs: number[] = []; // the most linked of them, to name
  private burstAt = -Infinity; // when the points last started out from the middle
  private turn = 0; // which setGraph is the current one
  private objects!: { notes: THREE.Points; dust: THREE.Points; haze: THREE.Points };
  private shown = true; // false while the window is hidden
  private stirred = performance.now(); // when the owner last did anything here
  private threads!: THREE.LineSegments;
  private graph!: Graph;
  private noteSeed: Float32Array = new Float32Array(0);
  private dustSeed: Float32Array = new Float32Array(0);
  private noteNow = new Float32Array(0);
  private threadCount = 0;
  private threadStride = 1;
  private segments = 14;
  private stale = true; // note positions need recomputing
  private selectionStale = true; // and so do the lit links
  private touched = false; // the person has moved the camera themselves
  private ticks = 0;

  private shared = {
    uT: { value: 1 }, uStagger: { value: LOOK.flow.stagger }, uSwirl: { value: LOOK.flow.swirl }, uEaseOut: { value: 0 },
    uPx: { value: 1 }, uRefDist: { value: 300 }, uTime: { value: 0 }, uWobble: { value: LOOK.drift.wobble as number },
    uFocus: { value: -1 }, uFocusAmt: { value: 0 }, uDim: { value: 1 }, uSat: { value: 1 },
    uCore: { value: 1 }, uDepth: { value: 0 }, uRim: { value: 0 }, uLong: { value: 0 },
    uPeriod: { value: new THREE.Vector3() },
    uOnly: { value: 0 },
    uRest: { value: 0 },
    uLight: { value: 1 },
  };
  private noteMat: THREE.ShaderMaterial;
  private pickMat: THREE.ShaderMaterial;
  private dustMat: THREE.ShaderMaterial;
  private hazeMat: THREE.ShaderMaterial;
  private threadMat: THREE.ShaderMaterial;

  private small = 1; // how large the shape stands on this screen, 1 on a window of the usual size
  private width = 1;
  private height = 1;
  private insets = { left: 0, right: 0, top: 0, bottom: 0 };
  private homeDistance = 300;
  private flowStart = 0;
  private flowMs = 0;
  private bendFrom: Bend = { x: 0, y: 0, z: 0, pull: 0, wiggle: 0, curl: 0 };
  private flight: { start: number; ms: number; pos0: THREE.Vector3; pos1: THREE.Vector3; at0: THREE.Vector3; at1: THREE.Vector3 } | null = null;
  private phase = 0;
  private spin = 0;
  private focusId: string | null = null;
  private selectedId: string | null = null;
  private focus: number | null = null;
  private selected: number | null = null;
  private hover: number | null = null;
  private pointer: { x: number; y: number } | null = null;
  private down: { x: number; y: number } | null = null;
  private coarse = false; // the last press was a finger's
  private reduced: boolean;
  private settings: ViewSettings = USUAL;
  private frame = 0;
  private last = 0;
  private level = 0;
  private sample = { ms: 0, n: 0, skip: 90 };
  private hubs: Int32Array = new Int32Array(0);
  private subjects: Prepared['subjects'] = [];
  private abort = new AbortController();
  private observer: ResizeObserver;

  constructor(private canvas: HTMLCanvasElement, labelRoot: HTMLElement, private tooltip: HTMLElement, private events: SceneEvents, reduced: boolean) {
    this.reduced = reduced;
    // everything is drawn by adding light, so there is no depth to keep: no depth buffers, here or behind the glow
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, depth: false });
    this.renderer.setClearColor(new THREE.Color(0, 0, 0), 1);
    this.composer = new EffectComposer(this.renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }));
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), LOOK.bloom.strength, LOOK.bloom.radius, LOOK.bloom.threshold);
    this.composer.addPass(this.bloom);
    this.tone = new ShaderPass(TONE_SHADER);
    this.composer.addPass(this.tone);
    // the glow's own small blurred copy of the frame (its threshold is nothing, so it is the whole frame) says how
    // bright a neighbourhood is, at no extra cost. Set here: a pass copies its uniforms and would drop a texture
    this.tone.uniforms.tRound!.value = this.bloom.renderTargetsVertical[LOOK.hold.copy]!.texture;
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.rotateSpeed = 0.55;
    this.controls.zoomToCursor = true;
    this.controls.minDistance = 18;
    this.labels = makeLabelLayer(labelRoot);

    const material = (s: { vertex: string; fragment: string }, extra: Record<string, THREE.IUniform> = {}) =>
      new THREE.ShaderMaterial({
        vertexShader: s.vertex, fragmentShader: s.fragment,
        uniforms: { ...this.shared, uSizeMul: { value: 1 }, uAlphaMul: { value: 1 }, ...extra },
        blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, transparent: true,
      });
    this.noteMat = material(NOTE_SHADER);
    // the picked note and its links stay bright while everything else dims
    this.pickMat = material(NOTE_SHADER, { uDim: { value: 1 }, uFocusAmt: { value: 0 }, uPeriod: { value: new THREE.Vector3() }, uOnly: { value: 0 }, uWobble: { value: 0 }, uT: { value: 1 } });
    this.dustMat = material(DUST_SHADER);
    this.hazeMat = material(HAZE_SHADER);
    this.threadMat = material(THREAD_SHADER, {
      uBend: { value: new THREE.Vector3() }, uPull: { value: 0 }, uWiggle: { value: 0 }, uCurl: { value: 0 }, uPulse: { value: LOOK.thread.pulse },
    });

    const add = (o: THREE.Object3D) => {
      o.frustumCulled = false;
      this.stage.add(o);
    };
    this.objects = { haze: new THREE.Points(this.hazeGeo, this.hazeMat), dust: new THREE.Points(this.dustGeo, this.dustMat), notes: new THREE.Points(this.notesGeo, this.noteMat) };
    add(this.objects.haze);
    add((this.threads = new THREE.LineSegments(this.threadGeo, this.threadMat)));
    add(this.objects.dust);
    add(this.objects.notes);
    add(new THREE.LineSegments(this.linkGeo, new THREE.LineBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, depthTest: false, transparent: true, opacity: 0.75 })));
    add(new THREE.Points(this.pickGeo, this.pickMat));
    for (const [name, size] of [['position', 3], ['aFrom', 3], ['aTo', 3], ['aColor', 3], ['aSize', 1], ['aAlpha', 1], ['aSeed', 1], ['aGroup', 1], ['aCore', 1]] as const) {
      this.fireGeo.setAttribute(name, new THREE.BufferAttribute(new Float32Array(MAX_FIRES * TRAIL * size), size));
    }
    this.fireGeo.setDrawRange(0, 0);
    add(new THREE.Points(this.fireGeo, this.pickMat));
    this.scene.add(this.stage);

    this.listen();
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(canvas);
    this.resize();
    // an empty map first, in one go, so that there is always something consistent to draw
    const empty = EMPTY_GRAPH();
    for (const _turn of this.swapIn(empty, prepare(empty, ['galaxies']), true)) void _turn;
    this.start();
  }

  /**
   * Take a new set of records, any size, any groups, already prepared. Points already on screen flow to their new
   * places. With `keepView`, the records were read again: the camera stays where it is.
   * A large map is taken in a few turns, so that no frame is held up; false if a newer one took over.
   */
  async setGraph(graph: Graph, prepared: Prepared, keepView = false) {
    const turn = ++this.turn;
    for (const _part of this.swapIn(graph, prepared, keepView)) {
      void _part;
      await new Promise((next) => setTimeout(next, 0));
      if (turn !== this.turn) return false;
    }
    return true;
  }

  /** The work of setGraph, stopping between its parts. Until the swap, the old map is untouched and still drawn. */
  private *swapIn(graph: Graph, prepared: Prepared, keepView: boolean): Generator<void> {
    // where everything is at this moment, so it can carry on from there
    const before = new Map<string, number>();
    let notesBefore = this.noteNow;
    let dustBefore: Float32Array = new Float32Array(0);
    if (this.graph?.notes.length) {
      const p = this.progress(performance.now());
      this.updateNotes(p);
      notesBefore = this.noteNow;
      this.graph.notes.forEach((n, i) => before.set(n.id, i * 3));
      const from = this.dustGeo.getAttribute('aFrom').array as Float32Array;
      const to = this.dustGeo.getAttribute('aTo').array as Float32Array;
      dustBefore = to.slice();
      const easeOut = this.shared.uEaseOut.value > 0.5;
      if (p < 1) for (let i = 0; i < this.dustSeed.length; i++) flowAt(dustBefore, i * 3, from, to, i * 3, this.dustSeed[i]!, p, LOOK.flow.stagger, LOOK.flow.swirl, easeOut);
      yield;
    }
    const burst = !before.size;
    const built = this.geometries(prepared);
    if (before.size) yield;

    // the swap itself: everything that must agree changes in one turn
    const now = performance.now();
    this.fires = [];
    this.graph = graph;
    this.particles = prepared.particles;
    this.noteNow = new Float32Array(graph.groupOf.length * 3);
    this.noteSeed = prepared.notes.seed;
    this.dustSeed = prepared.dust.seed;
    this.threadCount = prepared.threads.count;
    this.threadStride = prepared.threads.stride;
    this.segments = prepared.threads.segments;
    this.hubs = prepared.hubs;
    this.subjects = prepared.subjects;
    for (const g of [this.notesGeo, this.dustGeo, this.hazeGeo, this.threadGeo]) g.dispose();
    [this.notesGeo, this.dustGeo, this.hazeGeo, this.threadGeo] = built;
    this.objects.notes.geometry = this.notesGeo;
    this.objects.dust.geometry = this.dustGeo;
    this.objects.haze.geometry = this.hazeGeo;
    this.threads.geometry = this.threadGeo;
    this.layouts = new Map(Object.entries(prepared.layouts) as [LayoutKind, Layout][]);
    if (burst) this.labels.clear();
    // the hover box writes its words once a note: a note read again may have new ones
    delete this.tooltip.dataset.note;

    const next = this.layout(this.kind);
    for (const [geo, target] of [[this.notesGeo, next.notes], [this.dustGeo, next.dust]] as const) {
      (geo.getAttribute('aTo').array as Float32Array).set(target);
      const from = geo.getAttribute('aFrom').array as Float32Array;
      for (let i = 0; i < from.length; i++) from[i] = burst ? target[i]! * LOOK.burst.scale : target[i]!;
    }
    if (!burst) {
      const notes = this.notesGeo.getAttribute('aFrom').array as Float32Array;
      graph.notes.forEach((note, i) => {
        const o = before.get(note.id);
        if (o !== undefined) notes.set(notesBefore.subarray(o, o + 3), i * 3);
      });
      const dust = this.dustGeo.getAttribute('aFrom').array as Float32Array;
      dust.set(dustBefore.subarray(0, dust.length));
    }
    this.bendFrom = next.bend;
    this.flowStart = now;
    this.flowMs = this.reduced ? 0 : burst ? LOOK.burst.ms : LOOK.flow.ms;
    this.shared.uEaseOut.value = burst ? 1 : 0;
    // kept through later flows: a second part of the map may arrive while the points are still packed
    if (burst && graph.notes.length && !this.reduced) this.burstAt = now;
    this.shared.uT.value = this.progress(now);
    this.stale = true;
    this.sample.skip = 90;
    this.applyQuality();
    this.resolve();
    this.markOnly();
    this.buildSelection();
    if (this.focus !== null) this.shared.uFocus.value = this.focus;
    if (!keepView && this.selected === null && this.focus === null && !this.only && !this.touched) this.home(!burst);
    // the threads' ends can follow later: until then they have no length and do not show
    const slice = 3000;
    for (let first = 0; first < this.threadCount; first += slice) {
      if (before.size) yield;
      this.fillThreadEnds(first, first + slice);
    }
  }

  private resolve() {
    const group = this.graph.groups.findIndex((g) => g.id === this.focusId);
    this.focus = group < 0 ? null : group;
    this.selected = this.graph.index.get(this.selectedId ?? '') ?? null;
  }

  /** Layouts that arrive after the first picture, so that changing shape never has to wait. */
  addLayouts(layouts: Partial<Record<LayoutKind, Layout>>) {
    for (const [kind, layout] of Object.entries(layouts) as [LayoutKind, Layout][]) if (!this.layouts.has(kind)) this.layouts.set(kind, layout);
  }


  // ---------- building ----------

  private layout(kind: LayoutKind): Layout {
    let l = this.layouts.get(kind);
    if (!l) this.layouts.set(kind, (l = buildLayout(kind, this.graph, this.particles)));
    return l;
  }

  private colors(): THREE.Color[] {
    return this.graph.groups.map((f) => new THREE.Color(f.color));
  }

  /** The prepared buffers hung on fresh geometry: notes, dust, haze, threads. Positions are set at the swap. */
  private geometries({ notes, dust, threads, particles }: Prepared) {
    const [notesGeo, dustGeo, hazeGeo, threadGeo] = [new THREE.BufferGeometry(), new THREE.BufferGeometry(), new THREE.BufferGeometry(), new THREE.BufferGeometry()];
    const bind = (geo: THREE.BufferGeometry, a: Prepared['notes']) => {
      const count = a.size.length;
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
      geo.setAttribute('aFrom', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
      geo.setAttribute('aTo', geo.getAttribute('position'));
      geo.setAttribute('aColor', new THREE.BufferAttribute(a.color, 3));
      geo.setAttribute('aSize', new THREE.BufferAttribute(a.size, 1));
      geo.setAttribute('aAlpha', new THREE.BufferAttribute(a.alpha, 1));
      geo.setAttribute('aSeed', new THREE.BufferAttribute(a.seed, 1));
      geo.setAttribute('aGroup', new THREE.BufferAttribute(a.group, 1));
      geo.setAttribute('aCore', new THREE.BufferAttribute(a.core, 1));
      geo.setAttribute('aMonth', new THREE.BufferAttribute(a.month, 1));
      geo.setAttribute('aOnly', new THREE.BufferAttribute(new Float32Array(count), 1));
    };
    bind(notesGeo, notes);
    bind(dustGeo, dust);
    // haze is a sample of the dust, drawn large and faint, so it needs no positions of its own
    for (const name of ['position', 'aFrom', 'aTo', 'aColor', 'aSeed', 'aGroup', 'aCore', 'aMonth', 'aOnly']) hazeGeo.setAttribute(name, dustGeo.getAttribute(name));
    // only core dust carries haze
    const haze = Float32Array.from(dust.core, (core) => core * LOOK.haze.alpha);
    hazeGeo.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(particles.count).fill(LOOK.haze.size), 1));
    hazeGeo.setAttribute('aAlpha', new THREE.BufferAttribute(haze, 1));

    const verts = threads.count * threads.segments * 2;
    threadGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(verts * 3), 3));
    for (const name of ['aFromA', 'aToA', 'aFromB', 'aToB']) threadGeo.setAttribute(name, new THREE.BufferAttribute(new Float32Array(verts * 3), 3));
    threadGeo.setAttribute('aColor', new THREE.BufferAttribute(threads.color, 3));
    threadGeo.setAttribute('aLine', new THREE.BufferAttribute(threads.line, 4));
    threadGeo.setAttribute('aGroups', new THREE.BufferAttribute(threads.groups, 2));
    threadGeo.setAttribute('aMonths', new THREE.BufferAttribute(threads.months, 2));
    threadGeo.setAttribute('aOnly', new THREE.BufferAttribute(new Float32Array(verts), 1));
    return [notesGeo, dustGeo, hazeGeo, threadGeo] as const;
  }

  private fillThreadEnds(first = 0, end = this.threadCount) {
    const from = this.notesGeo.getAttribute('aFrom').array as Float32Array;
    const to = this.notesGeo.getAttribute('aTo').array as Float32Array;
    const attr = ['aFromA', 'aToA', 'aFromB', 'aToB'].map((n) => this.threadGeo.getAttribute(n) as THREE.BufferAttribute);
    const [fa, ta, fb, tb] = attr.map((a) => a.array as Float32Array) as [Float32Array, Float32Array, Float32Array, Float32Array];
    let o = first * this.segments * 6;
    for (let n = first; n < Math.min(end, this.threadCount); n++) {
      const a = this.graph.linkA[n * this.threadStride]! * 3, b = this.graph.linkB[n * this.threadStride]! * 3;
      for (let v = 0; v < this.segments * 2; v++, o += 3) {
        for (let k = 0; k < 3; k++) {
          fa[o + k] = from[a + k]!;
          ta[o + k] = to[a + k]!;
          fb[o + k] = from[b + k]!;
          tb[o + k] = to[b + k]!;
        }
      }
    }
    for (const a of attr) a.needsUpdate = true;
  }

  // ---------- shape changes ----------

  private progress(now: number) {
    return this.flowMs ? Math.min(1, (now - this.flowStart) / this.flowMs) : 1;
  }

  /** Move every point from wherever it is now to its place in `kind`. */
  private startFlow(kind: LayoutKind, burst = false) {
    const next = this.layout(kind);
    const now = performance.now();
    const p = this.progress(now);
    const easeOut = this.shared.uEaseOut.value > 0.5;
    const bendNow = this.bend(p);
    for (const [geo, seed, target] of [[this.notesGeo, this.noteSeed, next.notes], [this.dustGeo, this.dustSeed, next.dust]] as const) {
      const from = geo.getAttribute('aFrom') as THREE.BufferAttribute;
      const to = geo.getAttribute('aTo') as THREE.BufferAttribute;
      const f = from.array as Float32Array, t = to.array as Float32Array;
      for (let i = 0; i < seed.length; i++) {
        if (burst) for (let k = 0; k < 3; k++) f[i * 3 + k] = target[i * 3 + k]! * LOOK.burst.scale;
        else if (p < 1) flowAt(f, i * 3, f, t, i * 3, seed[i]!, p, LOOK.flow.stagger, LOOK.flow.swirl, easeOut);
      }
      if (!burst && p >= 1) f.set(t);
      t.set(target);
      from.needsUpdate = to.needsUpdate = true;
    }
    this.fillThreadEnds();
    this.stale = this.selectionStale = true;
    this.kind = kind;
    this.bendFrom = burst ? next.bend : bendNow;
    this.flowStart = now;
    this.flowMs = this.reduced ? 0 : burst ? LOOK.burst.ms : LOOK.flow.ms;
    this.shared.uEaseOut.value = burst ? 1 : 0;
    this.shared.uT.value = this.progress(now);
  }

  private bend(p: number): Bend {
    const to = this.layout(this.kind).bend, from = this.bendFrom;
    const m = (a: number, b: number) => a + (b - a) * p;
    return { x: m(from.x, to.x), y: m(from.y, to.y), z: m(from.z, to.z), pull: m(from.pull, to.pull), wiggle: m(from.wiggle, to.wiggle), curl: m(from.curl, to.curl) };
  }

  setShape(kind: LayoutKind) {
    if (kind === this.kind) return;
    this.startFlow(kind);
    // a chart is read head on: dragging moves it instead of turning it
    const flat = CHARTS.has(kind);
    this.controls.enableRotate = !flat;
    this.controls.mouseButtons.LEFT = flat ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
    this.controls.touches.ONE = flat ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE;
    this.stage.rotation.y = Math.atan2(Math.sin(this.stage.rotation.y), Math.cos(this.stage.rotation.y));
    this.phase = this.spin = 0;
    this.labels.clear();
    this.sample.skip = 90;
    this.lookAgain();
  }

  // ---------- camera ----------

  /** Fly to what is being looked at: the focus, the open note, the group, or all of it. */
  private lookAgain() {
    if (this.only) this.flyToSet([...this.only]);
    else if (this.selected !== null) this.flyToNote(this.selected);
    else if (this.focus !== null) this.flyToGroup(this.focus);
    else this.home(true);
  }

  private homeFor(kind: LayoutKind) {
    const l = this.layout(kind), v = VIEW[kind];
    const tan = Math.tan((FOV * Math.PI) / 360);
    const fw = Math.max(0.3, (this.width - this.insets.left - this.insets.right) / this.width);
    const fh = Math.max(0.3, (this.height - this.insets.top - this.insets.bottom) / this.height);
    const [halfWidth, halfHeight] = this.turned(kind) ? [l.halfHeight, l.halfWidth] : [l.halfWidth, l.halfHeight];
    const d = v.margin * Math.max(halfHeight / (tan * fh), halfWidth / (tan * (this.width / this.height) * fw)) + l.halfDepth * v.depth;
    // how large the shape is drawn, against a window of the usual size: on a phone its light must shrink with it
    const usual = (v.margin * l.halfHeight) / (tan * 0.87) + l.halfDepth * v.depth;
    this.small = Math.min(1, ((this.height / d) * usual) / 890);
    return { distance: d, position: new THREE.Vector3(0, Math.sin(v.lift) * d, Math.cos(v.lift) * d), target: new THREE.Vector3(0, 0, 0) };
  }

  private fly(position: THREE.Vector3, target: THREE.Vector3, ms: number) {
    if (this.reduced || !ms) {
      this.camera.position.copy(position);
      this.controls.target.copy(target);
      this.flight = null;
      return;
    }
    this.flight = { start: performance.now(), ms, pos0: this.camera.position.clone(), pos1: position, at0: this.controls.target.clone(), at1: target };
  }

  /** On a screen taller than wide, the wide cluster of galaxies stands on its side and fills it. */
  private turned(kind: LayoutKind) {
    return kind === 'galaxies' && this.height > this.width * 1.25;
  }

  private home(animate: boolean) {
    const h = this.homeFor(this.kind);
    this.applyLight();
    this.homeDistance = h.distance;
    this.shared.uRefDist.value = h.distance;
    this.controls.maxDistance = h.distance * 3;
    this.fly(h.position, h.target, animate ? LOOK.flow.ms : 0);
  }

  reset() {
    this.touched = false;
    this.phase = this.spin = 0;
    this.home(true);
  }

  private world(x: number, y: number, z: number) {
    return new THREE.Vector3(x, y, z).applyEuler(this.stage.rotation);
  }

  private flyToGroup(group: number) {
    const members: number[] = [];
    this.graph.groupOf.forEach((f, i) => f === group && members.push(i));
    this.flyToSet(members);
  }

  private flyToSet(members: number[]) {
    const l = this.layout(this.kind);
    const at = (i: number) => new THREE.Vector3(l.notes[i * 3], l.notes[i * 3 + 1], l.notes[i * 3 + 2]);
    const center = new THREE.Vector3();
    for (const i of members) center.add(at(i));
    center.divideScalar(Math.max(1, members.length));
    const spread = members.map((i) => center.distanceTo(at(i))).sort((a, b) => a - b);
    // a few strays do not shrink a large set; of a small one, all are shown
    const radius = Math.max(14, spread[Math.floor(spread.length * (members.length < 60 ? 0.999 : 0.9))] ?? 20);
    const target = center.applyEuler(this.stage.rotation);
    // on the planet, face the group; elsewhere keep the direction you were looking from
    const dir = this.kind === 'planet' ? target.clone().normalize() : this.camera.position.clone().sub(this.controls.target).normalize();
    // the panels take part of the window: it has to fit in what they leave
    const { left, right, top, bottom } = this.insets;
    const room = Math.max(0.3, Math.min((this.height - top - bottom) / this.height, (this.width - left - right) / this.height));
    const distance = Math.min(this.homeDistance * 1.2, (radius / (Math.tan((FOV * Math.PI) / 360) * room)) * 1.12);
    this.fly(dir.multiplyScalar(distance).add(target), target, LOOK.flow.ms);
  }

  private flyToNote(note: number) {
    // someone is seen with all the notes that mention them: that is what there is to see
    if (this.graph.notes[note]!.person) return this.flyToSet(this.selectionNotes());
    const n = this.layout(this.kind).notes;
    const target = this.world(n[note * 3]!, n[note * 3 + 1]!, n[note * 3 + 2]!);
    const dir = this.kind === 'planet' ? target.clone().normalize() : this.camera.position.clone().sub(this.controls.target).normalize();
    this.fly(dir.multiplyScalar(this.homeDistance * 0.34).add(target), target, LOOK.flow.ms);
  }

  // ---------- state from the interface ----------

  setFocus(id: string | null) {
    if (id === this.focusId) return;
    this.focusId = id;
    this.resolve();
    if (this.focus !== null) {
      this.shared.uFocus.value = this.focus;
      if (this.selected === null && !this.only) this.flyToGroup(this.focus);
    } else if (this.selected === null && !this.only) this.home(true);
  }

  /** Show these notes and nothing else; null shows the whole map again. The dots keep their places. */
  setOnly(ids: string[] | null, dimRest = false) {
    // left as it is on the way out, so that the rest fades back from what it was
    if (ids) {
      this.shared.uRest.value = dimRest ? LOOK.focusDim : 0;
      this.canvas.dataset.rest = dimRest ? 'dim' : '';
    }
    const before = this.onlyIds;
    if (ids === before) return;
    this.onlyIds = ids;
    this.markOnly();
    // records read again give the same focus as a new list: the view stays as the person left it
    if (!ids || !before || ids.length !== before.length || ids.some((id, i) => id !== before[i])) this.lookAgain();
  }

  /** Mark the points and threads of the focus. Leaving it, the marks stay, so that the rest can fade back in. */
  private markOnly() {
    const ids = this.onlyIds;
    const only = ids && new Set(ids.flatMap((id) => this.graph.index.get(id) ?? []));
    this.only = only;
    this.canvas.dataset.only = only ? String(only.size) : '';
    this.onlyHubs = only ? Array.from(this.hubs).filter((i) => only.has(i)).slice(0, 40) : [];
    if (!only) return;
    const mark = (geo: THREE.BufferGeometry, inside: (i: number) => boolean) => {
      const attr = geo.getAttribute('aOnly') as THREE.BufferAttribute;
      for (let i = 0; i < attr.count; i++) attr.array[i] = inside(i) ? 1 : 0;
      attr.needsUpdate = true;
    };
    mark(this.notesGeo, (i) => only.has(i));
    mark(this.dustGeo, (i) => only.has(this.particles.note[i]!));
    const verts = this.segments * 2;
    mark(this.threadGeo, (v) => {
      const l = Math.floor(v / verts) * this.threadStride;
      return only.has(this.graph.linkA[l]!) && only.has(this.graph.linkB[l]!);
    });
  }

  /** Only these months stay bright; null shows all of time. */
  setPeriod(period: Period | null) {
    this.period = period;
    this.shared.uPeriod.value.set(period?.[0] ?? 0, period?.[1] ?? 0, period ? 1 : 0);
    this.canvas.dataset.period = period ? `${period[0]}-${period[1]}` : '';
  }

  /** Whether a note belongs to the chosen months: what does not is dim, and not picked or named. */
  private inPeriod(note: number) {
    return within((this.notesGeo.getAttribute('aMonth').array as Float32Array)[note]!, this.period);
  }

  setSelected(id: string | null) {
    if (id === this.selectedId) return;
    this.selectedId = id;
    this.resolve();
    this.buildSelection();
    if (this.selected !== null) this.flyToNote(this.selected);
  }

  setInsets(insets: typeof this.insets) {
    this.insets = insets;
    this.resize();
    if (this.selected === null && this.focus === null && !this.only) this.home(true);
  }

  setReducedMotion(reduced: boolean) {
    this.reduced = reduced;
    if (reduced) {
      this.flowMs = 0;
      this.flight = null;
    }
  }

  setSettings(settings: ViewSettings) {
    this.settings = settings;
    this.canvas.dataset.links = settings.links ? 'yes' : 'no';
    this.applyQuality();
  }

  // ---------- selection ----------

  private selectionNotes(): number[] {
    if (this.selected === null) return [];
    return [this.selected, ...neighbors(this.graph, this.selected).subarray(0, 200)];
  }

  private buildSelection() {
    this.selectionStale = true;
    const picks = this.selectionNotes();
    const palette = this.colors();
    const count = picks.length;
    const links = Math.max(0, count - 1);
    this.pickGeo.dispose();
    this.linkGeo.dispose();
    const attr = (size: number, items = count) => new THREE.BufferAttribute(new Float32Array(items * size), size);
    for (const [name, size] of [['position', 3], ['aFrom', 3], ['aTo', 3], ['aColor', 3], ['aSize', 1], ['aAlpha', 1], ['aSeed', 1], ['aGroup', 1], ['aCore', 1]] as const) this.pickGeo.setAttribute(name, attr(size));
    picks.forEach((note, i) => {
      const f = this.graph.groupOf[note]!;
      palette[f]!.toArray(this.pickGeo.getAttribute('aColor').array, i * 3);
      this.pickGeo.getAttribute('aSize').setX(i, LOOK.note.sprite * (i ? 1.15 : 1.9));
      this.pickGeo.getAttribute('aAlpha').setX(i, i ? 1.1 : 1.8);
      this.pickGeo.getAttribute('aGroup').setX(i, f);
    });
    const verts = links * 24 * 2;
    this.linkGeo.setAttribute('position', attr(3, verts));
    const color = attr(3, verts);
    for (let l = 0; l < links; l++) {
      const a = palette[this.graph.groupOf[picks[0]!]!]!, b = palette[this.graph.groupOf[picks[l + 1]!]!]!;
      for (let v = 0; v < 48; v++) {
        const t = (Math.floor(v / 2) + (v % 2)) / 24;
        const c = a.clone().lerp(b, t);
        color.setXYZ(l * 48 + v, c.r, c.g, c.b);
      }
    }
    this.linkGeo.setAttribute('color', color);
    this.pickGeo.setDrawRange(0, count);
  }

  private updateSelection(p: number) {
    // once settled, the lit links stay put: the stage turns them with everything else
    if (p >= 1 && !this.stale && !this.selectionStale) return;
    this.selectionStale = p < 1;
    const picks = this.selectionNotes();
    if (!picks.length) return;
    if (p < 1) for (const note of picks) this.placeNote(note, p);
    const from = this.pickGeo.getAttribute('aFrom') as THREE.BufferAttribute;
    const to = this.pickGeo.getAttribute('aTo') as THREE.BufferAttribute;
    picks.forEach((note, i) => {
      for (const a of [from, to]) a.setXYZ(i, this.noteNow[note * 3]!, this.noteNow[note * 3 + 1]!, this.noteNow[note * 3 + 2]!);
    });
    from.needsUpdate = to.needsUpdate = true;
    const bend = this.bend(p);
    const line = this.linkGeo.getAttribute('position') as THREE.BufferAttribute;
    for (let l = 0; l < picks.length - 1; l++) {
      for (let v = 0; v < 48; v++) {
        const t = (Math.floor(v / 2) + (v % 2)) / 24;
        line.setXYZ(l * 48 + v, ...curvePoint(this.noteNow, picks[0]! * 3, this.noteNow, picks[l + 1]! * 3, (l * 0.618) % 1, t, { ...bend, wiggle: bend.wiggle * 0.6, curl: bend.curl * 0.6 }));
      }
    }
    line.needsUpdate = true;
  }

  // ---------- picking and names ----------

  /** Every note's position, for what has to look at all of them. While points fly this is costly: use `placeNote`. */
  private updateNotes(p: number) {
    // positions only move while points are flowing
    if (p >= 1 && !this.stale) return;
    this.stale = p < 1;
    const to = this.notesGeo.getAttribute('aTo').array as Float32Array;
    if (p >= 1) return this.noteNow.set(to);
    for (let i = 0; i < this.noteSeed.length; i++) this.placeNote(i, p);
  }

  /** One note's position at this moment, worked out only for those that are named, lit or linked. */
  private placeNote(i: number, p: number) {
    const from = this.notesGeo.getAttribute('aFrom').array as Float32Array;
    const to = this.notesGeo.getAttribute('aTo').array as Float32Array;
    flowAt(this.noteNow, i * 3, from, to, i * 3, this.noteSeed[i]!, p, LOOK.flow.stagger, LOOK.flow.swirl, this.shared.uEaseOut.value > 0.5);
  }

  private matrix = new THREE.Matrix4();
  private point = new THREE.Vector3();
  private refreshMatrix() {
    this.stage.updateMatrixWorld();
    this.camera.updateMatrixWorld();
    this.matrix.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse).multiply(this.stage.matrixWorld);
  }

  /** Screen position of a local point, or null when behind the camera. */
  private toScreen(x: number, y: number, z: number) {
    const e = this.matrix.elements;
    const w = e[3]! * x + e[7]! * y + e[11]! * z + e[15]!;
    if (w <= 0) return null;
    this.point.set(x, y, z).applyMatrix4(this.matrix);
    return { x: ((this.point.x + 1) / 2) * this.width, y: ((1 - this.point.y) / 2) * this.height, depth: w };
  }

  screenOfNote(note: number) {
    this.updateNotes(this.progress(performance.now()));
    this.refreshMatrix();
    return this.toScreen(this.noteNow[note * 3]!, this.noteNow[note * 3 + 1]!, this.noteNow[note * 3 + 2]!);
  }

  private nearestNote(x: number, y: number): number | null {
    let best: number | null = null;
    // a finger is wider than the tip of a mouse
    let score = this.coarse ? 24 * 24 : 11 * 11;
    for (let i = 0; i < this.noteSeed.length; i++) {
      if (this.only ? !this.only.has(i) : this.focus !== null && this.graph.groupOf[i] !== this.focus) continue;
      if (this.period && !this.inPeriod(i)) continue;
      const s = this.toScreen(this.noteNow[i * 3]!, this.noteNow[i * 3 + 1]!, this.noteNow[i * 3 + 2]!);
      if (!s) continue;
      const d = (s.x - x) ** 2 + (s.y - y) ** 2;
      if (d < score) (score = d), (best = i);
    }
    return best;
  }

  private groupAt(x: number, y: number): number | null {
    // where groups lie mixed, no spot belongs to one
    if (this.layout(this.kind).names === 'none') return null;
    const sums = this.graph.counts.map(() => ({ x: 0, y: 0, n: 0 }));
    for (let i = 0; i < this.noteSeed.length; i++) {
      const s = this.toScreen(this.noteNow[i * 3]!, this.noteNow[i * 3 + 1]!, this.noteNow[i * 3 + 2]!);
      if (!s) continue;
      const sum = sums[this.graph.groupOf[i]!]!;
      sum.x += s.x;
      sum.y += s.y;
      sum.n++;
    }
    let best: number | null = null;
    let score = 70 * 70;
    sums.forEach((s, f) => {
      const d = s.n ? (s.x / s.n - x) ** 2 + (s.y / s.n - y) ** 2 : Infinity;
      if (d < score) (score = d), (best = f);
    });
    return best;
  }

  private drawLabels(p: number) {
    const placed: Placed[] = [];
    const l = this.layout(this.kind);
    const settled = p > 0.6;
    const fade = Math.min(1, Math.max(0, (p - 0.6) / 0.4));
    const inside = (s: { x: number; y: number }) => s.x > this.insets.left && s.x < this.width - this.insets.right - 20 && s.y > this.insets.top + 4 && s.y < this.height - this.insets.bottom;
    const put = (spec: LabelSpec, s: { x: number; y: number } | null, opacity: number, strong: boolean, left = false) => {
      if (s && inside(s)) placed.push({ ...spec, x: s.x, y: s.y, strong, left, opacity: opacity * fade });
    };
    const noteAt = (i: number) => {
      if (p < 1) this.placeNote(i, p);
      return this.toScreen(this.noteNow[i * 3]!, this.noteNow[i * 3 + 1]!, this.noteNow[i * 3 + 2]!);
    };
    const noteSpec = (i: number): LabelSpec => ({ key: this.graph.notes[i]!.id, text: this.graph.notes[i]!.title, color: this.graph.groups[this.graph.groupOf[i]!]!.color, kind: 'note' });

    // in a timeline, a group's name ends where its row begins
    const groupName = (f: Graph['groups'][number], i: number) => {
      if (this.graph.counts[i]) put({ key: `group:${f.id}`, text: f.name, // a narrow screen has no room for the number beside a row
        sub: l.names === 'beside' && this.width < 600 ? undefined : this.graph.counts[i]!.toLocaleString('en-US'), color: f.color, kind: 'group', onClick: () => this.events.pickGroup(f.id) }, this.toScreen(l.anchors[i * 3]!, l.anchors[i * 3 + 1]!, l.anchors[i * 3 + 2]!), 1, false, l.names === 'beside');
    };

    if (settled) {
      if (this.selected !== null) {
        put(noteSpec(this.selected), noteAt(this.selected), 1, true);
        for (const i of neighbors(this.graph, this.selected).subarray(0, 10)) if (!this.only || this.only.has(i)) put(noteSpec(i), noteAt(i), 1, false);
      }
      if (l.chart) {
        // a chart keeps the names of its rows and columns whatever is picked out on it
        if (l.names !== 'none') this.graph.groups.forEach(groupName);
        for (const mark of l.marks ?? []) put({ key: mark.id, text: mark.text, color: '', kind: 'mark' }, this.toScreen(mark.x, mark.y, 0), 1, false);
      } else if (this.selected !== null) {
        // the picked note and its links are named above
      } else if (this.only) {
        for (const i of this.onlyHubs) {
          if (placed.length === 12) break;
          if (!this.period || this.inPeriod(i)) put(noteSpec(i), noteAt(i), 1, false);
        }
      } else if (this.settings.names) {
        // the middle of the brain stays clear until one comes close to it
        const close = this.camera.position.distanceTo(this.controls.target) < this.homeDistance * 0.7;
        if (this.focus === null && this.kind !== 'brain') this.graph.groups.forEach(groupName);
        if (this.focus !== null || this.kind !== 'brain' || close) {
          for (const s of this.subjects) {
            if (this.focus !== null && s.group !== this.focus) continue;
            if (this.period && !this.inPeriod(s.at)) continue;
            const spot = noteAt(s.at);
            put({ key: `subject:${s.text}`, text: s.text, color: '', kind: 'subject' }, spot && { x: spot.x, y: spot.y - 13 }, 1, false);
          }
        }
        if (this.focus !== null || this.kind === 'brain') this.rimLabels(noteAt, noteSpec, put, this.focus);
      }
    }
    this.labels.draw(placed, this.insets.left || 10, this.width - this.insets.right);
  }

  /**
   * A few names of well-linked notes, only round the edge of what is shown (the whole brain, or one
   * group), pointing outward, so the bright middle stays clear.
   */
  private rimLabels(noteAt: (i: number) => { x: number; y: number } | null, noteSpec: (i: number) => LabelSpec, put: (spec: LabelSpec, s: { x: number; y: number } | null, opacity: number, strong: boolean, left: boolean) => void, group: number | null) {
    const pool: { i: number; x: number; y: number }[] = [];
    for (let k = 0; k < this.hubs.length && pool.length < 400; k++) {
      const i = this.hubs[k]!;
      // people are linked more than any note, and would be the only names
      if (group !== null ? this.graph.groupOf[i] !== group : this.graph.notes[i]!.person) continue;
      if (this.period && !this.inPeriod(i)) continue;
      const s = noteAt(i);
      if (s) pool.push({ i, x: s.x, y: s.y });
    }
    if (!pool.length) return;
    const mean = (axis: 'x' | 'y') => pool.reduce((sum, n) => sum + n[axis], 0) / pool.length;
    const cx = mean('x'), cy = mean('y');
    const spread = pool.map((n) => Math.hypot(n.x - cx, (n.y - cy) * 1.3)).sort((a, b) => a - b);
    const reach = spread[Math.floor(spread.length * 0.92)] || 1;
    const taken: { x: number; y: number }[] = [];
    for (const n of pool) {
      if (Math.hypot(n.x - cx, (n.y - cy) * 1.3) < reach * 0.72) continue;
      // spread them out round the edge
      if (taken.some((t) => Math.hypot(t.x - n.x, t.y - n.y) < reach * 0.45)) continue;
      taken.push(n);
      put(noteSpec(n.i), n, 1, false, n.x < cx);
      if (taken.length === 7) break;
    }
  }

  private updateTooltip() {
    const i = this.hover;
    if (i === null || !this.pointer || !this.settings.preview) {
      this.tooltip.hidden = true;
      return;
    }
    const s = this.toScreen(this.noteNow[i * 3]!, this.noteNow[i * 3 + 1]!, this.noteNow[i * 3 + 2]!);
    if (!s) return;
    this.tooltip.hidden = false;
    const note = this.graph.notes[i]!;
    if (this.tooltip.dataset.note !== note.id) {
      const group = this.graph.groups[this.graph.groupOf[i]!]!;
      const month = monthOf(note.date);
      this.tooltip.dataset.note = note.id;
      this.tooltip.textContent = note.title;
      this.tooltip.appendChild(document.createElement('small')).textContent = note.person ? `In ${degree(this.graph, i)} notes` : month < 0 ? group.name : `${group.name}, ${monthName(month)}`;
      this.tooltip.style.setProperty('--c', group.color);
    }
    this.tooltip.style.transform = `translate(${Math.round(s.x + 12)}px, ${Math.round(s.y - 46)}px)`;
  }

  // ---------- events, size, loop ----------

  private listen() {
    const signal = this.abort.signal;
    const at = (e: PointerEvent) => {
      const box = this.canvas.getBoundingClientRect();
      return { x: e.clientX - box.left, y: e.clientY - box.top };
    };
    this.canvas.addEventListener('pointermove', (e) => (this.pointer = at(e)), { signal });
    this.canvas.addEventListener('pointerleave', () => (this.pointer = null), { signal });
    this.canvas.addEventListener('pointerdown', (e) => {
      // a second finger turns a press into a pinch, which picks nothing
      this.down = e.isPrimary ? at(e) : null;
      this.coarse = e.pointerType === 'touch';
      this.touched = true;
      this.flight = null;
    }, { signal });
    this.canvas.addEventListener('pointerup', (e) => {
      const up = at(e);
      if (!this.down || e.button !== 0 || Math.hypot(up.x - this.down.x, up.y - this.down.y) > (this.coarse ? 10 : 4)) return;
      this.updateNotes(this.progress(performance.now()));
      this.refreshMatrix();
      const note = this.nearestNote(up.x, up.y);
      if (note !== null) return this.events.pickNote(this.graph.notes[note]!.id);
      const group = this.focus === null && !this.only ? this.groupAt(up.x, up.y) : null;
      if (group !== null) this.events.pickGroup(this.graph.groups[group]!.id);
      else this.events.pickNote(null);
    }, { signal });
    this.canvas.addEventListener('wheel', () => {
      this.touched = true;
      this.flight = null;
    }, { signal, passive: true });
    for (const kind of ['pointermove', 'pointerdown', 'wheel', 'keydown'] as const) window.addEventListener(kind, () => void (this.stirred = performance.now()), { signal, passive: true });
    document.addEventListener('visibilitychange', () => (document.hidden ? this.stop() : this.start()), { signal });
    this.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.stop();
      this.events.status('lost');
    }, { signal });
    this.canvas.addEventListener('webglcontextrestored', () => {
      this.resize();
      this.events.status('ok');
      this.start();
    }, { signal });
  }

  private resize() {
    this.width = this.canvas.clientWidth || 1;
    this.height = this.canvas.clientHeight || 1;
    this.camera.aspect = this.width / this.height;
    this.camera.setViewOffset(this.width, this.height, -(this.insets.left - this.insets.right) / 2, -(this.insets.top - this.insets.bottom) / 2, this.width, this.height);
    this.applyQuality();
    if (this.layouts.size && this.selected === null && this.focus === null && !this.only && !this.flight) this.home(false);
  }

  private applyQuality() {
    const q = QUALITY[this.level]!;
    const dpr = Math.min(window.devicePixelRatio || 1, q.dpr);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(this.width, this.height, false);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(this.width, this.height);
    this.bloom.setSize(this.width * dpr * q.bloomScale, this.height * dpr * q.bloomScale);
    // on even with the glow turned to nothing: the last pass reads its small copies
    this.bloom.enabled = q.bloom;
    this.bloom.strength = LOOK.bloom.strength * SHAPE_LOOK[this.kind].bloom * this.settings.glow;
    this.applyLight();
    const notes = this.graph?.notes.length ?? 0;
    const thin = Math.max(LOOK.dust.thinMin, Math.min(1, 1 - (notes - LOOK.dust.thinFrom) / 90_000));
    const count = this.particles?.count ?? 0;
    const dust = Math.floor(count * q.dust * this.settings.dust * thin);
    this.dustGeo.setDrawRange(0, dust);
    Object.assign(this.canvas.dataset, { notes: String(notes), dust: String(dust), threads: String(this.threadCount) });
    this.hazeGeo.setDrawRange(0, Math.floor(Math.min(LOOK.haze.sample, count) * q.haze));
    this.canvas.dataset.quality = String(this.level);
  }

  /** The size of every light, for the screen and for how large the shape stands on it. */
  private applyLight() {
    const dpr = this.renderer.getPixelRatio();
    const points = Math.pow(this.small, 0.62);
    this.shared.uPx.value = dpr * Math.sqrt(this.height / 890) * points;
    this.hazeMat.uniforms.uSizeMul!.value = this.small / points;
  }

  /** The window was hidden or shown: nothing at all is drawn while hidden. */
  setShown(shown: boolean) {
    this.shown = shown;
    if (shown && !document.hidden) this.start();
    else {
      this.stop();
      this.fires = [];
    }
  }

  /** A short light at each of these notes, or along the link between two of them. Only notes on the map. */
  fire(ids: string[]) {
    if (!this.frame) return;
    const notes = ids.flatMap((id) => this.graph.index.get(id) ?? []).filter((i) => !this.only || this.only.has(i));
    const lit = new Set(notes);
    const start = performance.now();
    for (const note of notes.slice(0, MAX_FIRES)) {
      const to = neighbors(this.graph, note).find((n) => lit.has(n) && n > note);
      this.fires.push({ note, to, start });
    }
    this.fires = this.fires.slice(-MAX_FIRES);
  }

  private updateFires(p: number, now: number) {
    if (!this.fires.length && this.fireGeo.drawRange.count === 0) return;
    this.fires = this.fires.filter((f) => now - f.start < FIRE_MS);
    const from = this.fireGeo.getAttribute('aFrom') as THREE.BufferAttribute;
    const to = this.fireGeo.getAttribute('aTo') as THREE.BufferAttribute;
    const color = this.fireGeo.getAttribute('aColor') as THREE.BufferAttribute;
    const size = this.fireGeo.getAttribute('aSize') as THREE.BufferAttribute;
    const alpha = this.fireGeo.getAttribute('aAlpha') as THREE.BufferAttribute;
    const bend = this.bend(p);
    let at = 0;
    for (const f of this.fires) {
      if (p < 1) for (const note of [f.note, f.to]) if (note !== undefined) this.placeNote(note, p);
      const age = (now - f.start) / FIRE_MS;
      // with reduced motion: a still highlight, the same size all the way
      const travels = !this.reduced && f.to !== undefined;
      for (let k = 0; k < (travels ? TRAIL : 1); k++, at++) {
        const i = f.note * 3;
        let x = this.noteNow[i]!, y = this.noteNow[i + 1]!, z = this.noteNow[i + 2]!;
        if (travels) {
          const t = Math.min(1, Math.max(0, age * 1.25 - k * 0.07));
          [x, y, z] = curvePoint(this.noteNow, i, this.noteNow, f.to! * 3, linkSeed(f.note), t, bend);
        }
        from.setXYZ(at, x, y, z);
        to.setXYZ(at, x, y, z);
        const c = new THREE.Color(this.graph.groups[this.graph.groupOf[f.note]!]!.color);
        color.setXYZ(at, c.r, c.g, c.b);
        const swell = this.reduced ? 2 : travels ? 1.7 - k * 0.4 : 1.4 + 1.6 * Math.sin(age * Math.PI);
        size.setX(at, LOOK.note.sprite * swell);
        alpha.setX(at, this.reduced ? 1.8 : (travels ? 2 - k * 0.6 : 2.2) * (1 - age * age));
      }
    }
    for (const a of [from, to, color, size, alpha]) a.needsUpdate = true;
    this.fireGeo.setDrawRange(0, at);
    this.canvas.dataset.fires = String(this.fires.length);
  }

  private start() {
    if (this.frame || !this.shown || document.hidden || this.renderer.getContext().isContextLost()) return;
    this.last = 0;
    this.sample = { ms: 0, n: 0, skip: 90 };
    this.frame = requestAnimationFrame(this.tick);
    this.canvas.dataset.drawing = 'yes';
  }

  private stop() {
    this.canvas.dataset.drawing = 'no';
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  private measure(ms: number) {
    const s = this.sample;
    if (s.skip > 0) return void s.skip--;
    if (ms > 250) return;
    s.ms += ms;
    if (++s.n < 120) return;
    const average = s.ms / s.n;
    this.canvas.dataset.frameMs = average.toFixed(2);
    const level = nextLevel(this.level, average);
    this.sample = { ms: 0, n: 0, skip: level === this.level ? 0 : 60 };
    if (level !== this.level) {
      this.level = level;
      this.applyQuality();
    }
  }

  private tick = (now: number) => {
    this.frame = requestAnimationFrame(this.tick);
    const ms = this.last ? now - this.last : 16.7;
    // Behind other windows, or left alone, it goes on slowly: the graphics card is for what the owner is doing.
    const rest = this.fires.length || this.flight ? 0 : !document.hasFocus() && !matchMedia('(pointer: coarse)').matches ? REST.behind : now - this.stirred > REST.after ? REST.alone : 0;
    if (ms < rest) return;
    this.last = now;
    const dt = Math.min(rest ? 0.15 : 0.05, ms / 1000);
    if (rest) this.sample = { ms: 0, n: 0, skip: 30 };
    else this.measure(ms);

    const p = this.progress(performance.now());
    this.shared.uT.value = p;
    const out = Math.min(1, (performance.now() - this.burstAt) / LOOK.burst.ms);
    this.shared.uLight.value = LOOK.burst.faint + (1 - LOOK.burst.faint) * out * out;
    const view = VIEW[this.kind];
    const still = this.selected !== null || this.focus !== null || this.only !== null || this.hover !== null || this.down !== null;
    if (!this.reduced) {
      this.shared.uTime.value += dt;
      if (!still && p >= 1) {
        const speed = this.settings.turn ? this.settings.speed : 0;
        this.spin += dt * view.spin * speed;
        this.phase += ((dt * Math.PI * 2) / LOOK.drift.swayPeriod) * speed;
      }
    }
    this.shared.uWobble.value = this.reduced ? 0 : LOOK.drift.wobble;
    const yaw = view.yaw + this.spin + Math.sin(this.phase) * LOOK.drift.swayRad * view.sway;
    this.stage.rotation.y += (yaw - this.stage.rotation.y) * (this.reduced ? 1 : Math.min(1, dt * 4));

    const roll = this.turned(this.kind) ? Math.PI / 2 : 0;
    this.stage.rotation.z += (roll - this.stage.rotation.z) * (this.reduced || this.burstAt > performance.now() - 200 ? 1 : Math.min(1, dt * 4));

    const ease = this.reduced ? 1 : Math.min(1, dt * 5);
    this.shared.uFocusAmt.value += ((this.focus !== null && !this.only ? 1 : 0) - this.shared.uFocusAmt.value) * ease;
    this.shared.uOnly.value += ((this.only ? 1 : 0) - this.shared.uOnly.value) * ease;
    // easing never quite arrives, and what is all but gone need not be drawn
    if (this.only && this.shared.uOnly.value > 0.998) this.shared.uOnly.value = 1;
    this.shared.uDim.value += ((this.selected !== null ? LOOK.selectDim : 1) - this.shared.uDim.value) * ease;
    const look = SHAPE_LOOK[this.kind];
    // in a focus the links are the point: few of them, so each is drawn stronger
    const threadLook = this.only && !CHARTS.has(this.kind) ? 0.66 + 4 / Math.sqrt(Math.max(1, this.only.size / 2)) : this.settings.links ? look.thread : 0;
    const blend = this.reduced ? 1 : Math.min(1, dt * 2.6);
    for (const [mat, target] of [[this.threadMat, threadLook], [this.dustMat, look.dust], [this.hazeMat, look.haze], [this.noteMat, look.note]] as const) {
      const u = mat.uniforms.uAlphaMul!;
      u.value += (target - u.value) * blend;
    }
    for (const [u, to] of [[this.shared.uSat, look.sat], [this.shared.uCore, look.core], [this.shared.uDepth, look.depth], [this.shared.uRim, look.rim], [this.shared.uLong, look.long]] as const) u.value += (to - u.value) * blend;
    const size = this.noteMat.uniforms.uSizeMul!;
    size.value += (look.size - size.value) * blend;
    this.bloom.strength += (LOOK.bloom.strength * look.bloom * this.settings.glow - this.bloom.strength) * blend;
    // outside the brain, threads are a faint trace: in a large vault they cost pixels and show nothing
    const threadLight = this.threadMat.uniforms.uAlphaMul!.value;
    this.threads.visible = threadLight > 0.005 && (this.threadCount <= LOOK.thread.faintMax || threadLight > 0.2);
    if (this.threadCount > LOOK.thread.faintMax) {
      // close up, each thread crosses the whole screen: draw fewer, so the pixels stay affordable
      // shortcut: keeps the first of them, an even sample only if links arrive in no particular order
      const near = this.camera.position.distanceTo(this.controls.target) / this.homeDistance;
      const share = Math.max(0.25, Math.min(1, near * near));
      this.threadGeo.setDrawRange(0, Math.floor(this.threadCount * share) * this.segments * 2);
    } else this.threadGeo.setDrawRange(0, Infinity);
    const bend = this.bend(p);
    const tu = this.threadMat.uniforms;
    tu.uBend!.value.set(bend.x, bend.y, bend.z);
    tu.uPull!.value = bend.pull;
    tu.uWiggle!.value = bend.wiggle;
    tu.uCurl!.value = bend.curl;
    tu.uPulse!.value = this.reduced ? 0 : LOOK.thread.pulse;

    const f = this.flight;
    if (f) {
      const t = Math.min(1, (performance.now() - f.start) / f.ms);
      const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      this.camera.position.lerpVectors(f.pos0, f.pos1, e);
      this.controls.target.lerpVectors(f.at0, f.at1, e);
      if (t >= 1) this.flight = null;
    }
    this.controls.update(dt);

    // while points fly, only the notes that are needed are placed; the rest once, when all have arrived
    if (p >= 1) this.updateNotes(p);
    this.refreshMatrix();
    this.updateSelection(p);
    this.updateFires(p, performance.now());
    if (!this.pointer || this.down || p < 1) this.hover = null;
    else if (++this.ticks % (this.noteSeed.length > 10_000 ? 8 : 1) === 0) this.hover = this.nearestNote(this.pointer.x, this.pointer.y);
    this.canvas.style.cursor = this.hover !== null ? 'pointer' : '';
    this.updateTooltip();
    this.drawLabels(p);
    this.composer.render();
    if (!this.pointer) this.down = null;
  };

  /** A small flat picture of a shape, for the picker tiles. */
  preview(kind: LayoutKind, target: HTMLCanvasElement) {
    const ctx = target.getContext('2d');
    if (!ctx) return;
    const l = this.layout(kind);
    const { width, height } = target;
    const lift = VIEW[kind].lift;
    const scale = Math.min(width / (l.halfWidth * 2.3), height / (l.halfHeight * 2.2));
    ctx.clearRect(0, 0, width, height);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.42;
    for (let i = 0; i < Math.min(5000, this.particles.count); i++) {
      ctx.fillStyle = this.graph.groups[this.particles.group[i]!]!.color;
      const y = l.dust[i * 3 + 1]! * Math.cos(lift) - l.dust[i * 3 + 2]! * Math.sin(lift);
      ctx.fillRect(width / 2 + l.dust[i * 3]! * scale, height / 2 - y * scale, 1.2, 1.2);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  dispose() {
    this.stop();
    this.abort.abort();
    this.observer.disconnect();
    this.controls.dispose();
    this.labels.clear();
    for (const g of [this.notesGeo, this.dustGeo, this.hazeGeo, this.threadGeo, this.pickGeo, this.linkGeo, this.fireGeo]) g.dispose();
    for (const m of [this.noteMat, this.pickMat, this.dustMat, this.hazeMat, this.threadMat]) m.dispose();
    this.composer.dispose();
    this.bloom.dispose();
    this.renderer.dispose();
  }
}

// Everything the drawing needs that takes long to work out, made in one place: run in a worker, so that the page
// only has to attach the finished buffers.
import { Color } from 'three';
import { degree, type Graph } from '../data/graph';
import { binOf, unitFor, type Unit } from '../data/months';
import { rng } from '../data/rng';
import { subjects, type Subject } from '../data/subjects';
import { linkSeed } from '../layout/curve';
import { buildLayout, CORE_SHARE, type Layout, type LayoutKind } from '../layout/layouts';
import { makeParticles, type Particles } from '../layout/particles';
import { LOOK } from '../look';

export interface PointArrays {
  color: Float32Array;
  size: Float32Array;
  alpha: Float32Array;
  group: Float32Array;
  core: Float32Array;
  seed: Float32Array;
  month: Float32Array; // the month (or week, see Prepared.unit) of the note, or of the note a particle belongs to
}

export interface ThreadArrays {
  count: number;
  stride: number;
  segments: number;
  color: Float32Array;
  line: Float32Array; // t along the thread, seeds of both notes, seed of the link
  groups: Float32Array;
  months: Float32Array; // of both notes
}

export interface Prepared {
  notes: PointArrays;
  dust: PointArrays;
  threads: ThreadArrays;
  particles: Particles;
  hubs: Int32Array; // notes, most linked first
  subjects: Subject[]; // what the notes are about, each group's strongest first
  layouts: Partial<Record<LayoutKind, Layout>>;
  unit: Unit;
}

const points = (count: number): PointArrays => ({
  color: new Float32Array(count * 3), size: new Float32Array(count), alpha: new Float32Array(count),
  group: new Float32Array(count), core: new Float32Array(count), seed: new Float32Array(count), month: new Float32Array(count),
});

/** Each note's colour: its group's, or for a project of the group a shade of it, the same every time. */
function colours(graph: Graph, palette: Color[]): Float32Array {
  const out = new Float32Array(graph.notes.length * 3);
  const made = new Map<string, Color>();
  graph.notes.forEach((note, i) => {
    const g = graph.groupOf[i]!;
    let colour = palette[g]!;
    if (note.sub) {
      const key = `${g}/${note.sub}`;
      let shade = made.get(key);
      if (!shade) {
        let h = 2166136261;
        for (let k = 0; k < note.sub.length; k++) h = Math.imul(h ^ note.sub.charCodeAt(k), 16777619) >>> 0;
        // a little round the colour wheel, never enough to pass for another space, and always lighter or darker than
        // the space's own, so that no project takes exactly its colour
        const step = ((h >>> 8) % 6) - 3;
        made.set(key, (shade = colour.clone().offsetHSL(((h % 11) - 5) * 0.007, 0, (step < 0 ? step : step + 1) * 0.045)));
      }
      colour = shade;
    }
    colour.toArray(out, i * 3);
  });
  return out;
}

function notePoints(graph: Graph, colour: Float32Array, unit: Unit): PointArrays {
  const n = graph.groupOf.length;
  const out = points(n);
  const r = rng(5);
  const crowd = Math.max(LOOK.note.minSize, Math.min(1, Math.sqrt(LOOK.note.crowd / Math.max(1, n))));
  const light = Math.max(LOOK.note.minLight, Math.min(1, Math.sqrt(LOOK.note.crowdLight / Math.max(1, n))));
  const [small, spread, linked] = LOOK.note.size;
  const [dim, extra, shine] = LOOK.note.brightness;
  for (let i = 0; i < n; i++) {
    const g = graph.groupOf[i]!;
    const hub = Math.min(1, degree(graph, i) / 12);
    out.seed[i] = r();
    out.color.set(colour.subarray(i * 3, i * 3 + 3), i * 3);
    out.group[i] = g;
    out.month[i] = binOf(graph.notes[i]!.date, unit);
    const lift = Math.pow(r(), 3);
    out.size[i] = LOOK.note.sprite * crowd * (small + spread * lift + linked * hub * hub);
    out.alpha[i] = (dim + extra * Math.pow(r(), 2.2) + shine * hub * hub) * light;
    if (graph.notes[i]!.person) {
      // someone is always easy to find: as bright as a well linked note, and no larger
      out.size[i] = LOOK.note.sprite * Math.max(crowd, 0.6);
      out.alpha[i] = 1.1;
    }
  }
  return out;
}

function dustPoints(particles: Particles, colour: Float32Array, months: Float32Array): PointArrays {
  const out = points(particles.count);
  const r = rng(6);
  const c = new Color();
  const hsl = { h: 0, s: 0, l: 0 };
  const [s0, s1] = LOOK.dust.size;
  const [a0, a1] = LOOK.dust.alpha;
  for (let i = 0; i < particles.count; i++) {
    const g = particles.group[i]!;
    out.seed[i] = r();
    c.fromArray(colour, particles.note[i]! * 3).getHSL(hsl);
    // particles born near a core carry a flag; shapes that have cores light them up
    out.core[i] = particles.u[i * 4]! < CORE_SHARE ? 1 : 0;
    c.setHSL(hsl.h + (r() - 0.5) * 0.05, hsl.s, hsl.l * (0.85 + r() * 0.3)).toArray(out.color, i * 3);
    out.group[i] = g;
    out.month[i] = months[particles.note[i]!]!;
    out.size[i] = s0 + (s1 - s0) * r() * r() * 1.6;
    out.alpha[i] = a0 + (a1 - a0) * Math.pow(r(), 3);
  }
  return out;
}

export function threadArrays(graph: Graph, noteSeed: Float32Array, palette: Color[], noteMonth: Float32Array): ThreadArrays {
  const stride = Math.max(1, Math.ceil(graph.linkA.length / LOOK.thread.max));
  const count = Math.ceil(graph.linkA.length / stride);
  const segments = count <= 5000 ? 18 : count <= 15000 ? 8 : 4;
  const verts = count * segments * 2;
  const color = new Float32Array(verts * 3);
  const line = new Float32Array(verts * 4);
  const groups = new Float32Array(verts * 2);
  const months = new Float32Array(verts * 2);
  const strength = Math.min(1, Math.sqrt(LOOK.thread.referenceLinks / Math.max(1, count))) * LOOK.thread.alpha;
  let v = 0;
  for (let n = 0; n < count; n++) {
    const l = n * stride;
    const a = graph.linkA[l]!, b = graph.linkB[l]!;
    const ga = graph.groupOf[a]!, gb = graph.groupOf[b]!;
    const ca = palette[ga]!, cb = palette[gb]!;
    const seed = linkSeed(l);
    // links across groups are longer and many: keep them quieter
    const k = strength * (ga === gb ? 1 : 0.5);
    for (let s = 0; s < segments; s++) {
      for (let e = 0; e < 2; e++, v++) {
        const t = (s + e) / segments;
        line[v * 4] = t;
        line[v * 4 + 1] = noteSeed[a]!;
        line[v * 4 + 2] = noteSeed[b]!;
        line[v * 4 + 3] = seed;
        groups[v * 2] = ga;
        groups[v * 2 + 1] = gb;
        months[v * 2] = noteMonth[a]!;
        months[v * 2 + 1] = noteMonth[b]!;
        color[v * 3] = (ca.r * (1 - t) + cb.r * t) * k;
        color[v * 3 + 1] = (ca.g * (1 - t) + cb.g * t) * k;
        color[v * 3 + 2] = (ca.b * (1 - t) + cb.b * t) * k;
      }
    }
  }
  return { count, stride, segments, color, line, groups, months };
}

/** Dust kept from before is tied to notes and links by number: after some are gone, a number past the end takes another. */
function stillThere(kept: Particles, notes: number, links: number): Particles {
  return { ...kept, note: kept.note.map((n) => (n < notes ? n : n % notes)), link: kept.link.map((l) => (l < links ? l : links ? l % links : -1)) };
}

export function prepare(graph: Graph, kinds: readonly LayoutKind[], kept?: Particles): Prepared {
  const palette = graph.groups.map((g) => new Color(g.color));
  const particles = kept && graph.notes.length ? stillThere(kept, graph.notes.length, graph.linkA.length) : makeParticles(graph, LOOK.dust.count);
  const colour = colours(graph, palette);
  const unit = unitFor(graph.notes.map((n) => n.date));
  const notes = notePoints(graph, colour, unit);
  const hubs = Int32Array.from(graph.notes.keys()).sort((a, b) => degree(graph, b) - degree(graph, a) || a - b);
  const layouts: Prepared['layouts'] = {};
  for (const kind of kinds) layouts[kind] = buildLayout(kind, graph, particles);
  return { notes, dust: dustPoints(particles, colour, notes.month), threads: threadArrays(graph, notes.seed, palette, notes.month), particles, hubs, subjects: subjects(graph), layouts, unit };
}

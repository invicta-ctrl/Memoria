// The brain's places and states (SPEC.md, "The brain's places"): pure rules over saved data, and nothing new is saved.
// Belongs with the 3D part: no screen in the first load imports it. No DOM, no three.js.
import { dayKey, daysBetween } from '../../core/dates';
import { thoughts } from '../../core/notes';
import { memoryNodes } from '../../core/rules';
import type { DayKey, MemoryEvent, MemoryEventKind, MindEdge, MindNode, MindState, Note } from '../../core/types';
import { cortexPoint, type Place, type Shown, type Vec } from './logic';

/* The point bank. Our own drawing from simple shapes, not medical anatomy. x runs front to back, y up, z side to side. */

export const PARTS = ['lobes', 'limbic', 'cerebellum', 'brainstem', 'cord', 'roots'] as const;
export type Part = (typeof PARTS)[number];
/** How many points there are, and how many of them the thin stalk (brainstem, cord and roots) holds. */
const POINTS = 40_000;
export const STALK_SHARE = 0.06;
const STALK = Math.round((POINTS * STALK_SHARE) / 3);
const HEAD = POINTS - 3 * STALK;
const LOBES = Math.round((HEAD * 24) / 32.8);
const LIMBIC = Math.round((HEAD * 3.2) / 32.8);
const SHARE: Record<Part, number> = { lobes: LOBES, limbic: LIMBIC, cerebellum: HEAD - LOBES - LIMBIC, brainstem: STALK, cord: STALK, roots: STALK };
const TURN = Math.PI * 2;
/** The part of a number after its point. Multiples of an irrational number spread evenly, with nothing random. */
const frac = (n: number) => n - Math.floor(n);

/** A point on a ball's surface. */
function ball(u: number, v: number): Vec {
  const y = 2 * u - 1;
  const ring = Math.sqrt(1 - y * y);
  return [ring * Math.cos(v * TURN), y, ring * Math.sin(v * TURN)];
}

/** The `i`th of a part's points. `u` runs along it from 0 to 1 and `v` around it. */
const SHAPES: Record<Part, (i: number, u: number, v: number) => Vec> = {
  lobes: (_, u, v) => {
    const [x, y, z] = cortexPoint(u, v);
    return [0.85 * x, 0.68 * y + 0.4, 0.9 * z];
  },
  // A ring open at the bottom, one to each side, deep inside.
  limbic: (i, u, v) => {
    const along = -0.5 + 4.5 * u;
    const thick = 0.08 * Math.sqrt(frac(i * 0.754877666));
    const out = 1 + (thick * Math.cos(v * TURN)) / 0.3;
    return [0.45 * Math.cos(along) * out, 0.38 + 0.28 * Math.sin(along) * out, (i % 2 ? 0.18 : -0.18) + thick * Math.sin(v * TURN)];
  },
  cerebellum: (_, u, v) => {
    const [x, y, z] = ball(u, v);
    const fold = 1 + 0.05 * Math.sin(28 * y);
    return [0.85 + 0.42 * x * fold, -0.12 + 0.26 * y * fold, 0.6 * z * fold];
  },
  brainstem: (_, u, v) => {
    const wide = 0.17 - 0.08 * u;
    return [0.22 + 0.23 * u + wide * Math.cos(v * TURN), 0.2 - 0.65 * u, wide * Math.sin(v * TURN)];
  },
  cord: (_, u, v) => [0.45 + 0.07 * u + 0.06 * Math.cos(v * TURN), -0.45 - 0.65 * u, 0.06 * Math.sin(v * TURN)],
  // Eight pairs, leaving the cord and drooping.
  roots: (i, _, v) => {
    const root = i % 16;
    const from = (Math.floor(root / 2) + 0.5) / 8;
    const along = (Math.floor(i / 16) + 0.5) / (SHARE.roots / 16);
    return [0.45 + 0.07 * from + 0.012 * Math.cos(v * TURN), -0.45 - 0.65 * from - 0.08 * along * along + 0.012 * Math.sin(v * TURN), (root % 2 ? 1 : -1) * (0.06 + 0.4 * along)];
  },
};

/** One point of the bank, worked out from its number alone, so that only those in use are ever made. */
function bankPoint(index: number): { at: Vec; part: Part } {
  let i = index;
  for (const part of PARTS) {
    if (i < SHARE[part]) return { at: SHAPES[part](i, (i + 0.5) / SHARE[part], frac(i * 0.618033989)), part };
    i -= SHARE[part];
  }
  throw new RangeError('no such point');
}

/** The whole bank, the same every time it is built, with the part of each point. */
export function buildBank(): { points: Vec[]; parts: Part[] } {
  const all = Array.from({ length: POINTS }, (_, i) => bankPoint(i));
  return { points: all.map((point) => point.at), parts: all.map((point) => point.part) };
}

/* Places */

/** FNV-1a, 64 bits, over the text's UTF-16 units, as its high and low halves. */
export function hash64(text: string): [number, number] {
  let high = 0xcbf29ce4;
  let low = 0x84222325;
  for (let i = 0; i < text.length; i += 1) {
    const mixed = (low ^ text.charCodeAt(i)) >>> 0;
    // Times the prime, 2^40 + 0x1b3, in halves that stay whole numbers a double holds exactly.
    const product = mixed * 0x1b3;
    high = (Math.imul(high, 0x1b3) + Math.floor(product / 2 ** 32) + (mixed << 8)) >>> 0;
    low = product >>> 0;
  }
  return [high, low];
}

/** Spreads each half over all its bits, losing none: ids that differ a little would otherwise land near each other. */
function spread(half: number): number {
  let h = half ^ (half >>> 16);
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** How far from its bank point a record may sit, each way. */
const NEAR = 0.012;

/**
 * A record's own place, from its id alone, so that no other record can move it. The high half of the hash chooses the
 * bank's point and the low half a small step from it, so two that choose one point still do not share a place.
 */
function slotFrom([high, low]: [number, number]): Vec {
  const point = bankPoint(spread(high) % POINTS).at;
  const bits = spread(low);
  const step = (from: number) => ((((bits >>> from) & 1023) + 0.5) / 512 - 1) * NEAR;
  return [point[0] + step(0), point[1] + step(10), point[2] + step(20)];
}
export const slotOf = (id: string): Vec => slotFrom(hash64(id));

/** The half-axes of the shell around everything, where orphans rest. */
export const HALO: Vec = [1.85, 1.6, 1.35];
/** How far a place on the halo strays from straight out, and how deep into the halo it may lie, so that its edge is
 * soft and the orphans of one thin part do not line up. */
const STRAY = 0.2;
const DEPTH = 0.12;

function outerFrom([x, y, z]: Vec, [high, low]: [number, number], depth: number): Vec {
  const bits = spread(high ^ spread(low));
  const unit = (from: number) => ((bits >>> from) & 255) / 255;
  const stray = (from: number) => (unit(from) * 2 - 1) * STRAY;
  // The stray is of the direction, so that a slot near the middle strays no further than any other.
  const length = Math.hypot(x, y, z) || 1;
  const [a, b, c] = [x / length + stray(0), y / length + stray(8), z / length + stray(16)];
  const out = (1 - depth * unit(24)) / Math.hypot(a / HALO[0], b / HALO[1], c / HALO[2]);
  return [a * out, b * out, c * out];
}
/** A record's place on the halo: out from its slot, give or take. */
export const outerOf = (slot: Vec, id: string): Vec => outerFrom(slot, hash64(id), DEPTH);

/** (1 - c²) of the way out and c² of the slot: 0 rests on the halo, 1 sits in the slot. */
function between(slot: Vec, outer: Vec, confidence: number): Vec {
  const c = confidence * confidence;
  return [(1 - c) * outer[0] + c * slot[0], (1 - c) * outer[1] + c * slot[1], (1 - c) * outer[2] + c * slot[2]];
}
export const placeOf = (slot: Vec, confidence: number, id: string): Vec => between(slot, outerOf(slot, id), confidence);

/* States */

export type Standing = Exclude<Shown, 'ai'>;
export const CONFIDENCE: Record<Standing, number> = { orphan: 0, organising: 0.7, settled: 1 };
/** A record that nothing holds is an orphan from this many days after it was saved. */
export const ORPHAN_AFTER_DAYS = 7;
/** A finished task and a logged workout: done, so nothing is left to organise. */
const DONE: ReadonlySet<MindNode['kind']> = new Set(['task', 'workout']);

/**
 * Settled: finished or logged, in an area, or tied to a topic, tag, person, project or another record. Else organising while it is new and
 * an orphan after. A thought stands as its note does. The region hubs are not records.
 */
export function standings(mind: MindState, today: DayKey): Map<string, Standing> {
  const tied = new Set<string>();
  const noteOf = new Map<string, string>();
  for (const { source, target, kind } of mind.edges) {
    if (kind === 'adds') noteOf.set(source, target);
    else if (kind !== 'belongs') tied.add(source).add(target);
  }
  const records = memoryNodes(mind);
  const byId = new Map(records.map((node) => [node.id, node]));
  return new Map(records.map(({ id }) => {
    const node = byId.get(noteOf.get(id) ?? id) ?? byId.get(id)!;
    if (DONE.has(node.kind) || node.pillar !== 'none' || tied.has(node.id)) return [id, 'settled'];
    // The device's own days. A date that cannot be read is not old.
    return [id, daysBetween(dayKey(new Date(node.createdAt)), today) >= ORPHAN_AFTER_DAYS ? 'orphan' : 'organising'];
  }));
}

/** An AI's words lie in a shell this far past the halo. */
export const AI_SHELL = 1.14;

/** How each record stands and where it is drawn, by its id in the Mind. `ai` names those that are an AI's words. */
export function brainPlaces(mind: MindState, today: DayKey, ai: ReadonlySet<string> = new Set()): Map<string, Place> {
  return new Map([...standings(mind, today)].map(([id, standing]): [string, Place] => {
    const hash = hash64(id);
    const slot = slotFrom(hash);
    if (ai.has(id)) {
      // Half the halo's depth, so that the shell stays wholly outside it.
      const [x, y, z] = outerFrom(slot, hash, DEPTH / 2);
      return [id, { standing: 'ai', at: [x * AI_SHELL, y * AI_SHELL, z * AI_SHELL] }];
    }
    // A settled record is in its slot, and needs no way out worked out.
    const confidence = CONFIDENCE[standing];
    return [id, { standing, at: confidence === 1 ? slot : between(slot, outerFrom(slot, hash, DEPTH), confidence) }];
  }));
}

export const SHOWN: Shown[] = ['settled', 'organising', 'orphan', 'ai'];
/** As the person reads them, so that color and shape are never the only signs. */
export const SHOWN_LABELS: Record<Shown, string> = { settled: 'Settled', organising: 'Organising', orphan: 'Orphan', ai: 'AI’s words' };

/**
 * What the brain draws of some records: an AI's words only while their layer is on, and the lines between those drawn.
 * The counts are of all the records, the hidden ones included.
 */
export function brainDrawing(records: MindNode[], edges: MindEdge[], places: Map<string, Place>, ai: boolean) {
  const counts: Record<Shown, number> = { settled: 0, organising: 0, orphan: 0, ai: 0 };
  for (const { id } of records) counts[places.get(id)!.standing] += 1;
  const nodes = ai ? records : records.filter(({ id }) => places.get(id)!.standing !== 'ai');
  const drawn = new Set(nodes.map((node) => node.id));
  return { nodes, edges: edges.filter((edge) => drawn.has(edge.source) && drawn.has(edge.target)), counts };
}

/** The counts in one line, for whoever cannot see the drawing. */
export function stateWords(counts: Record<Shown, number>, ai: boolean): string {
  const words = [`${counts.settled} settled`, `${counts.organising} organising`, `${counts.orphan} ${counts.orphan === 1 ? 'orphan' : 'orphans'}`];
  if (counts.ai) words.push(`${counts.ai} AI’s words${ai ? '' : ' hidden'}`);
  return words.join(', ');
}

/** `count` points spread over the bank, for the faint outline behind the records. */
export function dustPoints(count: number): Vec[] {
  return Array.from({ length: count }, (_, i) => bankPoint(Math.floor((i * POINTS) / count)).at);
}

/* Live signals */

/** The events that are about one record the Mind draws, by the kind its id starts with. */
const RECORD: Partial<Record<MemoryEventKind, string>> = { 'note.captured': 'note', 'note.thought_added': 'thought', 'workout.completed': 'workout', 'task.completed': 'task' };
/** So many records at most pass in one signal. */
const SIGNAL_MOST = 8;

/** The records that the events not yet seen are about, the newest last. */
export function freshRecords(seen: ReadonlySet<string>, events: MemoryEvent[]): string[] {
  return events.flatMap(({ id, kind, refId }) => (!seen.has(id) && RECORD[kind] ? [`${RECORD[kind]}:${refId}`] : [])).slice(-SIGNAL_MOST);
}

/* The AI layer */

/**
 * The Mind's ids of what is an AI's words: a note whose every written text is an AI's and nothing in it the person's,
 * and a thought an AI added. A note with any of the person's or someone else's words stays where it is.
 */
export function aiRecords(notes: Note[]): Set<string> {
  const ids = new Set<string>();
  for (const note of notes) {
    const written = note.blocks.filter((block) => block.text);
    if (written.length && written.every((block) => block.by === 'ai') && !note.blocks.some((block) => block.by === 'me')) ids.add(`note:${note.id}`);
    for (const thought of thoughts(note)) if (thought.by === 'ai') ids.add(`thought:${thought.id}`);
  }
  return ids;
}

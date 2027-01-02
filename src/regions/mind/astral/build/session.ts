// The worker's side of building the map: it gathers the pages, and makes a snapshot when asked. Plain code with no
// worker in it, so that the tests run it directly.
import { toGraph, visibleData, type Graph } from '../data/graph';
import type { Group, Link, MapPage, NoteRecord, Person } from '../data/types';
import { buildLayout, type Layout, type LayoutKind } from '../layout/layouts';
import { keepLayout, keepPlaces, sameGroups, sameNotes, type Before } from './keep';
import { prepare, threadArrays, type Prepared } from './prepare';
import { Color } from 'three';

export type ToWorker =
  | { type: 'start'; job: number }
  | { type: 'page'; job: number; page: MapPage }
  | { type: 'build'; job: number; kind: LayoutKind; others: boolean; final: boolean; keep: boolean }
  | { type: 'layouts'; job: number; kinds: LayoutKind[] };

/**
 * A graph as it travels: the notes stay on the page, which is told which of them are in it, and in what order.
 * The dots for people are made here, so they are sent.
 */
export type SentGraph = Omit<Graph, 'notes' | 'index'> & { order: Int32Array; dots: NoteRecord[] };

export type FromWorker =
  | { type: 'built'; job: number; final: boolean; hidden: number; graph: SentGraph; prepared: Prepared }
  | { type: 'unchanged'; job: number }
  | { type: 'layouts'; job: number; layouts: Partial<Record<LayoutKind, Layout>> }
  | { type: 'failed'; job: number; message: string };

/** A short fingerprint of everything that shows. */
function fingerprint(graph: Graph): number {
  let h = 2166136261;
  const eat = (s: string) => {
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    h = Math.imul(h ^ 31, 16777619);
  };
  for (const n of graph.notes) eat(`${n.id}|${n.title}|${n.group_id}|${n.sub}|${n.app}|${n.author}|${n.date}|${n.private ? 1 : 0}`);
  for (let l = 0; l < graph.linkA.length; l++) h = Math.imul(h ^ (graph.linkA[l]! * 31 + graph.linkB[l]!), 16777619);
  return h >>> 0;
}

export class Session {
  private job = 0;
  private groups = new Map<string, Group>();
  private notes: NoteRecord[] = [];
  private at = new Map<string, number>();
  private links: Link[] = [];
  private people = new Map<string, Person>();
  private hidden = 0;
  /** The last whole map shown, to keep its places when it is read again. */
  private shown: (Before & { print: number }) | null = null;
  private latest: Before | null = null;

  private add(page: MapPage) {
    for (const g of page.groups ?? []) this.groups.set(g.id, g);
    for (const n of page.notes ?? []) {
      const i = this.at.get(n.id);
      if (i === undefined) this.at.set(n.id, this.notes.push(n) - 1);
      else this.notes[i] = n;
    }
    for (const l of page.links ?? []) this.links.push(l);
    for (const p of page.people ?? []) this.people.set(p.id, p);
    this.hidden += page.hidden ?? 0;
  }

  private build({ job, kind, others, final, keep }: Extract<ToWorker, { type: 'build' }>): FromWorker {
    // notes and links arrive side by side, so groups are listed in one steady order: theirs as given, else by name
    const data = visibleData({ groups: this.groupsInOrder(), notes: this.notes, links: this.links, people: [...this.people.values()] }, others);
    const graph = toGraph(data);
    // only a whole map is ever compared
    const print = final ? fingerprint(graph) : 0;
    const before = keep ? this.shown : null;
    if (before && final && before.print === print) {
      this.latest = before;
      return { type: 'unchanged', job };
    }
    const kinds = before ? (Object.keys(before.prepared.layouts) as LayoutKind[]) : [kind];
    if (!kinds.includes(kind)) kinds.push(kind);
    const kept = before && sameGroups(before.graph, graph) ? before.prepared.particles : undefined;
    let prepared = prepare(graph, kinds, kept);
    if (before) {
      prepared = keepPlaces(prepared, graph, before);
      // the threads follow the notes' own seeds, which were just put back
      prepared.threads = threadArrays(graph, prepared.notes.seed, graph.groups.map((g) => new Color(g.color)), prepared.notes.month);
    }
    this.latest = { graph, prepared };
    if (final) this.shown = { graph, prepared, print };
    const byOthers = this.notes.reduce((n, note) => n + (note.author === 'other' ? 1 : 0), 0);
    const own = graph.notes.length - graph.people;
    const order = Int32Array.from({ length: own }, (_, i) => this.at.get(graph.notes[i]!.id)!);
    const { notes: _notes, index: _index, ...plain } = graph;
    return { type: 'built', job, final, hidden: others ? byOthers : this.hidden || byOthers, graph: { ...plain, order, dots: graph.notes.slice(own) }, prepared };
  }

  private groupsInOrder(): Group[] {
    const declared = [...this.groups.values()];
    const known = new Set(declared.map((g) => g.id));
    const rest = new Set<string>();
    for (const n of this.notes) if (n.group_id && !known.has(n.group_id)) rest.add(n.group_id);
    return [...declared, ...[...rest].sort().map((id) => ({ id }))];
  }

  private layouts(job: number, kinds: LayoutKind[]): FromWorker {
    const out: Partial<Record<LayoutKind, Layout>> = {};
    const now = this.latest;
    if (now) {
      for (const kind of kinds) {
        let layout = now.prepared.layouts[kind];
        if (!layout) {
          layout = buildLayout(kind, now.graph, now.prepared.particles);
          const before = this.shown;
          const old = before && before !== now ? before.prepared.layouts[kind] : undefined;
          if (old) keepLayout(layout, old, sameNotes(before!.graph, now.graph), before!.graph, now.graph);
          now.prepared.layouts[kind] = layout;
        }
        out[kind] = layout;
      }
    }
    return { type: 'layouts', job, layouts: out };
  }

  handle(message: ToWorker): FromWorker | null {
    if (message.type === 'start') {
      this.job = message.job;
      this.groups = new Map();
      this.notes = [];
      this.at = new Map();
      this.links = [];
      this.people = new Map();
      this.hidden = 0;
      return null;
    }
    // an answer to a load that has been replaced is not worth working out
    if (message.job !== this.job) return null;
    try {
      if (message.type === 'page') {
        this.add(message.page);
        return null;
      }
      if (message.type === 'build') return this.build(message);
      return this.layouts(message.job, message.kinds);
    } catch (error) {
      return { type: 'failed', job: message.job, message: error instanceof Error ? error.message : String(error) };
    }
  }
}

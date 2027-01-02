import { monthOf } from './months';
import { plainTitle } from './records';
import type { Group, Link, MapData, NoteRecord } from './types';

export const UNSORTED = 'unsorted';
/** The group people are in: a place of their own on every map. */
export const PEOPLE = 'astral:people';
const OWN: Record<string, string> = { [UNSORTED]: 'Unsorted', [PEOPLE]: 'People' };

/**
 * Map data in index form. Every note ends up in exactly one group, "Unsorted" if it names none. Links are kept
 * as flat arrays, so that a large graph moves between the worker and the page without being copied piece by piece.
 */
export interface Graph {
  groups: Required<Group>[];
  notes: NoteRecord[]; // and after them the people
  index: Map<string, number>; // note id to position in notes
  groupOf: Int32Array;
  linkA: Int32Array;
  linkB: Int32Array;
  neighborStart: Int32Array; // where each note's neighbours begin in neighborList; one longer than notes
  neighborList: Int32Array;
  counts: number[];
  people: number; // how many of `notes`, at its end, are people
  mentions: number; // how many of the links tie a person to a note
}

export const neighbors = (g: Graph, i: number): Int32Array => g.neighborList.subarray(g.neighborStart[i]!, g.neighborStart[i + 1]!);
export const degree = (g: Graph, i: number): number => g.neighborStart[i + 1]! - g.neighborStart[i]!;

const COLOR = /^#[0-9a-f]{6}$/i;

/** What the map may show: tool activity stays out until asked for, and with it its links, counts and search hits. */
export const visibleData = (data: MapData, showOthers: boolean): MapData => (showOthers ? data : { ...data, notes: data.notes.filter((n) => n.author !== 'other') });

export const EMPTY_GRAPH = (): Graph => toGraph({ groups: [], notes: [], links: [] });

/** The people that notes on the map mention, as dots to stand among the notes, and what ties them to those notes. */
function peopleOf(data: MapData): { dots: NoteRecord[]; ties: Link[] } {
  const dots: NoteRecord[] = [];
  const ties: Link[] = [];
  if (!data.people?.length) return { dots, ties };
  const dates = new Map(data.notes.map((n) => [n.id, monthOf(n.date) < 0 ? 0 : n.date]));
  for (const person of data.people) {
    const id = `person:${person.id}`;
    let last = 0;
    let any = false;
    for (const note of person.notes) {
      const date = dates.get(note);
      if (date === undefined) continue;
      any = true;
      last = Math.max(last, date);
      ties.push({ source: id, target: note });
    }
    // someone mentioned only in notes that are hidden or gone stays out as well
    if (any) dots.push({ id, title: plainTitle(person.name), group_id: PEOPLE, author: 'me', date: last, person: true });
  }
  return { dots, ties };
}

export function toGraph(data: MapData): Graph {
  const { dots, ties } = peopleOf(data);
  const notes = dots.length ? [...data.notes, ...dots] : data.notes;
  const firstPerson = data.notes.length;
  const groups: Required<Group>[] = [];
  const groupIndex = new Map<string, number>();
  const addGroup = (g: Group) => {
    // the source gives every group its colour; one it forgot takes the first one's
    const color = g.color && COLOR.test(g.color) ? g.color : groups[0]?.color ?? '';
    groupIndex.set(g.id, groups.push({ id: g.id, name: plainTitle(g.name || OWN[g.id] || g.id), color }) - 1);
  };
  for (const g of data.groups) if (!groupIndex.has(g.id)) addGroup(g);
  const index = new Map<string, number>();
  notes.forEach((n, i) => index.set(n.id, i));
  const groupOf = Int32Array.from(notes, (n) => {
    const id = n.group_id || UNSORTED;
    // a group nobody declared still gets its own place
    if (!groupIndex.has(id)) addGroup({ id });
    return groupIndex.get(id)!;
  });
  // links to missing or hidden notes, self links and repeats are dropped
  const n = notes.length;
  const seen = new Set<number>();
  const a: number[] = [];
  const b: number[] = [];
  const start = new Int32Array(n + 1);
  let mentions = 0;
  for (const link of ties.length ? [...data.links, ...ties] : data.links) {
    const s = index.get(link.source);
    const t = index.get(link.target);
    if (s === undefined || t === undefined || s === t) continue;
    const key = s < t ? s * n + t : t * n + s;
    if (seen.has(key)) continue;
    seen.add(key);
    if (s >= firstPerson || t >= firstPerson) mentions++;
    a.push(s);
    b.push(t);
    start[s + 1]!++;
    start[t + 1]!++;
  }
  for (let i = 0; i < n; i++) start[i + 1]! += start[i]!;
  const list = new Int32Array(a.length * 2);
  const fill = start.slice(0, n);
  for (let l = 0; l < a.length; l++) {
    list[fill[a[l]!]!++] = b[l]!;
    list[fill[b[l]!]!++] = a[l]!;
  }
  const counts = groups.map(() => 0);
  for (const g of groupOf) counts[g]!++;
  return { groups, notes, index, groupOf, linkA: Int32Array.from(a), linkB: Int32Array.from(b), neighborStart: start, neighborList: list, counts, people: dots.length, mentions };
}

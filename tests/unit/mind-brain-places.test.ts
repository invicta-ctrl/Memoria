// Where each record sits in the brain and how it stands, worked out from saved data alone. Made-up records only.
import { describe, expect, it, vi } from 'vitest';
import { AI_SHELL, aiRecords, brainDrawing, brainPlaces, buildBank, CONFIDENCE, dustPoints, freshRecords, HALO, hash64, ORPHAN_AFTER_DAYS, outerOf, placeOf, slotOf, STALK_SHARE, standings, stateWords } from '../../src/regions/mind/brain';
import type { Vec } from '../../src/regions/mind/logic';
import { addDays, dayKey } from '../../src/core/dates';
import type { AppData, MemoryEvent, MindEdge, MindNode, MindState, Note } from '../../src/core/types';
import { rebuildMind } from '../../src/core/mind-map';
import { apply, seed } from './helpers';

const TODAY = '2026-03-11';
/** Noon, local, `age` days before today. */
const made = (age: number, hour = 12) => new Date(2026, 2, 11 - age, hour).toISOString();
const node = (id: string, more: Partial<MindNode> = {}): MindNode => ({ id, kind: 'note', label: id, region: 'notes', pillar: 'none', createdAt: made(0), ...more });
const edge = (source: string, target: string, kind: MindEdge['kind']): MindEdge => ({ id: `${source}>${target}`, source, target, kind });
const mind = (nodes: MindNode[], edges: MindEdge[] = []): MindState => ({ nodes, edges });
const many = (count: number) => Array.from({ length: count }, (_, i) => node(`note:made-up-${i}`, { createdAt: made(i % 30), pillar: i % 3 ? 'none' : 'mind' }));
const onHalo = ([x, y, z]: Vec) => (x / HALO[0]) ** 2 + (y / HALO[1]) ** 2 + (z / HALO[2]) ** 2;

describe('the point bank', () => {
  it('is the same every time, holds every part, and lies inside the halo', () => {
    const bank = buildBank();
    expect(buildBank()).toEqual(bank);
    expect(bank.points).toHaveLength(40_000);
    expect(Object.fromEntries(['lobes', 'limbic', 'cerebellum', 'brainstem', 'cord', 'roots'].map((part) => [part, bank.parts.filter((p) => p === part).length]))).toEqual({ lobes: 27_512, limbic: 3668, cerebellum: 6420, brainstem: 800, cord: 800, roots: 800 });
    // The thin stalk holds little, so that its dots do not stack.
    expect(2400 / bank.points.length).toBe(STALK_SHARE);
    expect(Math.max(...bank.points.map(onHalo))).toBeLessThan(0.98);
    expect(bank.points.every((p) => p.every(Number.isFinite))).toBe(true);
  });
});

describe('places', () => {
  it('come from a 64-bit hash of the id: FNV-1a', () => {
    const hex = (text: string) => hash64(text).map((half) => half.toString(16).padStart(8, '0')).join('');
    expect([hex(''), hex('a'), hex('foobar')]).toEqual(['cbf29ce484222325', 'af63dc4c8601ec8c', '85944171f73967e8']);
  });

  it('are the same for the same id, whatever the order and whatever else is added or removed', () => {
    // Enough that hundreds of them choose a bank point another has chosen.
    const nodes = many(5000);
    const before = brainPlaces(mind(nodes), TODAY);
    expect(brainPlaces(mind([...nodes].reverse()), TODAY)).toEqual(before);
    const more = brainPlaces(mind([node('note:another'), ...nodes]), TODAY);
    const fewer = brainPlaces(mind(nodes.slice(100)), TODAY);
    expect(nodes.filter(({ id }) => `${more.get(id)!.at}` !== `${before.get(id)!.at}`)).toEqual([]);
    expect(nodes.slice(100).filter(({ id }) => `${fewer.get(id)!.at}` !== `${before.get(id)!.at}`)).toEqual([]);
  });

  it('take their bank point from the high half, mixed, and step at most 0.012 from it by the low one', () => {
    /** MurmurHash3’s finishing step. */
    const mixed = (half: number) => {
      let h = half ^ (half >>> 16);
      h = Math.imul(h, 0x85ebca6b);
      h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
      return (h ^ (h >>> 16)) >>> 0;
    };
    const { points } = buildBank();
    let widest = 0;
    for (let i = 0; i < 3000; i += 1) {
      const id = `note:made-up-${i}`;
      const [high, low] = hash64(id);
      const point = points[mixed(high) % points.length]!;
      const step = slotOf(id).map((v, axis) => v - point[axis]!);
      // Ten bits of the low half to each axis.
      expect(step).toEqual([0, 10, 20].map((from) => expect.closeTo(((((mixed(low) >>> from) & 1023) + 0.5) / 512 - 1) * 0.012, 12)));
      widest = Math.max(widest, ...step.map(Math.abs));
    }
    expect(widest).toBeLessThanOrEqual(0.012);
    expect(widest).toBeGreaterThan(0.0119);
  });

  it('are never shared by two records, at 30,000 and as the graphics chip rounds them', () => {
    const slots = Array.from({ length: 30_000 }, (_, i) => slotOf(`note:made-up-${i}`).map(Math.fround).join());
    expect(new Set(slots).size).toBe(30_000);
  });

  it('run from the halo, inwards, to the slot as confidence rises', () => {
    const deep: number[] = [];
    const straight: number[] = [];
    for (let i = 0; i < 2000; i += 1) {
      const id = `note:made-up-${i}`;
      const slot = slotOf(id);
      const outer = outerOf(slot, id);
      expect(outerOf(slot, id)).toEqual(outer);
      deep.push(Math.sqrt(onHalo(outer)));
      const far = (p: Vec) => Math.hypot(...p);
      straight.push((outer[0] * slot[0] + outer[1] * slot[1] + outer[2] * slot[2]) / far(outer) / far(slot));
      expect(placeOf(slot, 0, id)).toEqual(outer);
      expect(placeOf(slot, 1, id)).toEqual(slot);
      const way = [0, 0.25, CONFIDENCE.organising, 1].map((c) => far(placeOf(slot, c, id)));
      expect([...way].sort((a, b) => b - a), id).toEqual(way);
      // (1 - c²) outer + c² slot.
      expect(placeOf(slot, 0.5, id)[0]).toBeCloseTo(0.75 * outer[0] + 0.25 * slot[0], 12);
    }
    // A shell with some depth and some stray, so that the halo has no hard edge and no stripe of one part's orphans.
    expect([Math.min(...deep), Math.max(...deep)].map((v) => Number(v.toFixed(2)))).toEqual([0.88, 1]);
    expect(straight.filter((cos) => cos < 0.999).length).toBeGreaterThan(1000);
    expect(Math.min(...straight)).toBeGreaterThan(0.85);
  });
});

describe('how a record stands', () => {
  const of = (state: MindState, id = 'note:one') => standings(state, TODAY).get(id);

  it('is judged by the device’s own days, wherever it is', () => {
    // East and west of UTC: just after midnight and just before it fall on another day there.
    for (const zone of ['Asia/Manila', 'America/Los_Angeles']) {
      vi.stubEnv('TZ', zone);
      for (const hour of [0, 23]) {
        expect(of(mind([node('note:one', { createdAt: made(6, hour) })])), `${zone} ${hour}`).toBe('organising');
        expect(of(mind([node('note:one', { createdAt: made(7, hour) })])), `${zone} ${hour}`).toBe('orphan');
      }
    }
    vi.unstubAllEnvs();
  });

  it('does not depend on the order of the lines', () => {
    const nodes = [node('note:one', { createdAt: made(9) }), node('topic:t', { kind: 'topic' }), node('thought:u', { kind: 'thought' })];
    const edges = [edge('note:one', 'topic:t', 'links'), edge('note:one', 'hub:notes', 'belongs'), edge('thought:u', 'note:one', 'adds'), edge('topic:t', 'hub:notes', 'belongs')];
    for (const lines of [edges, [...edges].reverse()]) {
      expect([...standings(mind(nodes, lines), TODAY).values()]).toEqual(['settled', 'settled', 'settled']);
    }
  });

  it('is settled once its note is in a topic, however it got there', () => {
    const now = new Date(2026, 2, 11, 12);
    const standing = (data: AppData, noteId: string) => standings(data.mind, TODAY).get(`note:${noteId}`);
    const capture = (data: AppData, text: string) => {
      const next = apply(data, { type: 'note.capture', text, source: 'text' }, now);
      return { data: next, id: next.notes[0]!.id };
    };
    const written = capture(seed(), 'made up, about [[Made Up Subject]]');
    expect(standing(written.data, written.id)).toBe('settled');

    const one = capture(seed(), 'xylophone quartz made up');
    const two = capture(one.data, 'xylophone quartz again');
    expect(standing(two.data, one.id)).toBe('organising');
    const gathered = apply(two.data, { type: 'topic.gather', name: 'Gathered', noteIds: [one.id, two.id], why: 'made up' }, now);
    expect([standing(gathered, one.id), standing(gathered, two.id)]).toEqual(['settled', 'settled']);
    const topic = gathered.topics.find((t) => t.name === 'Gathered')!;
    const third = capture(gathered, 'plum lantern made up');
    expect(standing(third.data, third.id)).toBe('organising');
    const accepted = apply(third.data, { type: 'link.accept', noteId: third.id, to: `topic:${topic.id}`, why: 'made up' }, now);
    expect(standing(accepted, third.id)).toBe('settled');
  });

  it('is organising while it is new and nothing holds it, and an orphan from the seventh day', () => {
    expect(ORPHAN_AFTER_DAYS).toBe(7);
    expect([0, 6, 7, 400].map((age) => of(mind([node('note:one', { createdAt: made(age) })])))).toEqual(['organising', 'organising', 'orphan', 'orphan']);
    // By the device's own days: late at night counts for the day it was, and a clock ahead is not old.
    expect(of(mind([node('note:one', { createdAt: made(6, 23) })]))).toBe('organising');
    expect(of(mind([node('note:one', { createdAt: made(7, 0) })]))).toBe('orphan');
    expect(of(mind([node('note:one', { createdAt: made(-3) })]))).toBe('organising');
    expect(of(mind([node('note:one', { createdAt: 'not a date' })]))).toBe('organising');
    expect(dayKey(new Date(made(7)))).toBe(addDays(TODAY, -7));
  });

  it('is settled in an area, or tied to a topic, tag, person, project or note', () => {
    const old = node('note:one', { createdAt: made(100) });
    expect(of(mind([{ ...old, pillar: 'astral' }]))).toBe('settled');
    for (const [to, kind] of [['topic:t', 'links'], ['tag:x', 'tagged'], ['person:p', 'mentions'], ['project:q', 'links'], ['note:two', 'links']] as const) {
      expect(of(mind([old, node(to)], [edge('note:one', to, kind)])), to).toBe('settled');
    }
    // Tied from the other end too.
    expect(of(mind([old, node('note:two')], [edge('note:two', 'note:one', 'links')]))).toBe('settled');
  });

  it('is settled when it is finished or logged: nothing is left to organise', () => {
    for (const kind of ['task', 'workout'] as const) {
      expect(of(mind([node('note:one', { kind, createdAt: made(100) })])), kind).toBe('settled');
    }
    // Through the commands: a task of a project with no area, finished long ago.
    const now = new Date(2025, 10, 1, 12);
    const project = apply(seed(), { type: 'project.add', name: 'Made up' }, now);
    const projectId = project.focus.projects.at(-1)!.id;
    const added = apply(project, { type: 'task.add', projectId, title: 'Made-up chore' }, now);
    const taskId = added.focus.tasks.find((t) => t.title === 'Made-up chore')!.id;
    const done = apply(added, { type: 'task.complete', taskId }, now);
    const finished = done.mind.nodes.find((n) => n.id === `task:${taskId}`)!;
    expect(finished.pillar).toBe('none');
    expect(standings(done.mind, TODAY).get(finished.id)).toBe('settled');
  });

  it('is not settled by a link to a note that is gone', () => {
    const now = new Date(2026, 2, 11, 12);
    const capture = (data: AppData, text: string) => apply(data, { type: 'note.capture', text, source: 'text' }, now);
    const one = capture(seed(), 'xylophone quartz made up');
    const two = capture(one, 'plum lantern made up');
    const [b, a] = two.notes.map((n) => n.id);
    const linked = apply(two, { type: 'link.accept', noteId: a!, to: `note:${b}`, why: 'made up' }, now);
    expect(standings(linked.mind, TODAY).get(`note:${a}`)).toBe('settled');
    // Taken out as a sync does it: the note goes, the decision stays, and the map is built again.
    const gone = { ...linked, notes: linked.notes.filter((n) => n.id !== b) };
    expect(standings(rebuildMind(gone), TODAY).get(`note:${a}`)).toBe('organising');
  });

  it('is not settled by the region it is filed under, nor by a thought of its own, which stands as it does', () => {
    const state = mind([node('note:one', { createdAt: made(100) }), node('thought:t', { kind: 'thought' })], [edge('note:one', 'hub:notes', 'belongs'), edge('thought:t', 'note:one', 'adds')]);
    expect(of(state)).toBe('orphan');
    expect(of(state, 'thought:t')).toBe('orphan');
  });

  it('gives a confidence from 0 to 1 that rises with it, and leaves the region hubs out', () => {
    expect([CONFIDENCE.orphan, CONFIDENCE.organising, CONFIDENCE.settled]).toEqual([0, 0.7, 1]);
    const state = mind([node('hub:notes', { kind: 'hub' }), node('note:one'), node('note:two', { pillar: 'body' }), node('note:three', { createdAt: made(9) })]);
    const places = brainPlaces(state, TODAY);
    expect([...places.keys()]).toEqual(['note:one', 'note:two', 'note:three']);
    for (const [id, { standing, at }] of places) expect(at).toEqual(placeOf(slotOf(id), CONFIDENCE[standing as Exclude<typeof standing, 'ai'>], id));
    expect([...places.values()].map((p) => p.standing)).toEqual(['organising', 'settled', 'orphan']);
  });

  it('works for an empty brain and for one record', () => {
    expect(brainPlaces(mind([]), TODAY).size).toBe(0);
    expect(brainPlaces(mind([node('note:one')]), TODAY).size).toBe(1);
  });

  it('places 30,000 records quickly', () => {
    const nodes = many(30_000);
    const state = mind(nodes, nodes.slice(1).map((n, i) => edge(n.id, nodes[i]!.id, i % 2 ? 'links' : 'adds')));
    buildBank();
    const started = performance.now();
    expect(brainPlaces(state, TODAY).size).toBe(30_000);
    const took = performance.now() - started;
    console.info(`30,000 records placed in ${took.toFixed(0)} ms`);
    // Far above what it takes, so that only a change of its shape fails: a search within a search would take minutes.
    expect(took).toBeLessThan(5000);
  });
});

describe('what is drawn', () => {
  const state = mind(
    [node('hub:notes', { kind: 'hub' }), node('note:mine', { pillar: 'mind' }), node('note:ai'), node('note:new'), node('note:old', { createdAt: made(30) })],
    [edge('note:mine', 'hub:notes', 'belongs'), edge('note:mine', 'note:ai', 'links'), edge('note:mine', 'note:new', 'links')],
  );
  const places = brainPlaces(state, TODAY, new Set(['note:ai']));
  const records = state.nodes.filter((n) => n.kind !== 'hub');

  it('puts an AI’s words in a shell outside the halo, whatever holds them', () => {
    expect(places.get('note:ai')!.standing).toBe('ai');
    // Outside every orphan's place.
    expect(onHalo(places.get('note:ai')!.at)).toBeGreaterThan(1);
    expect(onHalo(places.get('note:ai')!.at)).toBeLessThanOrEqual(AI_SHELL ** 2);
  });

  it('leaves them and their lines out while the layer is off, and says how many', () => {
    const off = brainDrawing(records, state.edges, places, false);
    expect(off.nodes.map((n) => n.id)).toEqual(['note:mine', 'note:new', 'note:old']);
    // The line to a region hub is not a line between records.
    expect(off.edges.map((e) => e.id)).toEqual(['note:mine>note:new']);
    expect(off.counts).toEqual({ settled: 2, organising: 0, orphan: 1, ai: 1 });
    const on = brainDrawing(records, state.edges, places, true);
    expect(on.nodes).toHaveLength(4);
    expect(on.edges).toHaveLength(2);
    expect(on.counts).toEqual(off.counts);
  });

  it('says it in words', () => {
    expect(stateWords({ settled: 2, organising: 1, orphan: 1, ai: 3 }, false)).toBe('2 settled, 1 organising, 1 orphan, 3 AI’s words hidden');
    expect(stateWords({ settled: 0, organising: 0, orphan: 2, ai: 0 }, false)).toBe('0 settled, 0 organising, 2 orphans');
    expect(stateWords({ settled: 1, organising: 0, orphan: 0, ai: 1 }, true)).toBe('1 settled, 0 organising, 0 orphans, 1 AI’s words');
  });

  it('draws its faint outline from the bank, the same every time', () => {
    expect(dustPoints(800)).toHaveLength(800);
    expect(dustPoints(800)).toEqual(dustPoints(800));
    const bank = new Set(buildBank().points.map(String));
    expect(dustPoints(800).every((p) => bank.has(String(p)))).toBe(true);
  });
});

describe('a live signal', () => {
  it('passes the records that new events are about, and none for what has no record', () => {
    const event = (id: string, kind: MemoryEvent['kind'], refId = `${id}-ref`): MemoryEvent => ({ id, at: made(0), day: TODAY, kind, region: 'notes', refId, title: 'made up', pillar: 'none' });
    const old = event('a', 'note.captured');
    const after = [old, event('b', 'note.captured'), event('c', 'note.thought_added'), event('d', 'workout.completed'), event('e', 'task.completed'), event('f', 'meal.logged'), event('g', 'sleep.logged')];
    expect(freshRecords(new Set([old.id]), after)).toEqual(['note:b-ref', 'thought:c-ref', 'workout:d-ref', 'task:e-ref']);
    expect(freshRecords(new Set(after.map((e) => e.id)), after)).toEqual([]);
    // A first sync brings hundreds at once: only the newest few pass, or the wall of lines would be back.
    const many = Array.from({ length: 40 }, (_, i) => event(`n${i}`, 'note.captured'));
    expect(freshRecords(new Set(), many)).toEqual(many.slice(-8).map((e) => `note:${e.refId}`));
  });
});

describe('the AI layer', () => {
  const block = (id: string, by: 'me' | 'ai' | 'other', kind: 'original' | 'thought' | 'derived' = 'original', text = 'made up') => ({ id, kind, by, text, at: made(0) });
  const note = (id: string, ...blocks: ReturnType<typeof block>[]): Note => ({ id, createdAt: made(0), date: TODAY, source: 'text', blocks, tags: [], links: [], handles: [] });

  it('holds only records whose words are all an AI’s', () => {
    const notes = [
      note('ai', block('a', 'ai')),
      note('ai-twice', block('a', 'ai'), block('b', 'ai', 'derived')),
      note('mine', block('a', 'me')),
      note('other', block('a', 'other')),
      note('talk', block('a', 'me'), block('b', 'ai')),
      note('quoted', block('a', 'ai'), block('b', 'other')),
      // What the person added to an AI's words keeps the note with their own.
      note('answered', block('a', 'ai'), block('t', 'me', 'thought')),
      // A recording still waiting for its words is the person's.
      note('voice', block('a', 'me', 'original', ''), block('b', 'ai', 'derived')),
      note('bare', block('a', 'ai', 'original', '')),
      note('told', block('a', 'me'), block('u', 'ai', 'thought')),
    ];
    expect([...aiRecords(notes)].sort()).toEqual(['note:ai', 'note:ai-twice', 'thought:u']);
  });
});

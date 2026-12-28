import { describe, expect, it } from 'vitest';
import { readBackup } from '../../src/core/backup';
import type { Command } from '../../src/core/commands';
import { DeviceAdapter, isAppData, SCHEMA_VERSION } from '../../src/core/data-adapter';
import { noteFiles } from '../../src/core/export';
import { CURRENT_VERSION, migrate } from '../../src/core/migrate';
import { rebuildMind, withMap } from '../../src/core/mind-map';
import { findNames, nameIndex, textWords } from '../../src/core/names';
import { searchMemories } from '../../src/core/recall';
import { mentionsOf, suggestionsFor } from '../../src/core/suggest';
import { linkId, notesIn, subject, topicNames } from '../../src/core/topics';
import type { AppData, MindState } from '../../src/core/types';
import { visible } from '../../src/core/visible';
import { apply, MemoryStorage, MemoryStore, NOW, run, seed } from './helpers';

/** Saves a note and gives back the data and its id. */
function capture(data: AppData, text: string, now = NOW): [AppData, string] {
  const result = run(data, { type: 'note.capture', text, source: 'text' }, now);
  if (!result.ok) throw new Error(result.error.message);
  return [result.data, result.id!];
}
const empty = (): AppData => ({ ...withMap({ ...seed(), notes: [], topics: [], noteLinks: [] }) });
const written = (...texts: string[]): [AppData, string[]] => texts.reduce<[AppData, string[]]>(([data, ids], text) => {
  const [next, id] = capture(data, text);
  return [next, [...ids, id]];
}, [empty(), []]);
const node = (data: AppData, id: string) => data.mind.nodes.find((n) => n.id === id);
const edge = (data: AppData, source: string, target: string) => data.mind.edges.some((e) => e.source === source && e.target === target);
const byId = (mind: MindState) => ({ nodes: [...mind.nodes].sort((a, b) => a.id.localeCompare(b.id)), edges: [...mind.edges].sort((a, b) => a.id.localeCompare(b.id)) });

describe('a [[link]]', () => {
  it('makes one topic, found again whatever the case, accents and spaces', () => {
    const [data, [first, second]] = written('On [[Curing time]]', 'More on [[  cúring   TIME ]]');
    expect(data.topics).toHaveLength(1);
    expect(data.topics[0]).toMatchObject({ id: 'topic-curing-time', name: 'Curing time', also: [] });
    expect(notesIn(data, 'topic:topic-curing-time').map((n) => n.id).sort()).toEqual([first, second].sort());
    expect(node(data, 'topic:topic-curing-time')).toMatchObject({ kind: 'topic', label: 'Curing time', refId: 'topic-curing-time' });
    expect(edge(data, `note:${first}`, 'topic:topic-curing-time')).toBe(true);
  });

  it('goes to the person or the project it names, not to a second thing', () => {
    const [data, [id]] = written('Ask [[ana example]] about [[STEELDES]]');
    expect(data.topics).toEqual([]);
    expect(edge(data, `note:${id}`, 'person:ana')).toBe(true);
    expect(edge(data, `note:${id}`, 'project:steeldes')).toBe(true);
    expect(node(data, 'project:steeldes')).toMatchObject({ kind: 'project', pillar: 'academic' });
  });

  it('that names the set-aside thesis shows nothing of it', () => {
    const [data, [id]] = written('Cylinders for [[RCA Thesis]]');
    expect(data.topics).toEqual([]);
    expect(visible(data).mind.nodes.some((n) => n.id === 'project:rca-thesis')).toBe(false);
    expect(visible(data).mind.edges.some((e) => e.source === `note:${id}` && e.target === 'project:rca-thesis')).toBe(false);
  });

  it('leaves with the note that brought it when that is undone, and stays when another uses it', () => {
    const [one, id] = capture(empty(), '[[Formwork]] and #site');
    const undone = apply(one, { type: 'note.undoCapture', noteId: id });
    expect(undone.topics).toEqual([]);
    expect(undone.mind).toEqual(empty().mind);
    const [two, second] = capture(one, '[[Formwork]] again', new Date(NOW.getTime() + 1000));
    expect(apply(two, { type: 'note.undoCapture', noteId: second }, new Date(NOW.getTime() + 2000)).topics).toHaveLength(1);
  });
});

describe('topic commands', () => {
  const id = 'topic-curing-time';
  const start = () => written('[[Curing time]] is seven days', '[[Concrete]] mix')[0];

  it('keep the old name finding the topic after a rename', () => {
    const data = apply(start(), { type: 'topic.rename', topicId: id, name: 'Curing' });
    expect(topicNames(data.topics.find((t) => t.id === id)!)).toEqual(['Curing', 'Curing time']);
    expect(node(data, `topic:${id}`)?.label).toBe('Curing');
    const [next, noteId] = capture(data, 'Check [[curing time]]');
    expect(next.topics).toHaveLength(2);
    expect(notesIn(next, `topic:${id}`).map((n) => n.id)).toContain(noteId);
    expect(searchMemories(next, 'curing time').some((n) => n.id === `topic:${id}`)).toBe(true);
  });

  it('add and remove another name, and a removed name that notes use stands alone again', () => {
    let data = apply(start(), { type: 'topic.addName', topicId: id, name: 'Hydration' });
    const [used, noteId] = capture(data, 'About [[hydration]]');
    expect(notesIn(used, `topic:${id}`).map((n) => n.id)).toContain(noteId);
    data = apply(used, { type: 'topic.removeName', topicId: id, name: 'Hydration' });
    expect(data.topics.map((t) => t.name).sort()).toEqual(['Concrete', 'Curing time', 'hydration']);
    expect(notesIn(data, `topic:${id}`).map((n) => n.id)).not.toContain(noteId);
  });

  it('merge two topics with their names, notes and accepted links', () => {
    let data = start();
    const [next, noteId] = capture(data, 'no marks here');
    data = apply(next, { type: 'link.accept', noteId, to: 'topic:topic-concrete', why: 'by hand' });
    data = apply(data, { type: 'topic.merge', topicId: 'topic-concrete', intoId: id });
    expect(data.topics).toHaveLength(1);
    expect(data.topics[0]!.also).toEqual(['Concrete']);
    expect(data.noteLinks).toEqual([expect.objectContaining({ id: linkId(noteId, `topic:${id}`), to: `topic:${id}`, state: 'linked' })]);
    expect(notesIn(data, `topic:${id}`)).toHaveLength(3);
    expect(node(data, 'topic:topic-concrete')).toBeUndefined();
  });

  it('refuse a name that is empty, malformed or taken', () => {
    const data = start();
    const refused = (command: Command) => expect(run(data, command)).toMatchObject({ ok: false });
    for (const name of ['', '  ', 'a [b]', 'x'.repeat(81), 'concrete', 'Ana Example', 'steeldes']) refused({ type: 'topic.rename', topicId: id, name });
    refused({ type: 'topic.addName', topicId: id, name: 'Concrete' });
    refused({ type: 'topic.rename', topicId: 'topic-none', name: 'x' });
    refused({ type: 'topic.removeName', topicId: id, name: 'never had' });
    refused({ type: 'topic.merge', topicId: id, intoId: id });
    // Only the case changes: no extra name is kept.
    expect(apply(data, { type: 'topic.rename', topicId: id, name: 'Curing Time' }).topics.find((t) => t.id === id)).toMatchObject({ name: 'Curing Time', also: [] });
  });

  it('give way to a person saved under the same name', () => {
    const [data, [noteId]] = written('Talk to [[Kim Placeholder]]');
    expect(data.topics).toHaveLength(1);
    const person = { type: 'person' as const, tags: ['person'], name: 'Kim Placeholder', groups: [], private: true, ring: 'friend' as const, facts: [] };
    const saved = apply(data, { type: 'person.save', person });
    expect(saved.topics).toEqual([]);
    const id2 = saved.people.at(-1)!.id;
    expect(edge(saved, `note:${noteId}`, `person:${id2}`)).toBe(true);
    // A renamed person is still found by the old name.
    const renamed = apply(saved, { type: 'person.save', person: { ...person, id: id2, name: 'Kim Renamed' } });
    expect(renamed.topics).toEqual([]);
    expect(renamed.people.at(-1)!.also).toEqual(['Kim Placeholder']);
    expect(edge(renamed, `note:${noteId}`, `person:${id2}`)).toBe(true);
  });
});

describe('suggested links', () => {
  const base = () => written('[[Curing time]] is seven days', 'The curing time was short, ask Lola')[0];
  const second = (data: AppData) => data.notes[0]!;

  it('name a topic or a person found in the words, with why', () => {
    const data = base();
    expect(suggestionsFor(data, second(data))).toEqual([
      { to: 'topic:topic-curing-time', title: 'Curing time', why: 'Names “Curing time”' },
      { to: 'person:lola', title: 'Lola Sample', why: 'Names “Lola”' },
    ]);
  });

  it('suggest a note that shares two rare marks, and say which', () => {
    const [data] = written('#slab #pour monday', '#slab #pour again', '#slab only');
    const [, again, first] = data.notes;
    expect(suggestionsFor(data, again!)).toEqual([{ to: `note:${first!.id}`, title: '#slab #pour monday', why: 'Shares #slab, #pour' }]);
    expect(suggestionsFor(data, data.notes[0]!)).toEqual([]);
  });

  it('are at most three, and none when nothing fits', () => {
    const [data] = written('[[Alpha]] [[Beta]] [[Gamma]] [[Delta]]', 'alpha beta gamma delta', 'nothing at all');
    expect(suggestionsFor(data, data.notes[1]!)).toHaveLength(3);
    expect(suggestionsFor(data, data.notes[0]!)).toEqual([]);
  });

  it('look only in the person’s own words', () => {
    const data = base();
    const note = { ...second(data), id: 'other', blocks: [{ id: 'o-1', kind: 'original' as const, by: 'ai' as const, text: 'curing time', at: NOW.toISOString() }] };
    const next = { ...data, notes: [note, ...data.notes] };
    expect(suggestionsFor(next, note)).toEqual([]);
  });

  it('are taken or refused without touching the note, and both can be undone', () => {
    const data = base();
    const note = second(data);
    const to = 'topic:topic-curing-time';
    const taken = apply(data, { type: 'link.accept', noteId: note.id, to, why: 'Names “Curing time”' });
    expect(taken.notes).toEqual(data.notes);
    expect(taken.noteLinks).toEqual([{ id: linkId(note.id, to), noteId: note.id, to, state: 'linked', by: 'rule', why: 'Names “Curing time”', at: NOW.toISOString() }]);
    expect(notesIn(taken, to)).toHaveLength(2);
    expect(edge(taken, `note:${note.id}`, to)).toBe(true);
    expect(suggestionsFor(taken, note).map((s) => s.to)).toEqual(['person:lola']);

    const refused = apply(data, { type: 'link.dismiss', noteId: note.id, to, why: '' });
    expect(suggestionsFor(refused, note).map((s) => s.to)).toEqual(['person:lola']);
    expect(mentionsOf(refused, to)).toEqual([]);
    expect(refused.mind).toEqual(data.mind);

    for (const after of [taken, refused]) {
      const back = apply(after, { type: 'link.undo', linkId: linkId(note.id, to) });
      expect(back.noteLinks).toEqual([]);
      expect(back.mind).toEqual(data.mind);
    }
  });

  it('hide a refused pair of notes from both sides', () => {
    const [data] = written('#slab #pour monday', '#slab #pour again');
    const [again, first] = data.notes;
    const refused = apply(data, { type: 'link.dismiss', noteId: first!.id, to: `note:${again!.id}`, why: '' });
    expect(suggestionsFor(refused, again!)).toEqual([]);
    expect(suggestionsFor(refused, first!)).toEqual([]);
    const taken = apply(data, { type: 'link.accept', noteId: first!.id, to: `note:${again!.id}`, why: '' });
    expect(suggestionsFor(taken, again!)).toEqual([]);
    expect(edge(taken, `note:${first!.id}`, `note:${again!.id}`)).toBe(true);
  });

  it('refuse a link to nothing', () => {
    const data = base();
    const noteId = second(data).id;
    for (const to of [`note:${noteId}`, 'note:gone', 'topic:gone', 'person:gone', 'nonsense']) expect(run(data, { type: 'link.accept', noteId, to, why: '' })).toMatchObject({ ok: false });
    expect(run(data, { type: 'link.accept', noteId: 'gone', to: 'person:lola', why: '' })).toMatchObject({ ok: false });
    expect(run(data, { type: 'link.undo', linkId: 'gone' })).toMatchObject({ ok: false });
  });

  it('list on a thing’s page the notes that name it without a link', () => {
    const data = base();
    expect(mentionsOf(data, 'topic:topic-curing-time').map((n) => n.id)).toEqual([second(data).id]);
    expect(subject(data, 'topic:topic-curing-time')?.title).toBe('Curing time');
  });
});

describe('pillars', () => {
  const pillarOf = (data: AppData, id: string) => node(data, `note:${id}`)?.pillar;

  it('come from the linked project or person, else from agreeing marks, else none', () => {
    const [data, [project, person, agrees, plain, mixed]] = written(
      '[[STEELDES]] beams #beam', 'Lunch with @ana', 'More #beam work', 'Just a thought', '#beam with @ana and #food',
    );
    expect(pillarOf(data, project!)).toBe('academic');
    expect(pillarOf(data, person!)).toBe('people');
    // #beam is on an academic note and on a people note, so it says nothing.
    expect(pillarOf(data, agrees!)).toBe('none');
    expect(pillarOf(data, plain!)).toBe('none');
    expect(pillarOf(data, mixed!)).toBe('people');
    const [two, [, follows]] = written('[[STEELDES]] #beam', 'More #beam work');
    expect(pillarOf(two, follows!)).toBe('academic');
    expect(node(two, 'tag:beam')?.pillar).toBe('academic');
  });

  it('never call a note mind by default', () => {
    expect(seed().mind.nodes.filter((n) => n.kind === 'note' || n.kind === 'tag').map((n) => n.pillar)).not.toContain('mind');
  });
});

describe('the map', () => {
  /** A few of every command that changes the note side. */
  const built = () => {
    let data = apply(seed(), { type: 'note.capture', text: '[[Curing time]] with @ben #site [[STEELDES]]', source: 'text' });
    const id = data.notes[0]!.id;
    data = apply(data, { type: 'note.addThought', noteId: id, text: 'Also [[Formwork]] #later' });
    data = apply(data, { type: 'topic.rename', topicId: 'topic-curing-time', name: 'Curing' });
    data = apply(data, { type: 'topic.merge', topicId: 'topic-formwork', intoId: 'topic-curing-time' });
    data = apply(data, { type: 'link.accept', noteId: id, to: 'note:note-1', why: 'x' });
    data = apply(data, { type: 'link.accept', noteId: 'note-7', to: 'topic:topic-curing-time', why: 'x' });
    data = apply(data, { type: 'link.dismiss', noteId: 'note-8', to: 'person:lola', why: 'x' });
    return apply(data, { type: 'task.complete', taskId: 'task-steel-1' });
  };

  it('built from the records alone is the map the commands built step by step', () => {
    const data = built();
    const fromNothing = { ...data, mind: { nodes: data.mind.nodes.filter((n) => ['hub', 'person', 'workout', 'task'].includes(n.kind)), edges: data.mind.edges.filter((e) => /^(person|workout|task):[^>]*>hub:/.test(e.id)) } };
    expect(byId(rebuildMind(fromNothing))).toEqual(byId(data.mind));
  });

  it('run twice gives the same nodes and edges, in the same places', () => {
    const data = built();
    const once = rebuildMind(data);
    expect(once).toEqual(data.mind);
    // Unchanged records keep their objects, so nothing is written again.
    once.nodes.forEach((n, i) => expect(n).toBe(data.mind.nodes[i]));
    once.edges.forEach((e, i) => expect(e).toBe(data.mind.edges[i]));
  });
});

describe('the upgrade', () => {
  /** The sample as version 6 saved it: no topics or decisions, every note and tag in the mind pillar. */
  const old = () => {
    const data = seed();
    const { topics: _topics, noteLinks: _links, ...rest } = data;
    const nodes = data.mind.nodes.filter((n) => n.kind !== 'topic' && n.kind !== 'project').map((n) => (n.kind === 'note' || n.kind === 'thought' || n.kind === 'tag' ? { ...n, pillar: 'mind' as const } : n));
    const ids = new Set(nodes.map((n) => n.id));
    return { ...rest, mind: { nodes, edges: data.mind.edges.filter((e) => ids.has(e.source) && ids.has(e.target)) } } as unknown as AppData;
  };

  it('makes topics from the links, works out the pillars again and keeps every word', () => {
    expect(CURRENT_VERSION).toBe(SCHEMA_VERSION);
    const next = migrate(6, old(), 8)!;
    expect(isAppData(next)).toBe(true);
    expect(next.notes).toEqual(seed().notes);
    expect(next.topics.map((t) => t.name).sort()).toEqual(['Price sheet', 'RCA Thesis Matrix']);
    expect(next.noteLinks).toEqual([]);
    expect(byId(next.mind)).toEqual(byId(seed().mind));
    expect(migrate(6, old(), 8)).toEqual(next);
    expect(readBackup(JSON.stringify({ version: 6, data: old() }))).toMatchObject({ ok: true });
  });

  it('runs every step in order from main’s version 6 and from each version before it', () => {
    // Each pass takes the fixture one version further back. Version 6 is main's, task amounts included.
    const main = old();
    const { logs: _logs, ...rhythm } = main.rhythm;
    const five = { ...main, rhythm } as unknown as AppData;
    const { workouts: _workouts, ...body } = five.body;
    const four = { ...five, body: { ...body, split: body.split.map(({ workoutId: _, ...row }) => row) } } as unknown as AppData;
    const { plan: _plan, ...unplanned } = four.body;
    const three = { ...four, body: unplanned } as unknown as AppData;
    // The sample conversation came later, and could not have been told apart before version 3.
    const two = { ...three, notes: three.notes.filter((n) => n.id !== 'note-chat').map(({ blocks, ...n }) => ({ ...n, own: blocks[0]!.text, derived: blocks.find((b) => b.kind === 'derived')?.text, thoughts: blocks.filter((b) => b.kind === 'thought').map(({ id, at, text }) => ({ id, at, text })) })) } as unknown as AppData;
    const one = { ...two, body: { ...two.body, sessions: two.body.sessions.map(({ muscles: _, intensity: __, ...s }) => s), fuelDays: two.body.fuelDays.map(({ hand: _, ...day }) => day) } } as unknown as AppData;

    expect(main.focus.tasks.find((t) => t.id === 'task-steel-1')).toMatchObject({ target: 8, amount: 3 });
    [one, two, three, four, five, main].forEach((saved, i) => {
      expect(readBackup(JSON.stringify({ version: i + 1, data: saved })).ok, `version ${i + 1}`).toBe(true);
      // Up to the version before the one that takes the sample out; sample-leaves.test.ts has that one.
      const next = migrate(i + 1, structuredClone(saved), 8)!;
      expect(next.topics.map((t) => t.name).sort()).toEqual(['Price sheet', 'RCA Thesis Matrix']);
      expect(next.focus.tasks).toEqual(main.focus.tasks);
      expect(next.body.workouts.length).toBeGreaterThan(0);
      expect(next.body.plan).toEqual([]);
      expect(next.rhythm.logs).toEqual(i === 5 ? main.rhythm.logs : []);
      expect(rebuildMind(next)).toEqual(next.mind);
    });
  });

  it('upgrades main’s database in place, with a copy of what it was', async () => {
    const store = new MemoryStore();
    const open = () => new DeviceAdapter({ store, seed, small: new MemoryStorage(), now: () => NOW });
    await open().load();
    for (const [key, row] of store.rows) if (row.c === 'topics') store.rows.delete(key);
    store.now = { version: 6, rev: 1 };
    const { data, status } = await open().load();
    expect(status).toEqual({ state: 'ok' });
    // The sample leaves, and the copy of what was there holds it.
    expect([data.notes, data.topics, data.focus.tasks]).toEqual([[], [], []]);
    expect(store.asides[0]!.text).toContain('task-steel-1');
    expect(store.now).toMatchObject({ version: SCHEMA_VERSION });
    expect(store.asides).toMatchObject([{ reason: 'upgraded' }]);
  });

  it('has the sample data in step with its own records', () => {
    const data = seed();
    expect(isAppData(data)).toBe(true);
    expect(rebuildMind(data)).toEqual(data.mind);
  });
});

describe('the Markdown copy', () => {
  it('names a note’s topics and accepted links', () => {
    let data = written('[[Curing time]] is seven days', 'The curing time was short')[0];
    const [short, first] = data.notes;
    data = apply(data, { type: 'link.accept', noteId: short!.id, to: `note:${first!.id}`, why: 'x' });
    data = apply(data, { type: 'link.accept', noteId: short!.id, to: 'person:lola', why: 'x' });
    const [a, b] = noteFiles(data.notes, data);
    expect(a!.text).toContain('topics: []');
    expect(a!.text).toMatch(/linked: \["\[\[\d{4}-\d\d-\d\d Curing time is seven days\]\]","\[\[Lola Sample\]\]"\]/);
    expect(b!.text).toContain('topics: ["[[Curing time]]"]');
    expect(b!.text).toMatch(/linked: \["\[\[\d{4}-\d\d-\d\d The curing time was short\]\]"\]/);
  });
});

describe('names written without brackets', () => {
  const index = nameIndex([['Curing time', 'topic:time'], ['Curing', 'topic:curing'], ['Señor Cruz', 'person:cruz'], ['eli', 'person:eli'], ['Al', 'person:al'], ['work', 'topic:work'], ['Site plan', 'topic:plan']]);
  const found = (text: string) => [...findNames(textWords(text), index).keys()];

  it('are whole words, whatever the capitals and accents', () => {
    expect(found('Ask SENOR  cruz, then Eli.')).toEqual(['person:cruz', 'person:eli']);
    expect(found('Elimination of securing')).toEqual([]);
  });

  it('go to the longest name first', () => {
    expect(found('The curing time was short')).toEqual(['topic:time']);
    expect(found('Curing went well, curing time did not')).toEqual(['topic:curing', 'topic:time']);
  });

  it('are never read inside a link or a web address, nor across one', () => {
    expect(found('See [[Curing time]] and https://example.com/curing and www.curing.org or eli@example.com')).toEqual([]);
    expect(found('example.ph/eli')).toEqual([]);
    expect(found('curing [[x]] time')).toEqual(['topic:curing']);
  });

  it('of one or two letters, or one everyday word, are not looked for', () => {
    expect(found('Al did the work')).toEqual([]);
    expect(found('the site plan')).toEqual(['topic:plan']);
  });

  it('include a person’s handle, and a first name that nobody else has', () => {
    const [data] = written('mara will know', 'ask sample about it');
    expect(suggestionsFor(data, data.notes[1]!).map((s) => s.to)).toEqual(['person:mara']);
    expect(suggestionsFor(data, data.notes[0]!)).toEqual([]);
  });
});

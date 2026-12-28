import { beforeEach, describe, expect, it, vi } from 'vitest';
import { findGroups, isTelling } from '../../src/core/discover';
import { forgetLearned, hideGroup, isHidden, LEARNED_KEY, noteOpened, openedWith, showGroupAgain } from '../../src/core/learned';
import { withMap } from '../../src/core/mind-map';
import { textWords } from '../../src/core/names';
import { parseInput } from '../../src/core/parse-input';
import { possibleTopics, suggestionsFor } from '../../src/core/suggest';
import { linkId, notesIn } from '../../src/core/topics';
import type { AppData, Note } from '../../src/core/types';
import { alikeNotes, vocabularyOf } from '../../src/core/vocabulary';
import { apply, MemoryStorage, NOW, run, seed } from './helpers';

const DAY = 86_400_000;
const note = (id: string, text: string, by: 'me' | 'ai' = 'me'): Note => ({ id, createdAt: NOW.toISOString(), date: '2026-03-11', source: 'text', blocks: [{ id: `${id}-1`, kind: 'original', by, text, at: NOW.toISOString() }], tags: [], links: parseInput(text).links, handles: [] });
const having = (...texts: string[]): AppData => withMap({ ...seed(), notes: texts.map((text, i) => note(`n${i}`, text)), topics: [], noteLinks: [] });

const BEAMS = ['Moist curing raises concrete strength in the beam', 'Beam strength after curing the concrete seven days', 'Concrete curing notes, beam cracked at low strength', 'Kulang ang curing ng concrete kaya mababa ang strength ng beam'];
const GARDEN = ['Tomato seedlings want compost and sunlight', 'Compost for the tomato seedlings near sunlight', 'Seedlings died, tomato needs more sunlight and compost'];
const REST = ['Passport renewal', 'Umbrella left on the bus', 'Dentist asked for the invoice', 'Guitar strings snapped', 'Landlord wants the keys', 'Camera battery is old', 'Shoes worn out', 'Bread did not rise', 'Printer jammed twice'];

beforeEach(() => {
  vi.stubGlobal('localStorage', new MemoryStorage());
  forgetLearned();
});

describe('notes about the same thing', () => {
  it('are suggested by their rarer words, with those words as the reason', () => {
    const data = having(...BEAMS.slice(0, 2), ...REST);
    const [first, ...more] = suggestionsFor(data, data.notes[0]!);
    expect(first).toMatchObject({ to: 'note:n1' });
    expect(first!.why).toMatch(/^Both say \w+, \w+, \w+$/);
    expect(more).toEqual([]);
    expect(suggestionsFor(data, data.notes[5]!)).toEqual([]);
  });

  it('are not suggested again once answered either way', () => {
    const data = having(...BEAMS.slice(0, 2), ...REST);
    for (const type of ['link.accept', 'link.dismiss'] as const) {
      const next = apply(data, { type, noteId: 'n0', to: 'note:n1', why: 'test' });
      expect(suggestionsFor(next, next.notes[0]!)).toEqual([]);
    }
  });

  it('are never matched by an AI’s words', () => {
    const notes = [note('a', BEAMS[0]!), note('b', BEAMS[1]!, 'ai'), ...REST.map((text, i) => note(`r${i}`, text))];
    expect(alikeNotes(notes, notes[0]!)).toEqual([]);
  });

  it('do not count words that a name has already said', () => {
    const data = having('[[Beam test]] beam test concrete', 'Beam test of the concrete', ...REST);
    expect(suggestionsFor(data, data.notes[1]!).map((s) => s.to)).toEqual(['topic:topic-beam-test']);
  });
});

describe('the vocabulary', () => {
  it('gives the same counts when notes are added, changed and removed one by one as when all are counted at once', () => {
    const all = [...BEAMS, ...GARDEN, ...REST].map((text, i) => note(`v${i}`, text));
    const plain = (words: Map<string, Set<string>>) => [...words].map(([w, ids]) => `${w}:${[...ids].sort().join()}`).sort();
    vocabularyOf([]);
    for (let i = 1; i <= all.length; i += 1) vocabularyOf(all.slice(0, i));
    vocabularyOf([...all.slice(0, 3), note('v3', 'something else entirely'), ...all.slice(4)]);
    const stepped = plain(vocabularyOf(all.slice(2)));
    vocabularyOf([]);
    expect(stepped).toEqual(plain(vocabularyOf(all.slice(2))));
    expect(vocabularyOf([]).size).toBe(0);
  });

  it('stops linking by a word that has become common', () => {
    const notes = [note('a', 'budget payroll equipment'), note('b', 'budget payroll equipment'), ...REST.map((text, i) => note(`r${i}`, text))];
    expect(alikeNotes(notes, notes[0]!).map((a) => a.id)).toEqual(['b']);
    const later = [...notes, ...Array.from({ length: 12 }, (_, i) => note(`c${i}`, 'budget payroll equipment again'))];
    expect(alikeNotes(later, notes[0]!)).toEqual([]);
  });
});

describe('notes opened together', () => {
  const at = NOW.getTime();
  it('show from the second time, from both sides, and fade without use', () => {
    noteOpened('a', at);
    noteOpened('b', at + 1000);
    expect(openedWith('a', at + 1000)).toEqual([]);
    noteOpened('a', at + 2000);
    expect(openedWith('a', at + 2000)).toEqual(['b']);
    expect(openedWith('b', at + 2000)).toEqual(['a']);
    expect(openedWith('a', at + 60 * DAY)).toEqual([]);
  });

  it('are not tied across sittings, nor by opening one note twice', () => {
    for (let i = 0; i < 4; i += 1) {
      noteOpened('a', at + i * DAY);
      noteOpened('a', at + i * DAY + 5);
      noteOpened('b', at + i * DAY + 45 * 60_000);
    }
    expect(openedWith('a', at + 4 * DAY)).toEqual([]);
  });

  it('can still begin when the list is full of stronger ones', () => {
    const strong = Array.from({ length: 300 }, (_, i) => [`s${i}`, `t${i}`, 0.9, at]);
    localStorage.setItem(LEARNED_KEY, JSON.stringify({ bonds: strong, hidden: [] }));
    for (let i = 0; i < 4; i += 1) noteOpened(i % 2 ? 'a' : 'b', at + i * 1000);
    expect(openedWith('a', at + 5000)).toEqual(['b']);
  });

  it('take little room however many there are, and a damaged value is only forgotten', () => {
    for (let i = 0; i < 2000; i += 1) noteOpened(`note-${i % 700}-${'x'.repeat(12)}`, at + i * 1000);
    expect(localStorage.getItem(LEARNED_KEY)!.length).toBeLessThan(40_000);
    for (const bad of ['{', 'null', '[]', '{"bonds":[1,["a"]],"hidden":"x"}']) {
      localStorage.setItem(LEARNED_KEY, bad);
      expect(openedWith('a')).toEqual([]);
      expect(isHidden(['a'])).toBe(false);
    }
  });
});

describe('possible topics', () => {
  it('finds what notes are about, leaves the strays out, and gives the same answer again', () => {
    const data = having(...BEAMS, ...GARDEN, ...REST);
    const found = possibleTopics(data);
    expect(found.map((t) => t.noteIds.sort())).toEqual([['n0', 'n1', 'n2', 'n3'], ['n4', 'n5', 'n6']]);
    expect(possibleTopics(data)).toEqual(possibleTopics(having(...BEAMS, ...GARDEN, ...REST)));
    expect(possibleTopics(having(...REST))).toEqual([]);
    expect(possibleTopics(having())).toEqual([]);
  });

  it('makes one by linking its notes, touches no note, and can be taken back whole', () => {
    const data = having(...BEAMS, ...REST);
    const [topic] = possibleTopics(data);
    const made = run(data, { type: 'topic.gather', name: topic!.name, noteIds: topic!.noteIds, why: topic!.why });
    if (!made.ok) throw new Error(made.error.message);
    expect(notesIn(made.data, `topic:${made.id}`)).toHaveLength(4);
    expect(made.data.notes).toEqual(data.notes);
    expect(possibleTopics(made.data)).toEqual([]);
    const back = apply(made.data, { type: 'topic.scatter', topicId: made.id!, noteIds: topic!.noteIds });
    expect(back.topics).toEqual([]);
    expect(back.noteLinks).toEqual([]);
    expect(back.mind.nodes.some((n) => n.id === `topic:${made.id}`)).toBe(false);
  });

  it('goes into a topic that has the name, leaves refused pairs alone, and keeps that topic when taken back', () => {
    let data = having('[[Curing]] basics', ...BEAMS, ...REST);
    data = apply(data, { type: 'link.dismiss', noteId: 'n1', to: 'topic:topic-curing', why: 'no' });
    const made = apply(data, { type: 'topic.gather', name: 'curing', noteIds: ['n1', 'n2', 'n3', 'gone'], why: 'x' });
    expect(made.topics).toHaveLength(1);
    expect(notesIn(made, 'topic:topic-curing').map((n) => n.id).sort()).toEqual(['n0', 'n2', 'n3']);
    expect(made.noteLinks.find((l) => l.id === linkId('n1', 'topic:topic-curing'))!.state).toBe('dismissed');
    expect(apply(made, { type: 'topic.scatter', topicId: 'topic-curing', noteIds: ['n2', 'n3'] }).topics).toHaveLength(1);
    expect(run(data, { type: 'topic.gather', name: 'Ana Example', noteIds: ['n2'], why: 'x' })).toMatchObject({ ok: false });
    expect(run(data, { type: 'topic.gather', name: 'New', noteIds: ['gone'], why: 'x' })).toMatchObject({ ok: false });
  });

  it('stays away once turned down, also when a note joins it, until that is undone', () => {
    const data = having(...BEAMS, ...REST);
    const { noteIds } = possibleTopics(data)[0]!;
    hideGroup(noteIds);
    expect(possibleTopics(data)).toEqual([]);
    expect(isHidden([...noteIds, 'new'])).toBe(true);
    expect(isHidden(['x', 'y', 'z'])).toBe(false);
    showGroupAgain(noteIds);
    expect(possibleTopics(data)).toHaveLength(1);
  });
});

it('stays quick with 10,000 notes', () => {
  let state = 7;
  const next = () => (state = (state * 1_103_515_245 + 12_345) % 2_147_483_648) / 2_147_483_648;
  const words = Array.from({ length: 5000 }, (_, i) => `w${i.toString(36)}q`);
  const text = () => Array.from({ length: 30 }, () => words[Math.floor(5000 * next() ** 3)]).join(' ');
  const notes = Array.from({ length: 10_000 }, (_, i) => note(`q${i}`, text()));
  const time = (work: () => void) => { const from = performance.now(); work(); return performance.now() - from; };
  vocabularyOf([]);
  const first = time(() => vocabularyOf(notes));
  const more = [note('new', text()), ...notes];
  const one = time(() => vocabularyOf(more));
  const alike = time(() => { for (let i = 0; i < 20; i += 1) alikeNotes(more, more[i]!); }) / 20;
  const groups = time(() => findGroups(more.slice(0, 250).map((n) => textWords(n.blocks[0]!.text).flat().filter(isTelling))));
  console.log(`10,000 notes: first count ${first.toFixed(0)} ms, one more ${one.toFixed(1)} ms, alike ${alike.toFixed(1)} ms, topics from 250 ${groups.toFixed(0)} ms`);
  expect(first).toBeLessThan(4000);
  expect(one).toBeLessThan(200);
  expect(alike).toBeLessThan(200);
  expect(groups).toBeLessThan(2000);
});

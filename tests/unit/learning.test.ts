import { beforeEach, describe, expect, it, vi } from 'vitest';
import { findGroups, isTelling } from '../../src/core/discover';
import { forgetLearned, hideGroup, isHidden, LEARNED_KEY, noteOpened, openedWith, showGroupAgain } from '../../src/core/learned';
import { withMap } from '../../src/core/mind-map';
import { textWords } from '../../src/core/names';
import { parseInput } from '../../src/core/parse-input';
import { searchAll } from '../../src/core/search';
import { possibleTopics, suggestionsFor } from '../../src/core/suggest';
import { linkId, notesIn, toldApart } from '../../src/core/topics';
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
  /** Both notes opened in one sitting. */
  const together = (a: string, b: string, when: number) => {
    noteOpened(a, when);
    noteOpened(b, when + 1000);
  };

  const later = (minutes: number) => at + minutes * 60_000;

  it('show from the second time together, the same day included, from both sides, and fade without use', () => {
    together('a', 'b', at);
    expect(openedWith('a', later(1))).toEqual([]);
    // Back and forth in the same moment is one visit.
    together('a', 'b', at + 2000);
    together('a', 'b', at + 90_000);
    expect(openedWith('a', later(2))).toEqual([]);
    together('a', 'b', later(40));
    expect(openedWith('a', later(41))).toEqual(['b']);
    expect(openedWith('b', later(41))).toEqual(['a']);
    expect(openedWith('a', at + 60 * DAY)).toEqual([]);
  });

  it('grow each time they are opened again, several times a day', () => {
    const weight = () => (JSON.parse(localStorage.getItem(LEARNED_KEY)!) as { bonds: [string, string, number][] }).bonds[0]![2];
    const seen = [0, 10, 20, 90].map((minutes) => {
      together('a', 'b', later(minutes));
      return weight();
    });
    expect(seen).toEqual([...seen].sort((x, y) => x - y));
    expect(new Set(seen).size).toBe(4);
  });

  const stored = () => JSON.parse(localStorage.getItem(LEARNED_KEY)!) as { bonds: [string, string, number, number][] };
  const of = (id: string) => stored().bonds.filter(([a, b]) => a === id || b === id);

  it('are at most 32 for one note, the weakest going first', () => {
    for (let i = 0; i < 50; i += 1) together('hub', `n${i}`, at + i * 45 * 60_000);
    expect(of('hub')).toHaveLength(32);
    // The newest is never the one dropped.
    expect(of('hub').some(([a, b]) => a === 'n49' || b === 'n49')).toBe(true);
  });

  it('add up to a bounded total for one note, a new habit trimming the old ones', () => {
    const bonds = Array.from({ length: 8 }, (_, i) => ['hub', `n${i}`, 0.5, at]);
    localStorage.setItem(LEARNED_KEY, JSON.stringify({ bonds, hidden: [] }));
    together('hub', 'new', at + 1000);
    const total = of('hub').reduce((sum, [, , weight]) => sum + weight, 0);
    expect(total).toBeLessThanOrEqual(4.001);
    expect(of('hub').find(([a, b]) => a === 'new' || b === 'new')![2]).toBeCloseTo(0.15);
    for (const [a, , weight] of of('hub')) if (a !== 'new') expect(weight).toBeLessThan(0.5);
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
    for (const minutes of [0, 10]) {
      noteOpened('b', later(minutes));
      noteOpened('a', later(minutes) + 1000);
    }
    expect(openedWith('a', later(11))).toEqual(['b']);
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
  const roots = Array.from({ length: 5000 }, (_, i) => `w${i.toString(36)}q`);
  // Every seventh word as Taglish writes it.
  const words = roots.map((word, i) => (i % 7 ? word : i % 2 ? `nag-${word}` : `mag${word}`));
  const text = () => Array.from({ length: 30 }, () => words[Math.floor(5000 * next() ** 3)]).join(' ');
  const notes = Array.from({ length: 10_000 }, (_, i) => note(`q${i}`, text()));
  const time = (work: () => void) => { const from = performance.now(); work(); return performance.now() - from; };
  vocabularyOf([]);
  const first = time(() => vocabularyOf(notes));
  const more = [note('new', text()), ...notes];
  const one = time(() => vocabularyOf(more));
  const alike = time(() => { for (let i = 0; i < 20; i += 1) alikeNotes(more, more[i]!); }) / 20;
  const groups = time(() => findGroups(more.slice(0, 250).map((n) => textWords(n.blocks[0]!.text).flat().filter(isTelling))));
  // A full store of bonds, and one note opened on top of it.
  localStorage.setItem(LEARNED_KEY, JSON.stringify({ bonds: Array.from({ length: 300 }, (_, i) => [`q${i % 40}`, `q${i + 50}`, 0.3, NOW.getTime()]), hidden: [] }));
  noteOpened('q1', NOW.getTime());
  const opened = time(() => noteOpened('q2', NOW.getTime() + 1000));
  const data = { ...seed(), notes: more };
  const asked = time(() => searchAll(data, `nag-${roots[1]} yung ${roots[2]}`, NOW));
  console.log(`10,000 notes: first count ${first.toFixed(0)} ms, one more ${one.toFixed(1)} ms, alike ${alike.toFixed(1)} ms, topics from 250 ${groups.toFixed(0)} ms, one opened ${opened.toFixed(1)} ms, first search ${asked.toFixed(0)} ms`);
  expect(first).toBeLessThan(4000);
  expect(one).toBeLessThan(200);
  expect(alike).toBeLessThan(200);
  expect(groups).toBeLessThan(2000);
  expect(opened).toBeLessThan(50);
  expect(asked).toBeLessThan(2000);
});

describe('not related', () => {
  const apart = (data: AppData, a: string, b: string) => apply(data, { type: 'link.dismiss', noteId: a, to: `note:${b}`, why: 'test' });

  it('holds from both sides, for the words two notes share and for a suggested topic', () => {
    const data = apart(having(...BEAMS.slice(0, 2), ...REST), 'n0', 'n1');
    expect([...toldApart(data, 'n0'), ...toldApart(data, 'n1')]).toEqual(['n1', 'n0']);
    expect(suggestionsFor(data, data.notes[0]!)).toEqual([]);
    expect(suggestionsFor(data, data.notes[1]!)).toEqual([]);
  });

  it('is never undone by a topic that would put the two together again', () => {
    const plain = having(...BEAMS, ...REST);
    expect(possibleTopics(plain)[0]!.noteIds).toContain('n1');
    const data = apart(plain, 'n1', 'n0');
    for (const topic of possibleTopics(data)) expect(topic.noteIds.includes('n0') && topic.noteIds.includes('n1')).toBe(false);
  });
});

describe('Taglish notes', () => {
  it('that say the same are suggested to each other, however short', () => {
    const data = having('nag-deploy na ako ng worker sa CF', 'deploy worker', ...REST);
    expect(suggestionsFor(data, data.notes[0]!).map((s) => s.to)).toEqual(['note:n1']);
    expect(suggestionsFor(data, data.notes[1]!).map((s) => s.to)).toEqual(['note:n0']);
  });
});

describe('a decision that stands', () => {
  const two = () => having('the first made-up note', 'the second of them');
  const decide = (data: AppData, type: 'link.accept' | 'link.dismiss', noteId: string, other: string) => run(data, { type, noteId, to: `note:${other}`, why: 'x' });

  it('is never written over by the opposite one, from either note, and Undo puts back what was there', () => {
    for (const [first, second] of [['link.accept', 'link.dismiss'], ['link.dismiss', 'link.accept']] as const) {
      const made = decide(two(), first, 'n0', 'n1');
      if (!made.ok) throw new Error(made.error.message);
      for (const [a, b] of [['n0', 'n1'], ['n1', 'n0']] as const) {
        const stale = decide(made.data, second, a, b);
        expect(stale.ok).toBe(false);
        expect(!stale.ok && stale.error.message).toMatch(/already linked|not related/);
      }
      expect(apply(made.data, { type: 'link.undo', linkId: made.id! }).noteLinks).toEqual([]);
    }
  });

  it('is not made twice either, so that Undo never removes an earlier one', () => {
    const made = decide(two(), 'link.accept', 'n0', 'n1');
    if (!made.ok) throw new Error(made.error.message);
    expect(decide(made.data, 'link.accept', 'n1', 'n0')).toMatchObject({ ok: false, error: { code: 'done' } });
  });
});

describe('what is shown on a busy note', () => {
  const at = NOW.getTime();

  it('is still its strongest few, with twenty partners', () => {
    for (let day = 0; day < 2; day += 1) {
      for (let i = 0; i < 20; i += 1) {
        const when = at + day * DAY + i * 45 * 60_000;
        noteOpened('hub', when);
        noteOpened(`n${i}`, when + 1000);
      }
    }
    const shown = openedWith('hub', at + 3 * DAY);
    expect(shown.length).toBeGreaterThanOrEqual(3);
    expect(shown[0]).toBe('n19');
  });

  it('is not raised again when the clock is set back, nor tied to a sitting from later', () => {
    noteOpened('a', at + 2 * DAY);
    noteOpened('b', at + 2 * DAY + 1000);
    noteOpened('a', at);
    noteOpened('b', at + 1000);
    const [bond] = (JSON.parse(localStorage.getItem(LEARNED_KEY)!) as { bonds: [string, string, number, number][] }).bonds;
    expect(bond![2]).toBeCloseTo(0.15);
    expect(bond![3]).toBe(at + 2 * DAY + 1000);
  });

  it('is trimmed the same whichever order the sitting was in', () => {
    const full = () => Array.from({ length: 8 }, (_, i) => ['x', `n${i}`, 0.5, at]).concat(Array.from({ length: 8 }, (_, i) => ['y', `n${i}`, 0.5, at]));
    const after = (order: string[]) => {
      forgetLearned();
      localStorage.setItem(LEARNED_KEY, JSON.stringify({ bonds: full(), hidden: [] }));
      order.forEach((id, i) => noteOpened(id, at + 1000 + i));
      noteOpened('z', at + 2000);
      const { bonds } = JSON.parse(localStorage.getItem(LEARNED_KEY)!) as { bonds: [string, string, number, number][] };
      return bonds.filter(([a, b]) => b.startsWith('n') && a !== 'z').map(([a, b, w]) => `${a}${b}:${w.toFixed(4)}`).sort();
    };
    expect(after(['x', 'y'])).toEqual(after(['y', 'x']));
  });
});

describe('names and reasons', () => {
  it('finds a person called Kay or Pa where the name is written as one', () => {
    const data = having('Ask Kay about the permit', 'kay Ben ang susi', 'Lunch with Pa on Sunday', 'kumain pa ako', 'Kay Ben ang susi');
    const named: AppData = { ...data, people: [{ id: 'p1', type: 'person', tags: ['person'], name: 'Kay', groups: [], private: false, ring: 'friend', facts: [] }, { id: 'p2', type: 'person', tags: ['person'], name: 'Pa', groups: [], private: false, ring: 'friend', facts: [] }] as AppData['people'] };
    const who = (i: number) => suggestionsFor(named, named.notes[i]!).map((s) => s.title).filter((t) => t === 'Kay' || t === 'Pa');
    expect([who(0), who(1), who(2), who(3), who(4)]).toEqual([['Kay'], [], ['Pa'], [], []]);
  });

  it('show each word as it was written, not its stem', () => {
    const data = having('nagdeploy ng worker sa staging cluster', 'nagdeploy ng worker sa staging server', ...REST);
    expect(suggestionsFor(data, data.notes[0]!)[0]!.why).toContain('nagdeploy');
  });
});

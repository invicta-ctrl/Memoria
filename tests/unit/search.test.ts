import { describe, expect, it } from 'vitest';
import { lineWith, nearly, pieces, readQuery, searchAll } from '../../src/core/search';
import type { AppData } from '../../src/core/types';
import { apply, NOW, seed } from './helpers';

/** Made-up notes and tasks, each saved some hours before NOW, a Wednesday at noon. */
const LOG: [hoursAgo: number, text: string][] = [
  [15, 'What if the dashboard greets me with one thing only #memoria'],
  [14, 'Kung may extra budget, bumili ng bagong running shoes'],
  [16, 'Idea for a tile that shows how much rain is coming'],
  [40, 'Client wants the quotation in pesos, not dollars #kawing'],
  [64, 'Slab thickness should be L/20 for simply supported spans #cele'],
  [90, 'Punching shear governs near the column, recheck d #cele'],
  [120, 'Felt calm after the ten minute walk before class'],
  [170, 'Señor Reyes said the aggregate supplier closes on Sundays'],
  [200, 'Wifi password for the lab is on the whiteboard, ask @dana'],
  [260, 'Borrowed the vernier caliper from @carlo, return by Friday'],
  [300, 'Dinner with [[Ana Example]] at the ramen place near the station'],
  [400, 'Try box breathing when the exam starts'],
  [500, 'Podcast: habits stick when the cue is obvious'],
  [600, 'Left knee clicks on deep squats, warm up longer #lift'],
  [700, 'Gift for Lia: the blue sketchbook'],
  [800, 'Bus leaves at 5:40, not 5:50'],
  [900, 'Dream about a library with no doors'],
  [1000, 'Renew the student ID before enrollment'],
];

const filled = (): AppData => [...LOG].reverse().reduce((data, [hours, text]) => apply(data, { type: 'note.capture', text, source: 'text' }, new Date(NOW.getTime() - hours * 3_600_000)), seed());

/** Asked the way a person would, and a piece of the one answer that is wanted. */
const QUESTIONS: [string, string][] = [
  ['what are the ideas I blurted out last night?', 'dashboard greets me'],
  ['last night shoes', 'running shoes'],
  ['rain tile', 'how much rain'],
  ['quotation pesos', 'in pesos'],
  ['what did the client want', 'Client wants'],
  ['slab thickness', 'L/20'],
  ['punching shear', 'Punching shear'],
  ['punchng shear', 'Punching shear'],
  ['senor reyes', 'Señor Reyes'],
  ['when does the supplier close', 'supplier closes'],
  ['wifi password', 'Wifi password'],
  ['Dana Placeholder lab', 'Wifi password'],
  ['caliper', 'vernier caliper'],
  ['what did I borrow from Carlo', 'vernier caliper'],
  ['calliper', 'vernier caliper'],
  ['ramen', 'ramen place'],
  ['dinner with ana', 'ramen place'],
  ['breathing exam', 'box breathing'],
  ['habits cue', 'cue is obvious'],
  ['knee', 'Left knee'],
  ['gift for lia', 'blue sketchbook'],
  ['bus', 'Bus leaves'],
  ['the dream about the library', 'no doors'],
  ['student id', 'Renew the student'],
  ['column interaction diagram', 'column interaction diagram'],
  ['guard retention', 'guard retention'],
  ['lola birthday', 'birthday na niya'],
  ['price sheet', 'rice sheet'],
  ['eli', 'Eli Fixture'],
  ['walk calm', 'ten minute walk'],
];

describe('one search for everything', () => {
  it('answers at least 27 of 30 everyday questions among the first three results', () => {
    const data = filled();
    const missed = QUESTIONS.filter(([question, answer]) => !searchAll(data, question, NOW).found.slice(0, 3).some((f) => f.title.includes(answer)));
    expect(QUESTIONS).toHaveLength(30);
    expect(missed.length, JSON.stringify(missed)).toBeLessThanOrEqual(3);
  });

  it('reads times, and calls six to six a night', () => {
    const night = readQuery('last night', NOW);
    expect([night.from, night.to]).toEqual([new Date(2026, 2, 10, 18), new Date(2026, 2, 11, 6)]);
    // At two in the morning, last night was the one before this one.
    expect(readQuery('last night', new Date(2026, 2, 11, 2)).from).toEqual(new Date(2026, 2, 9, 18));
    expect(readQuery('steel yesterday', NOW)).toMatchObject({ words: ['steel'], from: new Date(2026, 2, 10), to: new Date(2026, 2, 11) });
    expect(readQuery('monday', NOW).from).toEqual(new Date(2026, 2, 9));
    expect(readQuery('wednesday', NOW).from).toEqual(new Date(2026, 2, 4));
    expect(readQuery('dec 25', NOW).from).toEqual(new Date(2025, 11, 25));
    expect(readQuery('last week', NOW)).toMatchObject({ from: new Date(2026, 2, 2), to: new Date(2026, 2, 9) });
    expect(readQuery('what was that', NOW).words).toEqual(['what', 'was', 'that']);
    // "may" is a word before it is a month.
    expect(readQuery('may extra budget', NOW)).toEqual({ words: ['may', 'extra', 'budget'] });
  });

  it('finds tasks, people and workouts and links to each', () => {
    const data = seed();
    const first = (query: string) => searchAll(data, query, NOW).found[0];
    expect(first('surveying mock')).toMatchObject({ kind: 'task', href: '#/focus/task/task-mste' });
    expect(first('ana example')).toMatchObject({ kind: 'person', href: '#/network/person/ana' });
    const run = searchAll(data, 'tempo run', NOW).found.find((f) => f.kind === 'workout')!;
    expect(data.body.sessions.map((s) => `#/body/session/${s.id}`)).toContain(run.href);
  });

  it('puts the person’s own words before an AI’s and says whose they are', () => {
    const data = apply(seed(), { type: 'note.capture', text: 'keep at least one easy day', source: 'text' }, new Date(NOW.getTime() - 1e10));
    const found = searchAll(data, 'least one easy', NOW).found;
    expect(found.map((f) => f.origin).slice(0, 2)).toEqual(['own', 'ai']);
  });

  it('says when nothing has every word', () => {
    const data = filled();
    expect(searchAll(data, 'slab thickness', NOW).close).toBe(false);
    expect(searchAll(data, 'slab giraffe', NOW)).toMatchObject({ close: true });
    expect(searchAll(data, 'giraffe', NOW)).toMatchObject({ total: 0, found: [] });
    expect(searchAll(data, '  ', NOW).total).toBe(0);
  });

  it('forgives one letter and not more', () => {
    expect([nearly('shear', 'shaer'), nearly('shear', 'sheer'), nearly('shear', 'shea'), nearly('shear', 'shearr')]).toEqual([true, true, true, true]);
    expect([nearly('shear', 'shore'), nearly('steel', 'stool')]).toEqual([false, false]);
  });

  it('shows the line with the words, cut when long, and marks them', () => {
    expect(lineWith('first line\nthe Señor line\nlast', ['senor'])).toBe('the Señor line');
    const long = lineWith(`${'before '.repeat(60)}needle ${'after '.repeat(60)}`, ['needle']);
    expect(long).toContain('needle');
    expect(long.length).toBeLessThan(150);
    expect(pieces('the Señor line', ['senor'])).toEqual([{ text: 'the ', hit: false }, { text: 'Señor', hit: true }, { text: ' line', hit: false }]);
  });

  it('stays quick over ten thousand notes and a thousand long conversations', () => {
    const data = seed();
    const words = 'steel beam curing slab notes about the pour and what to check next time '.repeat(5);
    const long = 'a long answer from an assistant that goes on for a while '.repeat(350);
    const notes = Array.from({ length: 11_000 }, (_, i) => ({ ...data.notes[0]!, id: `n${i}`, blocks: [{ id: `b${i}`, kind: 'original' as const, by: i < 10_000 ? 'me' as const : 'ai' as const, text: i < 10_000 ? `Entry ${i} ${words}` : long, at: data.notes[0]!.createdAt }] }));
    const many = { ...data, notes };
    const first = performance.now();
    expect(searchAll(many, 'entry 4321', NOW).found[0]!.id).toBe('n4321');
    const second = performance.now();
    searchAll(many, 'curing wrongg', NOW);
    const third = performance.now();
    console.info(`search: first ${Math.round(second - first)} ms, a misspelled one ${Math.round(third - second)} ms`);
    expect(second - first).toBeLessThan(3000);
  });
});

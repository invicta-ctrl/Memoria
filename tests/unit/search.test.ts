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

  it('does not read a date that is not in the calendar', () => {
    for (const none of ['feb 31', '30 february', 'april 31', 'dec 0', 'june 99']) {
      const asked = readQuery(`steel ${none}`, NOW);
      expect(asked.from, none).toBeUndefined();
      expect(asked.words, none).toContain('steel');
    }
    // The 29th of February is the last one there was.
    expect(readQuery('feb 29', NOW).from).toEqual(new Date(2024, 1, 29));
    expect(readQuery('feb 28', NOW).from).toEqual(new Date(2026, 1, 28));
  });

  it('shows the right line where folding changes a text’s length', () => {
    // Korean syllables fold into two or three letters each, so a place in the folded text is further on.
    const hangul = '한글'.repeat(30);
    expect(lineWith(`${hangul}\nfiller line here\nthe needle is here\nlast one`, ['needle'])).toBe('the needle is here');
    const long = lineWith(`${hangul} ${'before '.repeat(20)}needle ${'after '.repeat(30)}`, ['needle']);
    expect(long).toContain('needle');
    expect(long.length).toBeLessThan(150);
  });

  it('keeps the match in the line where there are no spaces to cut at', () => {
    for (const line of [
      // A long link, or writing with no spaces: none before or after the match.
      `${'a'.repeat(300)}needle${'b'.repeat(300)}`,
      // The next space lies past the match.
      `${'a'.repeat(300)}needle${'b'.repeat(20)} and then some more words here`,
      // The only space before it is far back, and there is none after.
      `see this ${'x'.repeat(200)}needle${'y'.repeat(200)}`,
      `${'漢字'.repeat(150)}needle${'漢字'.repeat(150)}`,
    ]) {
      const shown = lineWith(line, ['needle']);
      expect(shown, line.slice(0, 12)).toContain('needle');
      expect(shown.length).toBeLessThan(150);
    }
    // Where there are spaces it still starts and ends on a word.
    expect(lineWith(`${'before '.repeat(60)}needle ${'after '.repeat(60)}`, ['needle'])).toMatch(/^…before .*needle .* after…$/);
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

describe('a question put in Taglish', () => {
  const notes = () => ['nag-deploy na ako ng worker sa CF', 'the sync fix is in', 'Bought a magnet and a page of stickers'].reduce((data, text) => apply(data, { type: 'note.capture', text, source: 'text' }, NOW), seed());

  it('is read by its telling words, without the Tagalog that holds it together', () => {
    expect(readQuery('yung nag-sync naman dito kasi', NOW)).toMatchObject({ words: ['nag-sync'], small: ['yung', 'naman', 'dito', 'kasi'] });
    expect(readQuery('nag-deploy na ako ng worker', NOW).words).toEqual(['nag-deploy', 'worker']);
    expect(readQuery('magnet page', NOW).words).toEqual(['magnet', 'page']);
  });

  it('never throws a word out: the small ones only weigh less', () => {
    const data = ['Kay Ben ang susi', 'Ben was late', 'US visa interview', 'Visa card arrived'].reduce((all, text) => apply(all, { type: 'note.capture', text, source: 'text' }, NOW), seed());
    // The notes among what is found: a made-up person called Ben is found too, as before.
    const titles = (query: string) => searchAll(data, query, NOW).found.flatMap((f) => (f.kind === 'note' ? [f.title] : []));
    expect(titles('Kay Ben')[0]).toBe('Kay Ben ang susi');
    expect(titles('Kay Ben')).toContain('Ben was late');
    expect(titles('US visa')[0]).toBe('US visa interview');
    expect(titles('US visa')).toContain('Visa card arrived');
    expect(readQuery('US visa', NOW)).toMatchObject({ words: ['visa'], small: ['us'] });
  });

  it('puts an exact match first and adds by a stem only whole words', () => {
    const data = ['page-end totals', 'weekend with a friend', 'end of the sync', 'nag-sync na ako'].reduce((all, text) => apply(all, { type: 'note.capture', text, source: 'text' }, NOW), seed());
    const titles = (query: string) => searchAll(data, query, NOW).found.map((f) => f.title);
    expect(titles('page-end')).toEqual(['page-end totals']);
    expect(titles('nag-sync')).toEqual(['nag-sync na ako', 'end of the sync']);
  });

  it('finds the note whichever way either side wrote the verb', () => {
    const data = notes();
    const first = (query: string) => searchAll(data, query, NOW).found[0]?.title;
    expect(first('deploy worker')).toBe('nag-deploy na ako ng worker sa CF');
    expect(first('nag-sync')).toBe('the sync fix is in');
    expect(first('nagsync pero')).toBe('the sync fix is in');
  });
});

import { describe, expect, it } from 'vitest';
import type { Note } from '../../src/core/types';
import { breakLines, Diary, inDiary, setDay, type Row } from '../../src/regions/notes/diary';
import { angleAt, curl, held, landsOver, movedAt, settle } from '../../src/regions/notes/turn';

/** Every letter is as wide as one. */
const measure = (text: string) => text.length;
const note = (id: string, day: string, text: string, more: Partial<Note> = {}): Note => ({
  id, createdAt: `${day}T0${id.length % 10}:00:00.000Z`, date: day, source: 'text', tags: [], links: [], handles: [],
  blocks: [{ id: `${id}-1`, kind: 'original', by: 'me', text, at: `${day}T08:00:00.000Z` }], ...more,
});
const words = (rows: Row[]) => rows.map((r) => (r.kind === 'gap' ? '' : r.kind === 'label' ? '@' : r.parts.map((p) => p.text).join('')));
const lines = (text: string, width: number) => breakLines(text, width, measure).map(([a, b]) => text.slice(a, b));

describe('setting a page', () => {
  it('keeps words whole and loses none', () => {
    expect(lines('one two three four', 9)).toEqual(['one two', 'three', 'four']);
    expect(lines('', 9)).toEqual([]);
    const long = 'a river ran low under the old bridge and two children raced their bikes along the wall '.repeat(20).trim();
    const set = lines(long, 23);
    expect(set.join(' ')).toBe(long);
    expect(Math.max(...set.map((l) => l.length))).toBeLessThanOrEqual(23);
  });

  it('cuts a word wider than the page between letters, never inside an emoji', () => {
    expect(lines('abcdefghij', 4)).toEqual(['abcd', 'efgh', 'ij']);
    expect(lines('so https://example.com/long then', 8)).toEqual(['so', 'https://', 'example.', 'com/long', 'then']);
    const family = '👨‍👩‍👧';
    for (const line of lines(family.repeat(4), family.length + 1)) expect(line.replaceAll(family, '')).toBe('');
  });

  it('marks tags and links, also one that runs over two lines', () => {
    const [top] = setDay([note('a', '2026-03-10', 'see [[Price sheet]] now')], 11, 8, measure);
    const marked = top!.flatMap((r) => (r.kind === 'text' ? r.parts.filter((p) => p.mark).map((p) => p.text) : []));
    expect(marked.join(' ')).toBe('[[Price sheet]]');
    expect(words(top!).slice(1).join(' ')).toBe('see [[Price sheet]] now');
  });

  it('never starts a half with an empty line or ends one with only the time', () => {
    const notes = Array.from({ length: 12 }, (_, i) => note(`n${i}`, '2026-03-10', `first ${i}\n\nsecond`));
    for (const half of setDay(notes, 20, 5, measure)) {
      expect(half.length).toBeLessThanOrEqual(5);
      expect(half[0]!.kind).not.toBe('gap');
      expect(half.at(-1)!.kind).not.toBe('label');
    }
  });

  it('puts an added thought after the words it was added to, and says so for a recording without words', () => {
    const more = note('a', '2026-03-10', 'first', { blocks: [
      { id: 'a-1', kind: 'original', by: 'me', text: 'first', at: '2026-03-10T08:00:00.000Z' },
      { id: 'a-2', kind: 'thought', by: 'me', text: 'later', at: '2026-03-12T08:00:00.000Z' },
    ] });
    expect(words(setDay([more], 20, 9, measure)[0]!)).toEqual(['@', 'first', '', '@', 'later']);
    const silent = note('v', '2026-03-10', '', { source: 'voice', durationSec: 4 });
    expect(words(setDay([silent], 20, 9, measure)[0]!)).toEqual(['@', 'Waiting for words']);
  });
});

describe('what the diary holds', () => {
  const ai = { id: 'x', kind: 'original', by: 'ai', text: 'an answer', at: '2026-03-10T08:00:00.000Z' } as const;
  it('has the person’s own notes, and neither conversations nor what came from the PC', () => {
    expect(inDiary(note('a', '2026-03-10', 'mine'))).toBe(true);
    expect(inDiary(note('v', '2026-03-10', '', { source: 'voice' }))).toBe(true);
    expect(inDiary(note('cortex-1', '2026-03-10', 'mine, on the PC'))).toBe(false);
    const talk = note('t', '2026-03-10', 'a question');
    expect(inDiary({ ...talk, blocks: [...talk.blocks, ai] })).toBe(false);
  });

  const setting = { width: 20, lines: 4, measure };
  const made = () => new Diary([
    note('b', '2026-03-10', 'second day'), note('a', '2026-03-02', 'word '.repeat(60).trim()), note('cortex-9', '2026-03-05', 'elsewhere'),
  ], '2026-03-11', setting);

  it('turns from page to page and day to day, both ways, and ends with today left empty', () => {
    const diary = made();
    const seen = [diary.at('2026-03-02')];
    for (let next = diary.later(seen[0]!); next; next = diary.later(next)) seen.push(next);
    expect(seen.length).toBeGreaterThan(3);
    expect(seen.at(-1)).toMatchObject({ day: '2026-03-11', blank: true });
    expect(seen.at(-2)).toMatchObject({ day: '2026-03-10', page: 0, pages: 1 });
    expect(new Set(seen.map((s) => s.key)).size).toBe(seen.length);
    const back = [seen.at(-1)!];
    for (let before = diary.earlier(back[0]!); before; before = diary.earlier(before)) back.push(before);
    expect(back.map((s) => s.key).reverse()).toEqual(seen.map((s) => s.key));
  });

  it('opens at the last day written on, and at an empty today where nothing is', () => {
    expect(made().newest).toBe('2026-03-10');
    const empty = new Diary([], '2026-03-11', setting);
    expect(empty.at(empty.newest)).toMatchObject({ blank: true, pages: 1 });
    expect(empty.earlier(empty.at(empty.newest))).toBeNull();
    expect(empty.later(empty.at(empty.newest))).toBeNull();
  });

  it('finds a note’s page, and a page that is gone is the last one left', () => {
    const many = new Diary(Array.from({ length: 9 }, (_, i) => note('n'.repeat(i + 1), '2026-03-10', `entry ${i}`)), '2026-03-10', setting);
    const last = many.pageOf('2026-03-10', 'n'.repeat(9));
    expect(last).toBe(many.at('2026-03-10', Infinity).page);
    expect(many.at('2026-03-10', 99).page).toBe(last);
    expect(many.later(many.at('2026-03-10', Infinity))).toBeNull();
  });
});

describe('turning', () => {
  const heights = [12, 26, 26, 26, 26, 48];
  it('lies flat at both ends and never goes through the page', () => {
    for (const strip of curl(0, heights)) expect(strip).toMatchObject({ z: 0, angle: 0 });
    const over = curl(Math.PI, heights);
    over.forEach((strip, i) => expect(strip.y).toBeCloseTo(-heights.slice(0, i).reduce((a, b) => a + b, 0), 5));
    for (let angle = 0; angle <= Math.PI; angle += 0.05) for (const strip of curl(angle, heights)) {
      expect(strip.z).toBeGreaterThanOrEqual(-1e-9);
      expect(strip.angle).toBeGreaterThanOrEqual(0);
      expect(strip.angle).toBeLessThanOrEqual(Math.PI);
    }
  });

  it('follows the finger there and back', () => {
    for (const moved of [0, 40, 130, 260, 400]) expect(movedAt(angleAt(moved, 200), 200)).toBeCloseTo(moved, 6);
    expect(angleAt(900, 200)).toBe(Math.PI);
    expect(held(Math.PI)).toBeLessThan(0.45);
  });

  it('falls to the nearer side, and a flick carries it over', () => {
    expect([landsOver(1, 0), landsOver(2, 0), landsOver(0.5, 9), landsOver(2.6, -9)]).toEqual([false, true, true, false]);
    for (const [from, speed, to] of [[0, 0, Math.PI], [2.9, 12, Math.PI], [1.2, -8, 0]] as const) {
      let at = { angle: from as number, speed: speed as number, done: false };
      let frames = 0;
      while (!at.done && frames < 120) { at = settle(at.angle, at.speed, to, 1 / 60); frames += 1; }
      expect(at.angle).toBe(to);
      expect(frames).toBeLessThan(75);
    }
  });
});

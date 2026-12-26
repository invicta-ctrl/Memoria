import { describe, expect, it } from 'vitest';
import { lead } from '../../src/core/notes';
import { dueLabel, essentialLoops, loopGroups, parseHours, rail, shortDay, strips } from '../../src/regions/pulse/logic';
import { apply, NOW, seed, TODAY } from './helpers';

describe('pulse', () => {
  it('reads typed hours, and never takes an empty field for zero', () => {
    expect(['', ' ', 'x', '-1', '25'].map(parseHours)).toEqual([null, null, null, null, null]);
    expect(['0', '6.5', '24'].map(parseHours)).toEqual([0, 6.5, 24]);
  });

  it('words a due date relative to today', () => {
    expect(dueLabel('2026-03-10', TODAY)).toBe(`Overdue since ${shortDay('2026-03-10')}`);
    expect(dueLabel(TODAY, TODAY)).toBe('Due today');
    expect(dueLabel('2026-03-12', TODAY)).toBe('Due tomorrow');
    expect(dueLabel('2026-03-20', TODAY)).toBe(`Due ${shortDay('2026-03-20')}`);
  });

  it('keeps only the priority and what is due by tomorrow, three at most', () => {
    const data = apply(seed(), { type: 'priority.set', title: 'Call the lab' });
    const loops = essentialLoops(data, TODAY);
    expect(loops[0]).toMatchObject({ id: 'priority', title: 'Call the lab' });
    expect(loops.length).toBeLessThanOrEqual(3);
    expect(loops.slice(1).every((l) => l.due !== undefined && l.due <= '2026-03-12')).toBe(true);
    expect(loops.length).toBeGreaterThan(1);
  });

  it('builds three 14-day strips that end today', () => {
    const result = strips(seed(), TODAY);
    expect(result.map((s) => s.label)).toEqual(['Habits', 'Sleep', 'Training']);
    for (const strip of result) {
      expect(strip.days).toHaveLength(14);
      expect(strip.days.at(-1)?.day).toBe(TODAY);
    }
  });

  it('groups loops by how soon they are due, and drops empty groups', () => {
    const loops = [{ id: 'a', due: '2026-03-10' }, { id: 'b', due: '2026-03-12' }, { id: 'c', due: '2026-03-18' }, { id: 'd' }];
    expect(loopGroups(loops, TODAY).map((g) => [g.label, g.loops.map((l) => l.id)])).toEqual([['By tomorrow', ['a', 'b']], ['Next 7 days', ['c']], ['Later', ['d']]]);
    expect(loopGroups(loops.slice(3), TODAY).map((g) => g.label)).toEqual(['Later']);
  });

  it('splits today at now, in time order, with what has no time left ahead', () => {
    const data = apply(seed(), { type: 'note.capture', text: 'legs felt heavy', source: 'text' });
    const { past, ahead, now } = rail(data, NOW);
    expect(now).toBe('12:00');
    expect(past.every((i) => i.time <= now)).toBe(true);
    expect(past.map((i) => i.time)).toEqual(past.map((i) => i.time).sort());
    expect(past.some((i) => i.title === 'legs felt heavy' && i.area === 'notes')).toBe(true);
    expect(ahead.some((i) => i.id === 'habits' && i.state === 'later')).toBe(true);
    // Only an unlogged session can be logged from the rail.
    expect([...past, ...ahead].filter((i) => i.log).every((i) => i.state !== 'done')).toBe(true);
  });

  it('gives every rail row the place it goes to', () => {
    const data = apply(seed(), { type: 'note.capture', text: 'legs felt heavy', source: 'text' });
    data.body.meals.push({ ...data.body.meals[0]!, id: 'meal-now', date: TODAY });
    const { past, ahead } = rail(data, NOW);
    const to = (id: string) => [...past, ...ahead].find((i) => i.id === id)?.href;
    expect(to('habits')).toBe('#/rhythm');
    expect(to('meal-now')).toBe('#/body/fuel');
    expect(to('upper-b')).toBe('#/body');
    const note = data.notes.find((n) => lead(n).text === 'legs felt heavy')!;
    expect(to(note.id)).toBe(`#/notes/${note.id}`);
  });

  it('says when a night was not logged', () => {
    const data = { ...seed(), sleep: [] };
    const sleep = strips(data, TODAY)[1]!;
    expect(sleep.summary).toBe('0 of 14 nights at 8 h');
    expect(sleep.days[0]?.text).toContain('no sleep logged');
  });
});

import { describe, expect, it } from 'vitest';
import { derivedVersion, thoughts } from '../../src/core/notes';
import { isAppData } from '../../src/core/data-adapter';
import { dayKey, weekStart } from '../../src/core/dates';
import { calendarItems, consistency, kawingActiveCount, neglectedMuscles, splitFor, weekSets } from '../../src/core/rules';
import { NOW, seed, TODAY } from './helpers';

describe('the sample data', () => {
  const data = seed();

  it('has everything the spec lists', () => {
    expect(isAppData(data)).toBe(true);
    expect(data.rhythm.habits).toHaveLength(10);
    expect(data.people).toHaveLength(15);
    expect(data.people.filter((p) => p.is_self)).toHaveLength(1);
    expect(data.people.every((p) => p.private && p.type === 'person')).toBe(true);
    expect(data.focus.thesisMatrix).toHaveLength(48);
    expect(kawingActiveCount(data)).toBe(3);
    expect(data.notes.length).toBeGreaterThanOrEqual(8);
    expect(data.notes.some((n) => n.source === 'voice' && derivedVersion(n))).toBe(true);
    expect(data.notes.some((n) => thoughts(n).length > 0)).toBe(true);
    expect(data.body.weekly.length).toBeGreaterThanOrEqual(4);
    expect(data.body.monthly).toHaveLength(3);
    expect(data.sleep.at(-1)).toMatchObject({ date: TODAY, hours: 7.5, quality: 'sharp' });
    expect(consistency(data, TODAY, 14)).toHaveLength(14);
  });

  it('follows the weekly split: four runs, five lifts, three BJJ', () => {
    const count = (type: string) => data.body.split.filter((s) => s.type === type).length;
    expect([count('run'), count('lift'), count('bjj')]).toEqual([4, 5, 3]);
    expect(splitFor(data, TODAY).map((s) => s.type)).toEqual(['lift', 'bjj']);
  });

  it('is dated relative to the given day and never ahead of it', () => {
    for (const note of data.notes) expect(note.createdAt <= NOW.toISOString()).toBe(true);
    for (const session of data.body.sessions) expect(session.date < TODAY).toBe(true);
    expect(data.body.weekly.at(-1)?.weekStart).toBe(weekStart(TODAY));
    expect(dayKey(new Date(data.events.at(-1)?.at ?? 0)) <= TODAY).toBe(true);
    expect(neglectedMuscles(weekSets(data, TODAY)).length).toBeGreaterThan(0);
  });

  it('builds a Mind graph with no dangling edges or duplicate ids', () => {
    const ids = new Set(data.mind.nodes.map((n) => n.id));
    expect(ids.size).toBe(data.mind.nodes.length);
    for (const edge of data.mind.edges) expect(ids.has(edge.source) && ids.has(edge.target), edge.id).toBe(true);
    for (const id of ids) expect(data.mind.edges.some((e) => e.source === id || e.target === id) || id.startsWith('hub:'), id).toBe(true);
  });

  it('feeds the calendar with deadlines, workouts, plans and notes', () => {
    const kinds = new Set(calendarItems(data, '2026-03-01', '2026-03-31', TODAY).map((i) => i.kind));
    expect([...kinds].sort()).toEqual(['deadline', 'note', 'planned', 'workout']);
  });
});

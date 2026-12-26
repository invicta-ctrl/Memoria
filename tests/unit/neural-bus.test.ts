import { describe, expect, it } from 'vitest';
import { thoughts } from '../../src/core/notes';
import { applyMemoryEvent, hubId } from '../../src/core/neural-bus';
import { fuelTarget, habitsDoneOn, weekSets } from '../../src/core/rules';
import type { AppData, MemoryEvent } from '../../src/core/types';
import { apply, run, seed, TODAY } from './helpers';

const added = (before: AppData, after: AppData) => ({
  nodes: after.mind.nodes.filter((n) => !before.mind.nodes.some((b) => b.id === n.id)),
  edges: after.mind.edges.filter((e) => !before.mind.edges.some((b) => b.id === e.id)),
});
const habit = (data: AppData, id: string) => data.rhythm.habits.find((h) => h.id === id)?.history.includes(TODAY);

describe('a completed workout', () => {
  const before = seed();
  const sets = Array.from({ length: 4 }, () => ({ exerciseId: 'bench', reps: 6, loadKg: 60 }));
  const after = apply(before, { type: 'workout.complete', sessionType: 'lift', title: 'Upper A', sets, durationMin: 50 });

  it('adds a Mind node linked to the Body hub', () => {
    const { nodes, edges } = added(before, after);
    expect(nodes).toHaveLength(1);
    expect(nodes[0]).toMatchObject({ kind: 'workout', region: 'body', label: 'Upper A' });
    expect(edges).toEqual([expect.objectContaining({ source: nodes[0]?.id, target: hubId('body') })]);
  });

  it('ticks the Train habit once', () => {
    expect(habit(before, 'habit-train')).toBe(false);
    expect(habit(after, 'habit-train')).toBe(true);
    expect(habitsDoneOn(after, TODAY)).toBe(habitsDoneOn(before, TODAY) + 1);
  });

  it('adds the sets to this week’s heatmap', () => {
    expect(weekSets(after, TODAY).chest).toBe(weekSets(before, TODAY).chest + 4);
    expect(weekSets(after, TODAY).triceps).toBe(weekSets(before, TODAY).triceps + 2);
  });

  it('raises the fuel target and never lowers it', () => {
    const rest = { ...before, body: { ...before.body, fuelDays: [] } };
    expect(fuelTarget(rest, TODAY)).toBe(1500);
    const lifted = apply(rest, { type: 'workout.complete', sessionType: 'lift', title: 'Lift', sets, durationMin: 40 });
    expect(fuelTarget(lifted, TODAY)).toBe(1750);
    const rolled = apply(lifted, { type: 'workout.complete', sessionType: 'bjj', title: 'BJJ', sets: [], durationMin: 120 });
    expect(fuelTarget(rolled, TODAY)).toBe(2000);
    expect(fuelTarget(apply(rolled, { type: 'workout.complete', sessionType: 'lift', title: 'Arms', sets, durationMin: 20 }), TODAY)).toBe(2000);
  });

  it('is visible to Pulse', () => expect(after.events.at(-1)).toMatchObject({ kind: 'workout.completed', day: TODAY }));
});

describe('a captured note', () => {
  const before = seed();
  const result = run(before, { type: 'note.capture', text: 'Ask @ana about [[STEELDES]] #cele #brandnew', source: 'text' });
  if (!result.ok) throw new Error(result.error.message);
  const after = result.data;

  it('keeps the parsed tags, links and handles', () => expect(after.notes[0]).toMatchObject({ tags: ['cele', 'brandnew'], links: ['STEELDES'], handles: ['ana'] }));

  it('adds a note node, edges to its tags and the person it mentions', () => {
    const { nodes, edges } = added(before, after);
    expect(nodes.map((n) => n.kind).sort()).toEqual(['note', 'tag']);
    const id = `note:${result.id}`;
    expect(edges.map((e) => e.target).sort()).toEqual(expect.arrayContaining([hubId('notes'), 'person:ana', 'tag:brandnew', 'tag:cele']));
    expect(edges.every((e) => e.source === id)).toBe(true);
  });

  it('ticks the capture habit', () => expect(habit(after, 'habit-capture')).toBe(true));

  it('appends a thought without rewriting the note', () => {
    const next = apply(after, { type: 'note.addThought', noteId: result.id as string, text: 'Second look #later' });
    expect(next.notes[0]?.blocks[0]).toBe(after.notes[0]?.blocks[0]);
    expect(thoughts(next.notes[0]!)).toHaveLength(1);
    expect(next.notes[0]?.tags).toContain('later');
    expect(added(after, next).edges).toEqual(expect.arrayContaining([expect.objectContaining({ kind: 'adds', target: `note:${result.id}` })]));
  });
});

describe('a finished task', () => {
  const before = seed();
  const after = apply(before, { type: 'task.complete', taskId: 'task-steel-1' });

  it('adds a node, ticks deep work and marks the matching priority done', () => {
    expect(added(before, after).nodes).toEqual([expect.objectContaining({ id: 'task:task-steel-1', region: 'focus', pillar: 'academic' })]);
    expect(habit(after, 'habit-deepwork')).toBe(true);
    expect(after.priority?.done).toBe(true);
  });

  it('does not add a second node when finished again', () => {
    const reopened = apply(after, { type: 'task.update', taskId: 'task-steel-1', patch: { status: 'active' } });
    expect(apply(reopened, { type: 'task.complete', taskId: 'task-steel-1' }).mind.nodes).toHaveLength(after.mind.nodes.length);
  });
});

describe('the sleep gate', () => {
  it('ticks only from eight hours, and a correction takes the tick back', () => {
    const short = apply(seed(), { type: 'sleep.log', hours: 6, quality: 'foggy' });
    expect(habit(short, 'habit-sleep')).toBe(false);
    const long = apply(short, { type: 'sleep.log', hours: 8.5, quality: 'sharp' });
    expect(habit(long, 'habit-sleep')).toBe(true);
    expect(habit(apply(long, { type: 'sleep.log', hours: 7, quality: 'ok' }), 'habit-sleep')).toBe(false);
  });
});

describe('applyMemoryEvent', () => {
  it('is idempotent and leaves its input alone', () => {
    const data = seed();
    const copy = structuredClone(data);
    const event: MemoryEvent = { id: 'evt-x', at: '2026-03-11T04:00:00.000Z', day: TODAY, kind: 'note.captured', region: 'notes', refId: 'n-x', title: 'x', pillar: 'mind' };
    const once = applyMemoryEvent(data, event);
    expect(applyMemoryEvent(once, event)).toBe(once);
    expect(data).toEqual(copy);
  });
});

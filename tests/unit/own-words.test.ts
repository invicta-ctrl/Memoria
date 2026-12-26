import { describe, expect, it } from 'vitest';
import type { Command } from '../../src/core/commands';
import type { AppData } from '../../src/core/types';
import { apply, run, seed } from './helpers';

/** One of every command, naming a note wherever a command can. A new command that is not listed fails to compile. */
const EVERY: { [T in Command['type']]: Extract<Command, { type: T }> } = {
  'priority.set': { type: 'priority.set', title: 'x' },
  'priority.toggle': { type: 'priority.toggle', done: true },
  'sleep.log': { type: 'sleep.log', hours: 7, quality: 'ok' },
  'settings.update': { type: 'settings.update', patch: { theme: 'dark' } },
  'note.capture': { type: 'note.capture', text: 'new', source: 'text', derived: 'new, cleaned' },
  'note.addThought': { type: 'note.addThought', noteId: 'note-1', text: 'more' },
  'plan.start': { type: 'plan.start', setup: { id: 'setup', kind: 'setup', date: '2026-03-11', daysPerWeek: 3, equipment: ['none'], last: 'week' }, split: [], exercises: [] },
  'plan.mark': { type: 'plan.mark', mark: { id: 'undo:note-1', kind: 'undo', date: '2026-03-11' } },
  'plan.unmark': { type: 'plan.unmark', markId: 'note-1' },
  'plan.slot': { type: 'plan.slot', splitId: 'upper-a', slot: null },
  'routine.save': { type: 'routine.save', workout: { name: 'x', restSec: 90, items: [{ id: 'i', exerciseId: 'bench', sets: 3, reps: 10 }] }, weekdays: [1] },
  'routine.delete': { type: 'routine.delete', workoutId: 'note-1' },
  'workout.complete': { type: 'workout.complete', sessionType: 'run', title: 'Run', sets: [], durationMin: 30 },
  'workout.edit': { type: 'workout.edit', sessionId: 'note-1', title: 'x', sets: [], durationMin: 1 },
  'workout.remove': { type: 'workout.remove', sessionId: 'note-1' },
  'exercise.save': { type: 'exercise.save', exercise: { name: 'New', primary: ['core'], secondary: [] } },
  'exercise.remove': { type: 'exercise.remove', exerciseId: 'note-1' },
  'meal.log': { type: 'meal.log', name: 'x', kcal: 1, proteinG: 1 },
  'meal.edit': { type: 'meal.edit', mealId: 'note-1', name: 'x', kcal: 1, proteinG: 1 },
  'meal.remove': { type: 'meal.remove', mealId: 'note-1' },
  'fuel.setIntensity': { type: 'fuel.setIntensity', intensity: 'rest' },
  'body.saveSnapshot': { type: 'body.saveSnapshot', snapshot: seed().body.monthly[0]! },
  'habit.toggle': { type: 'habit.toggle', habitId: 'habit-train' },
  'reset.complete': { type: 'reset.complete', minutes: 5 },
  'task.add': { type: 'task.add', projectId: 'steel', title: 'x' },
  'task.complete': { type: 'task.complete', taskId: 'task-steel-1' },
  'task.update': { type: 'task.update', taskId: 'task-steel-1', patch: { title: 'x' } },
  'task.remove': { type: 'task.remove', taskId: 'task-steel-1' },
  'matrix.update': { type: 'matrix.update', cellId: 'note-1', status: 'cast' },
  'person.save': { type: 'person.save', person: { ...seed().people[1]!, name: 'Renamed Fixture' } },
  'agents.setAccess': { type: 'agents.setAccess', write: true },
};

const mine = (data: AppData) => data.notes.flatMap((n) => n.blocks.filter((b) => b.by === 'me').map((b) => JSON.stringify([n.id, b])));

describe('the person\u2019s own words', () => {
  it.each(Object.values(EVERY))('stay exactly as they were through $type', (command) => {
    const data = apply(seed(), { type: 'agents.setAccess', read: true, write: true });
    const result = run(data, command);
    expect(mine(result.ok ? result.data : data)).toEqual(expect.arrayContaining(mine(data)));
  });
});

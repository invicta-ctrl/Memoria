import { describe, expect, it } from 'vitest';
import { UNDO_MS, type Command } from '../../src/core/commands';
import type { AppData } from '../../src/core/types';
import { apply, NOW, run, seed } from './helpers';

/** One of every command, naming a note wherever a command can. A new command that is not listed fails to compile. */
const EVERY: { [T in Command['type']]: Extract<Command, { type: T }> } = {
  'priority.set': { type: 'priority.set', title: 'x' },
  'priority.toggle': { type: 'priority.toggle', done: true },
  'sleep.log': { type: 'sleep.log', hours: 7, quality: 'ok' },
  'settings.update': { type: 'settings.update', patch: { theme: 'dark' } },
  'note.capture': { type: 'note.capture', text: 'new', source: 'text', derived: 'new, cleaned' },
  // Refused for a note that was not just saved; the one it may take back has its own test below.
  'note.undoCapture': { type: 'note.undoCapture', noteId: 'note-1' },
  'note.addThought': { type: 'note.addThought', noteId: 'note-1', text: 'more' },
  'note.setPrivate': { type: 'note.setPrivate', noteId: 'note-1', private: true },
  'living.create': { type: 'living.create', kind: 'topic', title: 'note-1' },
  'living.rename': { type: 'living.rename', pageId: 'note-1', title: 'x' },
  'living.pause': { type: 'living.pause', pageId: 'note-1', paused: true },
  'living.delete': { type: 'living.delete', pageId: 'note-1' },
  'living.correct': { type: 'living.correct', lineId: 'note-1', text: 'x' },
  'living.remove': { type: 'living.remove', lineId: 'note-1' },
  'living.choose': { type: 'living.choose', lineId: 'note-1', use: 'newer' },
  'living.putBack': { type: 'living.putBack', changeId: 'note-1' },
  'living.seen': { type: 'living.seen', pageId: 'note-1' },
  'living.use': { type: 'living.use', pageId: 'note-1', passageId: 'note:note-1:x' },
  'living.refresh': { type: 'living.refresh', pageId: 'note-1', passages: [], gone: [] },
  'living.apply': { type: 'living.apply', pageId: 'note-1', steps: [], read: [] },
  'note.addWords': { type: 'note.addWords', noteId: 'note-1', text: 'heard', by: 'ai' },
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
  'habit.add': { type: 'habit.add', habitId: 'habit-water', by: 0.25 },
  'habit.set': { type: 'habit.set', habitId: 'habit-water', amount: 1 },
  'habit.skip': { type: 'habit.skip', habitId: 'habit-plan', skipped: true },
  'habit.save': { type: 'habit.save', habit: { label: 'x' } },
  'habit.archive': { type: 'habit.archive', habitId: 'habit-plan', archived: true },
  'reset.complete': { type: 'reset.complete', minutes: 5 },
  'task.add': { type: 'task.add', projectId: 'steel', title: 'x' },
  'task.complete': { type: 'task.complete', taskId: 'task-steel-1' },
  'task.progress': { type: 'task.progress', taskId: 'task-steel-1', by: 1 },
  'task.update': { type: 'task.update', taskId: 'task-steel-1', patch: { title: 'x' } },
  'task.remove': { type: 'task.remove', taskId: 'task-steel-1' },
  'matrix.update': { type: 'matrix.update', cellId: 'note-1', status: 'cast' },
  'me.save': { type: 'me.save', me: { nickname: 'x' } },
  'person.save': { type: 'person.save', person: { ...seed().people[1]!, name: 'Renamed Fixture' } },
  'agents.setAccess': { type: 'agents.setAccess', write: true },
  'topic.rename': { type: 'topic.rename', topicId: 'topic-price-sheet', name: 'Prices' },
  'topic.addName': { type: 'topic.addName', topicId: 'topic-price-sheet', name: 'Price list' },
  'topic.removeName': { type: 'topic.removeName', topicId: 'topic-price-sheet', name: 'Price sheet' },
  'topic.merge': { type: 'topic.merge', topicId: 'topic-price-sheet', intoId: 'topic-rca-thesis-matrix' },
  'link.accept': { type: 'link.accept', noteId: 'note-1', to: 'topic:topic-price-sheet', why: 'x' },
  'link.dismiss': { type: 'link.dismiss', noteId: 'note-1', to: 'note:note-2', why: 'x' },
  'link.undo': { type: 'link.undo', linkId: 'link:note-1>topic:topic-price-sheet' },
};

const mine = (data: AppData) => data.notes.flatMap((n) => n.blocks.filter((b) => b.by === 'me').map((b) => JSON.stringify([n.id, b])));

describe('topics and suggested links', () => {
  it('change no note at all', () => {
    const before = seed();
    let data = before;
    for (const type of ['link.accept', 'link.dismiss', 'link.undo', 'topic.addName', 'topic.rename', 'topic.merge'] as const) data = apply(data, EVERY[type]);
    expect(data.notes).toEqual(before.notes);
  });
});

describe('the person\u2019s own words', () => {
  it.each(Object.values(EVERY))('stay exactly as they were through $type', (command) => {
    const data = apply(seed(), { type: 'agents.setAccess', read: true, write: true });
    const result = run(data, command);
    expect(mine(result.ok ? result.data : data)).toEqual(expect.arrayContaining(mine(data)));
  });

  it.each(['ai', 'me'] as const)('stay when words by %s are added to a recording', (by) => {
    const recorded = apply(seed(), { type: 'note.capture', text: '', source: 'voice', durationSec: 3 });
    const noteId = recorded.notes[0]!.id;
    const typed = apply(recorded, { type: 'note.addWords', noteId, text: 'my own', by: 'me' });
    const after = apply(typed, { type: 'note.addWords', noteId, text: 'more', by });
    expect(mine(after)).toEqual(expect.arrayContaining(mine(typed)));
  });

  it('leave with a note only when it is the one just saved', () => {
    const before = seed();
    const capture = (data: AppData, text: string, now = NOW) => {
      const result = run(data, { type: 'note.capture', text, source: 'text' }, now);
      if (!result.ok) throw new Error('not captured');
      return { data: result.data, id: result.id! };
    };
    const one = capture(before, 'first #brandnewtag');
    const undone = apply(one.data, { type: 'note.undoCapture', noteId: one.id });
    expect(undone.notes).toEqual(before.notes);
    expect(undone.mind).toEqual(before.mind);
    expect(undone.events).toEqual(before.events);

    const late = new Date(NOW.getTime() + UNDO_MS + 1);
    expect(run(one.data, { type: 'note.undoCapture', noteId: one.id }, late)).toMatchObject({ ok: false });
    const two = capture(one.data, 'second #brandnewtag');
    expect(run(two.data, { type: 'note.undoCapture', noteId: one.id })).toMatchObject({ ok: false });
    // The tag stays with the first note.
    expect(apply(two.data, { type: 'note.undoCapture', noteId: two.id }).mind).toEqual(one.data.mind);
    const added = apply(one.data, { type: 'note.addThought', noteId: one.id, text: 'more' });
    expect(run(added, { type: 'note.undoCapture', noteId: one.id })).toMatchObject({ ok: false });
  });
});

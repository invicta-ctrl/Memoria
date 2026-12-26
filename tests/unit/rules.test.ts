import { describe, expect, it } from 'vitest';
import { habitStreak } from '../../src/core/habits';
import { KAWING_ACTIVE_LIMIT, kawingActiveCount } from '../../src/core/rules';
import { apply, run, seed, TODAY } from './helpers';

const add = (title: string, projectId = 'kawing') => ({ type: 'task.add', projectId, title }) as const;

describe('Kawing & Co. holds at most four active tasks', () => {
  const three = seed();
  const four = apply(three, add('Fourth'));

  it('starts at three, so the fourth fits and the fifth is refused', () => {
    expect(KAWING_ACTIVE_LIMIT).toBe(4);
    expect(kawingActiveCount(three)).toBe(3);
    expect(kawingActiveCount(four)).toBe(4);
    const fifth = run(four, add('Fifth', 'kawing'));
    expect(fifth).toMatchObject({ ok: false, error: { code: 'task_limit' } });
    if (!fifth.ok) expect(fifth.error.message).toContain('4 active tasks');
  });

  it('refuses to reactivate a finished or parked task past the limit', () => {
    expect(run(four, { type: 'task.update', taskId: 'task-kawing-4', patch: { status: 'active' } })).toMatchObject({ ok: false, error: { code: 'task_limit' } });
    const parked = apply(four, { type: 'task.update', taskId: 'task-kawing-1', patch: { status: 'parked' } });
    const refilled = apply(parked, add('Fifth'));
    expect(run(refilled, { type: 'task.update', taskId: 'task-kawing-1', patch: { status: 'active' } })).toMatchObject({ ok: false });
  });

  it('frees a slot when a task is finished or removed, and counts delegated tasks', () => {
    expect(run(apply(four, { type: 'task.complete', taskId: 'task-kawing-1' }), add('Next')).ok).toBe(true);
    expect(run(apply(four, { type: 'task.remove', taskId: 'task-kawing-3' }), add('Next')).ok).toBe(true);
    expect(four.focus.tasks.find((t) => t.id === 'task-kawing-2')?.delegateTo).toBeTruthy();
  });

  it('allows editing a task while full and does not limit other tracks', () => {
    expect(run(four, { type: 'task.update', taskId: 'task-kawing-1', patch: { delegateTo: 'Ana Example', status: 'active' } }).ok).toBe(true);
    expect(run(four, add('Essay', 'steeldes')).ok).toBe(true);
  });
});

describe('streak', () => {
  it('counts back from today, or from yesterday while today is open', () => {
    const streak = (history: string[], today: string) => habitStreak(seed(), { id: 'x', label: 'x', detail: '', autoTick: [], history }, today);
    expect(streak(['2026-03-09', '2026-03-10', TODAY], TODAY)).toBe(3);
    expect(streak(['2026-03-09', '2026-03-10'], TODAY)).toBe(2);
    expect(streak(['2026-03-08'], TODAY)).toBe(0);
  });
});

describe('invalid input is refused', () => {
  it.each([
    { type: 'note.capture', text: '   ', source: 'text' },
    { type: 'sleep.log', hours: 30, quality: 'ok' },
    { type: 'task.add', projectId: 'kawing', title: '' },
    { type: 'workout.complete', sessionType: 'lift', title: 'x', sets: [{ exerciseId: 'bench', reps: 0, loadKg: 1 }], durationMin: 1 },
    { type: 'meal.log', name: 'x', kcal: -1, proteinG: 0 },
  ] as const)('$type', (command) => expect(run(seed(), command as never)).toMatchObject({ ok: false, error: { code: 'invalid' } }));
});

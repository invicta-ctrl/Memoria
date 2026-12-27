import { describe, expect, it } from 'vitest';
import type { Command } from '../../src/core/commands';
import { readBackup, SCHEMA_VERSION } from '../../src/core/data-adapter';
import { dayShare, finishedByMonth, finishingStreak, onTime, overdue, projectShare, sampleThesis } from '../../src/core/focus';
import type { AppData, Task } from '../../src/core/types';
import { visible } from '../../src/core/visible';
import { apply, run, seed, TODAY } from './helpers';

const find = (data: AppData, id: string) => data.focus.tasks.find((t) => t.id === id)!;
const progress = (data: AppData, fields: { by?: number; amount?: number }, taskId = 'task-steel-1') => apply(data, { type: 'task.progress', taskId, ...fields });
const task = (id: string, more: Partial<Task> = {}): Task => ({ id, projectId: 'steeldes', title: id, status: 'active', createdAt: '2026-03-01T09:00:00.000Z', ...more });
const done = (id: string, day: string, more: Partial<Task> = {}) => task(id, { status: 'done', completedAt: new Date(`${day}T12:00:00`).toISOString(), ...more });

describe('an amount on a task', () => {
  const amount = { target: 12, unit: ' pages ', step: 2 };

  it('is taken by a new task and an edit, all three or none', () => {
    const added = apply(seed(), { type: 'task.add', projectId: 'steeldes', title: 'Read', ...amount });
    expect(added.focus.tasks.at(-1)).toMatchObject({ target: 12, unit: 'pages', step: 2 });
    expect(added.focus.tasks.at(-1)!.amount).toBeUndefined();
    const edited = apply(seed(), { type: 'task.update', taskId: 'task-mste', patch: amount });
    expect(find(edited, 'task-mste')).toMatchObject({ target: 12, unit: 'pages', step: 2, status: 'active' });
    const cleared = apply(progress(seed(), { by: 1 }), { type: 'task.update', taskId: 'task-steel-1', patch: { target: null, unit: null, step: null } });
    for (const key of ['target', 'unit', 'step', 'amount']) expect(find(cleared, 'task-steel-1')).not.toHaveProperty(key);
  });

  it('is refused with a habit’s limits, and in part', () => {
    const bad: [number, string, number][] = [[0, 'x', 1], [100_001, 'x', 1], [5, 'x', 0], [5, 'x', 6], [5, ' ', 1], [5, 'thirteen char', 1]];
    for (const [target, unit, step] of bad) expect(run(seed(), { type: 'task.add', projectId: 'steeldes', title: 'T', target, unit, step }).ok).toBe(false);
    for (const command of [
      { type: 'task.add', projectId: 'steeldes', title: 'T', target: 5 },
      { type: 'task.update', taskId: 'task-mste', patch: { unit: 'pages' } },
      { type: 'task.update', taskId: 'task-steel-1', patch: { target: null, unit: 'pages', step: 1 } },
    ] satisfies Command[]) expect(run(seed(), command)).toMatchObject({ ok: false, error: { message: 'An amount needs a target, a unit and a step.' } });
  });

  it('adds, takes away down to 0 and sets, two devices adding up in either order', () => {
    const one = progress(seed(), { by: 2 });
    expect(find(one, 'task-steel-1').amount).toBe(5);
    expect(find(progress(one, { by: -9 }), 'task-steel-1')).not.toHaveProperty('amount');
    expect(find(progress(seed(), { amount: 1.239 }), 'task-steel-1').amount).toBe(1.24);
    const a = progress(progress(seed(), { by: 1 }), { by: 2 });
    const b = progress(progress(seed(), { by: 2 }), { by: 1 });
    expect(find(a, 'task-steel-1').amount).toBe(find(b, 'task-steel-1').amount);
  });

  it('is refused without a target, on a task that is not open, or without one clear number', () => {
    for (const [taskId, fields] of [['task-mste', { by: 1 }], ['task-kawing-4', { by: 1 }], ['task-steel-1', {}], ['task-steel-1', { by: 1, amount: 2 }], ['task-steel-1', { by: 0 }], ['task-steel-1', { by: Number.NaN }], ['task-steel-1', { amount: -1 }], ['task-steel-1', { amount: 100_001 }], ['gone', { by: 1 }]] as const) {
      expect(run(seed(), { type: 'task.progress', taskId, ...fields }).ok).toBe(false);
    }
  });

  it('finishes the task at its target, the way finishing does, and undo opens it again', () => {
    const before = seed();
    const after = progress(before, { by: 5 });
    expect(find(after, 'task-steel-1')).toMatchObject({ status: 'done', amount: 8 });
    expect(find(after, 'task-steel-1').completedAt).toBeDefined();
    expect(after.mind.nodes.some((n) => n.id === 'task:task-steel-1')).toBe(true);
    expect(after.priority).toMatchObject({ taskId: 'task-steel-1', done: true });
    expect(after.rhythm.habits.find((h) => h.id === 'habit-deepwork')!.history).toContain(TODAY);
    const reopened = apply(after, { type: 'task.update', taskId: 'task-steel-1', patch: { status: 'active' } });
    expect(find(progress(reopened, { by: -5 }), 'task-steel-1')).toMatchObject({ status: 'active', amount: 3 });
    expect(find(reopened, 'task-steel-1')).not.toHaveProperty('completedAt');
  });

  const aim = (data: AppData, target: number, taskId = 'task-steel-1') => apply(data, { type: 'task.update', taskId, patch: { target, unit: 'problems', step: 1 } });
  const reopen = (taskId: string): Command => ({ type: 'task.update', taskId, patch: { status: 'active', target: 8, unit: 'problems', step: 1 } });

  it.each([['equal to', 3], ['below', 2]])('finishes when its target is lowered %s what is done, and comes back with the old one', (_, target) => {
    const after = aim(seed(), target);
    expect(find(after, 'task-steel-1')).toMatchObject({ status: 'done', amount: 3, target });
    expect(find(after, 'task-steel-1').completedAt).toBeDefined();
    expect(after.mind.nodes.some((n) => n.id === 'task:task-steel-1')).toBe(true);
    expect(after.priority).toMatchObject({ taskId: 'task-steel-1', done: true });
    const back = apply(after, reopen('task-steel-1'));
    expect(find(back, 'task-steel-1')).toMatchObject({ status: 'active', amount: 3, target: 8 });
    expect(find(back, 'task-steel-1')).not.toHaveProperty('completedAt');
    // Raising it again is no reason to finish.
    expect(find(aim(back, 12), 'task-steel-1')).toMatchObject({ status: 'active', amount: 3, target: 12 });
  });

  it('stays open unless a target is lowered to what is done', () => {
    expect(find(aim(seed(), 4), 'task-steel-1').status).toBe('active');
    // Reopened at its target: saving it as it is, or raising it, leaves it open.
    const atTarget = apply(aim(seed(), 3), { type: 'task.update', taskId: 'task-steel-1', patch: { status: 'active' } });
    for (const target of [3, 5]) expect(find(aim(atTarget, target), 'task-steel-1').status).toBe('active');
    const parked = apply(seed(), { type: 'task.update', taskId: 'task-steel-1', patch: { status: 'parked', target: 2, unit: 'problems', step: 1 } });
    expect(find(parked, 'task-steel-1').status).toBe('parked');
  });

  it('refuses the way back from a lowered target while Kawing is full', () => {
    let data = apply(seed(), { type: 'task.add', projectId: 'kawing', title: 'Count stock', target: 8, unit: 'problems', step: 1 });
    const id = data.focus.tasks.at(-1)!.id;
    data = aim(progress(data, { by: 6 }, id), 5, id);
    expect(find(data, id).status).toBe('done');
    data = apply(data, { type: 'task.add', projectId: 'kawing', title: 'Next' });
    expect(run(data, reopen(id))).toMatchObject({ ok: false, error: { code: 'task_limit' } });
    expect(find(data, id)).toMatchObject({ status: 'done', target: 5 });
  });

  it('keeps Kawing at four: finishing by amount frees a place, and reopening into a full list is refused', () => {
    let data = apply(seed(), { type: 'task.add', projectId: 'kawing', title: 'Count stock', target: 2, unit: 'boxes', step: 1 });
    const id = data.focus.tasks.at(-1)!.id;
    expect(run(data, { type: 'task.add', projectId: 'kawing', title: 'Fifth', target: 2, unit: 'boxes', step: 1 })).toMatchObject({ ok: false, error: { code: 'task_limit' } });
    data = progress(data, { by: 2 }, id);
    data = apply(data, { type: 'task.add', projectId: 'kawing', title: 'Next' });
    expect(run(data, { type: 'task.update', taskId: id, patch: { status: 'active' } })).toMatchObject({ ok: false, error: { code: 'task_limit' } });
  });
});

describe('Focus’s derived values', () => {
  const tasks = [
    done('early', '2026-03-09', { due: '2026-03-10' }),
    done('late', '2026-03-11', { due: '2026-03-10' }),
    task('open', { due: '2026-03-10' }),
    task('parked', { due: '2026-03-10', status: 'parked' }),
    done('undated', '2026-03-10'),
  ];

  it('gives a day the share of what was due then and finished by the end of it', () => {
    expect(dayShare(tasks, '2026-03-10')).toEqual({ done: 1, due: 3, share: 1 / 3 });
    expect(dayShare(tasks, '2026-03-12')).toEqual({ done: 0, due: 0, share: null });
  });

  it('gives a project the finished out of all but the parked', () => {
    expect(projectShare(tasks)).toEqual({ done: 3, total: 4, share: 0.75 });
    expect(projectShare([])).toEqual({ done: 0, total: 0, share: 0 });
  });

  it('counts overdue, on time and days in a row, and invents no percent', () => {
    expect(overdue(tasks, TODAY).map((t) => t.id)).toEqual(['open']);
    expect(onTime(tasks.filter((t) => t.status === 'done'))).toBe(50);
    expect(onTime([done('undated', '2026-03-10')])).toBeNull();
    // 9, 10 and 11 March; today still open does not break it.
    expect(finishingStreak(tasks, TODAY)).toBe(3);
    expect(finishingStreak(tasks, '2026-03-12')).toBe(3);
    expect(finishingStreak(tasks, '2026-03-13')).toBe(0);
    expect(finishingStreak([], TODAY)).toBe(0);
  });

  it('counts each month from the first finish to this one', () => {
    const months = finishedByMonth([done('a', '2026-01-31'), done('b', '2026-03-01')], 2026, TODAY);
    expect(months.slice(0, 4)).toEqual([1, 0, 1, null]);
    expect(finishedByMonth([done('a', '2026-02-01')], 2026, TODAY)[0]).toBeNull();
    expect(finishedByMonth([], 2026, TODAY).every((n) => n === null)).toBe(true);
  });
});

describe('the sample thesis', () => {
  const edit = (data: AppData, id: string, patch: Partial<Task>): AppData => ({ ...data, focus: { ...data.focus, tasks: data.focus.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)) } });

  it('counts the untouched sample records, finished out of all', () => {
    const found = sampleThesis(seed())!;
    expect(found.project.name).toBe('RCA Thesis');
    expect(projectShare(found.tasks)).toMatchObject({ done: 1, total: 3 });
    // A device that got the sample before the finished one was in it shows none finished.
    const older = seed();
    older.focus.tasks = older.focus.tasks.filter((t) => t.id !== 'task-rca-3');
    expect(projectShare(sampleThesis(older)!.tasks)).toMatchObject({ done: 0, total: 2 });
  });

  it('is left out whole once anything in it was made or changed, and stays saved and hidden', () => {
    const data = seed();
    const changed: AppData[] = [
      apply(data, { type: 'task.update', taskId: 'task-rca-1', patch: { title: 'My own cylinders' } }),
      apply(data, { type: 'task.update', taskId: 'task-rca-2', patch: { delegateTo: 'Ana Example' } }),
      apply(data, { type: 'task.update', taskId: 'task-rca-1', patch: { due: '2026-04-01' } }),
      apply(data, { type: 'task.update', taskId: 'task-rca-2', patch: { due: null } }),
      apply(data, { type: 'task.update', taskId: 'task-rca-2', patch: { status: 'parked' } }),
      apply(data, { type: 'task.complete', taskId: 'task-rca-1' }),
      apply(data, { type: 'task.update', taskId: 'task-rca-1', patch: { target: 12, unit: 'moulds', step: 1 } }),
      apply(data, { type: 'task.add', projectId: 'rca-thesis', title: 'Mine' }),
      apply(data, { type: 'task.remove', taskId: 'task-rca-2' }),
      edit(data, 'task-rca-1', { projectId: 'steeldes' }),
    ];
    for (const next of changed) {
      expect(sampleThesis(next)).toBeNull();
      expect(next.focus.projects.some((p) => p.id === 'rca-thesis')).toBe(true);
      expect(visible(next).focus.tasks.some((t) => t.projectId === 'rca-thesis')).toBe(false);
    }
  });

  it('adds nothing to the screens or the Mind outside Focus', () => {
    const data = seed();
    expect(visible(data).focus.tasks.some((t) => t.id === 'task-rca-3')).toBe(false);
    expect(data.mind.nodes.some((n) => n.refId?.startsWith('task-rca'))).toBe(false);
    expect(data.events.some((e) => e.refId.startsWith('task-rca'))).toBe(false);
  });
});

it('opens data saved by the version before amounts, unchanged', () => {
  const data = seed();
  data.focus.tasks = data.focus.tasks.map(({ target: _, unit: _unit, step: _step, amount: _amount, ...t }) => t);
  const opened = readBackup(JSON.stringify({ version: SCHEMA_VERSION, data }));
  expect(opened.ok && opened.data.focus.tasks).toEqual(data.focus.tasks);
});

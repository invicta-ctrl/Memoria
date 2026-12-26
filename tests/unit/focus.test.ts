import { describe, expect, it } from 'vitest';
import { cylinderSummary, dayInMonth, dueLabel, itemsByDay, monthGrid, nextDue, parseStrength, projectState } from '../../src/regions/focus/logic';
import { calendarItems, kawingActiveCount } from '../../src/core/rules';
import { apply, run, seed, TODAY } from './helpers';

describe('next due', () => {
  it('takes the earliest active task with a date and counts the days to it', () => {
    const tasks = seed().focus.tasks;
    expect(nextDue(tasks, TODAY)).toMatchObject({ days: 1 });
    const [first] = tasks.filter((t) => t.status === 'active');
    expect(nextDue([{ ...first!, due: '2026-03-09' }], TODAY)).toMatchObject({ days: -2 });
    expect(nextDue([{ ...first!, status: 'parked' }], TODAY)).toBeUndefined();
  });
});

it('words a project by its active tasks, flagging an overdue one', () => {
  const [task] = seed().focus.tasks.filter((t) => t.status === 'active');
  const later = { ...task!, due: '2026-03-20' };
  expect(projectState([later, { ...task!, due: TODAY }], TODAY)).toEqual({ text: '2 active · Due today', late: false });
  expect(projectState([{ ...task!, due: '2026-03-09' }], TODAY)).toMatchObject({ text: expect.stringContaining('Overdue since'), late: true });
  const { due: _, ...undated } = task!;
  expect(projectState([undated], TODAY)).toEqual({ text: '1 active · No due date', late: false });
  expect(projectState([{ ...task!, status: 'parked' }], TODAY)).toEqual({ text: 'No active tasks', late: false });
});

describe('month grid', () => {
  it('pads whole Monday-first weeks around every day of the month', () => {
    // 1 March 2026 is a Sunday, so it closes the first week.
    const march = monthGrid('2026-03');
    expect(march.slice(0, 7)).toEqual([null, null, null, null, null, null, '2026-03-01']);
    expect(march.length % 7).toBe(0);
    expect(march.filter(Boolean)).toHaveLength(31);
    expect(monthGrid('2027-02')).toHaveLength(28);
    expect(monthGrid('2028-02').filter(Boolean)).toHaveLength(29);
  });

  it('selects today in its own month and the 1st elsewhere, across years', () => {
    expect(dayInMonth('2026-03-31', -1, TODAY)).toBe('2026-02-01');
    expect(dayInMonth('2026-02-01', 1, TODAY)).toBe(TODAY);
    expect(dayInMonth('2026-12-15', 1, TODAY)).toBe('2027-01-01');
  });
});

it('words a due date against today', () => {
  expect(dueLabel(TODAY, TODAY)).toBe('Due today');
  expect(dueLabel('2026-03-12', TODAY)).toBe('Due tomorrow');
  expect(dueLabel('2026-03-09', TODAY)).toMatch(/^Overdue since /);
});

describe('thesis matrix', () => {
  const cells = seed().focus.thesisMatrix;
  const at = (mix: number, age: number) => cells.filter((c) => c.rcaPercent === mix && c.ageDays === age);

  it('has 4 specimens in each of the 12 cells of 0, 25, 50 and 75 percent', () => {
    expect(cells).toHaveLength(48);
    for (const mix of [0, 25, 50, 75]) for (const age of [7, 14, 28]) expect(at(mix, age)).toHaveLength(4);
  });

  it('averages tested cylinders only', () => {
    expect(cylinderSummary(at(0, 7))).toMatchObject({ tested: 4, total: 4, meanMpa: 17.5 });
    expect(cylinderSummary(at(0, 28))).toMatchObject({ tested: 0, meanMpa: null, detail: 'Planned' });
    const reopened = at(0, 7).map((c, i) => (i === 0 ? { ...c, status: 'cast' as const } : c));
    expect(cylinderSummary(reopened)).toMatchObject({ tested: 3, meanMpa: 17.6 });
  });

  it('reads a typed strength', () => {
    expect(parseStrength(' ')).toBeUndefined();
    expect(parseStrength('18.5')).toBe(18.5);
    expect(parseStrength('201')).toBeNull();
    expect(parseStrength('-1')).toBeNull();
    expect(parseStrength('abc')).toBeNull();
  });
});

it('refuses a fifth active Kawing task, delegated or not, with a message to show', () => {
  const four = apply(seed(), { type: 'task.add', projectId: 'kawing', title: 'Fourth', delegateTo: 'Ana Example' });
  expect(kawingActiveCount(four)).toBe(4);
  expect(four.focus.tasks.at(-1)?.delegateTo).toBe('Ana Example');
  const fifth = run(four, { type: 'task.add', projectId: 'kawing', title: 'Fifth' });
  expect(fifth).toMatchObject({ ok: false, error: { code: 'task_limit', message: expect.stringContaining('4 active tasks') } });
});

it('groups deadlines, workouts and notes by day', () => {
  const data = seed();
  const days = itemsByDay(calendarItems(data, '2026-03-01', '2026-03-31', TODAY));
  expect(days.get('2026-03-12')?.map((i) => i.kind)).toContain('deadline');
  const kinds = new Set([...days.values()].flat().map((i) => i.kind));
  expect([...kinds].sort()).toEqual(['deadline', 'note', 'planned', 'workout']);
});

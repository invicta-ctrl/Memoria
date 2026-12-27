import { describe, expect, it } from 'vitest';
import { cylinderSummary, dayInMonth, dayWord, dueSentence, itemsByDay, monthGrid, nextDue, parseStrength, sideDue, taskLine, todayList, unitFor } from '../../src/regions/focus/logic';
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

describe('the words', () => {
  const [task] = seed().focus.tasks.filter((t) => t.status === 'active');
  const due = (day: string) => ({ ...task!, due: day, target: undefined, amount: undefined });

  it('says a day from today: near days by name, far ones by date', () => {
    expect(['2026-03-11', '2026-03-12', '2026-03-10', '2026-03-16', '2026-03-06', '2026-03-18', '2026-03-04'].map((d) => dayWord(d, TODAY))).toEqual(['today', 'tomorrow', 'yesterday', 'Monday', 'Friday', '18 Mar', '4 Mar']);
  });

  it('puts who, when and how far under a task, and flags an overdue one', () => {
    expect(taskLine({ ...due('2026-03-16'), target: 8, amount: 3 }, 'STEELDES', TODAY)).toEqual({ text: 'STEELDES, Monday, 3 of 8', late: false });
    expect(taskLine(due('2026-03-09'), 'STEELDES', TODAY)).toEqual({ text: 'STEELDES, was due Monday', late: true });
    expect(taskLine({ ...due('2026-03-12'), delegateTo: 'Ana Example' }, 'Kawing & Co.', TODAY).text).toBe('With Ana Example, tomorrow');
    const { due: _, ...undated } = due(TODAY);
    expect(taskLine(undated, 'CELE HGE', TODAY).text).toBe('CELE HGE');
    expect(taskLine({ ...undated, status: 'parked' }, 'CELE HGE', TODAY).text).toBe('CELE HGE, parked');
    const at = new Date(2026, 2, 11, 9, 40).toISOString();
    expect(taskLine({ ...due(TODAY), status: 'done', completedAt: at }, 'Kawing & Co.', TODAY).text.replace(/\s/g, ' ')).toBe('Kawing & Co., finished 9:40 AM');
    expect(taskLine({ ...due(TODAY), status: 'done', completedAt: at }, 'Kawing & Co.', '2026-03-12').text).toBe('Kawing & Co., finished yesterday');
  });

  it('says one of a unit in the singular', () => {
    expect(['problems', 'batches', 'boxes', 'classes', 'pages', 'glass', 'min', 'L'].map((u) => unitFor(u, 1))).toEqual(['problem', 'batch', 'box', 'class', 'page', 'glass', 'min', 'L']);
    expect(unitFor('problems', 2)).toBe('problems');
  });

  it('counts the days under a task’s own title and at a project’s side', () => {
    expect(dueSentence(due('2026-03-13'), TODAY)).toBe('due Friday, in 2 days');
    expect(dueSentence(due('2026-03-12'), TODAY)).toBe('due tomorrow');
    expect(dueSentence(due('2026-03-09'), TODAY)).toBe('was due Monday, 2 days ago');
    expect(sideDue([due('2026-03-20'), due(TODAY)], TODAY)).toBe('Due today');
    expect(sideDue([due('2026-03-16')], TODAY)).toBe('Mon');
    expect(sideDue([due('2026-03-09')], TODAY)).toBe('Overdue');
    // A missed day does not hide what comes next.
    expect(sideDue([due('2026-03-09'), due('2026-03-16')], TODAY)).toBe('Mon');
    expect(sideDue([{ ...due(TODAY), status: 'parked' }], TODAY)).toBeUndefined();
  });

  it('lists the open tasks by due date, undated last, then what was finished today', () => {
    const list = todayList([
      { ...due('2026-03-12'), id: 'next' },
      { ...task!, id: 'undated', due: undefined },
      { ...due('2026-03-09'), id: 'late' },
      { ...task!, id: 'just', status: 'done', completedAt: new Date(2026, 2, 11, 9).toISOString() },
      { ...task!, id: 'before', status: 'done', completedAt: new Date(2026, 2, 10, 9).toISOString() },
      { ...task!, id: 'parked', status: 'parked' },
    ], TODAY);
    expect(list.map((t) => t.id)).toEqual(['late', 'next', 'undated', 'just']);
  });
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

// Sample data for the Phase 0 shell. Everything here is made up: the people, notes, meals, numbers and devices.
// Dates are computed from `now`, so the sample always looks current.
import { addDays, dayKey, fromDayKey, lastDays, monthKey, weekday, weekStart } from './dates';
import { withMap } from './mind-map';
import { addToMind, emptyMind, personNode } from './neural-bus';
import { lead, thoughts } from './notes';
import { parseInput } from './parse-input';
import { CARDIO_MUSCLES, emptyMuscleSets, FUEL_TARGETS, muscleSets, sessionLoad, SLEEP_GATE_HOURS } from './rules';
import { MUSCLE_GROUPS } from './types';
import { linkWorkouts } from './workouts';
import type { AppData, DayIntensity, DayKey, Exercise, FuelDay, Habit, HabitLog, MatrixCell, MealEntry, MealUsual, MemoryEvent, MindState, MuscleGroup, Note, Person, Pillar, PlannedExercise, Project, RcaPercent, Ring, SleepLog, SplitSession, Task, TextBlock, WeeklyBodySnapshot, WorkoutSession } from './types';

const exercise = (id: string, name: string, primary: MuscleGroup[], secondary: MuscleGroup[] = []): Exercise => ({ id, name, primary, secondary });

const EXERCISES: Exercise[] = [
  exercise('squat', 'Back squat', ['quads', 'glutes'], ['core', 'hamstrings']),
  exercise('bench', 'Bench press', ['chest'], ['triceps', 'shoulders']),
  exercise('deadlift', 'Deadlift', ['back', 'hamstrings'], ['glutes', 'forearms']),
  exercise('press', 'Overhead press', ['shoulders'], ['triceps', 'core']),
  exercise('row', 'Barbell row', ['back'], ['biceps', 'forearms']),
  exercise('pullup', 'Pull-up', ['back', 'biceps'], ['forearms']),
  exercise('incline', 'Incline dumbbell press', ['chest'], ['shoulders', 'triceps']),
  exercise('rdl', 'Romanian deadlift', ['hamstrings', 'glutes'], ['back']),
  exercise('lunge', 'Walking lunge', ['quads', 'glutes'], ['hamstrings']),
  exercise('curl', 'Dumbbell curl', ['biceps'], ['forearms']),
  exercise('pushdown', 'Triceps pushdown', ['triceps']),
  exercise('lateral', 'Lateral raise', ['shoulders']),
  exercise('plank', 'Weighted plank', ['core']),
];

const lifts = (...list: [string, number, number, number?][]): PlannedExercise[] => list.map(([exerciseId, sets, reps, loadKg]) => ({ exerciseId, sets, reps, ...(loadKg === undefined ? {} : { loadKg }) }));

const lift = (id: string, weekdayNumber: number, time: string, title: string, exercises: PlannedExercise[]): SplitSession => ({ id, weekday: weekdayNumber, time, type: 'lift', title, exercises, intensity: 'moderate' });
const run = (id: string, weekdayNumber: number, time: string, title: string, kind: 'easy' | 'tempo' | 'intervals' | 'long', distanceKm: number): SplitSession => ({ id, weekday: weekdayNumber, time, type: 'run', title, exercises: [], run: { kind, distanceKm }, intensity: distanceKm >= 10 ? 'heavy' : 'moderate' });
const bjj = (id: string, weekdayNumber: number): SplitSession => ({ id, weekday: weekdayNumber, time: '18:00', type: 'bjj', title: 'BJJ, 6 to 8 PM', exercises: [], intensity: 'heavy' });

// Four runs, Upper A, B and C, Lower A and B, and BJJ on Monday, Wednesday and Friday.
const SPLIT: SplitSession[] = [
  lift('upper-a', 1, '07:00', 'Upper A', lifts(['bench', 4, 6, 60], ['row', 4, 8, 55], ['incline', 3, 10, 20], ['curl', 3, 12, 10], ['pushdown', 3, 12, 20])),
  bjj('bjj-mon', 1),
  run('run-easy', 2, '06:00', 'Easy run', 'easy', 5),
  lift('lower-a', 2, '17:00', 'Lower A', lifts(['squat', 4, 6, 80], ['rdl', 3, 8, 70], ['lunge', 3, 10, 16], ['plank', 3, 1, 10])),
  lift('upper-b', 3, '07:00', 'Upper B', lifts(['press', 4, 6, 40], ['pullup', 4, 8, 0], ['incline', 3, 10, 20], ['lateral', 3, 15, 8])),
  bjj('bjj-wed', 3),
  run('run-tempo', 4, '06:00', 'Tempo run', 'tempo', 7),
  lift('lower-b', 4, '17:00', 'Lower B', lifts(['deadlift', 4, 5, 100], ['lunge', 3, 10, 16], ['squat', 3, 8, 65], ['plank', 3, 1, 10])),
  lift('upper-c', 5, '07:00', 'Upper C', lifts(['bench', 3, 8, 55], ['pullup', 3, 8, 0], ['press', 3, 8, 35], ['curl', 3, 12, 10])),
  bjj('bjj-fri', 5),
  run('run-intervals', 6, '06:00', 'Interval run', 'intervals', 6),
  run('run-long', 0, '05:30', 'Long run', 'long', 12),
];

const USUALS: MealUsual[] = [
  { id: 'usual-silog', name: 'Tapsilog, half rice', kcal: 520, proteinG: 32 },
  { id: 'usual-adobo', name: 'Chicken adobo and rice', kcal: 610, proteinG: 42 },
  { id: 'usual-shake', name: 'Whey and banana shake', kcal: 260, proteinG: 30 },
  { id: 'usual-eggs', name: 'Three boiled eggs', kcal: 230, proteinG: 19 },
  { id: 'usual-oats', name: 'Oats with yogurt', kcal: 380, proteinG: 22 },
];

const HABITS: [string, string, string, Habit['autoTick'], Partial<Habit>][] = [
  ['habit-sleep', 'Sleep 8 hours', 'In bed early enough for the full 8 hours', ['sleep.logged'], { icon: 'moon' }],
  ['habit-train', 'Train', 'Lift, run or roll', ['workout.completed'], { icon: 'barbell' }],
  ['habit-water', 'Drink water', 'More on hot days', [], { icon: 'drop', target: 3, unit: 'L', step: 0.25 }],
  ['habit-read', 'Read', 'Something not for school', [], { icon: 'book', target: 20, unit: 'min', step: 5 }],
  ['habit-study', 'CELE review', 'One problem set', [], { icon: 'study', target: 5, unit: 'problems', step: 1, days: [1, 2, 3, 4, 5, 6] }],
  ['habit-capture', 'Capture one note', 'Before the thought goes', ['note.captured', 'note.thought_added'], { icon: 'note' }],
  ['habit-fuel', 'Fuel to target', 'Log what you eat', ['meal.logged'], { icon: 'fork-knife' }],
  ['habit-deepwork', 'One deep work block', 'Finish something that matters', ['task.completed'], { icon: 'focus', days: [1, 2, 3, 4, 5] }],
  ['habit-reset', 'Mental reset', 'A few quiet minutes', ['reset.completed'], { icon: 'wind' }],
  ['habit-plan', 'Plan tomorrow', 'Name the one priority', [], { icon: 'list' }],
];

/** Made-up amounts and skips, as days before today. An amount under the target, or a skip, leaves that day not done. */
const HABIT_LOGS: [string, number, number | 'skip'][] = [
  ['habit-water', 0, 1.75],
  ['habit-read', 0, 5],
  ['habit-study', 0, 4],
  ['habit-water', 3, 'skip'],
  ['habit-read', 3, 10],
  ['habit-water', 9, 2],
  ['habit-study', 12, 3],
];

function buildHabitLogs(today: DayKey): HabitLog[] {
  return HABIT_LOGS.map(([habitId, ago, value]) => {
    const date = addDays(today, -ago);
    return { id: `${habitId}:${date}`, habitId, date, ...(value === 'skip' ? { skipped: true } : { amount: value }) };
  });
}

const PROJECTS: Project[] = [
  { id: 'steeldes', track: 'academic', name: 'STEELDES', description: 'Steel design course' },
  { id: 'cele-mste', track: 'academic', name: 'CELE MSTE', description: 'Mathematics, surveying and transportation' },
  { id: 'cele-hge', track: 'academic', name: 'CELE HGE', description: 'Hydraulics and geotechnical engineering' },
  { id: 'cele-psad', track: 'academic', name: 'CELE PSAD', description: 'Structural design and construction' },
  { id: 'rca-thesis', track: 'academic', name: 'RCA Thesis', description: '48 cylinders with recycled concrete aggregate' },
  { id: 'kawing', track: 'kawing', name: 'Kawing & Co.', description: 'At most four active tasks' },
  { id: 'astral', track: 'astral', name: 'Astral', description: 'Pointers to the suite' },
];

// id, project, title, days from today until due (null for none), status, delegate, amount
const TASKS: [string, string, string, number | null, Task['status'], string?, Partial<Task>?][] = [
  ['task-steel-1', 'steeldes', 'Beam design problem set', 2, 'active', undefined, { target: 8, unit: 'problems', step: 1, amount: 3 }],
  ['task-steel-2', 'steeldes', 'Read the connections chapter', 6, 'active'],
  ['task-mste', 'cele-mste', 'Surveying mock exam', 4, 'active'],
  ['task-hge', 'cele-hge', 'Open channel flow drill', 9, 'active'],
  ['task-psad', 'cele-psad', 'RC column review', 12, 'active'],
  ['task-rca-1', 'rca-thesis', 'Cure the next cylinder batch', 1, 'active'],
  ['task-rca-2', 'rca-thesis', 'Draft the methodology section', 14, 'active'],
  ['task-kawing-1', 'kawing', 'Send the sample quotation', 1, 'active'],
  ['task-kawing-2', 'kawing', 'Photograph the sample stock', 5, 'active', 'Ben Sample-Cruz'],
  ['task-kawing-3', 'kawing', 'Update the price sheet', 8, 'active'],
  ['task-kawing-4', 'kawing', 'File last month receipts', null, 'done'],
  // Focus's thesis row is drawn from the sample thesis records alone; core/focus.ts knows them by id.
  ['task-rca-3', 'rca-thesis', 'Prepare the cylinder moulds', -2, 'done'],
];

// name, ring, closeness, handle, groups
const PEOPLE: [string, string, Ring, number | undefined, string | undefined, string[]][] = [
  ['me', 'Me', 'self', undefined, undefined, []],
  ['mara', 'Mara Sample', 'family', 9, 'mara', ['family']],
  ['nilo', 'Nilo Sample', 'family', 9, 'nilo', ['family']],
  ['lia', 'Lia Sample', 'family', 8, 'lia', ['family']],
  ['lola', 'Lola Sample', 'family', 8, undefined, ['family']],
  ['ana', 'Ana Example', 'best_friend', 9, 'ana', ['school']],
  ['ben', 'Ben Sample-Cruz', 'best_friend', 8, 'ben', ['kawing']],
  ['carlo', 'Carlo Example', 'friend', 6, 'carlo', ['school']],
  ['dana', 'Dana Placeholder', 'friend', 5, 'dana', ['school']],
  ['eli', 'Eli Fixture', 'bjj_partner', 6, 'eli', ['bjj']],
  ['fran', 'Fran Mockup', 'bjj_partner', 5, 'fran', ['bjj']],
  ['gio', 'Gio Testcase', 'colleague', 4, 'gio', ['kawing']],
  ['hana', 'Hana Dummy', 'acquaintance', 3, undefined, ['school']],
  ['ivan', 'Ivan Specimen', 'tension', 3, undefined, ['school']],
  ['jo', 'Jo Stand-In', 'enemy', 1, undefined, []],
];

const PERSON_NAME = new Map(PEOPLE.map(([id, name]) => [id, name]));
const links = (...ids: string[]) => ids.map((id) => `[[${PERSON_NAME.get(id)}]]`);

// Relation lists say what the listed person is to the one holding them.
const RELATIONS: Record<string, Partial<Person>> = {
  me: { parent: links('mara', 'nilo'), sibling: links('lia'), friend: links('ana', 'ben', 'carlo'), coworker: links('gio') },
  mara: { partner: links('nilo'), parent: links('lola') },
  lia: { parent: links('mara', 'nilo') },
  ana: { classmate: links('carlo', 'dana'), knows: links('ben') },
  ben: { knows: links('gio') },
  eli: { knows: links('me', 'fran') },
  hana: { knows: links('dana') },
  ivan: { knows: links('me', 'carlo') },
  jo: { knows: links('me') },
};

const FACTS: Record<string, [string, 'own' | 'derived'][]> = {
  ana: [['Studies with me on Saturdays', 'own'], ['Often appears in study notes', 'derived']],
  ben: [['Helps with Kawing errands', 'own']],
  eli: [['Favorite drill partner', 'own']],
  ivan: [['We disagreed about the group report', 'own']],
};

const person = ([id, name, ring, closeness, handle, groups]: (typeof PEOPLE)[number]): Person => ({
  id,
  type: 'person',
  tags: ['person'],
  name,
  groups,
  ...(closeness === undefined ? {} : { closeness }),
  ...(handle === undefined ? {} : { handle }),
  ...(id === 'me' ? { is_self: true } : {}),
  private: true,
  ring,
  ...RELATIONS[id],
  facts: (FACTS[id] ?? []).map(([text, origin], i) => ({ id: `fact-${id}-${i}`, text, origin })),
});

// days ago, hour, source, own words, derived, thoughts
const NOTES: [number, number, Note['source'], string, string?, string[]?][] = [
  [0, 7, 'text', 'Legs felt heavy sa tempo kahapon, sleep more before #run day. Ask @eli about recovery.'],
  [1, 21, 'voice', 'Uy, na-gets ko na yung column interaction diagram, review ko ulit bukas #cele', 'I finally understood the column interaction diagram. I will review it again tomorrow. #cele'],
  [1, 12, 'text', 'Kawing quotation: check [[Price sheet]] muna bago i-send kay client #kawing'],
  [3, 18, 'voice', 'Sobrang init, hirap tumakbo ng tanghali, next time umaga na lang #run #heat', 'It was very hot and hard to run at noon. Next time I will run in the morning. #run #heat'],
  [4, 9, 'text', 'RCA 50% mix looked drier than expected. Note the absorption correction for [[RCA Thesis Matrix]] #thesis', undefined, ['Lab says to pre-soak the aggregate for 24 hours first. #thesis', '@ana has last year’s absorption table.']],
  [6, 20, 'text', 'Good roll today with @eli and @fran, work on guard retention #bjj'],
  [8, 22, 'text', 'Idea: one screen for open loops, para hindi nakakalat #memoria'],
  [11, 8, 'voice', 'Tawagan si Lola this weekend, birthday na niya next month #family', 'Call Lola this weekend. Her birthday is next month. #family'],
  [15, 13, 'text', 'Study plan for [[STEELDES]]: tension members, then connections, then beams #cele #steel'],
];

function at(day: DayKey, hour: number, minute = 0): string {
  const date = fromDayKey(day);
  date.setHours(hour, minute, 0, 0);
  return date.toISOString();
}

/** A repeatable yes/no pattern, so the sample history has gaps without being random. */
const hit = (a: number, b: number, outOf = 10) => (a * 7 + b * 3 + ((a * b) % 5)) % outOf !== 0;

function buildSessions(today: DayKey): WorkoutSession[] {
  const sessions: WorkoutSession[] = [];
  // Four full weeks before this one, then this week up to yesterday.
  const first = addDays(weekStart(today), -28);
  for (let day = first, n = 0; day < today; day = addDays(day, 1)) {
    for (const plan of SPLIT.filter((s) => s.weekday === weekday(day))) {
      n += 1;
      if (!hit(n, plan.weekday, 8)) continue;
      // Rounded to whole days first: a clock change makes a week an hour short or long.
      const weeksAgo = Math.floor(Math.round((fromDayKey(today).getTime() - fromDayKey(day).getTime()) / 86_400_000) / 7);
      const sets = plan.exercises.flatMap((e) => Array.from({ length: e.sets }, () => ({ exerciseId: e.exerciseId, reps: e.reps, loadKg: Math.max(0, (e.loadKg ?? 0) - (e.loadKg ? weeksAgo * 2.5 : 0)) })));
      const done = {
        id: `session-${day}-${plan.id}`,
        date: day,
        completedAt: at(day, Number(plan.time.slice(0, 2)) + 2),
        splitId: plan.id,
        type: plan.type,
        title: plan.title,
        sets,
        ...(plan.run ? { run: { distanceKm: plan.run.distanceKm, durationSec: plan.run.distanceKm * 390, heatAdjusted: false } } : {}),
        effort: plan.type === 'bjj' ? 8 : plan.run?.kind === 'easy' ? 4 : 7,
        durationMin: plan.type === 'bjj' ? 120 : plan.type === 'run' ? Math.round((plan.run?.distanceKm ?? 5) * 6.5) : 60,
      };
      sessions.push({ ...done, ...sessionLoad(done, { exercises: EXERCISES, split: SPLIT }) });
    }
  }
  return sessions;
}

function buildWeekly(today: DayKey, sessions: WorkoutSession[]): WeeklyBodySnapshot[] {
  return [4, 3, 2, 1, 0].map((weeksAgo) => {
    const start = addDays(weekStart(today), -7 * weeksAgo);
    const sets = emptyMuscleSets();
    for (const session of sessions.filter((s) => weekStart(s.date) === start)) {
      const worked = session.type === 'lift' ? muscleSets(session.sets, EXERCISES) : CARDIO_MUSCLES[session.type];
      for (const muscle of MUSCLE_GROUPS) sets[muscle] += worked[muscle] ?? 0;
    }
    return { weekStart: start, sets };
  });
}

function buildFuel(today: DayKey, sessions: WorkoutSession[], now: Date): { fuelDays: FuelDay[]; meals: MealEntry[] } {
  const fuelDays = lastDays(today, 14).map((date) => {
    const done = sessions.filter((s) => s.date === date);
    // Today has no session yet, so its target comes from the carb cycle: a middle day.
    const intensity: DayIntensity = date === today ? 'moderate' : done.some((s) => s.type === 'bjj') ? 'heavy' : done.length ? 'moderate' : 'rest';
    return { date, intensity, targetKcal: FUEL_TARGETS[intensity], ...(date === today ? { hand: intensity } : {}) };
  });
  const meals = [USUALS[4], USUALS[2]].flatMap((usual, i) => {
    const time = at(today, 7 + i * 3);
    if (!usual || time > now.toISOString()) return [];
    return [{ id: `meal-${i}`, date: today, at: time, name: usual.name, kcal: usual.kcal, proteinG: usual.proteinG, usualId: usual.id }];
  });
  return { fuelDays, meals };
}

function buildHabits(today: DayKey, sessions: WorkoutSession[], notes: Note[], sleep: SleepLog[], logs: HabitLog[]): Habit[] {
  const open = new Set(logs.map((l) => l.id));
  return HABITS.map(([id, label, detail, autoTick, more], i) => ({
    id,
    label,
    detail,
    autoTick,
    ...more,
    history: lastDays(today, 21).filter((day, d) => {
      // Today starts open, so that ticking and auto-ticking are visible.
      if (day === today || open.has(`${id}:${day}`) || (more.days && !more.days.includes(weekday(day)))) return false;
      if (id === 'habit-train') return sessions.some((s) => s.date === day);
      if (id === 'habit-capture') return notes.some((n) => n.date === day);
      if (id === 'habit-sleep') return sleep.some((s) => s.date === day && s.hours >= SLEEP_GATE_HOURS);
      return hit(d + 1, i + 1, 6);
    }),
  }));
}

function buildMatrix(): MatrixCell[] {
  const mixes: RcaPercent[] = [0, 25, 50, 75];
  const ages = [7, 14, 28] as const;
  const specimens = [1, 2, 3, 4] as const;
  return mixes.flatMap((rcaPercent) =>
    ages.flatMap((ageDays) =>
      specimens.map((specimen): MatrixCell => {
        const status = ageDays === 7 ? 'tested' : ageDays === 14 && rcaPercent <= 25 ? 'curing' : ageDays === 14 ? 'cast' : 'planned';
        const strengthMpa = 17 - rcaPercent / 20 + specimen / 5;
        return { id: `cyl-${rcaPercent}-${ageDays}-${specimen}`, rcaPercent, ageDays, specimen, status, ...(status === 'tested' ? { strengthMpa: Math.round(strengthMpa * 10) / 10 } : {}) };
      }),
    ),
  );
}

export function createSeed(now: Date): AppData {
  const today = dayKey(now);
  const createdAt = now.toISOString();
  const logs = buildHabitLogs(today);
  const projects = PROJECTS.map((p) => ({ ...p }));

  const tasks: Task[] = TASKS.map(([id, projectId, title, due, status, delegateTo, amount], i) => ({
    id,
    projectId,
    title,
    status,
    createdAt: at(addDays(today, -10 + (i % 5)), 9),
    ...(due === null ? {} : { due: addDays(today, due) }),
    ...(delegateTo ? { delegateTo } : {}),
    ...(status === 'done' ? { completedAt: at(addDays(today, -2), 16) } : {}),
    ...amount,
  }));

  const notes: Note[] = NOTES.map(([ago, hour, source, own, derived, thoughts = []], i) => {
    const date = addDays(today, -ago);
    const all = [own, ...thoughts].map(parseInput);
    const unique = (pick: (p: (typeof all)[number]) => string[]) => [...new Set(all.flatMap(pick))];
    // Nothing is dated later than now.
    const time = [at(date, hour), createdAt].sort()[0] as string;
    return {
      id: `note-${i + 1}`,
      createdAt: time,
      date,
      source,
      ...(source === 'voice' ? { durationSec: 12 + i * 3 } : {}),
      blocks: [
        { id: `note-${i + 1}-1`, kind: 'original', by: 'me', text: own, at: time },
        ...(derived ? [{ id: `note-${i + 1}-2`, kind: 'derived', by: 'ai', text: derived, at: time } as const] : []),
        ...thoughts.map((text, t): TextBlock => ({ id: `thought-${i + 1}-${t + 1}`, kind: 'thought', by: 'me', text, at: time })),
      ],
      tags: unique((p) => p.tags),
      links: unique((p) => p.links),
      handles: unique((p) => p.handles),
    };
  });

  // What a saved AI conversation looks like: each turn says whose words it is.
  const talkAt = [at(addDays(today, -5), 19), createdAt].sort()[0] as string;
  const talk = (n: number, by: TextBlock['by'], text: string): TextBlock => ({ id: `note-chat-${n}`, kind: 'original', by, text, at: talkAt, ...(by === 'ai' ? { from: { name: 'Sample assistant' } } : {}) });
  notes.push({
    id: 'note-chat',
    createdAt: talkAt,
    date: dayKey(new Date(talkAt)),
    source: 'text',
    blocks: [
      talk(1, 'me', 'How long should I rest between two hard running days?'),
      talk(2, 'ai', 'Most plans leave at least one easy day between them. This is a sample answer, written for this preview.'),
      talk(3, 'me', 'Then Thursday stays easy.'),
    ],
    tags: [],
    links: [],
    handles: [],
  });

  const people = PEOPLE.map(person);
  const sessions = buildSessions(today);

  // The sample history goes through the same graph builder as live events.
  const history: MemoryEvent[] = [];
  const event = (fields: Omit<MemoryEvent, 'id' | 'day'> & { day: DayKey }) => history.push({ id: `evt-seed-${history.length + 1}`, ...fields });
  for (const note of notes) {
    event({ kind: 'note.captured', region: 'notes', refId: note.id, title: lead(note).text.slice(0, 60), pillar: 'none', tags: note.tags, links: note.links, handles: note.handles, at: note.createdAt, day: note.date });
    for (const thought of thoughts(note)) event({ kind: 'note.thought_added', region: 'notes', refId: thought.id, parentId: note.id, title: thought.text.slice(0, 60), pillar: 'none', at: thought.at, day: note.date });
  }
  for (const s of sessions.slice(-12)) event({ kind: 'workout.completed', region: 'body', refId: s.id, title: s.title, pillar: 'body', at: s.completedAt, day: s.date });
  const pillarOf: Record<Project['track'], Pillar> = { academic: 'academic', kawing: 'kawing', astral: 'astral' };
  // The set-aside thesis leaves no memory behind it.
  for (const task of tasks.filter((t) => t.status === 'done' && t.projectId !== 'rca-thesis')) {
    const track = projects.find((p) => p.id === task.projectId)?.track ?? 'academic';
    event({ kind: 'task.completed', region: 'focus', refId: task.id, title: task.title, pillar: pillarOf[track], at: task.completedAt ?? createdAt, day: dayKey(new Date(task.completedAt ?? createdAt)) });
  }
  history.sort((a, b) => a.at.localeCompare(b.at));

  const base = emptyMind(createdAt);
  const withPeople: MindState = {
    nodes: [...base.nodes, ...people.map((p) => personNode(p, createdAt))],
    edges: people.map((p) => ({ id: `person:${p.id}>hub:network`, source: `person:${p.id}`, target: 'hub:network', kind: 'belongs' })),
  };
  // Finished workouts and tasks here; the notes are mapped from the records at the end.
  const mind = history.reduce(addToMind, withPeople);

  const sleep: SleepLog[] = lastDays(today, 14).map((date, i) => {
    const hours = date === today ? 7.5 : ([8, 7.5, 6, 8.2, 7, 8.5, 6.2][i % 7] as number);
    return { date, hours, quality: hours >= 7.5 ? 'sharp' : hours >= 6.5 ? 'ok' : 'foggy' };
  });

  // The map comes last, once every record it is built from is in place.
  return withMap({
    settings: { theme: 'system', heatAdjust: false, heatIndexC: 34, restSeconds: 90, proteinTargetG: 140 },
    priority: { date: today, title: 'Finish the beam design problem set', done: false, taskId: 'task-steel-1' },
    sleep,
    body: {
      exercises: EXERCISES,
      // The lift days are saved workouts too.
      ...linkWorkouts(SPLIT, 90),
      plan: [],
      sessions,
      usuals: USUALS,
      ...buildFuel(today, sessions, now),
      weekly: buildWeekly(today, sessions),
      monthly: [-3, -2, -1].map((offset, i) => ({ month: monthKey(today, offset), heightCm: 170, weightKg: 70 - i * 0.6, morph: { bodyFat: 0.46 - i * 0.04, shoulders: 0.48 + i * 0.04, waist: 0.5 - i * 0.03, muscle: 0.44 + i * 0.05 } })),
    },
    rhythm: { habits: buildHabits(today, sessions, notes, sleep, logs), logs, resets: [{ id: 'reset-1', at: at(addDays(today, -1), 15), minutes: 5 }] },
    focus: {
      projects,
      tasks,
      thesisMatrix: buildMatrix(),
      pointers: [
        { id: 'pointer-bridge', title: 'Astral Bridge', note: 'Local workspace access' },
        { id: 'pointer-vault', title: 'Knowledge Vault', note: 'Long-term notes on the PC' },
        { id: 'pointer-suite', title: 'Astral Suite', note: 'Shared skills and checks' },
      ],
    },
    notes: notes.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    living: { pages: [], lines: [], changes: [] },
    topics: [],
    noteLinks: [],
    people,
    mind,
    core: {
      devices: [
        { id: 'primus', name: 'Primus', kind: 'pc', lastSeen: new Date(now.getTime() - 4 * 60_000).toISOString() },
        { id: 'omnitrix', name: 'Omnitrix', kind: 'phone', lastSeen: new Date(now.getTime() - 60_000).toISOString(), batteryPct: 82 },
      ],
      vault: [
        { id: 'vault', area: 'vault', name: 'Sample vault', files: 214, sizeKb: 5120, updatedAt: at(addDays(today, -1), 22) },
        { id: 'inbox', area: 'inbox', name: 'Sample inbox', files: 3, sizeKb: 24, updatedAt: createdAt },
        { id: 'drive', area: 'drive', name: 'Sample archive', files: 41, sizeKb: 812_000, updatedAt: at(addDays(today, -3), 2) },
      ],
      telemetry: [
        { id: 'requests', label: 'Requests today', value: 128, unit: '' },
        { id: 'errors', label: 'Errors today', value: 0, unit: '' },
        { id: 'sync', label: 'Last sync', value: 12, unit: 'min ago' },
      ],
      audit: [
        { id: 'audit-1', at: at(addDays(today, -1), 20), actor: 'Sample agent', action: 'read', target: 'Notes tagged cele', allowed: true },
        { id: 'audit-2', at: at(addDays(today, -1), 21), actor: 'Sample agent', action: 'write', target: 'People notes', allowed: false },
      ],
      access: { read: true, write: false },
    },
    events: history.slice(-50),
  });
}

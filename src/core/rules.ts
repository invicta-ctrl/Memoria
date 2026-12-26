// Product rules and the values derived from stored data. Regions read these instead of re-deriving.
import { addDays, dayKey, lastDays, weekday, weekStart } from './dates';
import { noteTitle } from './notes';
import { linkTarget } from './parse-input';
import { MUSCLE_GROUPS, PILLARS, RELATION_KEYS } from './types';
import type { AppData, BodyState, DayIntensity, DayKey, FuelTarget, MindNode, MindState, MuscleGroup, MuscleSets, Person, Pillar, RelationKey, Ring, SetLog, Settings, Exercise, SleepLog, SplitSession, Task, WorkoutSession } from './types';

/** Kawing & Co. may hold at most this many active tasks. Delegated ones count. */
export const KAWING_ACTIVE_LIMIT = 4;
/** Below this the UI narrows to essentials. */
export const LOW_SLEEP_HOURS = 6.5;
/** The sleep habit is met from this many hours. */
export const SLEEP_GATE_HOURS = 8;
export const FUEL_TARGETS: Record<DayIntensity, FuelTarget> = { rest: 1500, moderate: 1750, heavy: 2000 };
/** A muscle with fewer weighted sets than this in a week is neglected. */
export const NEGLECTED_SETS = 4;

export const emptyMuscleSets = (): MuscleSets => Object.fromEntries(MUSCLE_GROUPS.map((m) => [m, 0])) as MuscleSets;

/** Weighted sets per muscle: a primary muscle counts 1 per set, a secondary one 0.5. */
export function muscleSets(sets: SetLog[], exercises: Exercise[]): Partial<MuscleSets> {
  const byId = new Map(exercises.map((e) => [e.id, e]));
  const total: Partial<MuscleSets> = {};
  for (const set of sets) {
    const exercise = byId.get(set.exerciseId);
    for (const muscle of exercise?.primary ?? []) total[muscle] = (total[muscle] ?? 0) + 1;
    for (const muscle of exercise?.secondary ?? []) total[muscle] = (total[muscle] ?? 0) + 0.5;
  }
  return total;
}

/** Sets counted for runs and BJJ, which log no lifting sets. */
export const CARDIO_MUSCLES: Record<'run' | 'bjj', Partial<MuscleSets>> = {
  run: { quads: 2, hamstrings: 2, calves: 2, glutes: 1 },
  bjj: { core: 3, back: 2, forearms: 2, shoulders: 1, glutes: 1 },
};

const INTENSITY_ORDER: DayIntensity[] = ['rest', 'moderate', 'heavy'];

/** The highest of the levels given, or undefined when none is. */
export const hardest = (...levels: (DayIntensity | undefined)[]): DayIntensity | undefined => INTENSITY_ORDER.filter((level) => levels.includes(level)).at(-1);

/** What a session adds: weighted sets per muscle, and how hard it makes its day. */
export function sessionLoad(session: Pick<WorkoutSession, 'type' | 'sets' | 'run' | 'splitId'>, body: Pick<BodyState, 'exercises' | 'split'>): Pick<WorkoutSession, 'muscles' | 'intensity'> {
  const muscles = session.type === 'lift' ? muscleSets(session.sets, body.exercises) : { ...CARDIO_MUSCLES[session.type] };
  const heavy = session.type === 'bjj' || session.sets.length >= 15 || (session.run?.distanceKm ?? 0) >= 10;
  const planned = body.split.find((s) => s.id === session.splitId)?.intensity;
  return { muscles, intensity: heavy ? 'heavy' : (planned ?? 'moderate') };
}

/** What a day's planned sessions work, each muscle as a share of the most worked one. */
export function plannedMuscles(data: AppData, day: DayKey): Partial<MuscleSets> {
  const total: Partial<MuscleSets> = {};
  for (const session of splitFor(data, day)) {
    const sets = session.exercises.flatMap(({ exerciseId, sets: count }) => Array.from({ length: count }, () => ({ exerciseId, reps: 0, loadKg: 0 })));
    const worked = session.type === 'lift' ? muscleSets(sets, data.body.exercises) : CARDIO_MUSCLES[session.type];
    for (const muscle of MUSCLE_GROUPS) if (worked[muscle]) total[muscle] = (total[muscle] ?? 0) + worked[muscle];
  }
  const most = Math.max(...Object.values(total));
  for (const muscle of MUSCLE_GROUPS) if (total[muscle]) total[muscle] /= most;
  return total;
}

/** 0 (nothing) to 4 (most), for the heat levels. */
export const heatLevel = (sets: number): 0 | 1 | 2 | 3 | 4 => (sets <= 0 ? 0 : sets < NEGLECTED_SETS ? 1 : sets < 9 ? 2 : sets < 15 ? 3 : 4);

export function weekSets(data: AppData, day: DayKey): MuscleSets {
  const start = weekStart(day);
  return data.body.weekly.find((w) => w.weekStart === start)?.sets ?? emptyMuscleSets();
}

export const neglectedMuscles = (sets: MuscleSets): MuscleGroup[] => MUSCLE_GROUPS.filter((m) => sets[m] < NEGLECTED_SETS);

/** The most recent earlier session of the same split day or saved workout, for previous-session recall. */
export function previousSession(data: AppData, splitId: string, before?: DayKey, workoutId?: string) {
  return data.body.sessions.filter((s) => (s.splitId === splitId || (workoutId !== undefined && s.workoutId === workoutId)) && (!before || s.date < before)).sort((a, b) => b.date.localeCompare(a.date))[0];
}

/** The sessions planned for a day: its own of the weekly split, without those moved away or let go, and those moved to it. */
export function splitFor(data: AppData, day: DayKey): SplitSession[] {
  const changes = data.body.plan.filter((m) => m.kind === 'change');
  return data.body.split
    .filter((s) => (!s.since || day >= s.since) && ((s.weekday === weekday(day) && !changes.some((c) => c.splitId === s.id && c.date === day)) || changes.some((c) => c.splitId === s.id && c.to === day)))
    .sort((a, b) => a.time.localeCompare(b.time));
}

export const fuelTarget = (data: AppData, day: DayKey): FuelTarget => data.body.fuelDays.find((f) => f.date === day)?.targetKcal ?? FUEL_TARGETS.rest;

export function fuelTotals(data: AppData, day: DayKey): { kcal: number; proteinG: number } {
  return data.body.meals.filter((m) => m.date === day).reduce((t, m) => ({ kcal: t.kcal + m.kcal, proteinG: t.proteinG + m.proteinG }), { kcal: 0, proteinG: 0 });
}

/** The day's target is met once the meals logged for it add up to it. */
export const fuelMet = (data: AppData, day: DayKey): boolean => fuelTotals(data, day).kcal >= fuelTarget(data, day);

export const latestSleep = (data: AppData): SleepLog | undefined => [...data.sleep].sort((a, b) => a.date.localeCompare(b.date)).at(-1);

/** Judged on the sleep logged for that day only, so an old short night does not keep the screen narrowed. */
export const isLowSleep = (data: AppData, today: DayKey): boolean => (data.sleep.find((s) => s.date === today)?.hours ?? Infinity) < LOW_SLEEP_HOURS;

/** Pampanga Heat Adjust: a run is 1% slower for each degree of heat index above 27 C, to at most 15%. */
export const heatPaceFactor = ({ heatAdjust, heatIndexC }: Settings): number => (heatAdjust ? 1 + Math.min(15, Math.max(0, heatIndexC - 27)) / 100 : 1);

/** Consecutive done days ending today, or yesterday when today is still open. */
export function streak(history: DayKey[], today: DayKey): number {
  const done = new Set(history);
  let day = done.has(today) ? today : addDays(today, -1);
  let count = 0;
  while (done.has(day)) {
    count += 1;
    day = addDays(day, -1);
  }
  return count;
}

/** Share of habits done on each of the last `days` days, oldest first. */
export function consistency(data: AppData, today: DayKey, days: number): { day: DayKey; done: number; total: number }[] {
  const habits = data.rhythm.habits;
  return lastDays(today, days).map((day) => ({ day, done: habits.filter((h) => h.history.includes(day)).length, total: habits.length }));
}

export const habitsDoneOn = (data: AppData, day: DayKey): number => data.rhythm.habits.filter((h) => h.history.includes(day)).length;

export function tasksInTrack(data: AppData, track: 'academic' | 'kawing' | 'astral'): Task[] {
  const ids = new Set(data.focus.projects.filter((p) => p.track === track).map((p) => p.id));
  return data.focus.tasks.filter((t) => ids.has(t.projectId));
}

export const kawingActiveCount = (data: AppData): number => tasksInTrack(data, 'kawing').filter((t) => t.status === 'active').length;

/** Unfinished things: today's priority, unless an active task already stands for it, and every active task. */
export function openLoops(data: AppData, today: DayKey): { id: string; title: string; due?: DayKey }[] {
  const tasks = data.focus.tasks.filter((t) => t.status === 'active').sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999'));
  const own = data.priority;
  const priority = own && own.date === today && !own.done && !tasks.some((t) => t.id === own.taskId) ? [{ id: 'priority', title: own.title }] : [];
  return [...priority, ...tasks.map(({ id, title, due }) => ({ id, title, ...(due ? { due } : {}) }))];
}

export interface CalendarItem {
  id: string;
  date: DayKey;
  kind: 'deadline' | 'workout' | 'planned' | 'note';
  title: string;
}

/** Task deadlines, done and planned workouts, and dated notes between two days inclusive. */
export function calendarItems(data: AppData, from: DayKey, to: DayKey, today: DayKey): CalendarItem[] {
  const inRange = (day: DayKey) => day >= from && day <= to;
  const items: CalendarItem[] = [];
  for (const t of data.focus.tasks) if (t.due && inRange(t.due) && t.status !== 'parked') items.push({ id: t.id, date: t.due, kind: 'deadline', title: t.title });
  for (const s of data.body.sessions) if (inRange(s.date)) items.push({ id: s.id, date: s.date, kind: 'workout', title: s.title });
  for (let day = from > today ? from : today; day <= to; day = addDays(day, 1)) {
    for (const s of splitFor(data, day)) {
      if (!data.body.sessions.some((done) => done.date === day && done.splitId === s.id)) items.push({ id: `${s.id}:${day}`, date: day, kind: 'planned', title: s.title });
    }
  }
  for (const n of data.notes) if (inRange(n.date)) items.push({ id: n.id, date: n.date, kind: 'note', title: noteTitle(n) });
  return items.sort((a, b) => a.date.localeCompare(b.date));
}

/* Network */

export const RING_LABELS: Record<Ring, string> = { self: 'Me', family: 'Family', best_friend: 'Best friend', friend: 'Friend', bjj_partner: 'BJJ partner', colleague: 'Colleague', acquaintance: 'Acquaintance', tension: 'Tension', enemy: 'Enemy' };

/** The color token of a ring, for readToken() and tokenRgb(). */
export const ringToken = (ring: Ring): `--${string}` => `--ring-${ring.replaceAll('_', '-')}`;

/** Resolves a name or a "[[Name]]" relation value, ignoring case. */
export function personByName(data: AppData, value: string): Person | undefined {
  const name = linkTarget(value).toLowerCase();
  return data.people.find((p) => p.name.toLowerCase() === name);
}

export interface PersonLink {
  /** The person holding the list. */
  source: string;
  /** The person the list names: the source's `kind`. */
  target: string;
  kind: RelationKey | 'knows';
}

/** Every relation that names a known person. */
export function personLinks(data: AppData): PersonLink[] {
  return data.people.flatMap((person) =>
    ([...RELATION_KEYS, 'knows'] as const).flatMap((kind) =>
      (person[kind] ?? []).flatMap((value) => {
        const target = personByName(data, value);
        return target && target.id !== person.id ? [{ source: person.id, target: target.id, kind }] : [];
      }),
    ),
  );
}

export const BLOOD_KEYS: RelationKey[] = ['parent', 'child', 'sibling', 'relative'];

/** Ids of everyone joined to you through blood relations, you included. For the Bloodlines filter. */
export function bloodline(data: AppData): Set<string> {
  const links = personLinks(data).filter((l) => (BLOOD_KEYS as string[]).includes(l.kind));
  const found = new Set(data.people.filter((p) => p.is_self).map((p) => p.id));
  // A Set visits what is added to it during the loop, so this walks the whole family.
  for (const id of found) {
    for (const { source, target } of links) {
      if (source === id) found.add(target);
      if (target === id) found.add(source);
    }
  }
  return found;
}

/* Mind */

export const PILLAR_LABELS: Record<Pillar, string> = { academic: 'Academic', kawing: 'Kawing & Co.', astral: 'Astral', body: 'Body', mind: 'Mind', people: 'People' };

/** The --pillar-* color token. */
export const pillarToken = (pillar: Pillar): `--${string}` => `--pillar-${pillar}`;

/** Every node except the region hubs, grouped by pillar. For the cluster view and the Treemap lens. */
/** What the Mind holds. The region hubs are structure, so no count includes them. */
export const memoryNodes = (mind: MindState) => mind.nodes.filter((n) => n.kind !== 'hub');

export function mindByPillar(mind: MindState): Record<Pillar, MindNode[]> {
  const groups = Object.fromEntries(PILLARS.map((p) => [p, []])) as unknown as Record<Pillar, MindNode[]>;
  for (const node of mind.nodes) if (node.kind !== 'hub') groups[node.pillar].push(node);
  return groups;
}

/** Notes, thoughts, workouts and finished tasks by local day, newest first. For the Days lens. */
export function mindByDay(mind: MindState): { day: DayKey; nodes: MindNode[] }[] {
  const days = new Map<DayKey, MindNode[]>();
  const memories = mind.nodes.filter((n) => n.kind === 'note' || n.kind === 'thought' || n.kind === 'workout' || n.kind === 'task');
  for (const node of memories.sort((a, b) => b.createdAt.localeCompare(a.createdAt))) {
    const day = dayKey(new Date(node.createdAt));
    days.set(day, [...(days.get(day) ?? []), node]);
  }
  return [...days].map(([day, nodes]) => ({ day, nodes }));
}

/** Nodes whose label holds the text, and nodes carrying a tag whose label holds it. Hubs are left out. */
export function searchMind(mind: MindState, query: string): MindNode[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  const matches = (n: MindNode) => n.label.toLowerCase().includes(needle);
  const tags = new Set(mind.nodes.filter((n) => n.kind === 'tag' && matches(n)).map((n) => n.id));
  const tagged = new Set(mind.edges.filter((e) => tags.has(e.target)).map((e) => e.source));
  return mind.nodes.filter((n) => n.kind !== 'hub' && (matches(n) || tagged.has(n.id)));
}

/** The longest run of days that any one habit is on right now. */
export const bestStreak = (data: AppData, today: DayKey): number => Math.max(0, ...data.rhythm.habits.map((h) => streak(h.history, today)));

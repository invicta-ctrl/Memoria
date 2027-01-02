// Every change to the data is a Command. applyCommand holds the rules, so the Phase 1 server can run the
// same function and the UI does not change.
import { addDays, dayKey, isDayKey, weekday, weekStart } from './dates';
import { changeHabits, cleanAmount, MOST, round2, type HabitCommand } from './habit-commands';
import { tickDay } from './habits';
import { applyMemoryEvent, fuelDay, personNode, untickHabits, withoutNote, withoutWorkout } from './neural-bus';
import { meProblem } from './me';
import { trackPillar, withMap } from './mind-map';
import { derivedVersion } from './notes';
import { linkTarget, parseInput } from './parse-input';
import { fuelMet, KAWING_ACTIVE_LIMIT, kawingActiveCount, sessionLoad, SLEEP_GATE_HOURS } from './rules';
import { changeTopics, foldTopic, type TopicCommand } from './topic-commands';
import { foldName, topicNames } from './topics';
import { FOOD_KINDS, MEAL_SLOTS, MUSCLE_GROUPS, RELATION_KEYS, RINGS } from './types';
import { cleanItem, plannedFrom, routineProblem } from './workouts';
import type { AppData, BodySnapshot, DayIntensity, DayKey, Exercise, KitchenItem, MatrixCell, Me, MealEntry, MealUsual, MemoryEvent, Note, Person, PlanMark, RunLog, SessionType, SetLog, Settings, SleepLog, SplitSession, Task, TaskStatus, TextBlock, Track, Workout, WorkoutSession } from './types';

export type Command =
  | { type: 'priority.set'; title: string; taskId?: string }
  /** `of` is put in a waiting command: the priority it was for. */
  | { type: 'priority.toggle'; done: boolean; of?: { date: DayKey; title: string } }
  | { type: 'sleep.log'; hours: number; quality: SleepLog['quality']; date?: DayKey }
  | { type: 'settings.update'; patch: Partial<Settings> }
  /** Replaces the whole profile card, so a detail that is left out is gone. */
  | { type: 'me.save'; me: Me }
  | { type: 'note.capture'; text: string; source: 'text' | 'voice'; derived?: string; durationSec?: number; date?: DayKey }
  | { type: 'note.undoCapture'; noteId: string }
  | { type: 'note.addThought'; noteId: string; text: string }
  /** The words of a voice note: a machine's from the recording, once, or the person's own writing of them. */
  | { type: 'note.addWords'; noteId: string; text: string; by: 'ai' | 'me' }
  | { type: 'plan.start'; setup: Extract<PlanMark, { kind: 'setup' }>; split: SplitSession[]; exercises: Exercise[] }
  | { type: 'plan.mark'; mark: PlanMark }
  | { type: 'plan.unmark'; markId: string }
  /** Moves a session of the weekly split for good, or takes it out when `slot` is null. */
  | { type: 'plan.slot'; splitId: string; slot: { weekday: number; time: string } | null }
  /** A saved workout: a new one without an id. It writes the weekly split, one row for each weekday (0 is Sunday). */
  | { type: 'routine.save'; workout: Omit<Workout, 'id'> & { id?: string }; weekdays: number[] }
  /** Takes the saved workout and its days away. Logged sessions stay. */
  | { type: 'routine.delete'; workoutId: string }
  /** `key` names one finished session: sent again, it is saved once, and what it adds goes into the saved one. */
  | { type: 'workout.complete'; key?: string; splitId?: string; workoutId?: string; sessionType: SessionType; title: string; sets: SetLog[]; run?: RunLog; durationMin: number; effort?: number; note?: string; date?: DayKey }
  | { type: 'workout.edit'; sessionId: string; title: string; sets: SetLog[]; run?: RunLog; durationMin: number; effort?: number; note?: string; date?: DayKey }
  | { type: 'workout.remove'; sessionId: string }
  /** `add` takes one over from the library under the library's own id, so that two devices add the same one. */
  | { type: 'exercise.save'; exercise: Omit<Exercise, 'id'> & { id?: string }; add?: true }
  | { type: 'exercise.remove'; exerciseId: string }
  | ({ type: 'meal.log'; usualId?: string; recipeId?: string; date?: DayKey } & MealFields)
  | ({ type: 'meal.edit'; mealId: string; date?: DayKey } & MealFields)
  | { type: 'meal.remove'; mealId: string }
  /** A food of the person's own: a new one without an id. */
  | { type: 'food.save'; food: Omit<MealUsual, 'id'> & { id?: string } }
  | { type: 'food.remove'; foodId: string }
  /** What is at home, to buy, paid or turned down. null takes a field away, and one left out stays. */
  | { type: 'kitchen.set'; items: KitchenPatch[] }
  | { type: 'fuel.setIntensity'; intensity: DayIntensity; date?: DayKey }
  | { type: 'body.saveSnapshot'; snapshot: BodySnapshot }
  | HabitCommand
  | TopicCommand
  | { type: 'reset.complete'; minutes: number }
  /** A project of the person's own. One with that name already is answered with its id. */
  | { type: 'project.add'; name: string }
  /** `target`, `unit` and `step` are all there or all left out: the amount to reach. */
  | { type: 'task.add'; projectId: string; title: string; due?: DayKey; delegateTo?: string; target?: number; unit?: string; step?: number }
  | { type: 'task.complete'; taskId: string }
  /** `target`, `unit` and `step` change together; all three null takes the amount away. */
  | { type: 'task.update'; taskId: string; patch: { title?: string; due?: DayKey | null; delegateTo?: string | null; status?: Exclude<TaskStatus, 'done'>; target?: number | null; unit?: string | null; step?: number | null } }
  /** Adds `by` to the amount (or takes it away, down to 0), or sets it to `amount`. At the target the task is finished. */
  | { type: 'task.progress'; taskId: string; by?: number; amount?: number }
  | { type: 'task.remove'; taskId: string }
  | { type: 'matrix.update'; cellId: string; status: MatrixCell['status']; strengthMpa?: number }
  | { type: 'person.save'; person: Omit<Person, 'id'> & { id?: string } }
  | { type: 'person.remove'; personId: string }
  | { type: 'agents.setAccess'; read?: boolean; write?: boolean };

export type MealFields = Pick<MealEntry, 'name' | 'kcal' | 'proteinG' | 'carbsG' | 'fatG' | 'slot'>;
export type KitchenPatch = { id: string } & { [K in Exclude<keyof KitchenItem, 'id'>]?: KitchenItem[K] | null };

export type CommandErrorCode = 'invalid' | 'not_found' | 'task_limit' | 'done';

export interface CommandError {
  code: CommandErrorCode;
  /** Written to be shown to the person. */
  message: string;
}

export interface CommandContext {
  now: Date;
  /** The day it was done, where that is no longer the day `now` falls on here. */
  today?: DayKey;
  /** A new unique id that starts with the prefix. */
  newId: (prefix: string) => string;
  /** The command runs again, on data that other devices changed: what was done is kept, not refused. */
  replay?: boolean;
}

export type CommandResult =
  | { ok: true; data: AppData; events: MemoryEvent[]; id?: string }
  | { ok: false; error: CommandError };

const fail = (code: CommandErrorCode, message: string): CommandResult => ({ ok: false, error: { code, message } });
const done = (data: AppData, events: MemoryEvent[] = [], id?: string): CommandResult => ({ ok: true, data: events.reduce(applyMemoryEvent, data), events, ...(id ? { id } : {}) });

export const AUDIT_CAP = 100;
const limitMessage = `Kawing & Co. already has ${KAWING_ACTIVE_LIMIT} active tasks. Finish, park or delete one first.`;

const trackOf = (data: AppData, projectId: string): Track | undefined => data.focus.projects.find((p) => p.id === projectId)?.track;
const overLimit = (data: AppData, projectId: string) => trackOf(data, projectId) === 'kawing' && kawingActiveCount(data) >= KAWING_ACTIVE_LIMIT;
const between = (n: number, min: number, max: number) => Number.isFinite(n) && n >= min && n <= max;
const optional = <K extends string, V>(key: K, value: V | undefined) => (value ? ({ [key]: value } as Record<K, V>) : ({} as Partial<Record<K, V>>));
const isTime = (text: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(text);
const badDue = 'The due date must be written as YYYY-MM-DD.';

/** How long a note just saved can be taken back. */
export const UNDO_MS = 120_000;

const SETTING_OK: { [K in Exclude<keyof Settings, 'me'>]-?: (value: Required<Settings>[K]) => boolean } = {
  theme: (v) => v === 'dark' || v === 'light' || v === 'system',
  heatAdjust: (v) => typeof v === 'boolean',
  heatIndexC: (v) => between(v, 0, 70),
  restSeconds: (v) => Number.isInteger(v) && between(v, 5, 3600),
  proteinTargetG: (v) => between(v, 0, 500),
  kcalTargets: (v) => (['rest', 'moderate', 'heavy'] as const).every((day) => Number.isInteger(v?.[day]) && between(v[day], 500, 10000)),
  servingBudget: (v) => between(v, 0, 100_000),
  avoid: (v) => Array.isArray(v) && v.every((kind) => FOOD_KINDS.includes(kind)),
  copiedAt: (v) => typeof v === 'string' && !Number.isNaN(Date.parse(v)),
};
const settingsOk = (patch: Partial<Settings>) => Object.entries(patch).every(([key, value]) => (SETTING_OK as Record<string, ((v: never) => boolean) | undefined>)[key]?.(value as never) === true);

/** Moved and skipped days are kept for the patterns, which look back four weeks. */
const PLAN_KEEP_DAYS = 60;
const slotOk = ({ weekday: day, time }: { weekday: number; time: string }) => Number.isInteger(day) && between(day, 0, 6) && isTime(time);

/** Why a workout cannot be saved, or null when it can. */
function workoutProblem(data: AppData, { title, sets, run, durationMin, effort }: { title: string; sets: SetLog[]; run?: RunLog; durationMin: number; effort?: number }): string | null {
  if (!title.trim()) return 'Name the workout.';
  if (sets.some((s) => s.seconds !== undefined && !between(s.seconds, 1, 3600))) return 'A set by time lasts from 1 to 3600 seconds.';
  if (sets.some((s) => !between(s.reps, 1, 1000) || !between(s.loadKg, 0, 1000))) return 'Each set needs reps of at least 1 and a load of 0 kg or more.';
  if (!between(durationMin, 0, 1440)) return 'The duration is not valid.';
  if (effort !== undefined && !(Number.isInteger(effort) && between(effort, 1, 10))) return 'Effort goes from 1 to 10.';
  if (sets.some((s) => !data.body.exercises.some((e) => e.id === s.exerciseId))) return 'That exercise is not on the list.';
  if (run && !(between(run.distanceKm, 0.01, 500) && between(run.durationSec, 1, 172_800) && (run.start === undefined || isTime(run.start)))) return 'A run needs a distance and a time.';
  return null;
}

const mealOk = ({ name, kcal, proteinG, carbsG = 0, fatG = 0, slot }: MealFields) =>
  Boolean(name.trim()) && between(kcal, 0, 10000) && between(proteinG, 0, 500) && between(carbsG, 0, 2000) && between(fatG, 0, 1000) && (slot === undefined || MEAL_SLOTS.includes(slot));
/** What a meal or a food says of itself. Carbs and fat of 0 are kept, because 0 is not the same as unknown. */
const mealFields = ({ name, kcal, proteinG, carbsG, fatG, slot }: MealFields): MealFields => ({ name: name.trim(), kcal, proteinG, ...(carbsG === undefined ? {} : { carbsG }), ...(fatG === undefined ? {} : { fatG }), ...optional('slot', slot) });
const kitchenOk = ({ id, have, buy, pricePerKg, pricedOn, no }: KitchenPatch, today: DayKey) =>
  Boolean(id) && [have, pricedOn, no].every((d) => d === undefined || d === null || (isDayKey(d) && d <= today)) && (buy === undefined || buy === null || typeof buy === 'boolean') && (pricePerKg === undefined || pricePerKg === null || between(pricePerKg, 0.01, 100_000));
const badMeal = 'A meal needs a name, calories and protein.';

/**
 * A finished session sent again changes the saved one as an edit does, and nothing saved is dropped. Whichever has
 * more sets is taken as the newer: it wins where they differ, and every set the other alone has is kept.
 */
function sentAgain(data: AppData, saved: WorkoutSession, sent: Extract<Command, { type: 'workout.complete' }>, ctx: CommandContext): CommandResult {
  const mine = { ...sent, title: sent.title.trim(), date: sent.date ?? saved.date, note: sent.note?.trim() || undefined };
  const [newer, older] = mine.sets.length < saved.sets.length ? [saved, mine] : [mine, saved];
  // shortcut: a set is known by its exercise and its place among that exercise's sets; sets need ids to tell apart two tabs that each did their own.
  const unmatched = new Map<string, number>();
  for (const { exerciseId } of newer.sets) unmatched.set(exerciseId, (unmatched.get(exerciseId) ?? 0) + 1);
  const extra = older.sets.filter(({ exerciseId }) => {
    const left = unmatched.get(exerciseId) ?? 0;
    unmatched.set(exerciseId, left - 1);
    return left <= 0;
  });
  const to = {
    title: newer.title,
    date: newer.date,
    sets: [...newer.sets, ...extra],
    durationMin: Math.max(saved.durationMin, mine.durationMin),
    effort: newer.effort ?? older.effort,
    note: newer.note ?? older.note,
    run: newer.run ?? older.run,
  };
  const text = (s: typeof to) => JSON.stringify([s.title, s.date, s.durationMin, s.effort, s.note, s.run, s.sets.map((x) => [x.exerciseId, x.reps, x.loadKg, x.seconds])]);
  const { title, date, sets, durationMin, effort, note, run } = saved;
  if (text(to) === text({ title, date, sets, durationMin, effort, note, run })) return done(data, [], saved.id);
  return applyCommand(data, { type: 'workout.edit', sessionId: saved.id, ...to }, ctx);
}

export function applyCommand(data: AppData, command: Command, ctx: CommandContext): CommandResult {
  const at = ctx.now.toISOString();
  const today = ctx.today ?? dayKey(ctx.now);
  const event = (fields: Omit<MemoryEvent, 'id' | 'at' | 'day'> & { day?: DayKey }): MemoryEvent => ({ id: ctx.newId('evt'), at, day: today, ...fields });
  const tasks = (next: Task[]): AppData => ({ ...data, focus: { ...data.focus, tasks: next } });
  const findTask = (id: string) => data.focus.tasks.find((t) => t.id === id);
  const putTask = (task: Task) => tasks(data.focus.tasks.map((t) => (t.id === task.id ? task : t)));
  // The one way a task is finished, so the Mind node, the deep work tick and a linked priority always follow.
  const finish = (task: Task): CommandResult => {
    const track = trackOf(data, task.projectId);
    const events = [event({ kind: 'task.completed', region: 'focus', refId: task.id, title: task.title, pillar: track ? trackPillar(track) : 'mind' })];
    return done(putTask({ ...task, status: 'done', completedAt: at }), events, task.id);
  };

  // Every `date` records something that happened, so it cannot be malformed or still to come.
  if ('date' in command && command.date !== undefined && !(isDayKey(command.date) && command.date <= today)) return fail('invalid', 'The date must be today or earlier.');

  switch (command.type) {
    case 'priority.set': {
      const title = command.title.trim();
      if (!title) return fail('invalid', 'Write the priority first.');
      if (command.taskId && !findTask(command.taskId)) return fail('not_found', 'That task no longer exists.');
      return done({ ...data, priority: { date: today, title, done: false, ...optional('taskId', command.taskId) } });
    }
    case 'priority.toggle': {
      if (!data.priority) return fail('not_found', 'There is no priority to mark.');
      const marked = { ...data, priority: { ...data.priority, done: command.done } };
      // Marking a linked priority done also finishes its Focus task. Undoing leaves the task finished.
      const task = command.done && data.priority.taskId ? findTask(data.priority.taskId) : undefined;
      return task && task.status !== 'done' ? applyCommand(marked, { type: 'task.complete', taskId: task.id }, ctx) : done(marked);
    }
    case 'sleep.log': {
      if (!between(command.hours, 0, 24)) return fail('invalid', 'Sleep hours must be between 0 and 24.');
      const date = command.date ?? today;
      const sleep = [...data.sleep.filter((s) => s.date !== date), { date, hours: command.hours, quality: command.quality }].sort((a, b) => a.date.localeCompare(b.date));
      const events = [event({ kind: 'sleep.logged', region: 'rhythm', refId: date, title: `Slept ${command.hours} h`, pillar: 'mind', hours: command.hours, day: date })];
      // A correction below the gate takes the tick back.
      const habits = command.hours >= SLEEP_GATE_HOURS ? data.rhythm.habits : untickHabits(data.rhythm.habits, 'sleep.logged', date);
      return done({ ...data, sleep, rhythm: { ...data.rhythm, habits } }, events, date);
    }
    case 'settings.update':
      if (!settingsOk(command.patch)) return fail('invalid', 'That setting is out of range.');
      return done({ ...data, settings: { ...data.settings, ...command.patch } });

    case 'note.capture': {
      const own = command.text.trim();
      // A recording is a note before it has words.
      if (!own && !(command.source === 'voice' && command.durationSec)) return fail('invalid', 'The note is empty.');
      const id = ctx.newId('note');
      const { tags, links, handles } = parseInput(own);
      const date = command.date ?? today;
      const derived = command.derived?.trim();
      const blocks: TextBlock[] = [{ id: `${id}-1`, kind: 'original', by: 'me', text: own, at }, ...(derived ? [{ id: `${id}-2`, kind: 'derived', by: 'ai', text: derived, at } as const] : [])];
      const note: Note = { id, createdAt: at, date, source: command.source, blocks, tags, links, handles, ...optional('durationSec', command.durationSec) };
      const events = [event({ kind: 'note.captured', region: 'notes', refId: id, title: own.slice(0, 60) || 'Voice note', pillar: 'none', tags, links, handles, day: date })];
      return done({ ...data, notes: [note, ...data.notes] }, events, id);
    }
    case 'note.undoCapture': {
      // The one way a note leaves: taking back what was saved a moment ago. AI tools do not get it.
      const note = data.notes.find((n) => n.id === command.noteId);
      if (!note) return fail('not_found', 'That note no longer exists.');
      const untouched = note.blocks.every((b) => b.kind !== 'thought') && note.blocks.filter((b) => b.by === 'me').length < 2;
      // Another device's note may have come before it by the time it runs again.
      if (!untouched || (!ctx.replay && note !== data.notes[0]) || ctx.now.getTime() - Date.parse(note.createdAt) > UNDO_MS) return fail('invalid', 'That note is no longer the one just saved, so it stays.');
      return done(withoutNote(data, note));
    }
    case 'note.addThought': {
      const note = data.notes.find((n) => n.id === command.noteId);
      // The note was taken back elsewhere, and the thought stays as a note of its own.
      if (!note && ctx.replay) return applyCommand(data, { type: 'note.capture', text: command.text, source: 'text' }, ctx);
      if (!note) return fail('not_found', 'That note no longer exists.');
      const text = command.text.trim();
      if (!text) return fail('invalid', 'The thought is empty.');
      const id = ctx.newId('thought');
      const parsed = parseInput(text);
      const merge = (a: string[], b: string[]) => [...new Set([...a, ...b])];
      const notes = data.notes.map((n) => (n.id === note.id ? { ...n, blocks: [...n.blocks, { id, kind: 'thought', by: 'me', text, at } as const], tags: merge(n.tags, parsed.tags), links: merge(n.links, parsed.links), handles: merge(n.handles, parsed.handles) } : n));
      const events = [event({ kind: 'note.thought_added', region: 'notes', refId: id, parentId: note.id, title: text.slice(0, 60), pillar: 'none', tags: parsed.tags, links: parsed.links, handles: parsed.handles })];
      return done({ ...data, notes }, events, id);
    }
    case 'note.addWords': {
      const note = data.notes.find((n) => n.id === command.noteId);
      // The person's own words for a recording taken back elsewhere are kept as a note; a machine's go with it.
      if (!note && ctx.replay && command.by === 'me') return applyCommand(data, { type: 'note.capture', text: command.text, source: 'text' }, ctx);
      if (!note || note.source !== 'voice') return fail('not_found', 'That voice note no longer exists.');
      const text = command.text.trim();
      if (!text) return fail('invalid', 'Write the words first.');
      const machine = command.by === 'ai';
      if (machine && derivedVersion(note)) return fail('invalid', 'That note has its words already.');
      const id = ctx.newId('words');
      const block: TextBlock = machine ? { id, kind: 'derived', by: 'ai', text, at, from: { name: 'your voice' } } : { id, kind: 'original', by: 'me', text, at };
      // What was said counts like what was typed: the same plain rules read its tags, people and links. No model files anything.
      const parsed = parseInput(text);
      const merge = (a: string[], b: string[]) => [...new Set([...a, ...b])];
      const next: Note = { ...note, blocks: [...note.blocks, block], tags: merge(note.tags, parsed.tags), links: merge(note.links, parsed.links), handles: merge(note.handles, parsed.handles) };
      // Nothing else happened, so no event is kept and no habit is ticked; the map follows from the saved note.
      return done(withMap({ ...data, notes: data.notes.map((n) => (n.id === note.id ? next : n)) }), [], id);
    }
    case 'plan.start': {
      const { setup, split, exercises } = command;
      if (data.body.split.length) return fail('invalid', 'There is a training plan already.');
      if (!split.length || !(Number.isInteger(setup.daysPerWeek) && between(setup.daysPerWeek, 1, 7))) return fail('invalid', 'Pick the days and what you can use.');
      const added = exercises.filter((e) => !data.body.exercises.some((known) => known.id === e.id));
      const known = [...data.body.exercises, ...added];
      if (split.some((s) => !slotOk(s) || s.exercises.some((e) => !known.some((k) => k.id === e.exerciseId)))) return fail('invalid', 'That plan is not complete.');
      return done({ ...data, body: { ...data.body, exercises: known, split, plan: [...data.body.plan.filter((m) => m.kind !== 'setup'), { ...setup, id: 'setup', date: today }] } });
    }
    case 'plan.mark': {
      const { mark } = command;
      if (!isDayKey(mark.date)) return fail('invalid', 'That day is not valid.');
      if (mark.kind === 'change') {
        const session = data.body.split.find((s) => s.id === mark.splitId);
        if (!session) return fail('not_found', 'That session is no longer in the plan.');
        // Inside its own week, so that it is never counted in two.
        if (weekday(mark.date) !== session.weekday || (mark.to !== null && !(isDayKey(mark.to) && weekStart(mark.to) === weekStart(mark.date)))) return fail('invalid', 'Pick a day in the same week.');
      }
      const kept = data.body.plan.filter((m) => m.id !== mark.id && !(m.kind === 'change' && m.date < addDays(today, -PLAN_KEEP_DAYS)));
      return done({ ...data, body: { ...data.body, plan: mark.kind === 'change' && mark.to === mark.date ? kept : [...kept, mark] } }, [], mark.id);
    }
    case 'plan.unmark':
      return done({ ...data, body: { ...data.body, plan: data.body.plan.filter((m) => m.id !== command.markId) } });
    case 'plan.slot': {
      const { splitId, slot } = command;
      if (!data.body.split.some((s) => s.id === splitId)) return fail('not_found', 'That session is no longer in the plan.');
      if (slot && !slotOk(slot)) return fail('invalid', 'Pick a day and a time.');
      const split = slot ? data.body.split.map((s) => (s.id === splitId ? { ...s, ...slot } : s)) : data.body.split.filter((s) => s.id !== splitId);
      // The changes to its old days no longer point anywhere.
      return done({ ...data, body: { ...data.body, split, plan: data.body.plan.filter((m) => !(m.kind === 'change' && m.splitId === splitId)) } }, [], splitId);
    }
    case 'routine.save': {
      const { weekdays } = command;
      const { id: given, restSec, items } = command.workout;
      const { body } = data;
      if (given && !body.workouts.some((w) => w.id === given)) return fail('not_found', 'That workout no longer exists.');
      const problem = routineProblem(body.exercises, command.workout, weekdays);
      if (problem) return fail('invalid', problem);
      const id = given ?? ctx.newId('workout');
      const workout: Workout = { id, name: command.workout.name.trim(), restSec, items: items.map((item) => cleanItem(item, restSec)) };
      const exercises = plannedFrom(workout);
      const own = body.split.filter((s) => s.workoutId === id);
      // A row that stays keeps its id and time, so history and moved days still point at it.
      const stays = weekdays.flatMap((day) => own.find((s) => s.weekday === day) ?? []);
      const time = (stays[0] ?? own[0])?.time ?? '17:00';
      const added = weekdays.filter((day) => !stays.some((s) => s.weekday === day)).map((weekday): SplitSession => ({ id: ctx.newId('split'), weekday, time, type: 'lift', title: workout.name, exercises, intensity: 'moderate', workoutId: id, since: today }));
      const gone = new Set(own.filter((s) => !stays.includes(s)).map((s) => s.id));
      const split = [...body.split.filter((s) => !gone.has(s.id)).map((s) => (s.workoutId === id ? { ...s, title: workout.name, exercises } : s)), ...added];
      const workouts = given ? body.workouts.map((w) => (w.id === id ? workout : w)) : [...body.workouts, workout];
      const plan = body.plan.filter((m) => !(m.kind === 'change' && gone.has(m.splitId)));
      return done({ ...data, body: { ...body, workouts, split, plan } }, [], id);
    }
    case 'routine.delete': {
      const { body } = data;
      if (!body.workouts.some((w) => w.id === command.workoutId)) return fail('not_found', 'That workout no longer exists.');
      const gone = new Set(body.split.filter((s) => s.workoutId === command.workoutId).map((s) => s.id));
      return done({
        ...data,
        body: {
          ...body,
          workouts: body.workouts.filter((w) => w.id !== command.workoutId),
          split: body.split.filter((s) => !gone.has(s.id)),
          plan: body.plan.filter((m) => !(m.kind === 'change' && gone.has(m.splitId))),
        },
      });
    }
    case 'workout.complete': {
      const kept = command.key ? `session-once-${command.key}` : undefined;
      const problem = workoutProblem(data, command);
      if (problem) return fail('invalid', problem);
      const saved = data.body.sessions.find((s) => s.id === kept);
      if (saved) return sentAgain(data, saved, command, ctx);
      const id = kept ?? ctx.newId('session');
      const date = command.date ?? today;
      const logged = { id, date, completedAt: at, type: command.sessionType, title: command.title.trim(), sets: command.sets, durationMin: command.durationMin, ...optional('splitId', command.splitId), ...optional('workoutId', command.workoutId), ...optional('run', command.run), ...optional('effort', command.effort), ...optional('note', command.note?.trim()) };
      const session: WorkoutSession = { ...logged, ...sessionLoad(logged, data.body) };
      const events = [event({ kind: 'workout.completed', region: 'body', refId: id, title: session.title, pillar: 'body', muscles: session.muscles, intensity: session.intensity, day: date })];
      return done({ ...data, body: { ...data.body, sessions: [...data.body.sessions, session] } }, events, id);
    }
    case 'workout.edit': {
      const index = data.body.sessions.findIndex((s) => s.id === command.sessionId);
      const before = data.body.sessions[index];
      if (!before) return fail('not_found', 'That workout no longer exists.');
      const problem = workoutProblem(data, command);
      if (problem) return fail('invalid', problem);
      const { run: _, effort: _effort, note: _note, ...kept } = before;
      const edited = { ...kept, date: command.date ?? before.date, title: command.title.trim(), sets: command.sets, durationMin: command.durationMin, ...optional('run', command.run), ...optional('effort', command.effort), ...optional('note', command.note?.trim()) };
      const session: WorkoutSession = { ...edited, ...sessionLoad(edited, data.body) };
      // Taken out and put back in its place, so the week, the day's target, Mind and Rhythm all follow.
      const cleared = withoutWorkout(data, before);
      const sessions = [...cleared.body.sessions.slice(0, index), session, ...cleared.body.sessions.slice(index)];
      const logged = event({ kind: 'workout.completed', region: 'body', refId: session.id, title: session.title, pillar: 'body', muscles: session.muscles, intensity: session.intensity, day: session.date });
      const next = applyMemoryEvent({ ...cleared, body: { ...cleared.body, sessions } }, { ...logged, at: before.completedAt });
      // On the same day, a tick the person took off by hand stays off.
      return done(session.date === before.date ? { ...next, rhythm: data.rhythm } : next, [], session.id);
    }
    case 'workout.remove': {
      const session = data.body.sessions.find((s) => s.id === command.sessionId);
      if (!session) return fail('not_found', 'That workout no longer exists.');
      return done(withoutWorkout(data, session));
    }
    case 'exercise.save': {
      const { id, primary, secondary } = command.exercise;
      const name = command.exercise.name.trim();
      if (!name) return fail('invalid', 'Name the exercise.');
      if (!primary.length || [...primary, ...secondary].some((m) => !MUSCLE_GROUPS.includes(m))) return fail('invalid', 'Pick the muscles it works.');
      const known = data.body.exercises.some((e) => e.id === id);
      if (id && known && command.add) return done(data, [], id);
      if (id && !known && !command.add) return fail('not_found', 'That exercise no longer exists.');
      // Two devices may each have added it, and each may have logged it.
      if (!ctx.replay && data.body.exercises.some((e) => e.id !== id && e.name.toLowerCase() === name.toLowerCase())) return fail('invalid', 'An exercise already has that name.');
      const exercise = { id: id ?? ctx.newId('exercise'), name, primary: [...new Set(primary)], secondary: [...new Set(secondary)].filter((m) => !primary.includes(m)) };
      const exercises = known ? data.body.exercises.map((e) => (e.id === id ? exercise : e)) : [...data.body.exercises, exercise];
      return done({ ...data, body: { ...data.body, exercises } }, [], exercise.id);
    }
    case 'exercise.remove': {
      if (!data.body.exercises.some((e) => e.id === command.exerciseId)) return fail('not_found', 'That exercise no longer exists.');
      const uses = (list: { exerciseId: string }[]) => list.some((item) => item.exerciseId === command.exerciseId);
      if (data.body.sessions.some((s) => uses(s.sets)) || data.body.split.some((s) => uses(s.exercises)) || data.body.workouts.some((w) => uses(w.items))) return fail('invalid', 'A saved, planned or logged workout uses that exercise, so it stays on the list.');
      return done({ ...data, body: { ...data.body, exercises: data.body.exercises.filter((e) => e.id !== command.exerciseId) } });
    }
    case 'meal.log': {
      if (!mealOk(command)) return fail('invalid', badMeal);
      const name = command.name.trim();
      const id = ctx.newId('meal');
      const date = command.date ?? today;
      const meal = { id, date, at, ...mealFields(command), ...optional('usualId', command.usualId), ...optional('recipeId', command.recipeId) };
      const events = [event({ kind: 'meal.logged', region: 'body', refId: id, title: name, pillar: 'body', day: date })];
      return done({ ...data, body: { ...data.body, meals: [...data.body.meals, meal] } }, events, id);
    }
    case 'meal.edit': {
      const before = data.body.meals.find((m) => m.id === command.mealId);
      if (!before) return fail('not_found', 'That meal no longer exists.');
      if (!mealOk(command)) return fail('invalid', badMeal);
      const { carbsG: _carbs, fatG: _fat, ...kept } = before;
      const meal: MealEntry = { ...kept, date: command.date ?? before.date, ...mealFields(command) };
      const events = data.events.map((e) => (e.kind === 'meal.logged' && e.refId === meal.id ? { ...e, title: meal.name, day: meal.date } : e));
      const next = { ...data, events, body: { ...data.body, meals: data.body.meals.map((m) => (m.id === meal.id ? meal : m)) } };
      // The tick follows only when the edit changes whether a day's target is met.
      let { rhythm } = next;
      for (const day of new Set([before.date, meal.date])) {
        const was = fuelMet(data, day);
        const is = fuelMet(next, day);
        if (was && !is) rhythm = { ...rhythm, habits: untickHabits(rhythm.habits, 'meal.logged', day) };
        if (!was && is) rhythm = tickDay(rhythm, 'meal.logged', day);
      }
      return done({ ...next, rhythm }, [], meal.id);
    }
    case 'meal.remove': {
      const meal = data.body.meals.find((m) => m.id === command.mealId);
      if (!meal) return fail('not_found', 'That meal no longer exists.');
      const next = { ...data, body: { ...data.body, meals: data.body.meals.filter((m) => m.id !== meal.id) } };
      // Removing the meal that had met the day's target takes the tick back.
      const lost = fuelMet(data, meal.date) && !fuelMet(next, meal.date);
      return done(lost ? { ...next, rhythm: { ...next.rhythm, habits: untickHabits(next.rhythm.habits, 'meal.logged', meal.date) } } : next);
    }
    case 'food.save': {
      const { id: given, ...fields } = command.food;
      if (!mealOk(fields)) return fail('invalid', 'A food needs a name, calories and protein.');
      if (given && !data.body.usuals.some((u) => u.id === given)) return fail('not_found', 'That food no longer exists.');
      const food: MealUsual = { id: given ?? ctx.newId('usual'), ...mealFields(fields) };
      const usuals = given ? data.body.usuals.map((u) => (u.id === given ? food : u)) : [...data.body.usuals, food];
      return done({ ...data, body: { ...data.body, usuals } }, [], food.id);
    }
    case 'food.remove':
      if (!data.body.usuals.some((u) => u.id === command.foodId)) return fail('not_found', 'That food no longer exists.');
      return done({ ...data, body: { ...data.body, usuals: data.body.usuals.filter((u) => u.id !== command.foodId) } });
    case 'kitchen.set': {
      if (!command.items.length || !command.items.every((item) => kitchenOk(item, today))) return fail('invalid', 'That price or day is not valid.');
      const kitchen = new Map(data.body.kitchen.map((k) => [k.id, k]));
      for (const patch of command.items) {
        const next = Object.entries({ ...kitchen.get(patch.id), ...patch }).filter(([, value]) => value !== null && value !== undefined && value !== false);
        kitchen.set(patch.id, Object.fromEntries(next) as unknown as KitchenItem);
      }
      return done({ ...data, body: { ...data.body, kitchen: [...kitchen.values()] } });
    }

    case 'fuel.setIntensity': {
      const date = command.date ?? today;
      const fuelDays = [...data.body.fuelDays.filter((f) => f.date !== date), fuelDay(date, command.intensity, command.intensity)];
      return done({ ...data, body: { ...data.body, fuelDays } });
    }
    case 'body.saveSnapshot': {
      const { snapshot } = command;
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(snapshot.month) || snapshot.month > today.slice(0, 7)) return fail('invalid', 'The month must be this one or earlier.');
      if (!between(snapshot.heightCm, 50, 272) || !between(snapshot.weightKg, 20, 400)) return fail('invalid', 'Enter a height in cm and a weight in kg.');
      if ((['bodyFat', 'shoulders', 'waist', 'muscle'] as const).some((key) => !between(snapshot.morph[key], 0, 1))) return fail('invalid', 'Each slider goes from 0 to 1.');
      const monthly = [...data.body.monthly.filter((m) => m.month !== snapshot.month), snapshot].sort((a, b) => a.month.localeCompare(b.month));
      return done({ ...data, body: { ...data.body, monthly } });
    }
    case 'topic.rename':
    case 'topic.addName':
    case 'topic.removeName':
    case 'topic.merge':
    case 'link.accept':
    case 'link.dismiss':
    case 'link.undo':
    case 'topic.gather':
    case 'topic.scatter': {
      const result = changeTopics(data, command, at);
      return 'message' in result ? fail(result.code, result.message) : done(withMap(result.data), [], result.id);
    }
    case 'habit.toggle':
    case 'habit.add':
    case 'habit.set':
    case 'habit.skip':
    case 'habit.save':
    case 'habit.archive': {
      const result = changeHabits(data, command, today, ctx.newId, ctx.replay);
      return 'message' in result ? fail(result.code, result.message) : done(result.data, [], result.id);
    }
    case 'reset.complete': {
      if (!between(command.minutes, 1, 240)) return fail('invalid', 'A reset lasts from 1 to 240 minutes.');
      const id = ctx.newId('reset');
      const events = [event({ kind: 'reset.completed', region: 'rhythm', refId: id, title: 'Mental reset', pillar: 'mind' })];
      return done({ ...data, rhythm: { ...data.rhythm, resets: [...data.rhythm.resets, { id, at, minutes: command.minutes }] } }, events, id);
    }
    case 'project.add': {
      const name = command.name.trim();
      if (!name || name.length > 60) return fail('invalid', 'Name the project in 60 characters or fewer.');
      const known = data.focus.projects.find((p) => foldName(p.name) === foldName(name));
      if (known) return done(data, [], known.id);
      const id = ctx.newId('project');
      return done(withMap({ ...data, focus: { ...data.focus, projects: [...data.focus.projects, { id, track: 'own', name, description: '' }] } }), [], id);
    }
    case 'task.add': {
      const title = command.title.trim();
      if (!title) return fail('invalid', 'Name the task.');
      if (!trackOf(data, command.projectId)) return fail('not_found', 'That project does not exist.');
      if (command.due && !isDayKey(command.due)) return fail('invalid', badDue);
      const over = overLimit(data, command.projectId);
      if (over && !ctx.replay) return fail('task_limit', limitMessage);
      const { target, unit, step } = command;
      const amount = target === undefined && unit === undefined && step === undefined ? {} : cleanAmount(target, unit, step);
      if (typeof amount === 'string') return fail('invalid', amount);
      const id = ctx.newId('task');
      const task: Task = { id, projectId: command.projectId, title, status: over ? 'parked' : 'active', createdAt: at, ...optional('due', command.due), ...optional('delegateTo', command.delegateTo?.trim()), ...amount };
      return done(tasks([...data.focus.tasks, task]), [], id);
    }
    case 'task.complete': {
      const task = findTask(command.taskId);
      if (!task) return fail('not_found', 'That task no longer exists.');
      return task.status === 'done' ? done(data) : finish(task);
    }
    case 'task.update': {
      const task = findTask(command.taskId);
      if (!task) return fail('not_found', 'That task no longer exists.');
      const { patch } = command;
      const over = patch.status === 'active' && task.status !== 'active' && overLimit(data, task.projectId);
      if (over && !ctx.replay) return fail('task_limit', limitMessage);
      if (patch.title !== undefined && !patch.title.trim()) return fail('invalid', 'Name the task.');
      if (patch.due && !isDayKey(patch.due)) return fail('invalid', badDue);
      const updated: Task = { ...task };
      if (patch.title !== undefined) updated.title = patch.title.trim();
      if (patch.due !== undefined) { if (patch.due) updated.due = patch.due; else delete updated.due; }
      if (patch.delegateTo !== undefined) { if (patch.delegateTo?.trim()) updated.delegateTo = patch.delegateTo.trim(); else delete updated.delegateTo; }
      if (patch.status !== undefined && !over) { updated.status = patch.status; delete updated.completedAt; }
      const { target, unit, step } = patch;
      if (target === null && unit === null && step === null) {
        delete updated.target;
        delete updated.unit;
        delete updated.step;
        delete updated.amount;
      } else if (target !== undefined || unit !== undefined || step !== undefined) {
        const amount = cleanAmount(target ?? undefined, unit ?? undefined, step ?? undefined);
        if (typeof amount === 'string') return fail('invalid', amount);
        Object.assign(updated, amount);
      }
      // A target lowered to what is already done is reached, so the task finishes as an amount would finish it.
      const reached = updated.status === 'active' && updated.target !== undefined && updated.target < (task.target ?? 0) && (updated.amount ?? 0) >= updated.target;
      return reached ? finish(updated) : done(putTask(updated), [], task.id);
    }
    case 'task.progress': {
      const task = findTask(command.taskId);
      if (!task) return fail('not_found', 'That task no longer exists.');
      if (task.status !== 'active') return fail('invalid', 'That task is not open.');
      if (task.target === undefined) return fail('invalid', 'That task has no amount to count.');
      const { by, amount: set } = command;
      if ((by === undefined) === (set === undefined) || (by !== undefined && !(Number.isFinite(by) && by !== 0))) return fail('invalid', 'Enter an amount to add or take away.');
      if (set !== undefined && !between(set, 0, MOST)) return fail('invalid', 'Enter an amount from 0 to 100,000.');
      const next = round2(set ?? Math.min(MOST, Math.max(0, (task.amount ?? 0) + by!)));
      const { amount: _, ...rest } = task;
      const moved: Task = next ? { ...rest, amount: next } : rest;
      return next >= task.target ? finish(moved) : done(putTask(moved), [], task.id);
    }
    case 'task.remove': {
      if (!findTask(command.taskId)) return fail('not_found', 'That task no longer exists.');
      const next = tasks(data.focus.tasks.filter((t) => t.id !== command.taskId));
      if (next.priority?.taskId !== command.taskId) return done(next);
      const { taskId: _, ...priority } = next.priority;
      return done({ ...next, priority });
    }

    case 'me.save': {
      const problem = meProblem(command.me, today);
      return problem ? fail('invalid', problem) : done({ ...data, settings: { ...data.settings, me: command.me } });
    }

    case 'matrix.update': {
      if (!data.focus.thesisMatrix.some((c) => c.id === command.cellId)) return fail('not_found', 'That cylinder does not exist.');
      if (command.strengthMpa !== undefined && !between(command.strengthMpa, 0, 200)) return fail('invalid', 'Strength is given in MPa, from 0 to 200.');
      const thesisMatrix = data.focus.thesisMatrix.map((c) => (c.id === command.cellId ? { ...c, status: command.status, ...(command.strengthMpa === undefined ? {} : { strengthMpa: command.strengthMpa }) } : c));
      return done({ ...data, focus: { ...data.focus, thesisMatrix } });
    }
    case 'person.save': {
      const name = command.person.name.trim();
      // Relations name people as "[[Name]]", so a name is unique and free of the link's own marks.
      if (!name || /[[\]|\n]/.test(name)) return fail('invalid', 'A person needs a name, without [ ] or |.');
      const { ring, closeness } = command.person;
      if (!RINGS.includes(ring)) return fail('invalid', 'Pick a ring.');
      if (closeness !== undefined && !(Number.isInteger(closeness) && between(closeness, 1, 10))) return fail('invalid', 'Closeness goes from 1 to 10.');
      const id = command.person.id ?? ctx.newId('person');
      const handle = command.person.handle?.trim().replace(/^@+/, '').toLowerCase();
      const others = data.people.filter((p) => p.id !== id);
      if (others.some((p) => p.name.toLowerCase() === name.toLowerCase())) return fail('invalid', 'Someone already has that name.');
      if (handle && others.some((p) => p.handle === handle)) return fail('invalid', `@${handle} is already taken.`);
      const person: Person = { ...command.person, id, name };
      if (handle) person.handle = handle;
      else delete person.handle;

      const before = data.people.find((p) => p.id === id);
      // Run again after another device removed them: a removal wins over a change.
      if (ctx.replay && command.person.id && !command.person.is_self && !before) return fail('not_found', 'That person was removed.');
      // A topic with the person's name was this person all along.
      const same = data.topics.find((t) => topicNames(t).some((n) => foldName(n) === foldName(name)));
      const also = [...new Set([...(before?.also ?? []), ...(before ? [before.name] : [])])].filter((n) => foldName(n) !== foldName(name));
      if (also.length) person.also = also;
      // A rename carries over to everyone whose relations name this person.
      const relink = (other: Person): Person => {
        if (!before || before.name === name) return other;
        const next = { ...other };
        for (const key of [...RELATION_KEYS, 'knows'] as const) {
          const list = next[key];
          if (list) next[key] = list.map((v) => (linkTarget(v).toLowerCase() === before.name.toLowerCase() ? `[[${name}]]` : v));
        }
        return next;
      };
      const people = before ? data.people.map((p) => (p.id === id ? person : relink(p))) : [...data.people, person];
      const node = personNode(person, at);
      const known = data.mind.nodes.some((n) => n.id === node.id);
      const nodes = known ? data.mind.nodes.map((n) => (n.id === node.id ? { ...node, createdAt: n.createdAt } : n)) : [...data.mind.nodes, node];
      const edges = known ? data.mind.edges : [...data.mind.edges, { id: `${node.id}>hub:network`, source: node.id, target: 'hub:network', kind: 'belongs' as const }];
      const next = { ...data, people, mind: { nodes, edges } };
      return done(withMap(same ? foldTopic(next, person, same) : next), [], id);
    }
    case 'person.remove': {
      const person = data.people.find((p) => p.id === command.personId);
      if (!person || person.is_self) return fail('not_found', 'That person does not exist.');
      const node = `person:${person.id}`;
      const mind = { nodes: data.mind.nodes.filter((n) => n.id !== node), edges: data.mind.edges.filter((e) => e.source !== node && e.target !== node) };
      // Relations that name them stay as words.
      return done(withMap({ ...data, people: data.people.filter((p) => p !== person), noteLinks: data.noteLinks.filter((l) => l.to !== node), mind }));
    }
    case 'agents.setAccess': {
      const access = { read: command.read ?? data.core.access.read, write: command.write ?? data.core.access.write };
      const entries = (['read', 'write'] as const)
        .filter((key) => access[key] !== data.core.access[key])
        .map((key) => ({ id: ctx.newId('audit'), at, actor: 'You', action: 'switch' as const, target: `Agents may ${key === 'read' ? 'read' : 'change'}: ${access[key] ? 'on' : 'off'}`, allowed: true }));
      return done({ ...data, core: { ...data.core, access, audit: [...data.core.audit, ...entries].slice(-AUDIT_CAP) } });
    }
  }
}


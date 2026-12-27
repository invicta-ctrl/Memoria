// The changes to habits and their records. Apart from habits.ts so that only saving loads them, not the first screen.
import { active, logId, onWeekday, withDay } from './habits';
import type { AppData, DayKey, Habit, HabitIcon, HabitLog } from './types';

/** The icons a habit can have. */
export const HABIT_ICONS = ['moon', 'barbell', 'fork-knife', 'note', 'focus', 'wind', 'study', 'drop', 'book', 'list', 'run', 'heart', 'sun', 'pill', 'leaf', 'music', 'pencil', 'phone', 'bed', 'star'] as const;

export const round2 = (n: number): number => Math.round(n * 100) / 100;

/** The record of one habit and day, brought to what `patch` says. One that says nothing is dropped. */
export function withLog(logs: HabitLog[], habitId: string, date: DayKey, patch: { amount?: number; skipped?: boolean }): HabitLog[] {
  const id = logId(habitId, date);
  const old = logs.find((l) => l.id === id);
  const merged = { ...old, ...patch };
  const log: HabitLog = { id, habitId, date, ...(merged.amount ? { amount: merged.amount } : {}), ...(merged.skipped ? { skipped: true } : {}) };
  if (!log.amount && !log.skipped) return old ? logs.filter((l) => l !== old) : logs;
  return old ? logs.map((l) => (l === old ? log : l)) : [...logs, log];
}

export interface HabitDraft {
  /** Set to edit that habit. */
  id?: string;
  label: string;
  detail?: string;
  icon?: HabitIcon;
  target?: number;
  unit?: string;
  step?: number;
  days?: number[];
}

export type HabitCommand =
  /** With `done` it sets that state, as a waiting command must; without it it flips. */
  | { type: 'habit.toggle'; habitId: string; date?: DayKey; done?: boolean }
  | { type: 'habit.add'; habitId: string; by: number; date?: DayKey }
  | { type: 'habit.set'; habitId: string; amount: number; date?: DayKey }
  | { type: 'habit.skip'; habitId: string; skipped: boolean; date?: DayKey }
  | { type: 'habit.save'; habit: HabitDraft }
  | { type: 'habit.archive'; habitId: string; archived: boolean };

export const MOST = 100_000;

export interface Amount {
  target: number;
  unit: string;
  step: number;
}

/** A target, its unit and a step as they are kept, or why they cannot be. A habit's and a task's are the same. */
export function cleanAmount(target: number | undefined, unit: string | undefined, step: number | undefined): Amount | string {
  if (target === undefined || unit === undefined || step === undefined) return 'An amount needs a target, a unit and a step.';
  const amount = { target: round2(target), unit: String(unit).trim(), step: round2(step) };
  if (!(amount.target > 0 && amount.target <= MOST)) return 'The target must be above 0 and at most 100,000.';
  if (!(amount.step > 0 && amount.step <= amount.target)) return 'The step must be above 0 and no more than the target.';
  if (!amount.unit || amount.unit.length > 12) return 'The unit needs 1 to 12 characters.';
  return amount;
}
type HabitResult = { data: AppData; id: string } | { code: 'invalid' | 'not_found'; message: string };
const invalid = (message: string): HabitResult => ({ code: 'invalid', message });
const gone: HabitResult = { code: 'not_found', message: 'That habit does not exist.' };

/** Why a habit cannot be saved, or the habit's own fields as they are kept. */
function cleanHabit(data: AppData, draft: HabitDraft, old: Habit | undefined, replay: boolean): string | Omit<HabitDraft, 'id' | 'detail'> {
  const label = String(draft.label ?? '').trim();
  if (!label) return 'Name the habit.';
  if (label.length > 60) return 'Keep the name to 60 characters.';
  // In a replay another device may have taken the name, and the person's habit is still kept.
  if (!replay && data.rhythm.habits.some((h) => h !== old && h.label.toLowerCase() === label.toLowerCase())) return 'A habit already has that name.';
  if (draft.icon !== undefined && !HABIT_ICONS.includes(draft.icon)) return 'Pick one of the icons.';
  const { target, unit, step, days } = draft;
  if (target !== undefined && unit !== undefined && step !== undefined && old?.autoTick.length) return 'That habit ticks itself, so it takes no amount.';
  const amount = target === undefined && unit === undefined && step === undefined ? {} : cleanAmount(target, unit, step);
  if (typeof amount === 'string') return amount;
  if (days !== undefined && !(days.length && new Set(days).size === days.length && days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6))) return 'Pick at least one day.';
  const icon = draft.icon ?? old?.icon;
  return { label, ...(icon ? { icon } : {}), ...amount, ...(days && days.length < 7 ? { days: [...days].sort() } : {}) };
}

export function changeHabits(data: AppData, command: HabitCommand, today: DayKey, newId: (prefix: string) => string, replay = false): HabitResult {
  const { rhythm } = data;
  const put = (habit: Habit, logs: HabitLog[] = rhythm.logs): HabitResult => {
    const known = rhythm.habits.some((h) => h.id === habit.id);
    const habits = known ? rhythm.habits.map((h) => (h.id === habit.id ? habit : h)) : [...rhythm.habits, habit];
    return { data: { ...data, rhythm: { ...rhythm, habits, logs } }, id: habit.id };
  };

  if (command.type === 'habit.save') {
    const { id, detail } = command.habit;
    const old = rhythm.habits.find((h) => h.id === id);
    if (id && !old) return gone;
    const fields = cleanHabit(data, command.habit, old, replay);
    if (typeof fields === 'string') return invalid(fields);
    if (!old) return put({ id: newId('habit'), detail: detail?.trim() ?? '', autoTick: [], history: [], startedOn: today, ...fields } as Habit);
    const { icon: _, target: _target, unit: _unit, step: _step, days: _days, ...kept } = old;
    const habit = { ...kept, ...(detail === undefined ? {} : { detail: detail.trim() }), ...fields } as Habit;
    // A new target judges today's amount again. Past days stay as they were recorded.
    const amount = rhythm.logs.find((l) => l.id === logId(old.id, today))?.amount;
    return put(habit.target !== undefined && habit.target !== old.target && amount !== undefined ? withDay(habit, today, amount >= habit.target) : habit);
  }

  const habit = rhythm.habits.find((h) => h.id === command.habitId);
  if (!habit) return gone;
  if (command.type === 'habit.archive') {
    const { archivedOn, ...rest } = habit;
    return put(command.archived ? { ...rest, archivedOn: archivedOn ?? today } : rest);
  }

  const date = command.date ?? today;
  const ticked = habit.history.includes(date);
  if (command.type === 'habit.toggle') {
    const tick = command.done ?? !ticked;
    // Set to done, an amount that already reaches the target stays.
    const have = command.done ? (rhythm.logs.find((l) => l.id === logId(habit.id, date))?.amount ?? 0) : 0;
    const patch = { ...(habit.target === undefined ? {} : { amount: tick ? Math.max(habit.target, have) : 0 }), ...(tick ? { skipped: false } : {}) };
    return put(withDay(habit, date, tick), withLog(rhythm.logs, habit.id, date, patch));
  }
  if (command.type === 'habit.skip') {
    if (ticked) return invalid('It is already done that day.');
    if (!(active(data, habit, date, today) && onWeekday(habit, date))) return invalid('It is not planned for that day.');
    return put(habit, withLog(rhythm.logs, habit.id, date, { skipped: command.skipped }));
  }

  if (habit.target === undefined) return invalid('That habit has no amount to count.');
  let amount: number;
  if (command.type === 'habit.add') {
    if (!Number.isFinite(command.by) || command.by === 0) return invalid('Enter an amount to add or take away.');
    const before = rhythm.logs.find((l) => l.id === logId(habit.id, date))?.amount ?? (ticked ? habit.target : 0);
    amount = Math.min(MOST, Math.max(0, round2(before + command.by)));
  } else {
    if (!(Number.isFinite(command.amount) && command.amount >= 0 && command.amount <= MOST)) return invalid('Enter an amount from 0 to 100,000.');
    amount = round2(command.amount);
  }
  return put(withDay(habit, date, amount >= habit.target), withLog(rhythm.logs, habit.id, date, { amount, skipped: false }));
}

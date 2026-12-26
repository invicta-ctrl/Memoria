// The training plan's rules: plain and pure, no AI. First the week as the screens show it, then what is parked.
import type { Command } from '../../core/commands';
import { addDays, dayKey, daysBetween, fromDayKey, weekday, weekStart } from '../../core/dates';
import { splitFor } from '../../core/rules';
import type { AppData, DayKey, MuscleGroup, PlannedExercise, PlanMark, PlanRule, RecoveryArea, RunKind, SplitSession, WorkoutSession } from '../../core/types';

export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const dayName = (day: DayKey) => DAY_NAMES[weekday(day)]!;

type Mark<K extends PlanMark['kind']> = Extract<PlanMark, { kind: K }>;
const marks = <K extends PlanMark['kind']>(data: AppData, kind: K) => data.body.plan.filter((m): m is Mark<K> => m.kind === kind);

/* The week */

export type SessionState = 'done' | 'moved' | 'skipped' | 'open' | 'today' | 'planned';

export interface WeekSession {
  split: SplitSession;
  /** The day the split has it on. */
  date: DayKey;
  /** The day it is set for now; null when it was let go. */
  on: DayKey | null;
  state: SessionState;
}

/** The first day the plan can be judged by. Nothing before it was ever missed. */
function startedOn(data: AppData, today: DayKey): DayKey {
  const days = [...data.body.sessions.map((s) => s.date), ...marks(data, 'setup').map((m) => m.date)].sort();
  return days[0] ?? today;
}

export function weekPlan(data: AppData, today: DayKey): WeekSession[] {
  const start = weekStart(today);
  const end = addDays(start, 6);
  const from = startedOn(data, today);
  const logged = new Set(data.body.sessions.filter((s) => s.date >= start && s.date <= end).map((s) => s.splitId));
  const changes = marks(data, 'change');
  return data.body.split
    .map((split): WeekSession => {
      const date = addDays(start, (split.weekday + 6) % 7);
      const change = changes.find((c) => c.splitId === split.id && c.date === date);
      const on = change ? change.to : date;
      const state = logged.has(split.id) ? 'done' : on === null ? 'skipped' : on < today ? 'open' : on !== date ? 'moved' : on === today ? 'today' : 'planned';
      return { split, date, on, state };
    })
    .filter((s) => (s.date >= from && s.date >= (s.split.since ?? '')) || s.state === 'done')
    .sort((a, b) => a.date.localeCompare(b.date) || a.split.time.localeCompare(b.split.time));
}

/**
 * Weeks, Monday to Sunday, in which every planned session but at most one was done, and at least one was. This week
 * counts as soon as it does, and does not end the run before it has ended. Only workouts with days have a run.
 */
export function weeksInARow(data: AppData, today: DayKey): number {
  if (!data.body.split.some((s) => s.workoutId)) return 0;
  const from = startedOn(data, today);
  const counts = (start: DayKey) => {
    const end = addDays(start, 6);
    const logged = new Set(data.body.sessions.filter((s) => s.date >= start && s.date <= end).map((s) => s.splitId));
    const planned = data.body.split.filter((s) => {
      const date = addDays(start, (s.weekday + 6) % 7);
      return logged.has(s.id) || (date >= from && date >= (s.since ?? ''));
    });
    const done = planned.filter((s) => logged.has(s.id)).length;
    return done >= 1 && done >= planned.length - 1;
  };
  let week = weekStart(today);
  let run = counts(week) ? 1 : 0;
  for (week = addDays(week, -7); counts(week); week = addDays(week, -7)) run += 1;
  return run;
}

/** The next planned session that is not done, from today to the same day next week. */
export function nextPlanned(data: AppData, today: DayKey): { day: DayKey; split: SplitSession } | undefined {
  for (let i = 0; i <= 7; i += 1) {
    const day = addDays(today, i);
    const split = splitFor(data, day).find((s) => !data.body.sessions.some((done) => done.splitId === s.id && weekStart(done.date) === weekStart(day)));
    if (split) return { day, split };
  }
  return undefined;
}

const hard = (s: SplitSession) => s.intensity === 'heavy';
/** Two hard sessions, or two of a kind, do not share a day. */
const clash = (a: SplitSession, b: SplitSession) => a.type === b.type || (hard(a) && hard(b));

/** The next day this week, today included, that takes the session without a clash. */
export function freeDay(data: AppData, { split }: WeekSession, today: DayKey): DayKey | null {
  for (let day = today; weekStart(day) === weekStart(today); day = addDays(day, 1)) {
    const others = splitFor(data, day).filter((s) => s.id !== split.id);
    if (others.length < 2 && !others.some((s) => clash(s, split))) return day;
  }
  return null;
}

export const changeMark = ({ split, date }: WeekSession, to: DayKey | null): PlanMark => ({ id: `change:${split.id}:${date}`, kind: 'change', splitId: split.id, date, to });

/*
 * Parked with part 2 of docs/looks/run-lift/spec-change.md: no screen calls anything below, and nothing here changes a
 * weight, set or rep. Each change these rules make carries its reason. Numbers marked * are starting values to tune,
 * not research findings (docs/looks/body/spec-change.md, "Learning").
 */

const STEP_KG = 2.5; // the smallest plate step
const RANGE = 2; // reps under the target that still count as in range *
const SPARE = 8; // effort of 8 or less leaves two reps or more
const DROP = 0.925; // * between 5 and 10%
const RECOVERY_HOURS = 72;
const READY = 0.7; // *
const FULL_SETS = 6; // * weighted sets that empty a muscle at full effort
const MANY_OPEN = 3;
const ASK_AGAIN_DAYS = 28; // * a suggestion turned down stays away this long
/** Days off, from the longest: how much lighter, how many sets fewer, and whether runs stay easy. * */
const BREAKS = [
  { days: 28, factor: 0.7, fewer: 1, easy: true },
  { days: 14, factor: 0.8, fewer: 1, easy: true },
  { days: 7, factor: 0.9, fewer: 1, easy: false },
];
const WEEK = 7;
const DAYS_OFF = { week: 0, weeks: 14, months: 28, longer: 28 } as const;

const ruleMark = (data: AppData, rule: PlanRule) => marks(data, 'rule').find((m) => m.rule === rule);
export const ruleOn = (data: AppData, rule: PlanRule) => !ruleMark(data, rule)?.off;
/** What a rule may look at: nothing from before the day it was told to forget. */
const history = (data: AppData, rule: PlanRule) => {
  const since = ruleMark(data, rule)?.since ?? '';
  return data.body.sessions.filter((s) => s.date >= since);
};
const undone = (data: AppData, key: string, today: DayKey, days = Infinity) => marks(data, 'undo').some((m) => m.id === `undo:${key}` && daysBetween(m.date, today) < days);
export const undoMark = (key: string, today: DayKey): PlanMark => ({ id: `undo:${key}`, kind: 'undo', date: today });

export interface WeekDay {
  day: DayKey;
  state: SessionState | 'rest';
}

/** One state for each day of the week, Monday first: what still needs the person comes before what is over. */
export function weekDays(data: AppData, today: DayKey): WeekDay[] {
  const plan = weekPlan(data, today);
  const start = weekStart(today);
  return Array.from({ length: WEEK }, (_, i) => {
    const day = addDays(start, i);
    const own = plan.filter((s) => s.date === day);
    const here = plan.filter((s) => s.on === day && s.state !== 'done');
    const has = (state: SessionState) => own.some((s) => s.state === state);
    const state: WeekDay['state'] = here.some((s) => s.state === 'open') ? 'open'
      : here.length ? (day === today ? 'today' : 'planned')
        : has('moved') ? 'moved'
          : has('skipped') ? 'skipped'
            : own.length || data.body.sessions.some((s) => s.date === day) ? 'done' : 'rest';
    return { day, state };
  });
}

/** "4 done, 1 moved, 1 still open." */
export function weekSummary(plan: WeekSession[]): string {
  if (!plan.length) return 'Nothing is planned this week.';
  const count = (state: SessionState) => plan.filter((s) => s.state === state).length;
  const parts = ([['done', 'done'], ['moved', 'moved'], ['skipped', 'let go'], ['open', 'still open']] as const).flatMap(([state, word]) => (count(state) ? [`${count(state)} ${word}`] : []));
  const total = `${plan.length} ${plan.length === 1 ? 'session' : 'sessions'} this week`;
  return `${total}${parts.length ? `: ${parts.join(', ')}` : ''}.`;
}

/* Coming back after a break */

/** Whole days without training between two days. */
const daysOff = (from: DayKey, to: DayKey) => daysBetween(from, to) - 1;

/** The break the person is in, or came back from less than a week ago. */
export function lastBreak(data: AppData, today: DayKey): { days: number; over: boolean } | null {
  const days = [...new Set(data.body.sessions.map((s) => s.date))].filter((d) => d <= today).sort();
  const off = days.length ? daysOff(days.at(-1)!, today) : 0;
  if (off >= WEEK) return { days: off, over: false };
  for (let i = days.length - 1; i > 0 && daysBetween(days[i]!, today) < WEEK; i -= 1) {
    const gap = daysOff(days[i - 1]!, days[i]!);
    if (gap >= WEEK) return { days: gap, over: true };
  }
  const setup = marks(data, 'setup')[0];
  const new_ = setup && daysBetween(setup.date, today) < WEEK && !days.some((d) => d < setup.date);
  return new_ && DAYS_OFF[setup.last] ? { days: DAYS_OFF[setup.last], over: true } : null;
}

const restartMark = (data: AppData, today: DayKey) => marks(data, 'restart').find((m) => daysBetween(m.date, today) < WEEK);

/** Ask how to come back: a full week without training, or more than three sessions still open. */
export const asksRestart = (data: AppData, today: DayKey): boolean =>
  data.body.split.length > 0 && !restartMark(data, today) && (lastBreak(data, today)?.over === false || weekPlan(data, today).filter((s) => s.state === 'open').length > MANY_OPEN);

export interface Ease {
  factor: number;
  fewer: number;
  easy: boolean;
  reason: string;
}

export function ease(data: AppData, today: DayKey): Ease | null {
  if (!ruleOn(data, 'break')) return null;
  const mode = restartMark(data, today)?.mode;
  if (mode === 'ahead') return null;
  if (mode === 'repeat') return { factor: 1, fewer: 0, easy: false, reason: 'The same as last time, as you asked' };
  const gap = lastBreak(data, today);
  const tier = BREAKS.find((b) => (gap?.days ?? 0) >= b.days) ?? (mode === 'ease' ? BREAKS.at(-1)! : undefined);
  if (!tier) return null;
  const percent = Math.round((1 - tier.factor) * 100);
  return { ...tier, reason: gap ? `About ${percent}% lighter after ${gap.days >= 28 ? 'a long break' : `${gap.days} days off`}` : `About ${percent}% lighter this week, as you asked` };
}

/* Loads and distances */

const round = (kg: number, by: (n: number) => number) => by(kg / STEP_KG) * STEP_KG;
const latestFirst = (a: WorkoutSession, b: WorkoutSession) => b.date.localeCompare(a.date) || b.completedAt.localeCompare(a.completedAt);

export interface LiftPlan {
  exerciseId: string;
  sets: number;
  /** The range to work in. */
  low: number;
  top: number;
  loadKg: number;
  /** Last time's sets. */
  last: { reps: number; loadKg: number }[];
  /** Why the load is not the one from last time. */
  change?: { from: number; reason: string; key: string };
}

/** What to do for one lift today, from the last sessions of the same split day. */
export function liftPlan(data: AppData, split: SplitSession, planned: PlannedExercise, today: DayKey): LiftPlan {
  const of = (s: WorkoutSession) => s.sets.filter((set) => set.exerciseId === planned.exerciseId);
  const done = (sessions: WorkoutSession[]) => sessions.filter((s) => s.splitId === split.id && s.date < today && of(s).length).sort(latestFirst);
  const [last] = done(data.body.sessions);
  const [recent, before] = done(history(data, 'load'));
  const top = planned.reps;
  const low = Math.max(1, top - RANGE);
  const base = last ? Math.max(...of(last).map((s) => s.loadKg)) : (planned.loadKg ?? 0);
  const plan: LiftPlan = { exerciseId: planned.exerciseId, sets: planned.sets, low, top, loadKg: base, last: last ? of(last).map(({ reps, loadKg }) => ({ reps, loadKg })) : [] };

  const easier = ease(data, today);
  if (easier) {
    const loadKg = round(base * easier.factor, Math.floor);
    return { ...plan, sets: Math.max(1, planned.sets - easier.fewer), loadKg, ...(loadKg !== base ? { change: { from: base, reason: easier.reason, key: '' } } : {}) };
  }
  if (!base || !recent || !ruleOn(data, 'load')) return plan;
  const key = `load:${planned.exerciseId}:${recent.id}`;
  if (undone(data, key, today)) return plan;
  const sets = of(recent);
  const spare = sets.every((s) => (s.rpe ?? recent.effort ?? 10) <= SPARE);
  if (sets.length >= planned.sets && spare && sets.every((s) => s.reps >= top)) return { ...plan, loadKg: base + STEP_KG, change: { from: base, reason: 'Every set hit the top last time', key } };
  const short = (s?: WorkoutSession) => s !== undefined && of(s).some((set) => set.reps < low);
  const lower = round(base * DROP, Math.round);
  if (short(recent) && short(before) && lower < base) return { ...plan, loadKg: lower, change: { from: base, reason: 'Under the range twice in a row', key } };
  return plan;
}

export interface RunPlan {
  distanceKm: number;
  kind: RunKind;
  reason?: string;
}

/** A long run grows by at most a tenth of the longest in 30 days. After a long break every run is easy. */
export function runPlan(data: AppData, split: SplitSession, today: DayKey): RunPlan | null {
  if (!split.run) return null;
  const { distanceKm, kind } = split.run;
  const longest = Math.max(0, ...history(data, 'longrun').filter((s) => s.date < today && daysBetween(s.date, today) <= 30).map((s) => s.run?.distanceKm ?? 0));
  const most = Math.floor(longest * 11 + 1e-6) / 10;
  const capped = ruleOn(data, 'longrun') && kind === 'long' && longest > 0 && distanceKm > most;
  const easier = ease(data, today);
  const easy = Boolean(easier?.easy) && kind !== 'easy';
  const reason = [capped && `Kept to ${most} km. Your longest lately is ${longest} km`, easy && 'Easy for the first week back'].filter(Boolean).join('. ');
  return { distanceKm: capped ? most : distanceKm, kind: easy ? 'easy' : kind, ...(reason ? { reason } : {}) };
}

/* Patterns that wait for a tap */

export interface Suggestion {
  key: string;
  title: string;
  reason: string;
  yes: Command;
}

/** The full weeks before this one, newest first, as far back as there is history to judge. */
function fullWeeks(data: AppData, rule: PlanRule, today: DayKey, count: number): { days: Set<DayKey>; sessions: WorkoutSession[] }[] | null {
  const sessions = history(data, rule);
  const first = [...sessions.map((s) => s.date)].sort()[0];
  const start = addDays(weekStart(today), -7 * count);
  if (!first || first > addDays(start, 6)) return null;
  return Array.from({ length: count }, (_, i) => {
    const from = addDays(weekStart(today), -7 * (i + 1));
    const own = sessions.filter((s) => s.date >= from && s.date <= addDays(from, 6));
    return { days: new Set(own.map((s) => s.date)), sessions: own };
  });
}

const list = (items: (string | number)[]) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);

export function suggestions(data: AppData, today: DayKey): Suggestion[] {
  const { split } = data.body;
  const out: Suggestion[] = [];

  const month = ruleOn(data, 'slot') ? fullWeeks(data, 'slot', today, 4) : null;
  if (month) {
    const trained = DAY_NAMES.map((_, day) => month.reduce((sum, w) => sum + [...w.days].filter((d) => weekday(d) === day).length, 0));
    for (const s of split) {
      const missed = month.filter((w) => !w.sessions.some((done) => done.splitId === s.id)).length;
      const key = `slot:${s.id}`;
      if (missed < 3 || undone(data, key, today, ASK_AGAIN_DAYS)) continue;
      const free = trained
        .map((times, day) => ({ times, day }))
        .filter(({ times, day }) => times > 0 && day !== s.weekday && !split.some((other) => other.id !== s.id && other.weekday === day && clash(other, s)))
        .sort((a, b) => b.times - a.times)[0];
      if (!free) continue;
      out.push({ key, title: `Move ${s.title} to ${DAY_NAMES[free.day]}s`, reason: `Missed ${missed} of the last 4 weeks`, yes: { type: 'plan.slot', splitId: s.id, slot: { weekday: free.day, time: s.time } } });
    }
  }

  const weeks = ruleOn(data, 'size') ? fullWeeks(data, 'size', today, 3) : null;
  if (weeks && split.length > 1 && !undone(data, 'size', today, ASK_AGAIN_DAYS)) {
    const did = weeks.map((w) => split.filter((s) => w.sessions.some((done) => done.splitId === s.id)).length).reverse();
    if (did.every((n) => n < split.length)) {
      const times = (s: SplitSession) => weeks.filter((w) => w.sessions.some((done) => done.splitId === s.id)).length;
      const least = [...split].sort((a, b) => times(a) - times(b))[0]!;
      out.push({ key: 'size', title: `Plan ${split.length - 1} sessions a week`, reason: `You did ${list(did)} of ${split.length} lately. Takes out ${least.title}`, yes: { type: 'plan.slot', splitId: least.id, slot: null } });
    }
  }
  return out;
}

/* Recovery */

export const AREA_MUSCLES: Record<RecoveryArea, MuscleGroup[]> = { legs: ['quads', 'hamstrings', 'glutes', 'calves'], chest: ['chest'], back: ['back'], shoulders: ['shoulders'], arms: ['biceps', 'triceps', 'forearms'], core: ['core'] };

export interface Recovery {
  area: RecoveryArea;
  /** 0 to 1. */
  share: number;
  ready: boolean;
  /** The person said so today. */
  own: boolean;
}

/** An estimate: each session's sets and effort fade over about three days. The person's own word wins for the day. */
export function recovery(data: AppData, today: DayKey, now: Date): Recovery[] {
  const recent = data.body.sessions.flatMap((s) => {
    // Logged on another day than it was done: count from that day's noon.
    const at = dayKey(new Date(s.completedAt)) === s.date ? new Date(s.completedAt) : fromDayKey(s.date);
    const left = 1 - Math.max(0, now.getTime() - at.getTime()) / (RECOVERY_HOURS * 3_600_000);
    return left > 0 ? [{ s, left }] : [];
  });
  return (Object.entries(AREA_MUSCLES) as [RecoveryArea, MuscleGroup[]][]).map(([area, muscles]) => {
    const tired = Math.max(...muscles.map((m) => recent.reduce((sum, { s, left }) => sum + Math.min(1, (s.muscles[m] ?? 0) / FULL_SETS) * Math.min(1, (s.effort ?? 6) / 8) * left, 0)));
    const share = Math.max(0, 1 - tired);
    const own = marks(data, 'recovery').find((m) => m.area === area && m.date === today);
    return { area, share: own ? (own.ready ? 1 : Math.min(share, READY - 0.1)) : share, ready: own ? own.ready : share >= READY, own: Boolean(own) };
  });
}

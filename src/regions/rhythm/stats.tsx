// What the statistics screen and the wide Today share: the week as a grid and the four numbers.
import { addDays, weekStart } from '../../core/dates';
import { firstHabitDay, fullDay, fullDayBest, fullDayStreak, habitBest, successRate } from '../../core/habit-stats';
import { habitDay, habitStart, habitStreak } from '../../core/habits';
import type { AppData, DayKey, Habit } from '../../core/types';
import { DaysIcon, FlameIcon, habitIcon, MedalIcon, SkipIcon, TargetIcon } from './icons';
import { CheckBoldIcon } from './parts/icons';
import { Ring } from './parts/Ring';
import { Tiles, type Tile } from './parts/Tiles';
import { WeekGrid, type GridRow } from './parts/WeekGrid';

export type Period = 30 | 90 | null;

export function HabitTiles({ data, today, period, habit }: { data: AppData; today: DayKey; period: Period; habit?: Habit }) {
  const since = period === null ? undefined : addDays(today, 1 - period);
  const rate = successRate(data, today, period, habit?.id);
  const days = (value: number, label: string, icon: Tile['icon']): Tile => ({ value, unit: value === 1 ? 'day' : 'days', label, icon });
  let fullDays = 0;
  if (!habit) {
    const first = firstHabitDay(data, today);
    for (let day = since && since > first ? since : first; day <= today; day = addDays(day, 1)) if (fullDay(data, day, today)) fullDays += 1;
  }
  return (
    <Tiles
      label="In numbers"
      tiles={[
        days(habit ? habitStreak(data, habit, today) : fullDayStreak(data, today), habit ? 'Days in a row' : 'Full days in a row', FlameIcon),
        days(habit ? habitBest(data, habit, today, since) : fullDayBest(data, today, since), 'Best run', MedalIcon),
        days(habit ? rate.done : fullDays, habit ? 'Days done' : 'Every habit done', DaysIcon),
        { value: `${rate.percent}%`, label: 'Success rate', icon: TargetIcon },
      ]}
    />
  );
}

export const weekOf = (day: DayKey): DayKey[] => Array.from({ length: 7 }, (_, i) => addDays(weekStart(day), i));

function cell(data: AppData, habit: Habit, day: DayKey, today: DayKey): GridRow['cells'][number] {
  const start = habitStart(data, habit) ?? today;
  // Empty is before it started, and after it was put away.
  if (day < start || (habit.archivedOn && day >= habit.archivedOn)) return { mark: null, text: 'not counted' };
  const state = habitDay(data, habit, day, today);
  const now = day === today ? ' is-now' : '';
  if (state.done) return { mark: <span className={`rhythm-cell is-done${now}`}><CheckBoldIcon size={11} /></span>, text: 'done' };
  if (state.skipped) return { mark: <span className="rhythm-cell is-skip"><SkipIcon size={13} /></span>, text: 'skipped' };
  if (!state.planned) return { mark: <span className="rhythm-cell is-unplanned" />, text: 'not planned' };
  if (day > today) return { mark: <span className="rhythm-cell is-ahead" />, text: 'to come' };
  return { mark: <Ring size={22} width={3.5} share={state.share} className={`rhythm-cell-ring${now}`} />, text: state.target === undefined ? 'not done' : `${state.amount ?? 0} of ${state.target} ${state.unit}` };
}

export function HabitGrid({ data, today, days, habit }: { data: AppData; today: DayKey; days: DayKey[]; habit?: Habit }) {
  const habits = habit ? [habit] : data.rhythm.habits.filter((h) => (habitStart(data, h) ?? today) <= days[6]! && !(h.archivedOn && h.archivedOn <= days[0]!));
  const rows = habits.map((h) => ({ id: h.id, name: h.label, icon: habitIcon(h.icon), cells: days.map((day) => cell(data, h, day, today)) }));
  return <WeekGrid label="Habits by day" days={days} today={today} rows={rows} />;
}

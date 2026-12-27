// What the statistics screen and the wide Today share: the four numbers and the week as a grid.
import { addDays } from '../../core/dates';
import { finishedBetween, finishedOn, finishingStreak, onTime, overdue, type sampleThesis } from '../../core/focus';
import type { AppData, DayKey, Task } from '../../core/types';
import { Tiles } from '../rhythm/parts/Tiles';
import { WeekGrid } from '../rhythm/parts/WeekGrid';
import { FinishedIcon, OnTimeIcon, OverdueIcon, projectIcon, StreakIcon } from './icons';
import { withThesis } from './rows';

export type Period = 30 | 90 | null;

export function FocusTiles({ tasks, today, period }: { tasks: Task[]; today: DayKey; period: Period }) {
  const done = finishedBetween(tasks, period === null ? undefined : addDays(today, 1 - period), today);
  const rate = onTime(done);
  const streak = finishingStreak(tasks, today);
  const late = overdue(tasks, today).length;
  const plural = (n: number, word: string) => (n === 1 ? word : `${word}s`);
  return (
    <Tiles
      label="In numbers"
      tiles={[
        { value: done.length, unit: plural(done.length, 'task'), label: 'Finished', icon: FinishedIcon },
        { value: rate === null ? '–' : `${rate}%`, label: 'On time', icon: OnTimeIcon },
        { value: streak, unit: plural(streak, 'day'), label: 'Finishing streak', icon: StreakIcon },
        { value: late, unit: plural(late, 'task'), label: 'Overdue now', icon: OverdueIcon },
      ]}
    />
  );
}

/** Tasks finished for each project and day of the week. A project with no tasks has no row. */
export function FocusGrid({ data, thesis, today, days, projectId }: { data: AppData; thesis: ReturnType<typeof sampleThesis>; today: DayKey; days: DayKey[]; projectId?: string }) {
  const { projects, tasksOf } = withThesis(data, thesis);
  const rows = projects
    .filter((p) => (projectId ? p.id === projectId : tasksOf(p.id).length > 0))
    .map((p) => {
      const finished = tasksOf(p.id).map(finishedOn);
      return {
        id: p.id,
        name: p.name,
        icon: projectIcon(p),
        cells: days.map((day) => {
          const count = finished.filter((d) => d === day).length;
          return {
            text: `${count} finished`,
            mark: <span className="focus-count num" data-level={Math.min(count, 3)} data-now={day === today || undefined}>{count || ''}</span>,
          };
        }),
      };
    });
  return <WeekGrid label="Finished by day" days={days} today={today} rows={rows} />;
}

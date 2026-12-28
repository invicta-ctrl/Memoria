import { useState } from 'react';
import { CaretRightIcon, CloseIcon } from '../../components/icons';
import { addDays, monthKey } from '../../core/dates';
import { firstHabitDay } from '../../core/habit-stats';
import { habitDay, habitStart } from '../../core/habits';
import { href, navigate } from '../../core/router';
import type { AppData, DayKey } from '../../core/types';
import { RepeatIcon } from './icons';
import { buttonVariants, EmptyState } from '../../components';
import { count, dayShare, spanText } from './logic';
import { Arrows, Head } from './parts/Head';
import { Month, type MonthDay } from './parts/Month';
import { Year } from './parts/Year';
import { HabitGrid, HabitTiles, weekOf, type Period } from './stats';

export function Statistics({ data, today, habitId }: { data: AppData | null; today: DayKey; habitId?: string }) {
  /** Months and weeks back from this one, and years back from this year. */
  const [month, setMonth] = useState(0);
  const [week, setWeek] = useState(0);
  const [year, setYear] = useState(0);
  const [period, setPeriod] = useState<Period>(30);

  const habit = data?.rhythm.habits.find((h) => h.id === habitId);
  const first = data ? (habit ? habitStart(data, habit) ?? today : firstHabitDay(data, today)) : today;
  const shownYear = Number(today.slice(0, 4)) + year;
  const days = weekOf(addDays(today, week * 7));

  /** A day's share done, or null when it does not count. */
  const share = (day: DayKey): number | null => {
    if (!data || day > today || day < first) return null;
    if (!habit) return dayShare(data, day, today).share;
    const state = habitDay(data, habit, day, today);
    return state.planned ? state.share : null;
  };
  const monthDay = (day: DayKey): MonthDay => {
    const value = share(day);
    if (day > today) return { share: null, text: 'to come' };
    if (value === null) return { share: null, text: 'nothing planned' };
    return { share: value, text: value >= 1 ? 'all done' : `${Math.round(value * 100)}% done` };
  };
  const yearSummary = () => {
    let full = 0;
    let some = 0;
    for (let day = `${shownYear}-01-01`; day <= `${shownYear}-12-31` && day <= today; day = addDays(day, 1)) {
      const value = share(day) ?? 0;
      if (value >= 1) full += 1;
      else if (value > 0) some += 1;
    }
    return `${shownYear}: ${count(full, 'day')} fully done, ${count(some, 'day')} partly done`;
  };

  if (data && !data.rhythm.habits.length) {
    return (
      <div className="screen rhythm" data-area="rhythm">
        <h1>Rhythm</h1>
        <EmptyState icon={RepeatIcon} title="Your streaks and months show here once you keep a habit." action={<a className={buttonVariants({ variant: 'primary' })} href={href('rhythm')}>Start a habit</a>} />
      </div>
    );
  }

  return (
    <div className="screen rhythm rhythm-stats" data-area="rhythm">
      <div className="page-bar rhythm-bar">
        <a className="round" href={href('rhythm')} aria-label="Close statistics"><CloseIcon size={21} /></a>
        {/* The one h1 of a region keeps the region's name. */}
        <h1 className="page-bar-title"><span className="visually-hidden">Rhythm </span>Statistics</h1>
        <span className="rhythm-bar-space" />
      </div>
      {data && (
        <div className="rhythm-main">
          <h2 className="visually-hidden">Statistics</h2>
          <label className="ui-card rhythm-picker">
            <RepeatIcon size={22} />
            <span className="rhythm-picker-label">Habits</span>
            <span className="rhythm-picker-value" aria-hidden>{habit ? habit.label : `All ${data.rhythm.habits.filter((h) => !h.archivedOn).length}`}</span>
            <CaretRightIcon size={16} />
            <select value={habit?.id ?? ''} onChange={(e) => navigate(e.target.value ? href('rhythm', 'statistics', e.target.value) : href('rhythm', 'statistics'), { replace: true })}>
              <option value="">All habits</option>
              {data.rhythm.habits.map((h) => <option key={h.id} value={h.id}>{h.label}{h.archivedOn ? ' (archived)' : ''}</option>)}
            </select>
          </label>

          <Month month={monthKey(today, month)} today={today} day={monthDay} onStep={(by) => setMonth(month + by)} />

          <Head title={habit?.label ?? 'All habits'}>
            <select className="rhythm-period" aria-label="Period" value={period ?? ''} onChange={(e) => setPeriod(e.target.value ? (Number(e.target.value) as Period) : null)}>
              <option value="30">Last 30 days</option>
              <option value="90">Last 90 days</option>
              <option value="">Everything</option>
            </select>
          </Head>
          <HabitTiles data={data} today={today} period={period} habit={habit} />

          <Head title={spanText(days[0]!, days[6]!)}>
            <Arrows unit="week" onStep={(by) => setWeek(week + by)} noLater={week >= 0} />
          </Head>
          <HabitGrid data={data} today={today} days={days} habit={habit} />

          <Head title={String(shownYear)}>
            <Arrows unit="year" onStep={(by) => setYear(year + by)} noLater={year >= 0} />
          </Head>
          <Year year={shownYear} today={today} value={share} summary={yearSummary()} legend="Stronger is more of the day done. Empty is before you started." />
        </div>
      )}
    </div>
  );
}

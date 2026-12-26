import { useState, type CSSProperties } from 'react';
import { CaretRightIcon, CloseIcon, CrosshairIcon } from '../../components/icons';
import { addDays, monthKey } from '../../core/dates';
import { dayShare, dueOn, finishedByMonth, type sampleThesis } from '../../core/focus';
import { href, navigate } from '../../core/router';
import type { AppData, DayKey } from '../../core/types';
import { spanText } from '../rhythm/logic';
import { Arrows, Head } from '../rhythm/parts/Head';
import { Month, type MonthDay } from '../rhythm/parts/Month';
import { weekOf } from './logic';
import { withThesis } from './rows';
import { FocusGrid, FocusTiles, type Period } from './stats';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** A bar for each month, its number above; this month is orange. */
function Bars({ counts, year, today }: { counts: (number | null)[]; year: number; today: DayKey }) {
  // 3.6 px a task, less once a month would not fit.
  const scale = Math.min(3.6, 76 / Math.max(1, ...counts.map((n) => n ?? 0)));
  const height = (count: number | null) => (count === null ? 3 : Math.max(4, count * scale));
  return (
    <div className="ui-card focus-bars">
      <ol aria-label={`Tasks finished each month of ${year}`}>
        {counts.map((count, i) => (
          <li key={MONTHS[i]} data-now={today.startsWith(`${year}-${String(i + 1).padStart(2, '0')}`) || undefined} data-off={count === null || undefined} style={{ '--bar': `${height(count)}px` } as CSSProperties}>
            <span className="num" aria-hidden>{count}</span>
            <i />
            <b aria-hidden>{MONTHS[i]![0]}</b>
            <span className="visually-hidden">{MONTHS[i]}: {count ?? 'no record'}</span>
          </li>
        ))}
      </ol>
      <p>Tasks finished each month. Empty is before you started.</p>
    </div>
  );
}

export function Statistics({ data, thesis, today, projectId }: { data: AppData | null; thesis: ReturnType<typeof sampleThesis>; today: DayKey; projectId?: string }) {
  /** Months and weeks back from this one, and years back from this year. */
  const [month, setMonth] = useState(0);
  const [week, setWeek] = useState(0);
  const [year, setYear] = useState(0);
  const [period, setPeriod] = useState<Period>(30);

  const all = data && withThesis(data, thesis);
  const project = all?.projects.find((p) => p.id === projectId);
  // All projects counts what the app shows; the sample thesis is a row of its own.
  const tasks = !data || !all ? [] : project ? all.tasksOf(project.id) : data.focus.tasks;
  const shownYear = Number(today.slice(0, 4)) + year;
  const days = weekOf(addDays(today, week * 7));

  const monthDay = (day: DayKey): MonthDay => {
    const { done, due, share } = dayShare(tasks, day);
    if (day > today) {
      const ahead = dueOn(tasks, day).some((t) => t.status === 'active');
      return { share: null, due: ahead, text: ahead ? 'due ahead' : 'nothing due' };
    }
    return { share, text: !due ? 'nothing due' : done === due ? 'all due work done' : `${done} of ${due} done` };
  };

  return (
    <div className="screen rhythm rhythm-stats focus" data-area="focus">
      <div className="page-bar rhythm-bar">
        <a className="round" href={href('focus')} aria-label="Close statistics"><CloseIcon size={21} /></a>
        {/* The one h1 of a region keeps the region's name. */}
        <h1 className="page-bar-title"><span className="visually-hidden">Focus </span>Statistics</h1>
        <span className="rhythm-bar-space" />
      </div>
      {data && all && (
        <div className="rhythm-main">
          <h2 className="visually-hidden">Statistics</h2>
          <label className="ui-card rhythm-picker">
            <CrosshairIcon size={22} />
            <span className="rhythm-picker-label">Projects</span>
            <span className="rhythm-picker-value" aria-hidden>{project ? project.name : `All ${all.projects.length}`}</span>
            <CaretRightIcon size={16} />
            <select value={project?.id ?? ''} onChange={(e) => navigate(e.target.value ? href('focus', 'statistics', e.target.value) : href('focus', 'statistics'), { replace: true })}>
              <option value="">All projects</option>
              {all.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>

          <Month month={monthKey(today, month)} today={today} day={monthDay} onStep={(by) => setMonth(month + by)} />
          <ul className="focus-key" aria-label="Key">
            <li><i className="focus-key-full" />All due work done</li>
            <li><i className="focus-key-some" />Some</li>
            <li><i className="focus-key-due" />Due ahead</li>
          </ul>

          <Head title={project?.name ?? 'All projects'}>
            <select className="rhythm-period" aria-label="Period" value={period ?? ''} onChange={(e) => setPeriod(e.target.value ? (Number(e.target.value) as Period) : null)}>
              <option value="30">Last 30 days</option>
              <option value="90">Last 90 days</option>
              <option value="">Everything</option>
            </select>
          </Head>
          <FocusTiles tasks={tasks} today={today} period={period} />

          <Head title={`Finished, ${spanText(days[0]!, days[6]!)}`}>
            <Arrows unit="week" onStep={(by) => setWeek(week + by)} noLater={week >= 0} />
          </Head>
          <FocusGrid data={data} thesis={thesis} today={today} days={days} projectId={project?.id} />

          <Head title={String(shownYear)}>
            <Arrows unit="year" onStep={(by) => setYear(year + by)} noLater={year >= 0} />
          </Head>
          <Bars counts={finishedByMonth(tasks, shownYear, today)} year={shownYear} today={today} />
        </div>
      )}
    </div>
  );
}

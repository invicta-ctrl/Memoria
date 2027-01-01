// The dashboard: who you are, today's workout with its figure, three numbers, the one mission, what comes next, and one card per area. Every card goes straight to its place. Other actions are siblings of its link, never inside it.
import { useTotals } from '../core/use-totals';
import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { Board, Button, buttonVariants } from '../components';
import { BarbellIcon, CheckIcon, CoreIcon, CrosshairIcon, FlagIcon, PlayIcon, RunIcon, SearchIcon, TimerIcon } from '../components/icons';
import { useAppData } from '../core/data-context';
import { plannedOn } from '../core/habits';
import { addDays, daysBetween, fromDayKey, lastDays, weekStart } from '../core/dates';
import { card } from '../core/me';
import { REGIONS } from '../core/regions.manifest';
import { href, ME, openCore } from '../core/router';
import { bestStreak, CARDIO_MUSCLES, fuelTotals, habitsDoneOn, LOW_SLEEP_HOURS, memoryNodes, mindIsEmpty, muscleSets, splitFor } from '../core/rules';
import { MUSCLE_GROUPS, type AppData, type MuscleSets, type RegionId, type SplitSession, type WorkoutSession } from '../core/types';
import { useToday } from '../core/use-today';
import { timeLabel } from '../core/workouts';
import { Figure, Posed } from '../figure/Figure';
import { bestView } from '../figure/layers';
import { poseWords, workoutPose } from '../figure/poses';
import { onFigure } from '../me/muscles';
import { Portrait } from '../me/Portrait';
import { Stats } from '../me/Stats';
import './home.css';

const greeting = (hour: number) => (hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening');
const shortDate = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
/** The tag on the card and the bold half of the heading, for each kind of session. */
const DAY_KINDS = { lift: ['Strength', 'Lift day'], run: ['Cardio', 'Run day'], bjj: ['Mat', 'Mat day'] } as const;

function dueWords(due: string, today: string): string {
  if (due < today) return 'Overdue';
  if (due === today) return 'Due today';
  if (due === addDays(today, 1)) return 'Due tomorrow';
  return shortDate.format(fromDayKey(due));
}

// From here the whole figure and its labels fit beside the cards.
const WIDE = '(min-width: 1100px)';
const watchWide = (onChange: () => void) => {
  const media = window.matchMedia(WIDE);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
};

export default function Home({ onSearch }: { onSearch: () => void }) {
  const { data } = useAppData();
  const today = useToday();
  const sessions = data ? splitFor(data, today) : [];
  const logged = data?.body.sessions.filter((s) => s.date === today) ?? [];
  const [next, ...later] = sessions.filter((s) => !logged.some((w) => w.splitId === s.id));
  const trained = !next && (sessions.length > 0 || logged.length > 0);
  // Before any workout is written or logged, the card says so and offers one.
  const planned = !!data && data.body.split.length + data.body.workouts.length + data.body.sessions.length > 0;
  return (
    <div className="screen home">
      <header className="page-bar home-bar">
        {data && <Who data={data} />}
        <span className="page-bar-end">
          <button type="button" className="round" aria-label="Search" aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K" onClick={onSearch}><SearchIcon size={22} /></button>
          <button type="button" className="round" aria-label="Core" aria-haspopup="dialog" onClick={openCore}><CoreIcon size={22} /></button>
        </span>
      </header>
      <div className="headline home-heading">
        <h1>{greeting(new Date().getHours())}</h1>
        {planned && <p className="headline-say">{next ? DAY_KINDS[next.type][1] : trained ? 'Nicely done' : 'Time to recover'}</p>}
      </div>
      {data ? (
        <>
          <Hero data={data} next={next} done={trained ? logged : []} trained={trained} planned={planned} />
          {data.rhythm.habits.length + data.focus.tasks.length + data.body.sessions.length > 0 && <Numbers data={data} today={today} />}
          <div className="home-col">
            <Mission data={data} hasStart={Boolean(next)} />
            {(planned || data.focus.tasks.length > 0) && <Next data={data} today={today} later={later} hasHero={Boolean(next)} />}
          </div>
          <Areas data={data} today={today} />
        </>
      ) : (
        <div className="card home-skeleton" role="status">
          <span className="visually-hidden">Loading today</span>
          <span /><span /><span />
        </div>
      )}
    </div>
  );
}

function Who({ data }: { data: AppData }) {
  const me = card(data.settings.me, data.people.find((p) => p.is_self));
  const name = me.nickname || 'You';
  return (
    <a className="home-who" href={ME}>
      <Portrait photo={me.photo} name={name} />
      <span className="home-name">{name}</span>
      <span className="visually-hidden">, your profile</span>
    </a>
  );
}

/** A planned session's weighted sets per muscle. Runs and BJJ log no sets, so they count as the rules say. */
const plannedSets = (data: AppData, { type, exercises }: SplitSession): Partial<MuscleSets> => (type === 'lift'
  ? muscleSets(exercises.flatMap(({ exerciseId, sets }) => Array.from({ length: sets }, () => ({ exerciseId, reps: 0, loadKg: 0 }))), data.body.exercises)
  : CARDIO_MUSCLES[type]);

/** Today's workout with its muscles lit: the next one not done, or a quiet word when there is none. */
function Hero({ data, next, done, trained, planned }: { data: AppData; next?: SplitSession; done: WorkoutSession[]; trained: boolean; planned: boolean }) {
  const wide = useSyncExternalStore(watchWide, () => window.matchMedia(WIDE).matches);
  const sets: Partial<MuscleSets> = next ? { ...plannedSets(data, next) } : {};
  for (const session of done) for (const m of MUSCLE_GROUPS) if (session.muscles[m]) sets[m] = (sets[m] ?? 0) + session.muscles[m];
  const worked = MUSCLE_GROUPS.filter((m) => sets[m]);
  const view = bestView(worked);
  const { lit, labels } = onFigure(sets, view);
  const workout = data.body.workouts.find((w) => w.id === next?.workoutId);
  // The next session in its pose, chosen as its card on Train does; when the day is done, the standing figure with all of
  // it, unless it was one run or class.
  const items = workout?.items ?? next?.exercises ?? [];
  const ahead = next ? plannedSets(data, next) : {};
  const tag = MUSCLE_GROUPS.filter((m) => ahead[m]).sort((a, b) => ahead[b]! - ahead[a]!)[0];
  const picked = workoutPose(items.map((item) => data.body.exercises.find((e) => e.id === item.exerciseId)), tag);
  const kind = next?.type ?? (done.every((s) => s.type === done[0]?.type) && done[0]?.type !== 'lift' ? done[0]?.type : undefined);
  const pose = kind === 'lift' ? picked.pose : (kind ?? null);
  // The card's edge would cut leg work off, so on a phone the figure moves up to show the legs.
  const legs = !wide && (['glutes', 'quads', 'hamstrings', 'calves'] as const).reduce((total, m) => total + (sets[m] ?? 0), 0) > worked.reduce((total, m) => total + sets[m]!, 0) / 2;
  const words = worked.length ? ` ${next ? 'Planned' : 'Worked'} today: ${worked.join(', ')}.` : '';
  const line = !planned ? 'Your workouts show here.' : next
    ? (next.run ? `${next.run.distanceKm} km at ${next.time}` : (workout && timeLabel(workout)) || `At ${next.time}`)
    : done.map((s) => s.title).join(', ');

  return (
    <section className="home-hero" aria-label="Today's workout">
      <div className={pose ? 'home-hero-figure posed-place' : 'home-hero-figure'} data-legs={legs && !pose ? '' : undefined}>
        {pose
          ? <Posed pose={pose} alt={poseWords(pose, next?.type === 'lift' ? (picked.exercise?.primary ?? []) : [])} />
          : <Figure view={view} lit={lit} labels={wide && next?.type === 'lift' ? labels : []} alt={`Body figure.${words}`} />}
      </div>
      <div className="home-hero-text">
        {next && <p className="home-tag">{DAY_KINDS[next.type][0]}</p>}
        <h2 data-long={next && next.title.length > 24 ? '' : undefined}>{!planned ? 'No workouts yet' : next ? next.title : trained ? 'Done for today' : 'Rest day'}</h2>
        {line && <p className="home-time">{next && <TimerIcon size={18} />}<span>{line}</span></p>}
        {!planned && <a className={buttonVariants({ variant: 'primary', className: 'home-start' })} href={href('body', 'workout', 'new')}>New workout</a>}
        {next && (
          <a className={buttonVariants({ variant: 'primary', className: 'home-start' })} href={href('body', 'train', next.id)} aria-label={`Start ${next.title}`}>
            <PlayIcon size={18} filled />Start
          </a>
        )}
      </div>
    </section>
  );
}

/** Three numbers that no card below repeats, each its own way in. */
function Numbers({ data, today }: { data: AppData; today: string }) {
  const due = data.focus.tasks.filter((t) => t.status === 'active' && t.due && t.due <= addDays(today, 1)).length;
  const week = lastDays(today, daysBetween(weekStart(today), today) + 1);
  const trained = data.body.sessions.filter((s) => week.includes(s.date)).length;
  return (
    <div className="home-numbers">
      <Stats label="Today in numbers" stats={[
        [href('rhythm'), bestStreak(data, today), 'Day streak'],
        [href('focus'), due, 'Due soon'],
        [href('body'), trained, 'Workouts'],
      ]} />
    </div>
  );
}

function Mission({ data, hasStart }: { data: AppData; hasStart: boolean }) {
  const { dispatch } = useAppData();
  const today = useToday();
  const priority = data.priority?.date === today ? data.priority : undefined;
  return (
    <section aria-labelledby="home-mission" className="home-mission">
      <h2 id="home-mission" className="home-label"><FlagIcon size={16} />Current mission</h2>
      {priority ? (
        <Board mission href={href('pulse')} title={priority.title} state={priority.done ? 'done' : undefined} status={priority.done ? 'Done. Nice work.' : undefined}
          actions={(
            // While the card above has its Start, that is the one orange button.
            <Button variant={priority.done || hasStart ? 'secondary' : 'primary'} className="attention-mark" icon={priority.done ? undefined : CheckIcon} aria-label={`${priority.done ? 'Undo done' : 'Mark done'}: ${priority.title}`} onClick={() => void dispatch({ type: 'priority.toggle', done: !priority.done })}>
              {priority.done ? 'Undo' : 'Mark done'}
            </Button>
          )}
        />
      ) : <Board mission href={href('pulse')} title="No mission yet" status="Pick your one thing for today" state="empty" />}
    </section>
  );
}

/** Today's other sessions, and what is due by tomorrow. */
function Next({ data, today, later, hasHero }: { data: AppData; today: string; later: SplitSession[]; hasHero: boolean }) {
  const { dispatch } = useAppData();
  const priority = data.priority?.date === today ? data.priority : undefined;
  const soon = data.focus.tasks
    .filter((t) => t.status === 'active' && t.due && t.due <= addDays(today, 1) && t.id !== priority?.taskId)
    .sort((a, b) => a.due!.localeCompare(b.due!))
    .slice(0, 3);
  // The task just finished here, so it can be taken back. The heading takes the focus of whatever row or button goes.
  const [finished, setFinished] = useState<{ id: string; title: string }>();
  const [error, setError] = useState('');
  const keepFocus = () => document.getElementById('home-next')?.focus();
  const finish = async (id: string, title: string) => {
    keepFocus();
    const result = await dispatch({ type: 'task.complete', taskId: id });
    setError(result.ok ? '' : result.error.message);
    if (result.ok) setFinished({ id, title });
  };
  const undo = async (id: string) => {
    keepFocus();
    const result = await dispatch({ type: 'task.update', taskId: id, patch: { status: 'active' } });
    setError(result.ok ? '' : result.error.message);
    if (result.ok) setFinished(undefined);
  };

  return (
    <section aria-labelledby="home-next" className="home-next">
      <h2 id="home-next" className="home-label" tabIndex={-1}>Up next</h2>
      <ul className="card attention">
        {later.map((s) => (
          <li key={s.id} className="attention-row box">
            <span className="row-tile">{s.type === 'run' ? <RunIcon size={22} /> : <BarbellIcon size={22} />}</span>
            <a className="attention-text stretch" href={href('body')}><b>{s.title}</b><span>Today, {s.time}</span></a>
            <a className={buttonVariants({ className: 'attention-log' })} href={href('body', 'train', s.id)} aria-label={`Log ${s.title}`}>Log</a>
          </li>
        ))}
        {soon.map((task) => (
          <li key={task.id} className="attention-row box">
            <span className="row-tile"><CrosshairIcon size={22} /></span>
            <a className="attention-text stretch" href={href('focus', 'task', task.id)}><b>{task.title}</b><span>{dueWords(task.due!, today)}</span></a>
            <button type="button" className="check" aria-pressed="false" aria-label={`Mark done: ${task.title}`} onClick={() => void finish(task.id, task.title)}><i><CheckIcon size={16} /></i></button>
          </li>
        ))}
        {!later.length && !soon.length && <li className="home-quiet">{hasHero ? 'Nothing else for now.' : 'All clear for now.'}</li>}
      </ul>
      <div className="home-done">
        <p role="status">{finished && `Finished: ${finished.title}`}</p>
        {finished && <Button variant="plain" aria-label={`Undo: ${finished.title}`} onClick={() => void undo(finished.id)}>Undo</Button>}
      </div>
      {error && <p className="field-error" role="alert">{error}</p>}
    </section>
  );
}

/** One small card per area: its icon, its name and one line. */
function Areas({ data, today }: { data: AppData; today: string }) {
  const sleep = data.sleep.find((s) => s.date === today);
  const due = data.focus.tasks.filter((t) => t.status === 'active' && t.due).map((t) => t.due!).sort()[0];
  const totals = useTotals(data);
  const nodes = totals?.nodes ?? memoryNodes(data.mind).length;
  const notes = totals?.notes ?? data.notes.length;
  const days = due ? daysBetween(today, due) : 0;
  const lines: [RegionId, ReactNode][] = [
    ['pulse', !sleep ? 'No sleep logged' : `${sleep.hours} h sleep${sleep.hours < LOW_SLEEP_HOURS ? ', go easy' : ''}`],
    ['body', fuelTotals(data, today).kcal ? `${fuelTotals(data, today).kcal.toLocaleString('en-US')} kcal eaten` : 'Nothing eaten yet'],
    ['rhythm', data.rhythm.habits.length ? `${habitsDoneOn(data, today)} of ${count(plannedOn(data, today).length, 'habit')}` : 'No habits yet'],
    ['focus', !data.focus.projects.length ? 'No projects yet' : !due ? 'Nothing due' : days < 0 ? 'Overdue' : days === 0 ? 'Due today' : `Due in ${count(days, 'day')}`],
    ['network', data.people.length > 1 ? count(data.people.length - 1, 'person', 'people') : 'No one added yet'],
    ['mind', mindIsEmpty(data) && !totals?.nodes ? 'Nothing saved yet' : <><span className="area-big num">{nodes.toLocaleString('en-US')}</span> ideas and memories</>],
    ['notes', notes ? count(notes, 'note') : 'No notes yet'],
  ];
  return (
    <section aria-labelledby="home-areas" className="home-areas">
      <h2 id="home-areas" className="home-label">Your areas</h2>
      <ul className="home-grid">
        {lines.map(([id, line]) => {
          const { name, icon } = REGIONS.find((r) => r.id === id)!;
          return (
            <li key={id} className={`area area-${id}`}>
              <Board area={id} icon={icon} title={name} href={href(id)}><p className="area-line">{line}</p></Board>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

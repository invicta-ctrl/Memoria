// The dashboard: the avatar on its stage with today's numbers, then the one mission, what comes next, and one floating
// card per area. Every card goes straight to its place. Other actions are siblings of its link, never inside it.
import { useState, type ReactNode } from 'react';
import { Board, Button, buttonVariants } from '../components';
import { BarbellIcon, CheckIcon, CrosshairIcon, FlagIcon, MoonIcon, RepeatIcon, RunIcon, type IconType } from '../components/icons';
import { useAppData } from '../core/data-context';
import { addDays, daysBetween, fromDayKey, lastDays, weekStart } from '../core/dates';
import { offDashboard } from '../core/me';
import { href, ME } from '../core/router';
import { fuelTarget, fuelTotals, habitsDoneOn, LOW_SLEEP_HOURS, memoryNodes, splitFor } from '../core/rules';
import type { AppData, RegionId } from '../core/types';
import { useToday } from '../core/use-today';
import { Portrait } from '../me/Portrait';
import { AvatarStage } from '../stage/AvatarStage';
import bodyArt from '../stage/art/body.webp';
import focusArt from '../stage/art/focus.webp';
import mindArt from '../stage/art/mind.webp';
import networkArt from '../stage/art/network.webp';
import notesArt from '../stage/art/notes.webp';
import pulseArt from '../stage/art/pulse.webp';
import rhythmArt from '../stage/art/rhythm.webp';
import './home.css';

const greeting = (hour: number) => (hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening');
const shortDate = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function dueWords(due: string, today: string): string {
  if (due < today) return 'Overdue';
  if (due === today) return 'Due today';
  if (due === addDays(today, 1)) return 'Due tomorrow';
  return shortDate.format(fromDayKey(due));
}

export default function Home() {
  const { data } = useAppData();
  const today = useToday();
  return (
    <div className="screen home">
      <section className="home-stage" aria-label="You, today">
        <header className="home-title">
          <h1>{greeting(new Date().getHours())}</h1>
          {data && <Who data={data} />}
        </header>
        <div className="home-figure"><AvatarStage look={data?.settings.me?.look} pieces /></div>
        {data && <Today data={data} today={today} />}
        <div className="home-buttons">
          <a className={buttonVariants({ variant: 'primary' })} href={ME}>Profile</a>
          <a className={buttonVariants({ variant: 'secondary' })} href={`${ME}/look`}>Change look</a>
        </div>
      </section>
      {data ? (
        <div className="home-cards">
          <Mission data={data} />
          <Next data={data} today={today} />
          <Areas data={data} today={today} />
          <p className="home-note">Starts with sample data. Saved on this device only.</p>
        </div>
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
  const { me } = data.settings;
  const name = me?.nickname || data.people.find((p) => p.is_self)?.name || 'You';
  return (
    <a className="home-who" href={ME}>
      <span>{name}</span>
      <Portrait photo={me?.photo} name={name} />
      <span className="visually-hidden">, your profile</span>
    </a>
  );
}

/** Four numbers under the avatar, each its own way in. */
function Today({ data, today }: { data: AppData; today: string }) {
  const sleep = data.sleep.find((s) => s.date === today);
  const due = data.focus.tasks.filter((t) => t.status === 'active' && t.due && t.due <= addDays(today, 1) && !offDashboard(t)).length;
  const week = lastDays(today, daysBetween(weekStart(today), today) + 1);
  const trained = data.body.sessions.filter((s) => week.includes(s.date)).length;
  const stats: [RegionId, IconType, ReactNode, string][] = [
    ['pulse', MoonIcon, sleep ? <>{sleep.hours}<small>h</small></> : <><span aria-hidden>–</span><span className="visually-hidden">No</span></>, 'sleep'],
    ['rhythm', RepeatIcon, <>{habitsDoneOn(data, today)}<small>/{data.rhythm.habits.length}</small></>, 'habits'],
    ['focus', CrosshairIcon, due, 'due soon'],
    ['body', BarbellIcon, trained, 'workouts'],
  ];
  return (
    <ul className="home-stats" aria-label="Today in numbers">
      {stats.map(([area, Icon, value, label]) => (
        <li key={area}><a href={href(area)} data-area={area}><Icon size={20} filled /><b className="num">{value}</b> <span>{label}</span></a></li>
      ))}
    </ul>
  );
}

function Mission({ data }: { data: AppData }) {
  const { dispatch } = useAppData();
  const today = useToday();
  const priority = data.priority?.date === today ? data.priority : undefined;
  return (
    <section aria-labelledby="home-mission" className="home-mission">
      <h2 id="home-mission" className="home-label"><FlagIcon size={16} />Current mission</h2>
      {priority ? (
        <Board mission href={href('pulse')} title={priority.title} state={priority.done ? 'done' : undefined} status={priority.done ? 'Done. Nice work.' : undefined}
          actions={(
            <Button variant={priority.done ? 'secondary' : 'primary'} className="attention-mark" icon={priority.done ? undefined : CheckIcon} aria-label={`${priority.done ? 'Undo done' : 'Mark done'}: ${priority.title}`} onClick={() => void dispatch({ type: 'priority.toggle', done: !priority.done })}>
              {priority.done ? 'Undo' : 'Mark done'}
            </Button>
          )}
        />
      ) : <Board mission href={href('pulse')} title="No mission yet" status="Pick your one thing for today" state="empty" />}
    </section>
  );
}

/** What is set for today or due by tomorrow. Gone when there is nothing. */
function Next({ data, today }: { data: AppData; today: string }) {
  const { dispatch } = useAppData();
  const priority = data.priority?.date === today ? data.priority : undefined;
  const planned = splitFor(data, today).filter((s) => !data.body.sessions.some((w) => w.date === today && w.splitId === s.id));
  const soon = data.focus.tasks
    .filter((t) => t.status === 'active' && t.due && t.due <= addDays(today, 1) && t.id !== priority?.taskId && !offDashboard(t))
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
        {planned.map((s) => (
          <li key={s.id} className="attention-row box accent-body">
            <span className="row-tile">{s.type === 'run' ? <RunIcon size={22} /> : <BarbellIcon size={22} />}</span>
            <a className="attention-text stretch" href={href('body')}><b>{s.title}</b><span>Today, {s.time}</span></a>
            <a className={buttonVariants({ className: 'attention-log' })} href={href('body', 'train', s.id)} aria-label={`Log ${s.title}`}>Log</a>
          </li>
        ))}
        {soon.map((task) => (
          <li key={task.id} className="attention-row box accent-focus">
            <span className="row-tile"><CrosshairIcon size={22} /></span>
            <a className="attention-text stretch" href={href('focus', 'task', task.id)}><b>{task.title}</b><span>{dueWords(task.due!, today)}</span></a>
            <button type="button" className="check" aria-pressed="false" aria-label={`Mark done: ${task.title}`} onClick={() => void finish(task.id, task.title)}><i><CheckIcon size={16} /></i></button>
          </li>
        ))}
        {!planned.length && !soon.length && <li className="home-quiet">All clear for now.</li>}
      </ul>
      <div className="home-done">
        <p role="status">{finished && `Finished: ${finished.title}`}</p>
        {finished && <Button variant="plain" aria-label={`Undo: ${finished.title}`} onClick={() => void undo(finished.id)}>Undo</Button>}
      </div>
      {error && <p className="field-error" role="alert">{error}</p>}
    </section>
  );
}

/** One area's floating card: its piece, one number and one short line. */
function Area({ id, name, art, value, note, share }: { id: RegionId; name: string; art: string; value: ReactNode; note: string; share?: number }) {
  return (
    <li className={`area area-${id}`}>
      <Board area={id} title={name} href={href(id)}>
        <img className="area-art" src={art} alt="" width="112" height="112" />
        <p className="area-big num">{value}</p>
        <p className="area-note">{note}</p>
        {share !== undefined && <span className="area-bar" aria-hidden><i style={{ transform: `scaleX(${Math.min(1, share)})` }} /></span>}
      </Board>
    </li>
  );
}

function Areas({ data, today }: { data: AppData; today: string }) {
  const sleep = data.sleep.find((s) => s.date === today);
  const sessions = splitFor(data, today);
  const logged = data.body.sessions.some((s) => s.date === today);
  const fuel = fuelTotals(data, today).kcal;
  const target = fuelTarget(data, today);
  const habits = data.rhythm.habits.length;
  const done = habitsDoneOn(data, today);
  const next = data.focus.tasks.filter((t) => t.status === 'active' && t.due && !offDashboard(t)).sort((a, b) => a.due!.localeCompare(b.due!))[0];
  const days = next ? daysBetween(today, next.due!) : 0;
  const people = data.people.filter((p) => !p.is_self).length;
  const newest = data.notes.map((n) => n.date).sort().at(-1);

  return (
    <section aria-labelledby="home-areas">
      <h2 id="home-areas" className="home-label">Your areas</h2>
      <ul className="home-grid">
        <Area id="pulse" name="Pulse" art={pulseArt} value={sleep ? <>{sleep.hours}<small> h</small></> : <small>No sleep yet</small>} note={!sleep ? 'Log last night' : sleep.hours < LOW_SLEEP_HOURS ? 'Low sleep, go easy' : 'Rested'} />
        <Area id="body" name="Body" art={bodyArt} value={<>{fuel.toLocaleString('en-US')}<small> kcal</small></>} note={logged ? 'Trained today' : sessions[0]?.title ?? 'Rest day'} share={target ? fuel / target : undefined} />
        <Area id="rhythm" name="Rhythm" art={rhythmArt} value={<>{done}<small> of {habits}</small></>} note={done === habits ? 'All habits done' : 'habits done'} share={habits ? done / habits : undefined} />
        <Area id="focus" name="Focus" art={focusArt} value={next ? (days < 0 ? <small>Overdue</small> : days === 0 ? 'Today' : <>{days}<small> {days === 1 ? 'day' : 'days'}</small></>) : <small>All clear</small>} note={next?.title ?? 'Nothing due'} />
        <Area id="network" name="Network" art={networkArt} value={people} note={people === 1 ? 'person' : 'people'} />
        <Area id="mind" name="Mind" art={mindArt} value={memoryNodes(data.mind).length} note="ideas and memories" />
        <Area id="notes" name="Notes" art={notesArt} value={data.notes.length} note={newest ? `${data.notes.length === 1 ? 'note' : 'notes'}, last ${newest === today ? 'today' : `${count(daysBetween(newest, today), 'day')} ago`}` : 'Write the first one'} />
      </ul>
    </section>
  );
}

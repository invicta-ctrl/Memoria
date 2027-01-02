// The launcher: every part of Memoria as an app of its own, one press away. Above the icons stands the one thing for today and the next workout.
import { useState, type ReactNode } from 'react';
import { buttonVariants } from '../components';
import { CheckIcon, CoreIcon, FlagIcon, PlayIcon, RunIcon, BarbellIcon } from '../components/icons';
import { useAppData } from '../core/data-context';
import { card } from '../core/me';
import { REGIONS } from '../core/regions.manifest';
import { href, ME, openCore } from '../core/router';
import { splitFor } from '../core/rules';
import type { AppData } from '../core/types';
import { useToday } from '../core/use-today';
import { useTotals } from '../core/use-totals';
import { timeLabel } from '../core/workouts';
import { Portrait } from '../me/Portrait';
import './launcher.css';

const greeting = (hour: number) => (hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening');
const DAY_KINDS = { lift: 'Lift day', run: 'Run day', bjj: 'Mat day' } as const;

export default function Launcher() {
  const { data } = useAppData();
  const today = useToday();
  const totals = useTotals(data);
  const now = new Date();
  const sessions = data ? splitFor(data, today) : [];
  const logged = data?.body.sessions.filter((s) => s.date === today) ?? [];
  const next = sessions.find((s) => !logged.some((w) => w.splitId === s.id));
  const planned = !!data && data.body.split.length + data.body.sessions.length > 0;
  const me = data && card(data.settings.me, data.people.find((p) => p.is_self));

  return (
    <div className="screen launcher">
      <div className="headline">
        <h1>{greeting(now.getHours())}</h1>
        {planned && <p className="headline-say">{next ? DAY_KINDS[next.type] : sessions.length || logged.length ? 'Nicely done' : 'Time to recover'}</p>}
      </div>
      {data && (
        <section className="card launcher-today" aria-label="Today">
          <Mission data={data} today={today} />
          {next && (
            <div className="launcher-row">
              <span className="row-tile">{next.type === 'run' ? <RunIcon size={22} /> : <BarbellIcon size={22} />}</span>
              <a className="launcher-text" href={href('body')}>
                <b>{next.title}</b>
                <span>{next.run ? `${next.run.distanceKm} km at ${next.time}` : workoutTime(data, next.workoutId) || `At ${next.time}`}</span>
              </a>
              <a className={buttonVariants({ variant: 'primary', className: 'launcher-start' })} href={href('body', 'train', next.id)} aria-label={`Start ${next.title}`}><PlayIcon size={16} filled />Start</a>
            </div>
          )}
        </section>
      )}
      <nav aria-label="Apps">
        <ul className="launcher-apps">
          {REGIONS.map(({ id, name, icon: Icon, badge }) => (
            <li key={id}><a className="app-icon" data-area={id} href={href(id)}><Face name={name} line={data && badge(data, now, totals)}><Icon size={36} filled /></Face></a></li>
          ))}
          <li><a className="app-icon" href={ME}><Face name="Profile">{me && <Portrait photo={me.photo} name={me.nickname || 'You'} />}</Face></a></li>
          <li><button type="button" className="app-icon" aria-haspopup="dialog" onClick={openCore}><Face name="Core"><CoreIcon size={36} filled /></Face></button></li>
        </ul>
      </nav>
    </div>
  );
}

function workoutTime(data: AppData, id: string | undefined) {
  const workout = data.body.workouts.find((w) => w.id === id);
  return workout && timeLabel(workout);
}

/** An app's picture, its name and a few words of what is true in it now. */
const Face = ({ name, line, children }: { name: string; line?: string | null; children: ReactNode }) => (
  <>
    <span className="app-tile" aria-hidden>{children}</span>
    <b>{name}</b>
    {line && <span className="app-line num">{line}</span>}
  </>
);

/** The one thing for today. It opens in Pulse, and is ticked here. */
function Mission({ data, today }: { data: AppData; today: string }) {
  const { dispatch } = useAppData();
  const [error, setError] = useState('');
  const mission = data.priority?.date === today ? data.priority : undefined;
  const toggle = async (done: boolean) => {
    const result = await dispatch({ type: 'priority.toggle', done });
    setError(result.ok ? '' : result.error.message);
  };
  return (
    <div className="launcher-row">
      <span className="row-tile"><FlagIcon size={22} /></span>
      {mission ? (
        <>
          <a className="launcher-text" href={href('pulse')}><b>{mission.title}</b><span>{mission.done ? 'Done. Nice work.' : 'Current mission'}</span></a>
          <button type="button" className="check" aria-pressed={mission.done} aria-label={`Done: ${mission.title}`} onClick={() => void toggle(!mission.done)}><i><CheckIcon size={16} /></i></button>
        </>
      ) : <a className="launcher-text" href={href('pulse')}><b>Pick your one thing for today</b></a>}
      {error && <p className="field-error" role="alert">{error}</p>}
    </div>
  );
}

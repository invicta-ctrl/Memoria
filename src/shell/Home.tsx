// The player hub: who and how today stands, the one mission, what needs attention, quick actions, then one tile per area.
// Every box goes straight to its place. Other actions are siblings of the box's link, never inside it.
import { useState, type CSSProperties, type ReactNode } from 'react';
import { Board, Button, buttonVariants, Meter } from '../components';
import { BarbellIcon, BrainIcon, CaretRightIcon, CheckIcon, CrosshairIcon, HeartbeatIcon, MealIcon, MicrophoneIcon, NetworkIcon, NotePencilIcon, RepeatIcon, RunIcon, type IconType } from '../components/icons';
import { addDays, daysBetween, fromDayKey, lastDays, weekStart } from '../core/dates';
import { lead } from '../core/notes';
import { parseInput } from '../core/parse-input';
import { href } from '../core/router';
import { consistency, fuelTarget, fuelTotals, habitsDoneOn, KAWING_ACTIVE_LIMIT, kawingActiveCount, LOW_SLEEP_HOURS, memoryNodes, mindByPillar, openLoops, PILLAR_LABELS, SLEEP_GATE_HOURS, splitFor, streak, tasksInTrack } from '../core/rules';
import { useAppData } from '../core/data-context';
import { PILLARS, type AppData, type Person, type RegionId } from '../core/types';
import { useToday } from '../core/use-today';
import './home.css';

const greeting = (hour: number) => (hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening');
const longDate = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
const shortDate = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
const narrowDay = new Intl.DateTimeFormat(undefined, { weekday: 'narrow' });

function dueWords(due: string, today: string): string {
  if (due < today) return 'Overdue';
  if (due === today) return 'Due today';
  if (due === addDays(today, 1)) return 'Due tomorrow';
  return shortDate.format(fromDayKey(due));
}

const initials = (name: string) => name.split(' ').slice(0, 2).map((word) => word[0]).join('');
const share = (value: number, max: number) => (max > 0 ? Math.min(1, Math.max(0, value / max)) : 0);

/** Goes on to a section that has no route of its own, once the lazy screen has drawn it. */
function reveal(id: string) {
  const main = document.getElementById('main');
  if (!main) return;
  const seen = new MutationObserver(() => {
    const section = document.getElementById(id);
    if (!section) return;
    seen.disconnect();
    section.scrollIntoView({ block: 'start' });
  });
  seen.observe(main, { childList: true, subtree: true });
  window.setTimeout(() => seen.disconnect(), 4000);
}

export default function Home({ onAdd }: { onAdd: () => void }) {
  const { data } = useAppData();
  const today = useToday();
  return (
    <div className="screen home">
      <header className="home-title">
        <h1>{greeting(new Date().getHours())}</h1>
        <p>{longDate.format(fromDayKey(today))}</p>
      </header>
      {data ? <Overview data={data} today={today} onAdd={onAdd} /> : (
        <div className="card home-skeleton" role="status">
          <span className="visually-hidden">Loading today</span>
          <span /><span /><span />
        </div>
      )}
      <p className="home-note">Early preview. It starts with sample data and saves on this device only.</p>
    </div>
  );
}

/** The person's own card, then today's three numbers, each its own way in. */
function Player({ me, data, today }: { me?: Person; data: AppData; today: string }) {
  const sleep = data.sleep.find((s) => s.date === today);
  const due = openLoops(data, today).filter((l) => l.due && l.due <= addDays(today, 1)).length;
  const habits = data.rhythm.habits.length;
  const done = habitsDoneOn(data, today);
  return (
    <div className="player">
      {me && (
        <a className="player-who" href={href('network', 'person', me.id)}>
          <span className="avatar" aria-hidden>{initials(me.name)}</span>
          <span className="player-name"><b>{me.name}</b><span>{me.groups.join(', ') || 'Your profile'}</span></span>
          <CaretRightIcon size={18} />
        </a>
      )}
      <section className="stats" aria-label="Today in numbers">
        <Stat area="pulse" to={href('pulse')} ring={share(sleep?.hours ?? 0, SLEEP_GATE_HOURS)} label={sleep ? 'sleep last night' : 'sleep logged'}>
          {sleep ? <>{sleep.hours}<small>h</small></> : <small>none</small>}
        </Stat>
        <Stat area="focus" to={href('focus')} label="due by tomorrow">{due}</Stat>
        <Stat area="rhythm" to={href('rhythm')} ring={share(done, habits)} label="habits done">{done}<small>/{habits}</small></Stat>
      </section>
    </div>
  );
}

/** A number in a ring. The ring is only drawn where there is a target to fill. */
function Stat({ area, to, ring, label, children }: { area: RegionId; to: string; ring?: number; label: string; children: ReactNode }) {
  return (
    <a className="stat" data-area={area} href={to}>
      <span className="ring" data-open={ring === undefined ? '' : undefined}>
        {ring !== undefined && <i aria-hidden style={{ '--share': ring } as CSSProperties} />}
        <b>{children}</b>
      </span>
      <span>{label}</span>
    </a>
  );
}

function Mission({ data }: { data: AppData }) {
  const { dispatch } = useAppData();
  const today = useToday();
  const priority = data.priority?.date === today ? data.priority : undefined;
  return (
    <section aria-labelledby="home-mission">
      <div className="head"><h2 id="home-mission">Current mission</h2></div>
      {priority ? (
        <Board mission href={href('pulse')} title={priority.title} status={priority.done ? 'Today’s one thing, done' : 'Today’s one thing'} state={priority.done ? 'done' : undefined}
          actions={(
            <Button variant={priority.done ? 'secondary' : 'primary'} className="attention-mark" icon={priority.done ? undefined : CheckIcon} aria-label={`${priority.done ? 'Undo done' : 'Mark done'}: ${priority.title}`} onClick={() => void dispatch({ type: 'priority.toggle', done: !priority.done })}>
              {priority.done ? 'Undo' : 'Mark done'}
            </Button>
          )}
        />
      ) : <Board mission href={href('pulse')} title="No mission yet" status="Pick today’s one thing" state="empty" />}
    </section>
  );
}

function Attention({ data, today }: { data: AppData; today: string }) {
  const { dispatch } = useAppData();
  const loops = openLoops(data, today);
  const priority = data.priority?.date === today ? data.priority : undefined;
  const planned = splitFor(data, today).filter((s) => !data.body.sessions.some((w) => w.date === today && w.splitId === s.id));
  const soon = loops.filter((l) => l.due && l.due <= addDays(today, 1) && l.id !== priority?.taskId && l.id !== 'priority').slice(0, 3);
  // The task just finished here, so it can be taken back. The list's heading takes the focus of whatever row or button goes.
  const [finished, setFinished] = useState<{ id: string; title: string }>();
  const [error, setError] = useState('');
  const keepFocus = () => document.getElementById('home-attention')?.focus();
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
    <section aria-labelledby="home-attention">
      <div className="head"><h2 id="home-attention" tabIndex={-1}>Needs attention</h2></div>
      <ul className="card attention">
        {planned.map((s) => (
          <li key={s.id} className="attention-row box accent-body">
            <span className="row-tile">{s.type === 'run' ? <RunIcon size={22} /> : <BarbellIcon size={22} />}</span>
            <a className="attention-text stretch" href={href('body')}><b>{s.title}</b><span>Set for {s.time}, not logged</span></a>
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
        {!planned.length && !soon.length && <li className="home-quiet">Nothing else needs you right now.</li>}
        {loops.length > 0 && (
          <li className="attention-row attention-all box">
            <a className="attention-text stretch" href={href('pulse')}><b>Open loops</b><span>{loops.length} open</span></a>
            <CaretRightIcon size={18} />
          </li>
        )}
      </ul>
      <div className="home-done">
        <p role="status">{finished && `Finished: ${finished.title}`}</p>
        {finished && <Button variant="plain" aria-label={`Undo: ${finished.title}`} onClick={() => void undo(finished.id)}>Undo</Button>}
      </div>
      {error && <p className="field-error" role="alert">{error}</p>}
    </section>
  );
}

function Overview({ data, today, onAdd }: { data: AppData; today: string; onAdd: () => void }) {
  return (
    <>
      <div className="home-day">
        <Player me={data.people.find((p) => p.is_self)} data={data} today={today} />
        <Mission data={data} />
        <Attention data={data} today={today} />
        <section aria-labelledby="home-quick">
          <div className="head"><h2 id="home-quick">Quick actions</h2></div>
          <div className="quick">
            <button type="button" className="accent-notes" aria-haspopup="dialog" onClick={onAdd}><NotePencilIcon size={28} /><span>New note</span></button>
            <a className="accent-notes" href={href('notes', 'voice')}><MicrophoneIcon size={28} /><span>Voice note</span></a>
            <a className="accent-body" href={href('body', 'fuel')}><MealIcon size={28} /><span>Log meal</span></a>
            <a className="accent-rhythm" href={href('rhythm')} onClick={() => reveal('rhythm-reset')}><RepeatIcon size={28} /><span>Reset</span></a>
          </div>
        </section>
      </div>

      <section className="home-areas" aria-labelledby="home-areas">
        <div className="head"><h2 id="home-areas">Your areas</h2></div>
        <Areas data={data} today={today} />
      </section>
    </>
  );
}

/** One area's board in its grid cell. */
function Area({ id, name, wide, ...board }: { id: RegionId; name: string; icon: IconType; wide?: boolean; status: string; state?: 'attention' | 'done'; children: ReactNode }) {
  return (
    <li className={wide ? `area area-${id} area-wide` : `area area-${id}`}>
      <Board area={id} title={name} href={href(id)} {...board} />
    </li>
  );
}

function Areas({ data, today }: { data: AppData; today: string }) {
  const sleep = data.sleep.find((s) => s.date === today);
  const low = sleep !== undefined && sleep.hours < LOW_SLEEP_HOURS;
  // The sleep bar runs from zero to twice the gate, so the gate sits in its middle.
  const gate = sleep ? share(sleep.hours, LOW_SLEEP_HOURS * 2) * 100 : 0;

  const runs = splitFor(data, today);
  const run = runs.find((s) => s.run);
  const logged = data.body.sessions.filter((s) => s.date === today);
  const toLog = runs.filter((s) => !logged.some((w) => w.splitId === s.id)).length;
  const week = lastDays(addDays(weekStart(today), 6), 7);
  const trained = week.filter((day) => data.body.sessions.some((s) => s.date === day)).length;
  const fuel = fuelTotals(data, today);
  const target = fuelTarget(data, today);

  const habits = data.rhythm.habits.length;
  const done = habitsDoneOn(data, today);
  const best = Math.max(0, ...data.rhythm.habits.map((h) => streak(h.history, today)));
  const [week7, week14] = [7, 14].map((days) => {
    const rows = consistency(data, today, days);
    return Math.round(share(rows.reduce((sum, r) => sum + r.done, 0), rows.reduce((sum, r) => sum + r.total, 0)) * 100);
  });

  const next = data.focus.tasks.filter((t) => t.status === 'active' && t.due).sort((a, b) => a.due!.localeCompare(b.due!))[0];
  const days = next ? daysBetween(today, next.due!) : 0;
  const kawing = tasksInTrack(data, 'kawing').filter((t) => t.status === 'active').slice(0, KAWING_ACTIVE_LIMIT);
  const active = kawingActiveCount(data);
  const cylinders = data.focus.thesisMatrix;
  const tested = cylinders.filter((c) => c.status === 'tested').length;

  const note = [...data.notes].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  const nodes = memoryNodes(data.mind).length;
  const pillars = mindByPillar(data.mind);
  const connected = PILLARS.filter((p) => pillars[p].length).sort((a, b) => pillars[b].length - pillars[a].length);
  const others = data.people.filter((p) => !p.is_self);
  const closest = [...others].sort((a, b) => (b.closeness ?? 0) - (a.closeness ?? 0)).slice(0, 4);

  return (
    <ul className="home-grid">
      <Area id="pulse" name="Pulse" icon={HeartbeatIcon} wide status={!sleep ? 'No sleep yet' : low ? 'Low sleep' : 'Full day'} state={low ? 'attention' : undefined}>
        <p className="area-big">{sleep ? <>{sleep.hours} <small>h slept</small></> : <small>Log last night</small>}</p>
        <p className="area-note">{low ? `Under the ${LOW_SLEEP_HOURS} h gate, only essentials show.` : sleep ? `Meets the ${LOW_SLEEP_HOURS} h gate.` : `Under ${LOW_SLEEP_HOURS} h, only essentials show.`}</p>
        <span className="gate" aria-hidden><b style={{ width: `${gate}%` }} /><u /></span>
      </Area>
      <Area id="body" name="Body" icon={BarbellIcon} status={toLog ? `${toLog} to log` : logged.length ? 'Logged today' : 'Rest day'} state={!toLog && logged.length ? 'done' : undefined}>
        <p className="area-big">{run?.run ? <>{run.run.distanceKm} <small>km</small></> : runs.length ? <>{runs.length} <small>today</small></> : 'Rest'}</p>
        <p className="area-note">{run ? run.title : runs.map((s) => s.title).join(', ') || 'Nothing set today'}</p>
        <Meter label="Calories" value={fuel.kcal} max={target} unit="kcal" />
        <Meter label="Protein" value={fuel.proteinG} max={data.settings.proteinTargetG} unit="g" />
        <span className="visually-hidden">{trained} training days this week</span>
        <span className="week" aria-hidden>
          {week.map((day) => (
            <span key={day} data-today={day === today ? '' : undefined}>
              <i data-state={data.body.sessions.some((s) => s.date === day) ? 'done' : day >= today && splitFor(data, day).length ? 'planned' : undefined} />
              {narrowDay.format(fromDayKey(day))}
            </span>
          ))}
        </span>
      </Area>
      <Area id="rhythm" name="Rhythm" icon={RepeatIcon} status={done === habits ? 'All done' : best ? `Best streak ${best} ${best === 1 ? 'day' : 'days'}` : 'No streak yet'} state={done === habits ? 'done' : undefined}>
        <p className="area-big">{habits - done} <small>left</small></p>
        <p className="area-note">{done} of {habits} done today</p>
        <p className="area-note">Last 7 days {week7}%, 14 days {week14}%</p>
        <span className="ten" aria-hidden>{data.rhythm.habits.map((h, i) => <i key={h.id} data-on={i < done ? '' : undefined} />)}</span>
      </Area>
      <Area id="focus" name="Focus" icon={CrosshairIcon} wide status={next ? dueWords(next.due!, today) : 'No deadlines'} state={next && days < 0 ? 'attention' : undefined}>
        {next && <p className="area-big">{Math.abs(days)} <small>{Math.abs(days) === 1 ? 'day' : 'days'} {days < 0 ? 'over' : 'left'}</small></p>}
        {next && <p className="area-note">{next.title}</p>}
        <span className="slots">
          <span className="slots-title">Kawing tasks, {active} of {KAWING_ACTIVE_LIMIT}</span>
          {kawing.map((t) => <span key={t.id}><span>{t.title}</span><span>{[t.delegateTo, t.due && shortDate.format(fromDayKey(t.due))].filter(Boolean).join(', ')}</span></span>)}
        </span>
        <Meter label="Thesis cylinders tested" value={tested} max={cylinders.length} />
      </Area>
      <Area id="network" name="Network" icon={NetworkIcon} status={`${data.people.filter((p) => p.ring === 'family').length} family`}>
        <p className="area-big">{data.people.length}</p>
        <p className="area-note">people</p>
        <span className="faces" aria-hidden>{closest.map((p) => <i key={p.id}>{initials(p.name)}</i>)}</span>
      </Area>
      <Area id="mind" name="Mind" icon={BrainIcon} status={`${connected.length} ${connected.length === 1 ? 'pillar' : 'pillars'}`}>
        <p className="area-big">{nodes} <small>nodes</small></p>
        {connected[0] && <p className="area-note">Largest pillar: {PILLAR_LABELS[connected[0]]}</p>}
      </Area>
      <Area id="notes" name="Notes" icon={NotePencilIcon} wide status={`${data.notes.length} ${data.notes.length === 1 ? 'note' : 'notes'}`}>
        {note ? (
          <>
            <p className="quote">{parseInput(lead(note).text).tokens.map((t, i) => (t.type === 'text' ? <span key={i}>{t.raw}</span> : <em key={i}>{t.raw}</em>))}</p>
            <p className="area-note">Newest, {shortDate.format(new Date(note.createdAt))}</p>
          </>
        ) : <p className="area-note">No notes yet. Add the first one.</p>}
      </Area>
    </ul>
  );
}

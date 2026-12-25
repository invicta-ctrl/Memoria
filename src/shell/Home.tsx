// The overview: greeting, the few numbers, what needs attention, quick actions, then one card per area.
import type { ReactNode } from 'react';
import { Button, buttonVariants } from '../components';
import { BarbellIcon, BrainIcon, CaretRightIcon, CheckIcon, CrosshairIcon, HeartbeatIcon, MealIcon, MicrophoneIcon, NetworkIcon, NotePencilIcon, RepeatIcon, RunIcon, type IconType } from '../components/icons';
import { addDays, fromDayKey, lastDays, weekStart } from '../core/dates';
import { parseInput } from '../core/parse-input';
import { href } from '../core/router';
import { habitsDoneOn, KAWING_ACTIVE_LIMIT, kawingActiveCount, LOW_SLEEP_HOURS, memoryNodes, mindByPillar, openLoops, PILLAR_LABELS, splitFor, tasksInTrack } from '../core/rules';
import { useAppData } from '../core/data-context';
import { PILLARS, type AppData, type RegionId } from '../core/types';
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

function Overview({ data, today, onAdd }: { data: AppData; today: string; onAdd: () => void }) {
  const { dispatch } = useAppData();
  const sleep = data.sleep.find((s) => s.date === today);
  const tomorrow = addDays(today, 1);
  const loops = openLoops(data, today);
  const due = loops.filter((l) => l.due && l.due <= tomorrow);
  const habits = data.rhythm.habits.length;
  const done = habitsDoneOn(data, today);
  const priority = data.priority?.date === today ? data.priority : undefined;
  const planned = splitFor(data, today).filter((s) => !data.body.sessions.some((w) => w.date === today && w.splitId === s.id));
  const soon = due.filter((l) => l.id !== priority?.taskId && l.id !== 'priority').slice(0, 3);
  const quiet = !priority && !planned.length && !soon.length;

  return (
    <>
      <div className="home-day">
        <section aria-label="Today in numbers" className="numbers">
          <a href={href('pulse')} className="accent-pulse"><b>{sleep ? <>{sleep.hours}<small>h</small></> : <small>none</small>}</b><span>{sleep ? 'sleep last night' : 'sleep logged'}</span></a>
          <a href={href('focus')} className="accent-focus"><b>{due.length}</b><span>due by tomorrow</span></a>
          <a href={href('rhythm')} className="accent-rhythm"><b>{done}<small>/{habits}</small></b><span>habits done</span></a>
        </section>

        <section aria-labelledby="home-attention">
          <div className="head">
            <h2 id="home-attention">Needs attention</h2>
            {loops.length > 0 && <a href={href('pulse')}>All {loops.length} open</a>}
          </div>
          {quiet ? <p className="card home-quiet">Nothing needs you right now.</p> : (
            <ul className="card attention">
              {priority && (
                <li className="attention-lead" data-done={priority.done ? '' : undefined}>
                  <p className="attention-title">{priority.title}</p>
                  <p>{priority.done ? 'Today’s one thing, done' : 'Today’s one thing'}</p>
                  <div className="attention-actions">
                    <Button className="attention-mark" icon={CheckIcon} aria-pressed={priority.done} onClick={() => void dispatch({ type: 'priority.toggle', done: !priority.done })}>{priority.done ? 'Done' : 'Mark done'}</Button>
                    <a className={buttonVariants({ className: 'attention-open' })} href={href('pulse')}>Open in Pulse</a>
                  </div>
                </li>
              )}
              {planned.map((s) => (
                <li key={s.id} className="attention-row accent-body">
                  <span className="row-tile">{s.type === 'run' ? <RunIcon size={22} /> : <BarbellIcon size={22} />}</span>
                  <span className="attention-text"><b>{s.title}</b><span>Set for {s.time}, not logged</span></span>
                  <a className={buttonVariants()} href={s.type === 'lift' ? href('body', 'train', s.id) : href('body')} aria-label={`Log ${s.title}`}>Log</a>
                </li>
              ))}
              {soon.map((task) => (
                <li key={task.id} className="attention-row accent-focus">
                  <span className="row-tile"><CrosshairIcon size={22} /></span>
                  <span className="attention-text"><b>{task.title}</b><span>{dueWords(task.due!, today)}</span></span>
                  <button type="button" className="check" aria-pressed="false" aria-label={`Mark done: ${task.title}`} onClick={() => void dispatch({ type: 'task.complete', taskId: task.id })}><i><CheckIcon size={16} /></i></button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="home-quick">
          <div className="head"><h2 id="home-quick">Quick actions</h2></div>
          <div className="quick">
            <button type="button" className="accent-notes" aria-haspopup="dialog" onClick={onAdd}><NotePencilIcon size={28} /><span>New note</span></button>
            <a className="accent-notes" href={href('notes')}><MicrophoneIcon size={28} /><span>Voice note</span></a>
            <a className="accent-body" href={href('body', 'fuel')}><MealIcon size={28} /><span>Log meal</span></a>
            <a className="accent-rhythm" href={href('rhythm')}><RepeatIcon size={28} /><span>Reset</span></a>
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

function Area({ id, name, icon: Icon, wide, children }: { id: RegionId; name: string; icon: IconType; wide?: boolean; children: ReactNode }) {
  return (
    <li className={wide ? `area area-${id} area-wide` : `area area-${id}`} data-area={id}>
      <a href={href(id)}>
        <h3><Icon size={20} />{name}<span className="area-go"><CaretRightIcon size={16} /></span></h3>
        {children}
      </a>
    </li>
  );
}

function Areas({ data, today }: { data: AppData; today: string }) {
  const sleep = data.sleep.find((s) => s.date === today);
  // The sleep bar runs from 4 to 9 hours, so the 6.5 hour gate sits in its middle.
  const share = sleep ? Math.min(Math.max((sleep.hours - 4) / 5, 0), 1) * 100 : 0;
  const runs = splitFor(data, today);
  const run = runs.find((s) => s.run);
  const week = lastDays(addDays(weekStart(today), 6), 7);
  const habits = data.rhythm.habits.length;
  const done = habitsDoneOn(data, today);
  const kawing = tasksInTrack(data, 'kawing').filter((t) => t.status === 'active').slice(0, KAWING_ACTIVE_LIMIT);
  const note = [...data.notes].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  const pillars = mindByPillar(data.mind);
  const connected = PILLARS.filter((p) => pillars[p].length).sort((a, b) => pillars[b].length - pillars[a].length);
  const others = data.people.filter((p) => !p.is_self);
  const closest = [...others].sort((a, b) => (b.closeness ?? 0) - (a.closeness ?? 0)).slice(0, 4);

  return (
    <ul className="home-grid">
      <Area id="pulse" name="Pulse" icon={HeartbeatIcon} wide>
        <p className="area-big">{!sleep ? 'No sleep yet' : sleep.hours < LOW_SLEEP_HOURS ? 'Low sleep' : 'Full day'}</p>
        <p className="area-note">{sleep ? `${sleep.hours} h of sleep.` : 'Log last night.'} Under {LOW_SLEEP_HOURS} h, only essentials show.</p>
        <span className="gate" aria-hidden><b style={{ width: `${share}%` }} /><u /></span>
      </Area>
      <Area id="body" name="Body" icon={BarbellIcon}>
        <p className="area-big">{run?.run ? <>{run.run.distanceKm}<small>km</small></> : runs.length ? <>{runs.length}<small>today</small></> : 'Rest'}</p>
        <p className="area-note">{run ? run.title : runs.map((s) => s.title).join(', ') || 'Rest day'}</p>
        <span className="week" aria-hidden>
          {week.map((day) => {
            const logged = data.body.sessions.some((s) => s.date === day);
            return (
              <span key={day} data-today={day === today ? '' : undefined}>
                <i data-state={logged ? 'done' : day >= today && splitFor(data, day).length ? 'planned' : undefined} />
                {narrowDay.format(fromDayKey(day))}
              </span>
            );
          })}
        </span>
      </Area>
      <Area id="rhythm" name="Rhythm" icon={RepeatIcon}>
        <p className="area-big">{habits - done}<small>left</small></p>
        <p className="area-note">of {habits} today</p>
        <span className="ten" aria-hidden>{data.rhythm.habits.map((h, i) => <i key={h.id} data-on={i < done ? '' : undefined} />)}</span>
      </Area>
      <Area id="focus" name="Focus" icon={CrosshairIcon} wide>
        <p className="area-note"><span className="area-big">{kawingActiveCount(data)}<small>of {KAWING_ACTIVE_LIMIT}</small></span> Kawing tasks</p>
        <span className="slots">
          {kawing.map((t) => <span key={t.id}><span>{t.title}</span><span>{[t.delegateTo, t.due && shortDate.format(fromDayKey(t.due))].filter(Boolean).join(', ')}</span></span>)}
          {kawing.length < KAWING_ACTIVE_LIMIT && <span className="slot-open">{KAWING_ACTIVE_LIMIT - kawing.length} open</span>}
        </span>
      </Area>
      <Area id="notes" name="Notes" icon={NotePencilIcon} wide>
        {note ? (
          <>
            <p className="quote">{parseInput(note.own).tokens.map((t, i) => (t.type === 'text' ? <span key={i}>{t.raw}</span> : <em key={i}>{t.raw}</em>))}</p>
            <p className="area-note">{shortDate.format(new Date(note.createdAt))}, newest of {data.notes.length}</p>
          </>
        ) : <p className="area-note">No notes yet. Add the first one.</p>}
      </Area>
      <Area id="mind" name="Mind" icon={BrainIcon}>
        <p className="area-big">{memoryNodes(data.mind).length}</p>
        <p className="area-note">{memoryNodes(data.mind).length} nodes connected</p>
        <span className="stack" aria-hidden>{connected.map((p) => <i key={p} className={`pillar-${p}`} style={{ flexGrow: pillars[p].length }} title={PILLAR_LABELS[p]} />)}</span>
      </Area>
      <Area id="network" name="Network" icon={NetworkIcon}>
        <p className="area-big">{data.people.length}</p>
        <p className="area-note">people</p>
        <span className="faces" aria-hidden>{closest.map((p) => <i key={p.id}>{p.name.split(' ').slice(0, 2).map((w) => w[0]).join('')}</i>)}</span>
      </Area>
    </ul>
  );
}

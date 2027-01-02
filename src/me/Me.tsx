// The owner's profile: who, the figure lit by the last seven days, three real numbers and the life bar.
import { useState, type CSSProperties } from 'react';
import { Button, buttonVariants, SegmentedControl } from '../components';
import { CaretLeftIcon, CaretRightIcon, PencilIcon } from '../components/icons';
import { useAppData } from '../core/data-context';
import { lastDays } from '../core/dates';
import { card, life, LIFE_EXPECTANCY } from '../core/me';
import { href } from '../core/router';
import { bestStreak } from '../core/rules';
import { MUSCLE_GROUPS, type AppData, type Me as Card, type MuscleSets } from '../core/types';
import { useToday } from '../core/use-today';
import { Figure } from '../figure/Figure';
import type { View } from '../figure/layers';
import { EditMe } from './EditMe';
import { onFigure } from './muscles';
import { Portrait } from './Portrait';
import { Stats } from './Stats';
import './me.css';

export default function Me() {
  const { data } = useAppData();
  return (
    <div className="screen me">
      <header className="page-bar me-bar-top">
        <a className="round" href={href()} aria-label="Back"><CaretLeftIcon size={22} /></a>
        <p className="page-bar-title">Profile</p>
        {/* As wide as Back, so the title stays in the middle. */}
        <span className="me-balance" />
      </header>
      {data ? <Profile data={data} /> : <h1>Profile</h1>}
    </div>
  );
}

function Profile({ data }: { data: AppData }) {
  const today = useToday();
  const [editing, setEditing] = useState(false);
  const self = data.people.find((p) => p.is_self);
  const me = card(data.settings.me, self);
  const name = me.nickname || 'You';
  const line = me.line || self?.groups.slice(0, 2).join(', ');
  const edit = () => setEditing(true);

  return (
    <>
      <div className="me-who">
        <Portrait photo={me.photo} name={name} className="me-photo" />
        <div>
          <h1>{name}</h1>
          {line && <p>{line}</p>}
        </div>
      </div>

      <Week data={data} today={today} />

      <div className="me-side">
        {/* Three zeros say nothing, so they wait for a first workout, note or habit. */}
        {data.body.sessions.length + data.notes.length + data.rhythm.habits.length > 0 && (
          <Stats label="Your numbers" stats={[
            [href('rhythm'), bestStreak(data, today), 'Day streak'],
            [href('body'), data.body.sessions.length, 'All workouts'],
            [href('notes', 'all'), data.notes.length, data.notes.length === 1 ? 'Note' : 'Notes'],
          ]} />
        )}
        <Life me={me} onEdit={edit} />
        <Button variant="secondary" icon={PencilIcon} onClick={edit}>Edit profile</Button>
        {self && (
          <a className="me-more" href={href('network', 'person', self.id)}>
            <span><b>More about you</b><span>Your details and people</span></span>
            <CaretRightIcon size={18} />
          </a>
        )}
      </div>

      <EditMe me={me} open={editing} onClose={() => setEditing(false)} />
    </>
  );
}

/** The whole figure, lit by what the last seven days of training worked. */
function Week({ data, today }: { data: AppData; today: string }) {
  const [view, setView] = useState<View>('front');
  const days = lastDays(today, 7);
  const sets: Partial<MuscleSets> = {};
  for (const session of data.body.sessions.filter((s) => days.includes(s.date))) {
    for (const m of MUSCLE_GROUPS) if (session.muscles[m]) sets[m] = (sets[m] ?? 0) + session.muscles[m];
  }
  const worked = MUSCLE_GROUPS.filter((m) => sets[m]);
  const { lit, labels } = onFigure(sets, view);
  return (
    <section className="me-week" aria-labelledby="me-week">
      <h2 id="me-week">{!data.body.sessions.length ? 'Your training lights up here' : worked.length ? 'Last 7 days' : 'No training in the last 7 days'}</h2>
      <div className="me-figure">
        <Figure view={view} lit={lit} labels={labels} alt={`Body figure.${worked.length ? ` Worked in the last 7 days: ${worked.join(', ')}.` : ''}`} />
      </div>
      {data.body.sessions.length
        ? <SegmentedControl label="Side" options={[{ value: 'front', label: 'Front' }, { value: 'back', label: 'Back' }]} value={view} onChange={setView} />
        : <a className={buttonVariants({ variant: 'primary' })} href={href('body', 'workout', 'new')}>New workout</a>}
    </section>
  );
}

const percent = new Intl.NumberFormat(undefined, { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 });

function Life({ me, onEdit }: { me: Card; onEdit: () => void }) {
  if (!me.birthday) {
    return (
      <section className="me-life" aria-labelledby="me-life">
        <h2 id="me-life">Life</h2>
        <p>Add your birthday to start your life bar.</p>
        <Button variant="primary" onClick={onEdit}>Add birthday</Button>
      </section>
    );
  }
  const expected = me.expectedAge ?? LIFE_EXPECTANCY;
  const { years, share, beyond } = life(me.birthday, expected, new Date());
  const shown = percent.format(share);
  return (
    <section className="me-life" aria-labelledby="me-life">
      <div className="me-life-top">
        <h2 id="me-life">Life</h2>
        <p className="num">{shown}</p>
      </div>
      <div className="me-bar" role="meter" aria-label="Life lived" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 1000) / 10} aria-valuetext={`${shown} of ${expected} years`} style={{ '--share': share } as CSSProperties}><i /></div>
      <p className="me-life-ends num"><span>{years} years in</span><span>{expected}</span></p>
      <p>{beyond ? 'Past the average. Every day is a bonus.' : share < 0.5 ? 'Most of it is still ahead.' : 'Plenty still ahead.'}</p>
    </section>
  );
}

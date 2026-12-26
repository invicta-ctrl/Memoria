// The owner's profile, like a character's page in a game: the card, the life bar, a few real numbers and the look.
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Button } from '../components';
import { CaretRightIcon, PencilIcon } from '../components/icons';
import { useAppData } from '../core/data-context';
import { DEFAULT_LOOK, life, LIFE_EXPECTANCY } from '../core/me';
import { href } from '../core/router';
import { streak } from '../core/rules';
import type { AppData, Look, Me as Card } from '../core/types';
import { useToday } from '../core/use-today';
import { AvatarStage } from '../stage/AvatarStage';
import bodyArt from '../stage/art/body.webp';
import networkArt from '../stage/art/network.webp';
import notesArt from '../stage/art/notes.webp';
import rhythmArt from '../stage/art/rhythm.webp';
import { EditMe } from './EditMe';
import { Looks } from './Looks';
import { Portrait } from './Portrait';
import './me.css';

export default function Me({ path }: { path: string[] }) {
  const { data } = useAppData();
  return <div className="screen me">{data ? <Profile data={data} toLook={path[0] === 'look'} /> : <h1>Profile</h1>}</div>;
}

function Profile({ data, toLook }: { data: AppData; toLook: boolean }) {
  const { dispatch } = useAppData();
  const today = useToday();
  const [editing, setEditing] = useState(false);
  const looks = useRef<HTMLElement>(null);
  const me: Card = data.settings.me ?? {};
  const self = data.people.find((p) => p.is_self);
  const name = me.nickname || self?.name || 'You';
  const line = me.line || self?.groups.slice(0, 2).join(', ');
  const best = Math.max(0, ...data.rhythm.habits.map((h) => streak(h.history, today)));
  const people = data.people.filter((p) => !p.is_self).length;
  const edit = () => setEditing(true);

  useEffect(() => { if (toLook) looks.current?.scrollIntoView({ block: 'start' }); }, [toLook]);

  return (
    <>
      <article className="me-card" data-photo={me.photo ? '' : undefined}>
        <Portrait photo={me.photo} name={name} className="me-photo" />
        <div className="me-who">
          <h1>{name}</h1>
          {line && <p>{line}</p>}
          <Button variant="secondary" icon={PencilIcon} onClick={edit}>{me.photo ? 'Edit' : 'Add a photo'}</Button>
        </div>
      </article>

      <div className="me-side">
        <Life me={me} onEdit={edit} />
        <ul className="me-stats" aria-label="Your numbers">
          <Stat to={href('rhythm')} art={rhythmArt} value={best} label="day streak" />
          <Stat to={href('body')} art={bodyArt} value={data.body.sessions.length} label={data.body.sessions.length === 1 ? 'workout' : 'workouts'} />
          <Stat to={href('notes')} art={notesArt} value={data.notes.length} label={data.notes.length === 1 ? 'note' : 'notes'} />
          <Stat to={href('network')} art={networkArt} value={people} label={people === 1 ? 'person' : 'people'} />
        </ul>
        {self && (
          <a className="me-more" href={href('network', 'person', self.id)}>
            <span><b>More about you</b><span>{self.groups.length ? self.groups.join(', ') : 'Your details and people'}</span></span>
            <CaretRightIcon size={18} />
          </a>
        )}
      </div>

      <section className="me-look" ref={looks} aria-labelledby="me-look">
        <div className="me-figure"><AvatarStage look={me.look} /></div>
        <div className="me-picks">
          <h2 id="me-look">Your look</h2>
          <Looks look={me.look ?? DEFAULT_LOOK} onChange={(look: Look) => void dispatch({ type: 'me.save', me: { ...me, look } })} />
        </div>
      </section>

      <EditMe me={me} open={editing} onClose={() => setEditing(false)} />
    </>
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

function Stat({ to, art, value, label }: { to: string; art: string; value: number; label: string }) {
  return (
    <li><a href={to}><img src={art} alt="" width="64" height="64" /><b className="num">{value.toLocaleString('en-US')}</b> <span>{label}</span></a></li>
  );
}

import { useEffect, useState } from 'react';
import { ScreenHeader, SegmentedTabs } from '../../components';
import { useAppData } from '../../core/data-context';
import type { AppData, DayKey } from '../../core/types';
import { useDraft } from '../../core/drafts';
import type { RegionProps } from '../../core/regions.manifest';
import { href, navigate } from '../../core/router';
import { useToday } from '../../core/use-today';
import { FuelHero } from './BodyHero';
import { Builder } from './Builder';
import { Detail } from './Detail';
import { FuelPanel } from './FuelPanel';
import { LiftScreen } from './Lift';
import { timeline } from './logic';
import { parseLift, SESSION_DRAFT, written } from './session';
import { ModelPanel } from './ModelPanel';
import { Logger } from './Logger';
import { SessionSheet } from './SessionSheet';
import { Today } from './Today';
import { Train } from './Train';
import './body.css';

type Tab = 'today' | 'train' | 'fuel' | '3d';
/** The addresses that belong to Train without naming it: a run to add and a workout to change. */
const TRAIN = ['train', 'run', 'session'];

const counted = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** The bold second line under the area's name on Today and Train: something true, in a few words. */
function headline(data: AppData, today: DayKey, tab: 'today' | 'train'): string {
  if (!data.body.workouts.length && (tab === 'train' || !data.body.split.length)) return 'No workouts yet';
  if (tab === 'train') return counted(data.body.workouts.length, 'workout');
  const sessions = timeline(data, today).filter((item) => item.kind !== 'meals').length;
  return sessions ? `${counted(sessions, 'session')} today` : 'Rest day';
}

export default function BodyRegion({ path }: RegionProps) {
  const { data } = useAppData();
  const today = useToday();
  const tab: Tab = path[0] === 'fuel' || path[0] === '3d' ? path[0] : TRAIN.includes(path[0] ?? '') ? 'train' : 'today';
  const startId = path[0] === 'train' ? path[1] : undefined;
  // #/body/workout/<id>/details reads a workout; without the last part it is the builder.
  const reading = path[0] === 'workout' && path[2] === 'details';
  const building = path[0] === 'workout' && !reading;
  const [draft] = useDraft(SESSION_DRAFT);
  // A lift is done set by set on its own screen. A run or a class is logged on one form under Train.
  const liftId = data && startId && (written(data, startId) || parseLift(draft)?.startId === startId) ? startId : undefined;
  const row = data?.body.split.find((s) => s.id === startId);
  const logging = row && row.type !== 'lift' ? row : undefined;
  const alone = data && (building || reading || liftId);

  // The sheet that the address asks for. It stays mounted while it slides away.
  const [sheet, setSheet] = useState<{ id?: string; key: number } | null>(null);
  const [saved, setSaved] = useState('');
  const asked = path[0] === 'run' ? '' : path[0] === 'session' && data?.body.sessions.some((s) => s.id === path[1]) ? path[1] : undefined;
  useEffect(() => {
    if (asked === undefined) return;
    setSaved('');
    setSheet((last) => ({ ...(asked ? { id: asked } : {}), key: (last?.key ?? 0) + 1 }));
  }, [asked]);
  const logged = data?.body.sessions.find((s) => s.id === sheet?.id);
  useEffect(() => {
    if (building || reading || liftId) setSaved('');
  }, [building, reading, liftId]);
  // Replaced, so back does not reopen it.
  const leave = () => navigate(href('body', 'train'), { replace: true });

  return (
    <div className="screen" data-area="body">
      {!alone && (tab === 'today' || tab === 'train'
        ? <header className="body-head"><h1>Body</h1>{data && <p>{headline(data, today, tab)}</p>}</header>
        : <ScreenHeader title="Body" subtitle={new Date(`${today}T12:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })} />)}
      {!data && <p className="loading">Opening your saved plan.</p>}
      {/* Outside what changes below, so that a message set on the way out of a screen is announced. */}
      <p className="body-note" role="status">{saved}</p>
      {data && reading && <Detail key={path[1]} data={data} today={today} id={path[1]!} />}
      {data && building && <Builder key={path[1]} data={data} id={path[1] === 'new' ? undefined : path[1]} onDone={setSaved} />}
      {data && liftId && <LiftScreen key={liftId} data={data} today={today} startId={liftId} onDone={setSaved} />}
      {data && !alone && (
        <>
          {tab === 'fuel' && <FuelHero data={data} today={today} />}
          <SegmentedTabs
            label="Body views"
            value={tab}
            onChange={(next) => navigate(next === 'today' ? href('body') : href('body', next), { replace: true })}
            tabs={[
              { value: 'today', label: 'Today', content: <Today data={data} today={today} /> },
              { value: 'train', label: 'Train', content: logging ? <Logger key={`${logging.id}:${today}`} data={data} session={logging} today={today} /> : <Train data={data} today={today} /> },
              { value: 'fuel', label: 'Eat', content: <FuelPanel data={data} today={today} /> },
              { value: '3d', label: 'Progress', content: <ModelPanel data={data} today={today} /> },
            ]}
          />
          {sheet && <SessionSheet key={sheet.key} data={data} today={today} session={logged} open={asked !== undefined} onClose={leave} onSaved={(message) => { setSaved(message); leave(); }} />}
        </>
      )}
    </div>
  );
}

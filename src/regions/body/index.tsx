import { useEffect, useState } from 'react';
import { ScreenHeader, SegmentedTabs } from '../../components';
import { useCountdown } from '../../core/countdown';
import { useAppData } from '../../core/data-context';
import type { RegionProps } from '../../core/regions.manifest';
import { href, navigate } from '../../core/router';
import { useToday } from '../../core/use-today';
import { weekday } from '../../core/dates';
import type { SplitSession } from '../../core/types';
import { plannedFrom } from '../../core/workouts';
import { FuelHero } from './BodyHero';
import { Builder } from './Builder';
import { FuelPanel } from './FuelPanel';
import { ModelPanel } from './ModelPanel';
import { RestBar } from './RestBar';
import { Logger } from './Logger';
import { SessionSheet } from './SessionSheet';
import { Today } from './Today';
import { Train } from './Train';
import './body.css';

type Tab = 'today' | 'train' | 'fuel' | '3d';
/** The addresses that belong to Train without naming it: a run to add and a workout to change. */
const TRAIN = ['train', 'run', 'session'];

export default function BodyRegion({ path }: RegionProps) {
  const { data, dispatch } = useAppData();
  const today = useToday();
  const tab: Tab = path[0] === 'fuel' || path[0] === '3d' ? path[0] : TRAIN.includes(path[0] ?? '') ? 'train' : 'today';
  const startId = path[0] === 'train' ? path[1] : undefined;
  const building = path[0] === 'workout';
  const [rest, setRest] = useState('');
  const [error, setError] = useState('');
  const timer = useCountdown(() => setRest('Rest over. Next set.'));
  const row = data?.body.split.find((s) => s.id === startId);
  const workout = data?.body.workouts.find((w) => w.id === (row ? row.workoutId : startId));
  // A saved workout with no day is logged the same way as a day of the plan.
  const session: SplitSession | undefined = row ?? (workout && { id: workout.id, weekday: weekday(today), time: '17:00', type: 'lift', title: workout.name, exercises: plannedFrom(workout), intensity: 'moderate', workoutId: workout.id });
  const lifting = session?.type === 'lift';
  // The rest of the set just done; a saved workout writes its own, and then there is no length to pick.
  const [own, setOwn] = useState<number>();
  const written = workout ? session?.exercises[0]?.restSec ?? workout.restSec : undefined;
  const seconds = own ?? written ?? data?.settings.restSeconds ?? 0;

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
    if (building) setSaved('');
  }, [building]);
  useEffect(() => setOwn(undefined), [startId]);
  // Replaced, so back does not reopen it.
  const leave = () => navigate(href('body', 'train'), { replace: true });

  const start = (length: number) => {
    setRest('');
    if (length > 0) timer.start(length);
    else timer.stop();
  };

  const setLength = async (restSeconds: number) => {
    setError('');
    setOwn(undefined);
    const result = await dispatch({ type: 'settings.update', patch: { restSeconds } });
    if (!result.ok) setError(result.error.message);
    else if (timer.running) start(restSeconds);
  };

  return (
    <div className="screen" data-area="body">
      {!(data && building) && <ScreenHeader title="Body" subtitle={new Date(`${today}T12:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })} />}
      {!data && <p className="loading">Opening your saved plan.</p>}
      {data && building && (
        <>
          <Builder key={path[1]} data={data} id={path[1] === 'new' ? undefined : path[1]} onDone={setSaved} />
          <p className="body-note" role="status">{saved}</p>
        </>
      )}
      {data && !building && (
        <>
          {tab === 'fuel' && <FuelHero data={data} today={today} />}
          {(lifting || timer.running) && (
            <RestBar
              seconds={seconds}
              running={timer.running}
              remaining={timer.remaining}
              status={error || rest}
              onStart={() => start(seconds)}
              onStop={() => timer.stop()}
              onLength={lifting && !workout ? (s) => void setLength(s) : undefined}
            />
          )}
          <SegmentedTabs
            label="Body views"
            value={tab}
            onChange={(next) => navigate(next === 'today' ? href('body') : href('body', next), { replace: true })}
            tabs={[
              { value: 'today', label: 'Today', content: <Today data={data} today={today} /> },
              { value: 'train', label: 'Train', content: session ? <Logger key={`${session.id}:${today}`} data={data} session={session} today={today} onSetDone={(length) => { setOwn(length); start(length); }} /> : <Train data={data} today={today} /> },
              { value: 'fuel', label: 'Eat', content: <FuelPanel data={data} today={today} /> },
              { value: '3d', label: 'Progress', content: <ModelPanel data={data} today={today} /> },
            ]}
          />
          <p className="body-note" role="status">{saved}</p>
          {sheet && <SessionSheet key={sheet.key} data={data} today={today} session={logged} open={asked !== undefined} onClose={leave} onSaved={(message) => { setSaved(message); leave(); }} />}
        </>
      )}
    </div>
  );
}

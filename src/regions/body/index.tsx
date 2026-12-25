import { useState } from 'react';
import { ScreenHeader, SegmentedTabs } from '../../components';
import { useCountdown } from '../../core/countdown';
import { useAppData } from '../../core/data-context';
import type { RegionProps } from '../../core/regions.manifest';
import { href, navigate } from '../../core/router';
import { useToday } from '../../core/use-today';
import { FuelHero, TrainHero } from './BodyHero';
import { FuelPanel } from './FuelPanel';
import { ModelPanel } from './ModelPanel';
import { RestBar } from './RestBar';
import { TrainPanel } from './TrainPanel';
import './body.css';

type Tab = 'train' | 'fuel' | '3d';

export default function BodyRegion({ path }: RegionProps) {
  const { data, dispatch } = useAppData();
  const today = useToday();
  const tab: Tab = path[0] === 'fuel' || path[0] === '3d' ? path[0] : 'train';
  const splitId = tab === 'train' ? path[1] : undefined;
  const [rest, setRest] = useState('');
  const [error, setError] = useState('');
  const timer = useCountdown(() => setRest('Rest over. Next set.'));
  const lifting = data?.body.split.find((s) => s.id === splitId)?.type === 'lift';

  const start = (seconds: number) => {
    setRest('');
    timer.start(seconds);
  };

  const setLength = async (restSeconds: number) => {
    setError('');
    const result = await dispatch({ type: 'settings.update', patch: { restSeconds } });
    if (!result.ok) setError(result.error.message);
    else if (timer.running) start(restSeconds);
  };

  return (
    <div className="screen" data-area="body">
      <ScreenHeader title="Body" />
      {data && (
        <>
          {/* A logger has the screen to itself, and the 3D figure is its own centrepiece. */}
          {tab === 'train' && !splitId && <TrainHero data={data} today={today} />}
          {tab === 'fuel' && <FuelHero data={data} today={today} />}
          {(lifting || timer.running) && (
            <RestBar
              seconds={data.settings.restSeconds}
              running={timer.running}
              remaining={timer.remaining}
              status={error || rest}
              onStart={() => start(data.settings.restSeconds)}
              onStop={() => timer.stop()}
              onLength={(s) => void setLength(s)}
            />
          )}
          <SegmentedTabs
            label="Body views"
            value={tab}
            onChange={(next) => navigate(next === 'train' ? href('body') : href('body', next), { replace: true })}
            tabs={[
              { value: 'train', label: 'Train', content: <TrainPanel data={data} today={today} splitId={splitId} onSetDone={() => start(data.settings.restSeconds)} /> },
              { value: 'fuel', label: 'Fuel', content: <FuelPanel data={data} today={today} /> },
              { value: '3d', label: '3D Body', content: <ModelPanel data={data} today={today} /> },
            ]}
          />
        </>
      )}
    </div>
  );
}

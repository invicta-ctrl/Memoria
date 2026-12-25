import { useState } from 'react';
import { DayStrip, ScreenHeader, SegmentedControl } from '../../components';
import { useAppData } from '../../core/data-context';
import { isLowSleep, openLoops } from '../../core/rules';
import { href } from '../../core/router';
import type { AppData, DayKey } from '../../core/types';
import { fromDayKey } from '../../core/dates';
import { useToday } from '../../core/use-today';
import { Fuel } from './Fuel';
import { essentialLoops, shortDay, strips } from './logic';
import { Loops } from './Loops';
import { Panel } from './Panel';
import { PriorityPanel } from './PriorityPanel';
import { Rail } from './Rail';
import { SleepPanel } from './SleepPanel';
import './pulse.css';

type View = 'auto' | 'essentials' | 'full';
const VIEWS: { value: View; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'essentials', label: 'Essentials' },
  { value: 'full', label: 'Full' },
];

export default function PulseRegion() {
  const { data } = useAppData();
  // A way to look at either state. It is not saved and logs no sleep.
  const [view, setView] = useState<View>('auto');
  const today = useToday();

  return (
    <div className="screen pulse">
      <ScreenHeader title="Pulse" subtitle={longDate.format(fromDayKey(today))} />
      {data && <Cockpit data={data} today={today} view={view} onView={setView} />}
    </div>
  );
}

const longDate = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
const STRIP_AREAS = ['rhythm', 'pulse', 'body'];

function Cockpit({ data, today, view, onView }: { data: AppData; today: DayKey; view: View; onView: (view: View) => void }) {
  const low = isLowSleep(data, today);
  const narrow = view === 'essentials' || (view === 'auto' && low);
  const slept = data.sleep.find((s) => s.date === today)?.hours;
  const notice = low
    ? `You slept ${slept} h today. ${narrow ? 'Showing essentials only.' : 'Showing everything anyway.'}`
    : view === 'essentials' ? 'Previewing the low-sleep screen. No sleep was logged.' : '';

  const all = openLoops(data, today);
  const loops = narrow ? essentialLoops(data, today) : all;
  const history = narrow ? [] : strips(data, today);

  return (
    <>
      {/* Always present, so a change of text is announced. */}
      <p className="pulse-notice" role="status">{notice}</p>
      <div className="pulse-grid">
        <div className="pulse-column">
          <SleepPanel data={data} today={today}>
            <SegmentedControl label="Screen detail" options={VIEWS} value={view} onChange={onView} />
          </SleepPanel>
          <PriorityPanel data={data} today={today} />
          {!narrow && (
            <Panel header="Last 14 days" className="pulse-trend">
              <div className="card pulse-trend-card">
                {history.map((strip, i) => (
                  <div key={strip.label} data-area={STRIP_AREAS[i]}>
                    <p className="pulse-split pulse-caption">
                      <strong>{strip.label}</strong> <span className="pulse-quiet num">{strip.summary}</span>
                    </p>
                    <DayStrip label={`${strip.label}, last 14 days`} days={strip.days} />
                  </div>
                ))}
                <p className="pulse-split pulse-caption pulse-quiet num" aria-hidden>
                  <span>{shortDay(history[0]!.days[0]!.day)}</span> <span>Today</span>
                </p>
                <a className="pulse-link" href={href('rhythm')}>Open Rhythm</a>
              </div>
            </Panel>
          )}
        </div>
        <div className="pulse-column">
          <Rail data={data} />
          <Fuel data={data} today={today} narrow={narrow} />
        </div>
        <div className="pulse-column">
          <Loops data={data} today={today} loops={loops} open={all.length} narrow={narrow} />
        </div>
      </div>
    </>
  );
}

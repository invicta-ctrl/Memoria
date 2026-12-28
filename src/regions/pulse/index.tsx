import { useState } from 'react';
import { Board, DayStrip, ScreenHeader, SegmentedControl } from '../../components';
import { RepeatIcon } from '../../components/icons';
import { useAppData } from '../../core/data-context';
import { plannedOn } from '../../core/habits';
import { habitsDoneOn, hasTargets, isLowSleep, openLoops } from '../../core/rules';
import { href } from '../../core/router';
import type { AppData, DayKey } from '../../core/types';
import { fromDayKey } from '../../core/dates';
import { useToday } from '../../core/use-today';
import { Fuel } from './Fuel';
import { essentialLoops, shortDay, strips } from './logic';
import { Loops } from './Loops';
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
    <div className="screen pulse" data-area="pulse">
      <ScreenHeader title="Pulse" say={data && sleptWords(data, today)} subtitle={longDate.format(fromDayKey(today))} />
      {data && <Cockpit data={data} today={today} view={view} onView={setView} />}
    </div>
  );
}

const longDate = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
/** The day in a few words, from last night's sleep. */
function sleptWords(data: AppData, today: DayKey): string {
  const hours = data.sleep.find((s) => s.date === today)?.hours;
  return hours === undefined ? 'How did you sleep?' : isLowSleep(data, today) ? `${hours} h slept, go easy` : `${hours} h slept, a full day`;
}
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
  const habitsLeft = plannedOn(data, today).length - habitsDoneOn(data, today);
  // A panel with nothing behind it would be a row of zeros or an empty chart, so it waits for something.
  const hasHistory = data.sleep.length > 0 || data.rhythm.habits.length > 0 || data.body.sessions.length > 0;
  const hasFuel = data.body.meals.length > 0 || hasTargets(data.settings);
  const hasLoops = data.focus.tasks.length > 0 || all.length > 0;
  const bare = !hasHistory && !hasFuel && !hasLoops && !data.notes.length && !data.body.split.length && !data.priority;

  return (
    <>
      {/* Always present, so a change of text is announced. */}
      <p className="pulse-notice" role="status">{notice}</p>
      {bare && <p className="pulse-quiet">Your sleep, your one thing and what is due show here.</p>}
      <div className="pulse-grid">
        <div className="pulse-column">
          <SleepPanel data={data} today={today}>
            {data.sleep.length > 0 && <SegmentedControl label="Screen detail" options={VIEWS} value={view} onChange={onView} />}
          </SleepPanel>
          <PriorityPanel data={data} today={today} />
          {!narrow && hasHistory && (
            <section className="pulse-trend" aria-label="Last 14 days">
              <Board area="rhythm" icon={RepeatIcon} level={2} title="Last 14 days" href={href('rhythm')}
                status={!data.rhythm.habits.length ? undefined : habitsLeft ? `${habitsLeft} ${habitsLeft === 1 ? 'habit' : 'habits'} left today` : 'All habits done today'}>
                <div className="pulse-stack">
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
                </div>
              </Board>
            </section>
          )}
        </div>
        <div className="pulse-column">
          <Rail data={data} />
          {hasFuel && <Fuel data={data} today={today} narrow={narrow} />}
        </div>
        <div className="pulse-column">
          {hasLoops && <Loops data={data} today={today} loops={loops} open={all.length} narrow={narrow} />}
        </div>
      </div>
    </>
  );
}

import { useState } from 'react';
import { DayStrip, GroupedList, GroupedRow, Meter, ScreenHeader, SegmentedControl } from '../../components';
import { useAppData } from '../../core/data-context';
import { fuelTarget, fuelTotals, isLowSleep, openLoops } from '../../core/rules';
import { href } from '../../core/router';
import type { AppData, DayKey } from '../../core/types';
import { useToday } from '../../core/use-today';
import { dueLabel, essentialLoops, shortDay, strips } from './logic';
import { Panel } from './Panel';
import { PriorityPanel } from './PriorityPanel';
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
      <ScreenHeader title="Pulse" subtitle="Executive Cortex" actions={data && <SegmentedControl label="Screen detail" options={VIEWS} value={view} onChange={setView} />} />
      {data && <Cockpit data={data} today={today} view={view} />}
    </div>
  );
}

function Cockpit({ data, today, view }: { data: AppData; today: DayKey; view: View }) {
  const low = isLowSleep(data, today);
  const narrow = view === 'essentials' || (view === 'auto' && low);
  const slept = data.sleep.find((s) => s.date === today)?.hours;
  const notice = low
    ? `You slept ${slept} h today. ${narrow ? 'Showing essentials only.' : 'Showing everything anyway.'}`
    : view === 'essentials' ? 'Previewing the low-sleep screen. No sleep was logged.' : '';

  const all = openLoops(data, today);
  const loops = narrow ? essentialLoops(data, today) : all;
  const hidden = all.length - loops.length;
  const history = narrow ? [] : strips(data, today);
  const totals = fuelTotals(data, today);
  const target = fuelTarget(data, today);

  return (
    <>
      {/* Always present, so a change of text is announced. */}
      <p className="pulse-notice" role="status">{notice}</p>
      <div className={narrow ? 'pulse-grid pulse-narrow' : 'pulse-grid'}>
        <PriorityPanel data={data} today={today} />
        <SleepPanel data={data} today={today} />

        <Panel header="Fuel today">
          <div className="pulse-stack">
            <Meter label="Energy" value={totals.kcal} max={target} unit="kcal" />
            <Meter label="Protein" value={totals.proteinG} max={data.settings.proteinTargetG} unit="g" />
            <a className="pulse-link" href={href('body', 'fuel')}>Log food in Body</a>
          </div>
        </Panel>

        <div className="pulse-loops">
          <GroupedList header="Open loops" footer={hidden > 0 ? <span className="num">{hidden} more on the full screen.</span> : undefined}>
            {loops.map((loop) => {
              const task = data.focus.tasks.find((t) => t.id === loop.id);
              const project = data.focus.projects.find((p) => p.id === task?.projectId)?.name;
              const subtitle = [project, loop.due && dueLabel(loop.due, today)].filter(Boolean).join(' · ');
              // The only loop with no task behind it is the priority, which lives on this screen.
              return task
                ? <GroupedRow key={loop.id} title={loop.title} subtitle={subtitle} href={href('focus')} />
                : <GroupedRow key={loop.id} title={loop.title} subtitle="Today's priority" onClick={() => document.querySelector<HTMLElement>('.pulse-top-priority h2')?.focus()} />;
            })}
            {loops.length === 0 && <GroupedRow title={narrow ? 'Nothing due by tomorrow' : 'No open loops'} />}
          </GroupedList>
        </div>

        {!narrow && (
          <Panel header="Last 14 days">
            <div className="pulse-stack">
              {history.map((strip) => (
                <div key={strip.label}>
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
    </>
  );
}

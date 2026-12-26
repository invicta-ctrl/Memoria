import { CircleIcon, CheckCircleIcon } from '../../components/icons';
import { useState } from 'react';
import { DayStrip, GroupedList, Meter, ScreenHeader } from '../../components';
import { useAppData } from '../../core/data-context';
import { habitsDoneOn, streak } from '../../core/rules';
import { useToday } from '../../core/use-today';
import { bestStreak, strip } from './logic';
import { ResetTimer } from './ResetTimer';
import { SleepGate } from './SleepGate';
import './rhythm.css';

const dayCount = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;

export default function RhythmRegion() {
  const { data, dispatch } = useAppData();
  const today = useToday();
  const [error, setError] = useState('');

  const toggle = async (habitId: string) => {
    setError('');
    const result = await dispatch({ type: 'habit.toggle', habitId, date: today });
    if (!result.ok) setError(result.error.message);
  };

  const habits = data?.rhythm.habits.map((habit) => ({ ...habit, done: habit.history.includes(today), days: streak(habit.history, today) })) ?? [];
  const done = data ? habitsDoneOn(data, today) : 0;
  const left = habits.length - done;
  const best = bestStreak(habits);

  return (
    <div className="screen" data-area="rhythm">
      <ScreenHeader title="Rhythm" />
      {data && (
        <section className="hero rhythm-hero" aria-label="Habits today">
          <Meter ring label="Done today" value={done} max={habits.length} />
          <div className="rhythm-hero-words">
            <p className="hero-title">{left ? `${left} ${left === 1 ? 'habit' : 'habits'} left` : 'All done today'}</p>
            <p className="hero-note">{best ? `Best current streak: ${dayCount(best.days)}, ${best.label}` : 'No streak yet'}</p>
          </div>
        </section>
      )}
      {data && (
        <div className="rhythm-grid">
          <div className="rhythm-column">
            <p className="rhythm-error" role="alert">{error}</p>
            <GroupedList header="Non-negotiables" footer="Some also tick themselves when you log sleep, a workout, a meal, a note, a finished task or a mental reset.">
              {habits.map((habit) => {
                const Icon = habit.done ? CheckCircleIcon : CircleIcon;
                const detailId = `rhythm-${habit.id}-detail`;
                const stateId = `rhythm-${habit.id}-state`;
                return (
                  // Not a GroupedRow: the toggle's ::after covers the row, and its name is the habit alone.
                  <li className="row-item" key={habit.id}>
                    <div className="row rhythm-row" data-done={habit.done ? '' : undefined}>
                      <span className="row-leading"><Icon size={26} /></span>
                      <span className="row-text">
                        <button type="button" className="row-title rhythm-toggle" aria-pressed={habit.done} aria-describedby={`${detailId} ${stateId}`} onClick={() => void toggle(habit.id)}>{habit.label}</button>
                        <span className="row-subtitle" id={detailId}>{habit.detail}</span>
                      </span>
                      <span className="row-trailing rhythm-state" id={stateId}>
                        <span className="rhythm-done">{habit.done ? 'Done' : 'Not done'}</span>
                        <span className="rhythm-streak num">{dayCount(habit.days)}<span className="visually-hidden"> streak</span></span>
                      </span>
                    </div>
                  </li>
                );
              })}
            </GroupedList>
          </div>
          <div className="rhythm-column">
            <SleepGate data={data} today={today} />
            <section aria-labelledby="rhythm-consistency">
              <h2 className="group-header" id="rhythm-consistency">Consistency</h2>
              <div className="rhythm-panel">
                {[7, 14].map((count) => {
                  const { days, percent } = strip(data, today, count);
                  return (
                    <div className="rhythm-strip" key={count}>
                      <p className="rhythm-strip-title">
                        <span>Last {count} days</span>
                        <span className="num">{percent}% done</span>
                      </p>
                      <DayStrip label={`Last ${count} days`} days={days} />
                    </div>
                  );
                })}
              </div>
            </section>
            <ResetTimer resets={data.rhythm.resets} today={today} />
          </div>
        </div>
      )}
    </div>
  );
}

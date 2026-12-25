import { CircleIcon, CheckCircleIcon } from '../../components/icons';
import { useState } from 'react';
import { DayStrip, GroupedList, GroupedRow, Meter, ScreenHeader } from '../../components';
import { useAppData } from '../../core/data-context';
import { habitsDoneOn, streak } from '../../core/rules';
import { useToday } from '../../core/use-today';
import { strip } from './logic';
import { ResetTimer } from './ResetTimer';
import { SleepGate } from './SleepGate';
import './rhythm.css';

export default function RhythmRegion() {
  const { data, dispatch } = useAppData();
  const today = useToday();
  const [error, setError] = useState('');

  const toggle = async (habitId: string) => {
    setError('');
    const result = await dispatch({ type: 'habit.toggle', habitId, date: today });
    if (!result.ok) setError(result.error.message);
  };

  return (
    <div className="screen" data-area="rhythm">
      <ScreenHeader title="Rhythm" />
      {data && (
        <section className="hero" aria-label="Habits today">
          <p className="hero-number" aria-hidden>{habitsDoneOn(data, today)}<small>/{data.rhythm.habits.length}</small></p>
          <Meter label="Done today" value={habitsDoneOn(data, today)} max={data.rhythm.habits.length} />
        </section>
      )}
      {data && (
        <div className="rhythm-grid">
          <div className="rhythm-column">
            <p className="rhythm-error" role="alert">{error}</p>
            <GroupedList header="Non-negotiables" footer="Some also tick themselves when you log sleep, a workout, a meal, a note, a finished task or a mental reset.">
              {data.rhythm.habits.map((habit) => {
                const done = habit.history.includes(today);
                const days = streak(habit.history, today);
                const Icon = done ? CheckCircleIcon : CircleIcon;
                return (
                  <GroupedRow
                    key={habit.id}
                    title={habit.label}
                    subtitle={habit.detail}
                    leading={
                      <button type="button" className="rhythm-toggle" aria-pressed={done} aria-label={habit.label} onClick={() => void toggle(habit.id)}>
                        <Icon size={26} />
                      </button>
                    }
                    trailing={<span className="rhythm-streak num">{days} {days === 1 ? 'day' : 'days'}<span className="visually-hidden"> streak</span></span>}
                  />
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

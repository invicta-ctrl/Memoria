import { useState } from 'react';
import { Button, EmptyState, Sheet } from '../../components';
import { PlusIcon } from '../../components/icons';
import { useAppData } from '../../core/data-context';
import { weekStart } from '../../core/dates';
import type { Command } from '../../core/commands';
import { fullDayStreak, shownOn } from '../../core/habit-stats';
import { habitDay, habitStreak, ticksFrom } from '../../core/habits';
import { href, navigate } from '../../core/router';
import type { AppData, DayKey, Habit } from '../../core/types';
import { EditHabits } from './EditHabits';
import { HabitForm } from './HabitForm';
import { HabitSheet } from './HabitSheet';
import { habitIcon, RepeatIcon, SlidersIcon, StatisticsIcon } from './icons';
import { allDoneText, count, dayShare, daysText, longDay, shortDay, spanText, subtitle, tapStep, weekdayName } from './logic';
import { FillRow, type FillRowProps } from './parts/FillRow';
import { Head } from './parts/Head';
import { ArrowBoldIcon, PlayBoldIcon, PlusBoldIcon } from './parts/icons';
import { Week } from './parts/Week';
import { ResetCard, useReset } from './ResetTimer';
import { HabitGrid, HabitTiles, weekOf } from './stats';

type View = { kind: 'habit'; id: string } | { kind: 'form'; id?: string } | { kind: 'edit' };

export function Today({ data, today }: { data: AppData | null; today: DayKey }) {
  const { dispatch } = useAppData();
  /** A past day picked in the week, or null for today. */
  const [picked, setPicked] = useState<DayKey | null>(null);
  const [view, setView] = useState<View>({ kind: 'edit' });
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const [archived, setArchived] = useState<Habit | null>(null);
  const reset = useReset();

  // A day picked last week is not on screen any more.
  const day = picked && picked < today && picked >= weekStart(today) ? picked : today;
  const show = (next: View) => { setView(next); setOpen(true); };
  const run = async (command: Command) => {
    setError('');
    const result = await dispatch(command);
    if (!result.ok) setError(result.error.message);
  };
  const archive = async (habit: Habit) => {
    setOpen(false);
    await run({ type: 'habit.archive', habitId: habit.id, archived: true });
    setArchived(habit);
  };
  const bringBack = async (habit: Habit) => {
    await run({ type: 'habit.archive', habitId: habit.id, archived: false });
    setArchived(null);
  };

  const summary = data && dayShare(data, day, today);
  const left = summary ? summary.planned - summary.done : 0;
  const allDone = day === today && !!summary?.planned && !left;
  const sub = !summary ? ''
    : day !== today ? (summary.planned ? `${summary.done} of ${count(summary.planned, 'habit')} done` : 'Nothing was planned')
      : !summary.planned ? '' : left ? `${summary.done} of ${count(summary.planned, 'habit')} done`
        : allDoneText(summary.done, fullDayStreak(data!, today));
  const big = !summary ? '' : day !== today ? longDay(day) : !summary.planned ? 'Nothing planned' : left ? `${left} left today` : `for ${weekdayName(today)}`;

  const row = (habit: Habit): FillRowProps & { key: string } => {
    const state = habitDay(data!, habit, day, today);
    const at = { habitId: habit.id, date: day };
    const openHabit = () => show({ kind: 'habit', id: habit.id });
    const amount = state.amount ?? 0;
    const ticks = habit.autoTick.length > 0;
    const go = (to: string) => ({ name: `${habit.label}: ${subtitle(habit, state)}, go there`, mark: <ArrowBoldIcon size={16} />, onPress: () => navigate(to) });
    const action = (): FillRowProps['action'] => {
      if (state.skipped) return { name: `${habit.label}: skipped, open`, onPress: openHabit };
      if (state.done && (ticks || state.target !== undefined)) return { name: `${habit.label}: done, open`, onPress: openHabit };
      // A target lowered later can leave a past day with enough, yet not marked: the tap then marks it.
      if (!ticks && state.target !== undefined && amount < state.target) {
        const step = tapStep(habit.step!, amount, state.target);
        return { name: `Add ${step} ${state.unit} to ${habit.label}`, mark: <PlusBoldIcon size={16} />, onPress: () => void run({ type: 'habit.add', by: step, ...at }) };
      }
      if (!ticks) return { name: `Mark ${habit.label} ${state.done ? 'not done' : 'done'}`, onPress: () => void run({ type: 'habit.toggle', ...at }) };
      if (ticksFrom(habit, 'sleep.logged')) return { name: `Log sleep for ${habit.label}`, mark: <ArrowBoldIcon size={16} />, onPress: openHabit };
      if (ticksFrom(habit, 'workout.completed')) return go(href('body'));
      if (ticksFrom(habit, 'meal.logged')) return go(href('body', 'fuel'));
      if (ticksFrom(habit, 'note.captured')) return go(href('notes'));
      if (ticksFrom(habit, 'task.completed')) return go(href('focus'));
      // A reset happens now, so a past day only opens the habit.
      return { name: `Start a reset for ${habit.label}`, mark: <PlayBoldIcon size={16} />, onPress: day === today ? () => reset.start() : openHabit };
    };
    const streak = habitStreak(data!, habit, today);
    return {
      key: habit.id,
      icon: habitIcon(habit.icon),
      title: habit.label,
      subtitle: subtitle(habit, state),
      side: count(streak, 'day'),
      share: state.share,
      done: state.done,
      skipped: state.skipped,
      state: `${state.done ? 'Done' : state.skipped ? 'Skipped' : 'Not done'}, ${count(streak, 'day')} streak`,
      action: action(),
      onOpen: openHabit,
    };
  };

  const week = data ? weekOf(today).map((d) => {
    const { share, done, planned } = d > today ? { share: null, done: 0, planned: 0 } : dayShare(data, d, today);
    return { day: d, share, name: `${shortDay(d)}, ${d > today ? 'to come' : planned ? `${done} of ${planned} done` : 'nothing planned'}` };
  }) : [];
  const habits = data ? shownOn(data, day, today) : [];
  const habit = view.kind === 'edit' ? undefined : data?.rhythm.habits.find((h) => h.id === view.id);
  const streak = habit && data ? habitStreak(data, habit, today) : 0;
  const sheetTitle = view.kind === 'habit' ? habit?.label ?? '' : view.kind === 'edit' ? 'Edit habits' : view.id ? 'Edit habit' : 'New habit';
  const description = view.kind === 'habit' && habit ? `${day === today ? daysText(habit.days) : longDay(day)}${streak ? `, ${count(streak, 'day')} in a row` : ''}` : undefined;

  const form = view.kind === 'form' && <HabitForm key={view.id ?? 'new'} habit={habit} onSaved={() => setOpen(false)} onArchive={(h) => void archive(h)} />;

  // No habit yet: one line and the way to make one, not a week of empty rings.
  if (data && !data.rhythm.habits.length) {
    return (
      <div className="screen rhythm" data-area="rhythm">
        <h1>Rhythm</h1>
        <EmptyState icon={RepeatIcon} title="The habits you keep show here." action={<Button variant="primary" icon={PlusIcon} onClick={() => show({ kind: 'form' })}>New habit</Button>} />
        <Sheet open={open} onOpenChange={setOpen} title="New habit">{form}</Sheet>
      </div>
    );
  }

  return (
    <div className="screen rhythm" data-area="rhythm">
      <div className="page-bar rhythm-bar">
        <a className="round" href={href('rhythm', 'statistics')} aria-label="Statistics"><StatisticsIcon size={21} /></a>
        <div className="page-bar-end">
          <button type="button" className="round" aria-label="Edit habits" onClick={() => show({ kind: 'edit' })}><SlidersIcon size={21} /></button>
          <button type="button" className="round" aria-label="New habit" onClick={() => show({ kind: 'form' })}><PlusIcon size={21} /></button>
        </div>
      </div>

      <div className="rhythm-main">
        <div className="rhythm-title">
          <h1 className="rhythm-soft">
            <span className={allDone ? 'visually-hidden' : undefined}>Rhythm</span>
            {allDone && <span aria-hidden>All done</span>}
          </h1>
          {big && <p className="rhythm-big">{big}</p>}
          {sub && <p className="rhythm-sub">{sub}</p>}
          <p className="visually-hidden" role="status">{allDone ? `All done ${big}` : ''}</p>
        </div>

        {data && (
          <>
            <Week label="This week" days={week} today={today} selected={day} onSelect={(d) => setPicked(d === today ? null : d)} />
            <p className="rhythm-error" role="alert">{error}</p>
            {archived && (
              <div className="rhythm-archived">
                <p role="status">{archived.label} archived.</p>
                <Button onClick={() => void bringBack(archived)}>Undo</Button>
              </div>
            )}
            {habits.length > 0 ? (
              <ul className="rhythm-rows" aria-label="Habits">
                {habits.map((h) => { const { key, ...props } = row(h); return <FillRow key={key} {...props} />; })}
              </ul>
            ) : (
              <Button block onClick={() => show({ kind: 'form' })}>New habit</Button>
            )}
            {day === today && <ResetCard reset={reset} resets={data.rhythm.resets} today={today} />}
          </>
        )}
      </div>

      {data && (
        <aside className="rhythm-aside" aria-label="This week in numbers">
          <Head title={spanText(weekOf(today)[0]!, weekOf(today)[6]!)} />
          <HabitGrid data={data} today={today} days={weekOf(today)} />
          <Head title="Last 30 days" />
          <HabitTiles data={data} today={today} period={30} />
        </aside>
      )}

      {data && (
        <Sheet open={open} onOpenChange={setOpen} title={sheetTitle} description={description}>
          {view.kind === 'habit' && habit && <HabitSheet key={`${habit.id}:${day}`} data={data} habit={habit} day={day} today={today} onEdit={() => show({ kind: 'form', id: habit.id })} />}
          {form}
          {view.kind === 'edit' && <EditHabits data={data} onEdit={(h) => show({ kind: 'form', id: h.id })} onBack={(h) => void bringBack(h)} />}
        </Sheet>
      )}
    </div>
  );
}

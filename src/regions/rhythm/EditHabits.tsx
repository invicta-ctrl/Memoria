import { Button } from '../../components';
import { CaretRightIcon } from '../../components/icons';
import type { AppData, Habit } from '../../core/types';
import { habitIcon } from './icons';
import { daysText } from './logic';

/** Every habit, with the archived ones to bring back. */
export function EditHabits({ data, onEdit, onBack }: { data: AppData; onEdit: (habit: Habit) => void; onBack: (habit: Habit) => void }) {
  const { habits } = data.rhythm;
  const archived = habits.filter((h) => h.archivedOn);
  return (
    <div className="he">
      <ul aria-label="Habits">
        {habits.filter((h) => !h.archivedOn).map((habit) => {
          const Icon = habitIcon(habit.icon);
          return (
            <li key={habit.id}>
              <button type="button" className="he-row" onClick={() => onEdit(habit)}>
                <Icon size={24} />
                <span><b>{habit.label}</b> <span>{daysText(habit.days)}</span></span>
                <CaretRightIcon size={16} />
              </button>
            </li>
          );
        })}
      </ul>
      {archived.length > 0 && (
        <section aria-labelledby="he-archived">
          <h3 id="he-archived">Archived</h3>
          <ul>
            {archived.map((habit) => {
              const Icon = habitIcon(habit.icon);
              return (
                <li key={habit.id} className="he-row">
                  <Icon size={24} />
                  <span><b>{habit.label}</b></span>
                  <Button aria-label={`Bring back ${habit.label}`} onClick={() => onBack(habit)}>Bring back</Button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

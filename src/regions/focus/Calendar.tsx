// Month grid and day agenda: Focus deadlines, Body workouts and dated notes.
import { CalendarDotIcon, CaretLeftIcon, CaretRightIcon, BarbellIcon, FlagIcon, NotePencilIcon, type IconType } from '../../components/icons';
import { Button, GroupedList, GroupedRow } from '../../components';
import { calendarItems, type CalendarItem } from '../../core/rules';
import { href } from '../../core/router';
import type { AppData, DayKey, Task } from '../../core/types';
import { dayInMonth, itemsByDay, longDay, monthGrid, monthName } from './logic';

type Kind = CalendarItem['kind'];
const KINDS: Record<Kind, { label: string; icon: IconType }> = {
  deadline: { label: 'Deadline', icon: FlagIcon },
  workout: { label: 'Workout', icon: BarbellIcon },
  planned: { label: 'Planned workout', icon: CalendarDotIcon },
  note: { label: 'Note', icon: NotePencilIcon },
};
const ORDER = Object.keys(KINDS) as Kind[];
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function describe(day: DayKey, items: CalendarItem[]): string {
  const parts = ORDER.flatMap((kind) => {
    const n = items.filter((i) => i.kind === kind).length;
    return n ? [`${n} ${KINDS[kind].label.toLowerCase()}${n > 1 ? 's' : ''}`] : [];
  });
  return `${longDay(day)}: ${parts.join(', ') || 'nothing'}`;
}

export function Calendar({ data, today, selected, onSelect, onEdit }: { data: AppData; today: DayKey; selected: DayKey; onSelect: (day: DayKey) => void; onEdit: (task: Task) => void }) {
  const month = selected.slice(0, 7);
  const cells = monthGrid(month);
  const days = cells.filter((d) => d !== null);
  const byDay = itemsByDay(calendarItems(data, days[0] ?? selected, days.at(-1) ?? selected, today));
  const agenda = [...(byDay.get(selected) ?? [])].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));

  return (
    <div className="focus-calendar">
      <section className="focus-column" aria-labelledby="focus-month">
        <div className="focus-heading">
          <h2 id="focus-month" aria-live="polite">{monthName(selected)}</h2>
          <div className="focus-actions">
            <Button aria-label="Previous month" onClick={() => onSelect(dayInMonth(selected, -1, today))}><CaretLeftIcon size={20} /></Button>
            <Button onClick={() => onSelect(today)}>Today</Button>
            <Button aria-label="Next month" onClick={() => onSelect(dayInMonth(selected, 1, today))}><CaretRightIcon size={20} /></Button>
          </div>
        </div>
        <div className="focus-month">
          <div className="focus-week" aria-hidden>{WEEKDAYS.map((d) => <span key={d}>{d}</span>)}</div>
          <ul className="focus-days">
            {cells.map((day, i) => {
              if (!day) return <li key={i} aria-hidden />;
              const items = byDay.get(day) ?? [];
              return (
                <li key={day}>
                  <button type="button" className="focus-day num" data-day={day} aria-pressed={day === selected} aria-current={day === today ? 'date' : undefined} aria-label={describe(day, items)} onClick={() => onSelect(day)}>
                    <span>{Number(day.slice(8))}</span>
                    <span className="focus-marks">
                      {ORDER.filter((kind) => items.some((item) => item.kind === kind)).map((kind) => {
                        const Icon = KINDS[kind].icon;
                        return <Icon key={kind} className={`focus-kind-${kind}`} size={12} />;
                      })}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
        <ul className="focus-legend" aria-label="Key">
          {ORDER.map((kind) => {
            const { label, icon: Icon } = KINDS[kind];
            return <li key={kind}><Icon className={`focus-kind-${kind}`} size={14} />{label}</li>;
          })}
        </ul>
      </section>

      <div className="focus-column">
        <GroupedList header={<span className="num">{longDay(selected)}</span>}>
          {agenda.length ? agenda.map((item) => {
            const { label, icon: Icon } = KINDS[item.kind];
            const task = item.kind === 'deadline' ? data.focus.tasks.find((t) => t.id === item.id) : undefined;
            // Only today's unlogged session opens its logger: the logger saves as today.
            const splitId = data.body.split.find((s) => item.date === today && item.id === `${s.id}:${today}`)?.id;
            const state = task?.status === 'done' ? 'finished' : task && item.date < today ? 'overdue' : '';
            return (
              <GroupedRow
                key={item.id}
                leading={<Icon className={`focus-kind-${item.kind}`} size={20} />}
                title={<span className="focus-clamp">{item.title}</span>}
                subtitle={state ? <span className={state === 'overdue' ? 'focus-overdue' : undefined}>{`${label}, ${state}`}</span> : label}
                {...(task ? { onClick: () => onEdit(task) } : { href: item.kind === 'note' ? href('notes', item.id) : splitId ? href('body', 'train', splitId) : href('body') })}
              />
            );
          }) : <GroupedRow title={<span className="focus-none">Nothing on this day</span>} />}
        </GroupedList>
      </div>
    </div>
  );
}

// Changing one planned session: another day this week, letting it go, or its place in every week.
import { useState } from 'react';
import { Button, SelectField, Sheet, TextField } from '../../components';
import { addDays, weekday, weekStart } from '../../core/dates';
import { splitFor } from '../../core/rules';
import type { AppData, DayKey } from '../../core/types';
import { shortDate } from './logic';
import { changeMark, DAY_NAMES, dayName, type WeekSession } from './plan';
import { Outcome, useSend } from './send';

const ORDER = [1, 2, 3, 4, 5, 6, 0];

export function ChangeSheet({ data, today, session, open, onClose }: { data: AppData; today: DayKey; session: WeekSession; open: boolean; onClose: () => void }) {
  const { send, status, error } = useSend();
  const { split, date, on } = session;
  const [day, setDay] = useState(String(split.weekday));
  const [time, setTime] = useState(split.time);
  const [sure, setSure] = useState(false);
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart(today), i)).filter((d) => d >= today && d !== on);
  const act = async (command: Parameters<typeof send>[0]) => { if (await send(command)) onClose(); };

  return (
    <Sheet open={open} onOpenChange={(next) => { if (!next) onClose(); }} title={split.title} description={on ? `Set for ${dayName(on)}, ${split.time}` : 'Let go this week'}>
      {(on !== date || days.length > 0) && (
        <section className="body-sheet-part" aria-labelledby="body-this-week">
          <h3 id="body-this-week">This week</h3>
          <div className="body-buttons">
            {on !== date && <Button onClick={() => void act({ type: 'plan.unmark', markId: changeMark(session, null).id })}>Back to {dayName(date)}</Button>}
            {days.filter((d) => d !== date).map((d) => {
              const other = splitFor(data, d).filter((s) => s.id !== split.id).length;
              return (
                <Button key={d} onClick={() => void act({ type: 'plan.mark', mark: changeMark(session, d) })}>
                  <span>{d === today ? 'Today' : dayName(d)}<small className="body-sub">{shortDate(d)}{other ? `, ${other} more` : ', free'}</small></span>
                </Button>
              );
            })}
            {on && <Button variant="plain" onClick={() => void act({ type: 'plan.mark', mark: changeMark(session, null) })}>Let it go</Button>}
          </div>
        </section>
      )}
      <form className="body-sheet-part" aria-labelledby="body-every-week" onSubmit={(e) => { e.preventDefault(); void act({ type: 'plan.slot', splitId: split.id, slot: { weekday: Number(day), time } }); }}>
        <h3 id="body-every-week">Every week</h3>
        <div className="body-pair">
          <SelectField label="Day" value={day} onChange={(e) => setDay(e.target.value)}>{ORDER.map((d) => <option key={d} value={d}>{DAY_NAMES[d]}</option>)}</SelectField>
          <TextField label="Time" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        </div>
        <div className="body-buttons">
          <Button type="submit" disabled={Number(day) === split.weekday && time === split.time}>Save for every week</Button>
          {sure
            ? <Button variant="destructive" onClick={() => void act({ type: 'plan.slot', splitId: split.id, slot: null })}>Take it out for good</Button>
            : <Button variant="plain" onClick={() => setSure(true)}>Take it out of the plan</Button>}
        </div>
      </form>
      <Outcome status={status} error={error} />
    </Sheet>
  );
}

/** The planned weekday of a day, for a sheet's key. */
export const slotKey = ({ split, date }: WeekSession) => `${split.id}:${split.weekday}:${split.time}:${weekday(date)}`;

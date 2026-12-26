// One form for a run typed in, and for changing or deleting any workout that is logged.
import { useState, type FormEvent } from 'react';
import { Button, Input, Sheet, TextField } from '../../components';
import { WarningIcon } from '../../components/icons';
import { isDayKey } from '../../core/dates';
import { splitFor } from '../../core/rules';
import type { AppData, DayKey, RunLog, WorkoutSession } from '../../core/types';
import { formatPace, formatTime, parseTime, sameRun, shortDate, typed } from './logic';
import { Effort, Outcome, useSend } from './send';

interface Draft {
  date: string;
  start: string;
  distance: string;
  time: string;
  minutes: string;
  effort?: number;
  note: string;
  sets: { exerciseId: string; reps: string; seconds?: string; loadKg: string; rpe?: number }[];
}

const draftOf = (today: DayKey, s?: WorkoutSession): Draft => ({
  date: s?.date ?? today,
  start: s?.run?.start ?? '',
  distance: s?.run ? String(s.run.distanceKm) : '',
  time: s?.run ? formatTime(s.run.durationSec) : '',
  minutes: s ? String(s.durationMin) : '',
  effort: s?.effort,
  note: s?.note ?? '',
  sets: (s?.sets ?? []).map(({ seconds, ...set }) => ({ ...set, reps: String(set.reps), loadKg: String(set.loadKg), ...(seconds === undefined ? {} : { seconds: String(seconds) }) })),
});

export function SessionSheet({ data, today, session, open, onClose, onSaved }: { data: AppData; today: DayKey; session?: WorkoutSession; open: boolean; onClose: () => void; onSaved: (message: string) => void }) {
  const { send, status, error, setError } = useSend();
  const [draft, setDraft] = useState(() => draftOf(today, session));
  const [twin, setTwin] = useState<WorkoutSession | null>(null);
  const [sure, setSure] = useState(false);
  const [saving, setSaving] = useState(false);
  const isRun = !session || session.type === 'run';
  const edit = (patch: Partial<Draft>) => {
    setDraft({ ...draft, ...patch });
    setTwin(null);
    setError('');
  };
  const seconds = parseTime(draft.time);
  const km = typed(draft.distance);
  const pace = km > 0 && seconds > 0 ? formatPace(seconds / km) : '';

  const save = async (replace?: WorkoutSession, both = false) => {
    if (!isDayKey(draft.date) || draft.date > today) return setError('Pick today or an earlier day.');
    let run: RunLog | undefined;
    if (isRun) {
      if (!(km > 0 && seconds > 0)) return setError('A run needs a distance and a time, such as 5 and 31:40.');
      run = { distanceKm: km, durationSec: seconds, heatAdjusted: session?.run?.heatAdjusted ?? false, ...(draft.start ? { start: draft.start } : {}) };
      const same = both || replace ? undefined : sameRun(data, run, draft.date, session?.id);
      if (same) return setTwin(same);
    }
    const sets = draft.sets.map(({ seconds, ...s }) => ({ ...s, reps: typed(s.reps), loadKg: typed(s.loadKg), ...(seconds === undefined ? {} : { seconds: typed(seconds) }) }));
    if (sets.some((s) => !(Number.isInteger(s.reps) && s.reps >= 1 && s.loadKg >= 0))) return setError('Each set needs reps of 1 or more and a load of 0 kg or more.');
    const durationMin = isRun ? Math.round(seconds / 60) : typed(draft.minutes);
    if (!(durationMin >= 0 && durationMin <= 1440)) return setError('Enter the minutes, from 0 to 1440.');
    const more = { sets, durationMin, date: draft.date, ...(run ? { run } : {}), ...(draft.effort ? { effort: draft.effort } : {}), ...(draft.note.trim() ? { note: draft.note } : {}) };
    const target = session ?? replace;
    // A typed run on a day that has one planned is that one.
    const planned = target ? undefined : splitFor(data, draft.date).find((s) => s.type === 'run' && !data.body.sessions.some((done) => done.date === draft.date && done.splitId === s.id));
    setSaving(true);
    const ok = await send(target ? { type: 'workout.edit', sessionId: target.id, title: target.title, ...more } : { type: 'workout.complete', sessionType: 'run', title: planned?.title ?? 'Run', ...(planned ? { splitId: planned.id } : {}), ...more });
    setSaving(false);
    if (ok) onSaved(target ? `${target.title} updated.` : `${planned?.title ?? 'Run'} saved.`);
  };

  const names = new Map(data.body.exercises.map((e) => [e.id, e.name]));
  return (
    <Sheet open={open} onOpenChange={(next) => { if (!next) onClose(); }} title={session?.title ?? 'Add a run'} description={session ? `Logged for ${shortDate(session.date)}` : 'Type it in. This works offline.'}>
      <form className="body-column" noValidate onSubmit={(e: FormEvent) => { e.preventDefault(); void save(); }}>
        <div className="body-pair">
          <TextField label="Date" type="date" max={today} value={draft.date} onChange={(e) => edit({ date: e.target.value })} />
          {isRun
            ? <TextField label="Start" type="time" value={draft.start} onChange={(e) => edit({ start: e.target.value })} />
            : <TextField label="Minutes" inputMode="numeric" value={draft.minutes} onChange={(e) => edit({ minutes: e.target.value })} />}
        </div>
        {isRun && (
          <>
            <div className="body-pair">
              <TextField label="Distance (km)" inputMode="decimal" value={draft.distance} onChange={(e) => edit({ distance: e.target.value })} />
              <TextField label="Time (min:sec)" placeholder="31:40" value={draft.time} onChange={(e) => edit({ time: e.target.value })} />
            </div>
            <p className="body-note num">{pace && `Pace ${pace}`}</p>
          </>
        )}
        {draft.sets.length > 0 && (
          <div className="body-sheet-part">
            <h3>Sets</h3>
            {draft.sets.map((set, i) => {
              const name = names.get(set.exerciseId) ?? set.exerciseId;
              const number = draft.sets.slice(0, i + 1).filter((s) => s.exerciseId === set.exerciseId).length;
              const timed = set.seconds !== undefined;
              const change = (patch: { reps?: string; seconds?: string; loadKg?: string }) => edit({ sets: draft.sets.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
              return (
                <div key={i}>
                  {number === 1 && <p className="body-set-name">{name}</p>}
                  <div className="body-set">
                    <span className="num">{number}</span>
                    <Input className="num" inputMode="numeric" aria-label={`${name} set ${number} ${timed ? 'seconds' : 'reps'}`} value={timed ? set.seconds : set.reps} onChange={(e) => change(timed ? { seconds: e.target.value } : { reps: e.target.value })} />
                    <Input className="num" inputMode="decimal" aria-label={`${name} set ${number} load in kg`} value={set.loadKg} onChange={(e) => change({ loadKg: e.target.value })} />
                    <span className="body-note">{timed ? 's, kg' : 'kg'}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <Effort value={draft.effort} onChange={(effort) => edit({ effort })} />
        <TextField label="Note" placeholder="Optional" value={draft.note} onChange={(e) => edit({ note: e.target.value })} />
        {twin ? (
          <div className="body-panel" role="alert">
            <p className="body-heading"><WarningIcon size={20} /> You may have this one already</p>
            <p className="body-note num">{twin.run?.distanceKm} km on {shortDate(twin.date)}{twin.run?.start ? ` at ${twin.run.start}` : ''}. Replace it, or keep both.</p>
            <div className="body-buttons">
              <Button disabled={saving} onClick={() => void save(twin)}>Replace</Button>
              <Button disabled={saving} onClick={() => void save(undefined, true)}>Keep both</Button>
            </div>
          </div>
        ) : <Button type="submit" variant="primary" block disabled={saving}>{session ? 'Save changes' : 'Save run'}</Button>}
        {session && (sure
          ? <Button variant="destructive" block onClick={() => void send({ type: 'workout.remove', sessionId: session.id }).then((ok) => { if (ok) onSaved(`${session.title} deleted.`); })}>Delete for good</Button>
          : <Button variant="plain" block onClick={() => setSure(true)}>Delete this workout</Button>)}
        <Outcome status={status} error={error} />
      </form>
    </Sheet>
  );
}

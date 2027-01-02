// Every exercise there is, to pick from or to read about: a search, two filters, what was done lately, then the rest.
import { useDeferredValue, useState, type ReactNode } from 'react';
import { Button, GroupedList, GroupedRow, SelectField, TextField } from '../../components';
import { MUSCLE_GROUPS, type AppData } from '../../core/types';
import { find } from './find';
import { choices, useLibrary, type LibraryExercise } from './library';
import { MUSCLE_LABELS } from './logic';
import { ExercisePicture } from './Picture';

const PAGE = 24;
const RECENT = 6;
const big = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** The exercises done last, the newest first. */
export function recentIds(data: AppData, count = RECENT): string[] {
  const ids = new Set<string>();
  for (const s of [...data.body.sessions].sort((a, b) => b.date.localeCompare(a.date) || b.completedAt.localeCompare(a.completedAt))) {
    for (const set of s.sets) if (ids.size < count) ids.add(set.exerciseId);
    if (ids.size >= count) break;
  }
  return [...ids];
}

/** "Chest, barbell" */
export const about = (e: LibraryExercise): string => [e.primary.map((m) => MUSCLE_LABELS[m]).join(' and '), e.on && e.on !== 'other' ? e.on : ''].filter(Boolean).join(', ');

export function ExerciseList({ data, query, onQuery, row, extra }: {
  data: AppData;
  query: string;
  onQuery: (query: string) => void;
  /** What a row does: a link, or a press. */
  row: (exercise: LibraryExercise) => { href?: string; onClick?: () => void; action?: ReactNode };
  /** A last row, for what the list does not have. */
  extra?: ReactNode;
}) {
  const library = useLibrary();
  const [muscle, setMuscle] = useState('');
  const [on, setOn] = useState('');
  const [shown, setShown] = useState(PAGE);
  const late = useDeferredValue(query);
  const all = choices(data.body.exercises, library);
  const recent = recentIds(data);
  const kinds = [...new Set(all.map((e) => e.on).filter((kind) => kind && kind !== 'other'))].sort();
  const some = all.filter((e) => (!muscle || (e.primary as string[]).includes(muscle)) && (!on || e.on === on));
  const searching = Boolean(late.trim());
  const found = searching ? find(late, some, new Set(recent)) : [...some].sort((a, b) => a.name.localeCompare(b.name));
  const plain = !searching && !muscle && !on;
  const lately = plain ? recent.flatMap((id) => all.find((e) => e.id === id) ?? []) : [];
  const list = (items: LibraryExercise[]) => items.map((e) => <GroupedRow key={e.id} leading={<ExercisePicture exercise={e} />} title={e.name} subtitle={about(e)} {...row(e)} />);

  return (
    <div className="body-column body-tight ex-list">
      <TextField label="Search or new name" type="search" autoComplete="off" autoCapitalize="off" spellCheck={false} enterKeyHint="search" value={query} onChange={(e) => { onQuery(e.target.value); setShown(PAGE); }} />
      <div className="body-pair">
        <SelectField label="Muscle" value={muscle} onChange={(e) => { setMuscle(e.target.value); setShown(PAGE); }}>
          <option value="">Any muscle</option>
          {MUSCLE_GROUPS.map((m) => <option key={m} value={m}>{MUSCLE_LABELS[m]}</option>)}
        </SelectField>
        <SelectField label="Equipment" value={on} onChange={(e) => { setOn(e.target.value); setShown(PAGE); }}>
          <option value="">Anything</option>
          {kinds.map((kind) => <option key={kind} value={kind}>{big(kind)}</option>)}
        </SelectField>
      </div>
      {lately.length > 0 && <GroupedList header="Done lately">{list(lately)}</GroupedList>}
      <GroupedList header={searching || muscle || on ? `${found.length} found` : `All ${all.length} exercises`}>
        {list(found.slice(0, shown))}
        {extra}
      </GroupedList>
      {found.length > shown && <Button block onClick={() => setShown(shown + PAGE * 2)}>Show more</Button>}
    </div>
  );
}

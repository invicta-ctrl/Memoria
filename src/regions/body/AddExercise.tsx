// The sheet that adds an exercise: search the list, or name a new one and say what it works.
import { useState, type FormEvent } from 'react';
import { Button, GroupedList, GroupedRow, Sheet, TextField } from '../../components';
import { PlusIcon } from '../../components/icons';
import { useAppData } from '../../core/data-context';
import { MUSCLE_GROUPS, type Exercise, type MuscleGroup } from '../../core/types';
import { MUSCLE_LABELS } from './logic';
import { Choices } from './send';

const MUSCLES = MUSCLE_GROUPS.map((value) => ({ value, label: MUSCLE_LABELS[value] }));

export function AddExercise({ exercises, open, onClose, onPick, returnTo }: { exercises: Exercise[]; open: boolean; onClose: () => void; onPick: (exerciseId: string) => void; returnTo: () => HTMLElement | null }) {
  const { dispatch } = useAppData();
  const [query, setQuery] = useState('');
  const [naming, setNaming] = useState(false);
  const [muscles, setMuscles] = useState<MuscleGroup[]>([]);
  const [error, setError] = useState('');
  const name = query.trim();
  const found = exercises.filter((e) => e.name.toLowerCase().includes(name.toLowerCase())).sort((a, b) => a.name.localeCompare(b.name));
  const taken = exercises.some((e) => e.name.toLowerCase() === name.toLowerCase());

  const create = async (event: FormEvent) => {
    event.preventDefault();
    const result = await dispatch({ type: 'exercise.save', exercise: { name, primary: muscles, secondary: [] } });
    if (result.ok) onPick(result.id!);
    else setError(result.error.message);
  };

  return (
    <Sheet open={open} onOpenChange={(next) => { if (!next) onClose(); }} title="Add exercise" returnTo={returnTo}>
      <TextField label="Search or new name" autoComplete="off" enterKeyHint="search" value={query} onChange={(e) => { setQuery(e.target.value); setNaming(false); setError(''); }} />
      {naming ? (
        <form className="body-sheet-part" onSubmit={(e) => void create(e)}>
          <Choices label={`What does ${name} work?`} options={MUSCLES} picked={muscles} onPick={(next) => { setMuscles(next); setError(''); }} many />
          <p className="body-error" role="alert">{error}</p>
          <Button type="submit" variant="primary" block>{`Add ${name}`}</Button>
        </form>
      ) : (
        <GroupedList>
          {name && !taken && <GroupedRow leading={<PlusIcon size={20} />} title={`Add ${name}`} onClick={() => setNaming(true)} />}
          {found.map((e) => <GroupedRow key={e.id} title={e.name} onClick={() => onPick(e.id)} />)}
        </GroupedList>
      )}
    </Sheet>
  );
}

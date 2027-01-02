// The sheet that adds an exercise: find it among them all, or name a new one and say what it works.
import { useState, type FormEvent } from 'react';
import { Button, GroupedRow, Sheet } from '../../components';
import { PlusIcon } from '../../components/icons';
import { useAppData } from '../../core/data-context';
import { MUSCLE_GROUPS, type AppData, type MuscleGroup } from '../../core/types';
import { ExerciseList } from './ExerciseList';
import type { LibraryExercise } from './library';
import { MUSCLE_LABELS } from './logic';
import { Choices } from './send';

const MUSCLES = MUSCLE_GROUPS.map((value) => ({ value, label: MUSCLE_LABELS[value] }));

/** Puts an exercise of the library on the person's own list, where a workout can name it. Returns what went wrong, or ''. */
export function useTakeOver(data: AppData): (e: LibraryExercise) => Promise<string> {
  const { dispatch } = useAppData();
  return async ({ id, name, primary, secondary }) => {
    if (data.body.exercises.some((own) => own.id === id)) return '';
    const result = await dispatch({ type: 'exercise.save', exercise: { id, name, primary, secondary }, add: true });
    return result.ok ? '' : result.error.message;
  };
}

export function AddExercise({ data, open, onClose, onPick, returnTo }: { data: AppData; open: boolean; onClose: () => void; onPick: (exerciseId: string, hold: boolean) => void; returnTo: () => HTMLElement | null }) {
  const { dispatch } = useAppData();
  const takeOver = useTakeOver(data);
  const [query, setQuery] = useState('');
  const [naming, setNaming] = useState(false);
  const [muscles, setMuscles] = useState<MuscleGroup[]>([]);
  const [error, setError] = useState('');
  const name = query.trim();
  const taken = data.body.exercises.some((e) => e.name.toLowerCase() === name.toLowerCase());

  const pick = async (e: LibraryExercise) => {
    const problem = await takeOver(e);
    if (problem) return setError(problem);
    setQuery('');
    onPick(e.id, e.hold === true);
  };
  const create = async (event: FormEvent) => {
    event.preventDefault();
    const result = await dispatch({ type: 'exercise.save', exercise: { name, primary: muscles, secondary: [] } });
    if (!result.ok) return setError(result.error.message);
    setQuery('');
    setNaming(false);
    setMuscles([]);
    onPick(result.id!, false);
  };

  return (
    <Sheet open={open} onOpenChange={(next) => { if (!next) onClose(); }} title="Add exercise" returnTo={returnTo}>
      {naming ? (
        <form className="body-sheet-part" onSubmit={(e) => void create(e)}>
          <Choices label={`What does ${name} work?`} options={MUSCLES} picked={muscles} onPick={(next) => { setMuscles(next); setError(''); }} many />
          <p className="body-error" role="alert">{error}</p>
          <Button type="submit" variant="primary" block>{`Add ${name}`}</Button>
          <Button variant="plain" block onClick={() => setNaming(false)}>Back to the list</Button>
        </form>
      ) : (
        <>
          <p className="body-error" role="alert">{error}</p>
          <ExerciseList data={data} query={query} onQuery={(next) => { setQuery(next); setError(''); }} row={(e) => ({ onClick: () => void pick(e) })}
            extra={name && !taken && <GroupedRow leading={<PlusIcon size={20} />} title={`Add ${name}`} subtitle="As one of your own" onClick={() => setNaming(true)} />} />
        </>
      )}
    </Sheet>
  );
}

// What an exercise looks like: Everkinetic's drawing of it, or the figure cut to the muscle it works.
import type { Exercise } from '../../core/types';
import { MuscleThumb } from './Card';
import { useLibrary } from './library';

/** A small square, drawn at its start. What is around it says which exercise it is. */
export function ExercisePicture({ exercise }: { exercise?: Exercise }) {
  const library = useLibrary();
  const pic = exercise && library?.byId.get(exercise.id)?.pic;
  return (
    <span className="ex-pic" data-drawn={pic ? '' : undefined} aria-hidden>
      {pic ? <img src={library!.pictures[pic]} alt="" width={520} height={260} loading="lazy" decoding="async" /> : <MuscleThumb exercise={exercise} />}
    </span>
  );
}

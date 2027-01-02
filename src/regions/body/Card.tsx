// The next session as a large card for Today, and the small picture of what one exercise works.
import type { CSSProperties, ReactNode } from 'react';
import { PlayIcon, TimerIcon } from '../../components/icons';
import type { AppData, Exercise, MuscleGroup, SplitSession, Workout } from '../../core/types';
import { Figure, Posed } from '../../figure/Figure';
import { bestView, type Lit } from '../../figure/layers';
import { poseWords, type PoseId } from '../../figure/poses';
import { groupOf, minutesLabel, SPOT, worked } from './logic';

/** What a card shows of the thing it stands for. */
export interface CardFace {
  lit: Lit;
  view: 'front' | 'back';
  /** The picture of its kind of session, for a run or a class. */
  pose: PoseId | null;
  /** It works the legs, so they are what the picture shows. */
  legs?: boolean;
  /** What the picture shows, for a screen reader. */
  alt: string;
  time?: string;
  note?: string;
}

export function workoutFace(data: AppData, workout: Workout): CardFace {
  const { sets, muscles, primary, lit } = worked(data, workout.items);
  return { lit, view: bestView(primary), pose: null, legs: groupOf(sets) === 'Lower body', alt: poseWords(null, muscles), time: minutesLabel(workout) };
}

/** A run or a class of the weekly plan: neither names a muscle of its own, so no figure of theirs is lit. */
export const planFace = (split: SplitSession): CardFace => {
  const pose = split.type === 'lift' ? null : split.type;
  return { lit: {}, view: 'front', pose, alt: poseWords(pose, []), note: split.run && `${split.run.distanceKm} km` };
};

/**
 * The next session as one large picture: the body it works, from the waist up, its name over it and a round Start. The
 * card itself opens href, and Start stands beside that link, never inside it. `quiet` while a session is open.
 */
export function WorkoutCard({ face, title, href, start, quiet, children }: { face: CardFace; title: string; href: string; start: string; quiet?: boolean; children?: ReactNode }) {
  return (
    <article className="wcard" data-legs={face.legs || undefined}>
      <div className={face.pose ? 'wcard-art posed-place' : 'wcard-art'}>
        {face.pose ? <Posed pose={face.pose} alt={face.alt} /> : <Figure view={face.view} lit={face.lit} alt={face.alt} />}
      </div>
      <div className="wcard-text">
        <h3><a className="wcard-link" href={href}><span>{title}</span></a></h3>
        {face.note && <p className="wcard-facts num">{face.note}</p>}
        {face.time && <p className="wcard-facts num"><TimerIcon size={16} />{face.time}</p>}
      </div>
      {children}
      <a className="wcard-start" data-quiet={quiet || undefined} href={start} aria-label={`Start ${title}`}><PlayIcon size={24} filled /></a>
    </article>
  );
}

/** Where to crop the figure: the height of the first muscle named, or the chest. */
export const spotOf = (muscles: readonly MuscleGroup[]) => ({ '--spot': SPOT[muscles[0] ?? 'chest'] }) as CSSProperties;

/** A figure cut close to what one exercise works. The button around it says which exercise. */
export function MuscleThumb({ exercise }: { exercise?: Exercise }) {
  const primary = exercise?.primary ?? [];
  const lit: Lit = Object.fromEntries([...(exercise?.secondary ?? []).map((m) => [m, 0.4]), ...primary.map((m) => [m, 1])]);
  return (
    <span className="thumb" style={spotOf(primary)} aria-hidden>
      <Figure view={bestView(primary)} lit={lit} alt="Body figure." />
    </span>
  );
}

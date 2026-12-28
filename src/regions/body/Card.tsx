// A workout or a run as a tall card, for Train and Today, and the small picture of what one exercise works.
import type { CSSProperties, ReactNode } from 'react';
import { buttonVariants } from '../../components';
import { PlayIcon, TimerIcon } from '../../components/icons';
import { useThemeName } from '../../core/theme';
import type { AppData, Exercise, MuscleGroup, SplitSession, Workout } from '../../core/types';
import { Figure } from '../../figure/Figure';
import { bestView, type Lit } from '../../figure/layers';
import runDark from '../../figure/still/run-dark.webp?no-inline';
import runLight from '../../figure/still/run-light.webp?no-inline';
import { groupOf, minutesLabel, MUSCLE_LABELS, SPOT, worked } from './logic';

/** What a card shows of the thing it stands for. */
export interface CardFace {
  tag?: string;
  lit: Lit;
  view: 'front' | 'back';
  /** Only the lower body works, so the figure is shown from head to shins rather than to the waist. */
  legs?: boolean;
  run?: boolean;
  time?: string;
  note?: string;
}

export function workoutFace(data: AppData, workout: Workout): CardFace {
  const { sets, muscles, primary, lit } = worked(data, workout.items);
  return { tag: muscles[0] && MUSCLE_LABELS[muscles[0]], lit, view: bestView(primary), legs: groupOf(sets) === 'Lower body', time: minutesLabel(workout) };
}

/** A run or a class of the weekly plan: neither names a muscle of its own, so no figure of theirs is lit. */
export const planFace = (split: SplitSession): CardFace =>
  split.run ? { tag: 'Run', lit: {}, view: 'front', run: true, note: `${split.run.distanceKm} km` } : { tag: split.type === 'bjj' ? 'BJJ' : undefined, lit: {}, view: 'front' };

/**
 * The card itself opens href, and Start stands beside that link, never inside it. `main` is the screen's one next
 * session, whose Start is spelled out in both themes. `quiet` while a session is open, when Continue is the main action.
 */
export function WorkoutCard({ face, title, href, start, main, quiet, mark, lifts = [], children }: {
  face: CardFace;
  title: string;
  href: string;
  start: string;
  main?: boolean;
  quiet?: boolean;
  mark?: ReactNode;
  /** What it is made of, in order, where there is room to say it. */
  lifts?: string[];
  children?: ReactNode;
}) {
  const theme = useThemeName();
  return (
    <article className="wcard" data-main={main || undefined}>
      <div className="wcard-art" data-legs={face.legs || undefined} aria-hidden>
        {face.run
          ? <img src={theme === 'light' ? runLight : runDark} alt="" width={760} height={980} loading="lazy" decoding="async" />
          : <Figure view={face.view} lit={face.lit} alt="Body figure." />}
      </div>
      <div className="wcard-text">
        <div className="wcard-words">
          {(face.tag || mark) && <p className="wcard-tags">{face.tag && <span className="wcard-tag">{face.tag}</span>}{mark}</p>}
          <h3><a className="wcard-link" href={href}><span>{title}</span></a></h3>
          {(face.time || face.note) && (
            <p className="wcard-facts num">
              {face.time && <span><TimerIcon size={16} />{face.time}</span>}
              {face.note && <span>{face.note}</span>}
            </p>
          )}
          {lifts.length > 0 && <ul className="wcard-lifts" aria-label="Exercises">{lifts.map((name, i) => <li key={i}>{name}</li>)}</ul>}
        </div>
        <div className="wcard-actions">
          <a className={buttonVariants({ variant: quiet ? 'secondary' : 'primary', className: 'wcard-start' })} href={start} aria-label={`Start ${title}`}>
            <PlayIcon size={18} filled /><span>Start</span>
          </a>
          {children}
        </div>
      </div>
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

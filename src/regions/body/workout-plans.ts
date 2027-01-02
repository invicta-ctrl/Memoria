// Workouts written by others, as their own pages give them (read 2027-01-02). Only the facts are here: exercises, sets,
// reps, minutes and rests. No weights: those are the person's to pick.
import type { Workout } from '../../core/types';

interface Source {
  name: string;
  url: string;
}

interface PlanItem {
  /** An id of the library. */
  exerciseId: string;
  sets: number;
  reps: number;
  restSec?: number;
}

export interface LiftPlan {
  id: string;
  name: string;
  /** When to do it, and how its weights go up. */
  how: string;
  source: Source;
  days: { name: string; restSec: number; items: PlanItem[] }[];
}

const item = (exerciseId: string, sets: number, reps: number, restSec?: number): PlanItem => ({ exerciseId, sets, reps, ...(restSec === undefined ? {} : { restSec }) });

const PPL: Source = { name: 'Metallicadpa’s PPL, on Liftosaur', url: 'https://www.liftosaur.com/programs/metallicadpappl' };
const pull = (first: PlanItem) => [first, item('lib-wide-grip-lat-pulldown', 3, 8), item('lib-seated-cable-rows', 3, 8), item('lib-face-pull', 5, 15, 60), item('lib-hammer-curls', 4, 8), item('curl', 4, 8)];
const push = (...first: PlanItem[]) => [...first, item('incline', 3, 8), item('pushdown', 3, 8), item('lib-standing-dumbbell-triceps-extension', 3, 8), item('lateral', 6, 15, 60)];

export const LIFT_PLANS: LiftPlan[] = [
  {
    id: 'basic-beginner',
    name: 'Basic beginner routine',
    how: 'Three days a week with a rest day between, A and B in turn. On the last set of each, do as many as you can and stop one or two short of failing. Each time, add about 1 kg (2.5 lb) to upper body lifts and about 2.5 kg (5 lb) to squats and deadlifts.',
    source: { name: 'The Fitness Wiki (r/Fitness)', url: 'https://thefitness.wiki/routines/r-fitness-basic-beginner-routine/' },
    days: [
      { name: 'Beginner A', restSec: 150, items: [item('row', 3, 5), item('bench', 3, 5), item('squat', 3, 5)] },
      { name: 'Beginner B', restSec: 150, items: [item('lib-chin-up', 3, 5), item('press', 3, 5), item('deadlift', 3, 5)] },
    ],
  },
  {
    id: 'stronglifts',
    name: 'StrongLifts 5×5',
    how: 'Three days a week with a rest day between, A and B in turn. Every set done: add weight next time. Not every set: the same weight again.',
    source: { name: 'StrongLifts', url: 'https://stronglifts.com/stronglifts-5x5/workout-program/' },
    days: [
      { name: '5×5 A', restSec: 180, items: [item('squat', 5, 5), item('bench', 5, 5), item('row', 5, 5)] },
      { name: '5×5 B', restSec: 180, items: [item('squat', 5, 5), item('press', 5, 5), item('deadlift', 1, 5)] },
    ],
  },
  {
    id: 'ppl',
    name: 'Push, pull, legs',
    how: 'Six days a week: pull, push, legs, then the same again with the other first lift. On the last set of that first lift, do as many as you can.',
    source: PPL,
    days: [
      { name: 'Pull, deadlift first', restSec: 120, items: pull(item('deadlift', 1, 5, 180)) },
      { name: 'Push, bench first', restSec: 120, items: push(item('bench', 5, 5, 180), item('press', 3, 8)) },
      { name: 'Legs', restSec: 120, items: [item('squat', 3, 5, 180), item('rdl', 3, 8), item('lib-leg-press', 3, 8), item('lib-seated-leg-curl', 3, 8), item('lib-standing-dumbbell-calf-raise', 5, 8)] },
      { name: 'Pull, row first', restSec: 120, items: pull(item('row', 5, 5, 180)) },
      { name: 'Push, press first', restSec: 120, items: push(item('press', 5, 5, 180), item('bench', 3, 8)) },
    ],
  },
];

/** A day of a plan as the builder saves it. */
export const asWorkout = (day: LiftPlan['days'][number]): Omit<Workout, 'id'> => ({ name: day.name, restSec: day.restSec, items: day.items.map((own, i) => ({ id: `plan-${i + 1}`, ...own })) });

export type Move = 'Walk' | 'Run' | 'Jog' | 'Fast' | 'Steady';
export interface Step {
  move: Move;
  seconds: number;
}

export interface RunPlan {
  id: string;
  name: string;
  /** The title a run by it is saved with. */
  title: string;
  how: string;
  source: Source;
  steps: Step[];
}

const min = (move: Move, minutes: number): Step => ({ move, seconds: minutes * 60 });
const times = (n: number, ...steps: Step[]): Step[] => Array.from({ length: n }, () => steps).flat();
const NHS: Source = { name: 'NHS Couch to 5K', url: 'https://www.nhs.uk/better-health/get-active/get-running-with-couch-to-5k/couch-to-5k-running-plan' };
const around = (...steps: Step[]) => [min('Walk', 5), ...steps, min('Walk', 5)];

/** The nine weeks. A week whose three runs differ has one entry for each. */
const COUCH: [string, Step[]][] = [
  ['Week 1', around(...times(7, min('Run', 1), min('Walk', 1.5)), min('Run', 1))],
  ['Week 2', around(...times(5, min('Run', 1.5), min('Walk', 2)), min('Run', 1.5))],
  ['Week 3', around(min('Run', 1.5), min('Walk', 1.5), min('Run', 3), min('Walk', 3), min('Run', 1.5), min('Walk', 1.5), min('Run', 3))],
  ['Week 4', around(min('Run', 3), min('Walk', 1.5), min('Run', 5), min('Walk', 2.5), min('Run', 3), min('Walk', 1.5), min('Run', 5))],
  ['Week 5, run 1', around(min('Run', 5), min('Walk', 3), min('Run', 5), min('Walk', 3), min('Run', 5))],
  ['Week 5, run 2', around(min('Run', 8), min('Walk', 5), min('Run', 8))],
  ['Week 5, run 3', around(min('Run', 20))],
  ['Week 6, run 1', around(min('Run', 5), min('Walk', 3), min('Run', 8), min('Walk', 3), min('Run', 5))],
  ['Week 6, run 2', around(min('Run', 10), min('Walk', 3), min('Run', 10))],
  ['Week 6, run 3', around(min('Run', 25))],
  ['Week 7', around(min('Run', 25))],
  ['Week 8', around(min('Run', 28))],
  ['Week 9', around(min('Run', 30))],
];

const TRIAL: Source = { name: 'Helgerud and others, 2007', url: 'https://coachsci.sdsu.edu/csa/vol131/helgerud.htm' };

export const RUN_PLANS: RunPlan[] = [
  ...COUCH.map(([name, steps]): RunPlan => ({ id: `c25k-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, name: `Couch to 5K, ${name.toLowerCase()}`, title: 'Run and walk', how: 'Three runs a week with a rest day between.', source: NHS, steps })),
  {
    id: 'tempo-first',
    name: 'First tempo run',
    title: 'Tempo run',
    how: 'Steady is comfortably hard, about 7 out of 10. Once a week at most. Add a round when it gets comfortable.',
    source: { name: 'Nike', url: 'https://www.nike.com/a/tempo-running-workout-benefits' },
    steps: times(2, min('Jog', 5), min('Steady', 3)),
  },
  {
    id: 'four-by-four',
    name: '4 × 4 minutes',
    title: 'Intervals',
    how: 'Fast is 90 to 95% of your highest heart rate, jog is about 70%. In the study, three times a week for eight weeks raised fitness more than easy running did. Warm up first.',
    source: TRIAL,
    steps: times(4, min('Fast', 4), min('Jog', 3)),
  },
];

/** "36 min" */
export const planMinutes = ({ steps }: Pick<RunPlan, 'steps'>): number => Math.round(steps.reduce((sum, s) => sum + s.seconds, 0) / 60);

/** Where a run stands in its plan after so many seconds. undefined when the plan is over. */
export function stepAt(steps: readonly Step[], seconds: number): { index: number; step: Step; left: number } | undefined {
  let end = 0;
  for (const [index, step] of steps.entries()) {
    end += step.seconds;
    if (seconds < end) return { index, step, left: Math.ceil(end - seconds) };
  }
  return undefined;
}

/** The names a run can be given. */
export const RUN_KINDS = ['Easy run', 'Long run', 'Tempo run', 'Intervals', 'Run and walk', 'Race'] as const;

// First use: three answers become a first plan. The weights are the person's to pick, so none are set here.
import type { Equipment, Exercise, LastTrained, MuscleGroup, PlannedExercise, SplitSession } from '../../core/types';

type Move = 'squat' | 'push' | 'pull' | 'hinge' | 'core';
interface Option extends Exercise {
  move: Move;
  needs: Equipment;
}

const option = (move: Move, needs: Equipment, id: string, name: string, primary: MuscleGroup[], secondary: MuscleGroup[] = []): Option => ({ move, needs, id, name, primary, secondary });

/** For each move, the best choice first. */
const OPTIONS: Option[] = [
  option('squat', 'gym', 'squat', 'Back squat', ['quads', 'glutes'], ['core', 'hamstrings']),
  option('squat', 'dumbbells', 'goblet-squat', 'Goblet squat', ['quads', 'glutes'], ['core']),
  option('squat', 'none', 'split-squat', 'Split squat', ['quads', 'glutes'], ['hamstrings']),
  option('push', 'gym', 'bench', 'Bench press', ['chest'], ['triceps', 'shoulders']),
  option('push', 'dumbbells', 'dumbbell-press', 'Dumbbell floor press', ['chest'], ['triceps', 'shoulders']),
  option('push', 'none', 'pushup', 'Push-up', ['chest'], ['triceps', 'core']),
  option('pull', 'gym', 'row', 'Barbell row', ['back'], ['biceps', 'forearms']),
  option('pull', 'bar', 'pullup', 'Pull-up', ['back', 'biceps'], ['forearms']),
  option('pull', 'dumbbells', 'dumbbell-row', 'Dumbbell row', ['back'], ['biceps', 'forearms']),
  option('hinge', 'gym', 'rdl', 'Romanian deadlift', ['hamstrings', 'glutes'], ['back']),
  option('hinge', 'dumbbells', 'dumbbell-rdl', 'Dumbbell Romanian deadlift', ['hamstrings', 'glutes'], ['back']),
  option('hinge', 'none', 'glute-bridge', 'Glute bridge', ['glutes'], ['hamstrings']),
  option('core', 'none', 'dead-bug', 'Dead bug', ['core']),
];

const MOVES: Move[] = ['squat', 'push', 'pull', 'hinge', 'core'];
/** Days with rest between them where the week allows it. 1 is Monday. */
const DAYS: Record<number, number[]> = { 2: [1, 4], 3: [1, 3, 5], 4: [1, 2, 4, 5], 5: [1, 2, 3, 5, 6] };
export const DAY_CHOICES = Object.keys(DAYS).map(Number);

export function buildPlan(daysPerWeek: number, equipment: Equipment[]): { split: SplitSession[]; exercises: Exercise[] } {
  const lifting = equipment.some((e) => e !== 'mat' && e !== 'road');
  const kinds = [...(lifting ? ['lift'] : []), ...(equipment.includes('road') ? ['run'] : []), ...(lifting ? ['lift'] : []), ...(equipment.includes('mat') ? ['bjj'] : [])] as SplitSession['type'][];
  if (!kinds.length) return { split: [], exercises: [] };
  // Any weights leave floor work open too.
  const has = (e: Equipment) => equipment.includes(e) || e === 'none';
  const used = MOVES.flatMap((move) => OPTIONS.find((o) => o.move === move && has(o.needs)) ?? []);
  const exercises = used.map(({ move: _, needs: __, ...exercise }) => exercise);
  const sets: PlannedExercise[] = exercises.map((e) => ({ exerciseId: e.id, sets: e.primary[0] === 'core' ? 2 : 3, reps: 10 }));
  const count: Record<string, number> = {};
  const split = (DAYS[daysPerWeek] ?? DAYS[3]!).map((weekday, i): SplitSession => {
    const type = kinds[i % kinds.length]!;
    const n = (count[type] = (count[type] ?? 0) + 1);
    const base = { id: `${type}-${n}`, weekday, time: '17:00', type, exercises: [] };
    if (type === 'run') return { ...base, title: n > 1 ? 'Long run' : 'Easy run', run: { kind: n > 1 ? 'long' : 'easy', distanceKm: n > 1 ? 4 : 3 }, intensity: 'moderate' };
    if (type === 'bjj') return { ...base, title: 'BJJ', intensity: 'heavy' };
    return { ...base, title: `Full body ${'ABCDE'[n - 1]}`, exercises: sets, intensity: 'moderate' };
  });
  return { split, exercises: split.some((s) => s.type === 'lift') ? exercises : [] };
}

export const LAST_LABELS: Record<LastTrained, string> = { week: 'This week', weeks: '2 to 4 weeks ago', months: '1 to 6 months', longer: 'Longer' };
export const EQUIPMENT_LABELS: Record<Equipment, string> = { gym: 'Full gym', dumbbells: 'Dumbbells', bar: 'Pull-up bar', none: 'No equipment', mat: 'BJJ mat', road: 'Road or track' };

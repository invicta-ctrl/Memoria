// What a new Memoria already has. These are tools, not records: nothing here says anything about anyone.
import type { Exercise, MuscleGroup } from './types';

const exercise = (id: string, name: string, primary: MuscleGroup[], secondary: MuscleGroup[] = []): Exercise => ({ id, name, primary, secondary });

export const EXERCISES: Exercise[] = [
  exercise('squat', 'Back squat', ['quads', 'glutes'], ['core', 'hamstrings']),
  exercise('bench', 'Bench press', ['chest'], ['triceps', 'shoulders']),
  exercise('deadlift', 'Deadlift', ['back', 'hamstrings'], ['glutes', 'forearms']),
  exercise('press', 'Overhead press', ['shoulders'], ['triceps', 'core']),
  exercise('row', 'Barbell row', ['back'], ['biceps', 'forearms']),
  exercise('pullup', 'Pull-up', ['back', 'biceps'], ['forearms']),
  exercise('incline', 'Incline dumbbell press', ['chest'], ['shoulders', 'triceps']),
  exercise('rdl', 'Romanian deadlift', ['hamstrings', 'glutes'], ['back']),
  exercise('lunge', 'Walking lunge', ['quads', 'glutes'], ['hamstrings']),
  exercise('curl', 'Dumbbell curl', ['biceps'], ['forearms']),
  exercise('pushdown', 'Triceps pushdown', ['triceps']),
  exercise('lateral', 'Lateral raise', ['shoulders']),
  exercise('plank', 'Weighted plank', ['core']),
];

// What a new Memoria already has. These are tools, not records: nothing here says anything about anyone.
import type { Exercise, MealUsual, MuscleGroup } from './types';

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

export const USUALS: MealUsual[] = [
  { id: 'usual-silog', name: 'Tapsilog, half rice', kcal: 520, proteinG: 32 },
  { id: 'usual-adobo', name: 'Chicken adobo and rice', kcal: 610, proteinG: 42 },
  { id: 'usual-shake', name: 'Whey and banana shake', kcal: 260, proteinG: 30 },
  { id: 'usual-eggs', name: 'Three boiled eggs', kcal: 230, proteinG: 19 },
  { id: 'usual-oats', name: 'Oats with yogurt', kcal: 380, proteinG: 22 },
];

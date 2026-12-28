// What Memoria noticed, from what was logged. Plain rules, no AI. A pattern only orders suggestions and offers a tap:
// it never changes a workout, a weight or a food target, and the person can say it is wrong.
import { addDays, weekStart } from '../../core/dates';
import { MEAL_SLOTS, type AppData, type DayKey, type MealEntry, type MealSlot } from '../../core/types';
import { daysBetween, kitchenOf, slotOf } from './cooking';
import { DAY_NAMES } from './plan';
import { recipeById } from './recipes';

const WEEKS = 4;
/** How often something was seen before it is said. */
const TIMES = 3;

export interface Learned {
  id: string;
  kind: 'food' | 'training';
  text: string;
  why: string;
}

export interface UsualMeal {
  id: string;
  slot: MealSlot;
  meal: MealEntry;
  times: number;
}

/** The meal logged most at each time of day in four weeks. Said to be wrong, it is counted again from the next day. */
export function usualMeals(data: AppData, today: DayKey): UsualMeal[] {
  const kitchen = kitchenOf(data);
  return MEAL_SLOTS.flatMap((slot) => {
    const id = `usual:${slot}`;
    const from = kitchen.get(id)?.no ?? addDays(today, -7 * WEEKS);
    const groups = new Map<string, MealEntry[]>();
    for (const meal of data.body.meals) {
      if (meal.date <= from || meal.date > today || daysBetween(meal.date, today) > 7 * WEEKS || slotOf(meal) !== slot) continue;
      const key = meal.name.toLowerCase();
      groups.set(key, [...(groups.get(key) ?? []), meal]);
    }
    const best = [...groups.values()].sort((a, b) => b.length - a.length || b.at(-1)!.at.localeCompare(a.at(-1)!.at))[0];
    return best && best.length >= TIMES ? [{ id, slot, meal: best.at(-1)!, times: best.length }] : [];
  });
}

const SLOT_SAID: Record<MealSlot, string> = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Your snack' };

export function learned(data: AppData, today: DayKey): Learned[] {
  const kitchen = kitchenOf(data);
  const wrong = (id: string) => {
    const no = kitchen.get(id)?.no;
    return no !== undefined && daysBetween(no, today) < 7 * WEEKS;
  };
  const food: Learned[] = usualMeals(data, today).map(({ id, slot, meal, times }) => ({ id, kind: 'food', text: `${SLOT_SAID[slot]} is often ${meal.name}`, why: `${times} times in 4 weeks` }));

  const cooked = new Map<string, number>();
  for (const { recipeId, date } of data.body.meals) if (recipeId && daysBetween(date, today) <= 7 * WEEKS) cooked.set(recipeId, (cooked.get(recipeId) ?? 0) + 1);
  for (const [recipeId, times] of cooked) {
    const recipe = recipeById(recipeId);
    if (recipe && times >= TIMES) food.push({ id: `cooks:${recipeId}`, kind: 'food', text: `You like to cook ${recipe.name}`, why: `${times} times in 4 weeks` });
  }

  // Only full weeks since the first logged workout can be judged, so an empty history is never a missed one.
  const first = data.body.sessions.map((s) => s.date).sort()[0];
  const weeks = first === undefined ? [] : Array.from({ length: WEEKS }, (_, i) => addDays(weekStart(today), -7 * (i + 1))).filter((week) => week >= first);
  const training: Learned[] = [];
  if (weeks.length >= 2) {
    const days = new Set(data.body.sessions.map((s) => s.date).filter((d) => weeks.includes(weekStart(d)))).size;
    const often = Math.round(days / weeks.length);
    if (often) training.push({ id: 'train:often', kind: 'training', text: `You train about ${often} ${often === 1 ? 'day' : 'days'} a week`, why: `${days} days in ${weeks.length} weeks` });
    for (const split of data.body.split) {
      const judged = weeks.filter((week) => addDays(week, (split.weekday + 6) % 7) >= (split.since ?? ''));
      const missed = judged.filter((week) => !data.body.sessions.some((s) => s.splitId === split.id && weekStart(s.date) === week)).length;
      if (missed >= TIMES) training.push({ id: `train:${split.id}`, kind: 'training', text: `${DAY_NAMES[split.weekday]}’s ${split.title} rarely happens`, why: `Done ${judged.length - missed} of the last ${judged.length} weeks` });
    }
  }
  return [...food, ...training].filter(({ id }) => !wrong(id));
}

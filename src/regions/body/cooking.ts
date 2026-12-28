// What to cook, what it costs and how a food is found: plain rules over what the person logged, has at home and paid. No AI.
import { fromDayKey } from '../../core/dates';
import { fuelTarget, fuelTotals, hasTargets } from '../../core/rules';
import type { AppData, DayKey, KitchenItem, MealEntry, MealSlot } from '../../core/types';
import { FOODS, ingredientName, isPinch, type Food } from './foods';
import { FRESH, nutritionOf, recipeKinds, RECIPES, type Nutrition, type Recipe } from './recipes';

export const daysBetween = (from: DayKey, to: DayKey) => Math.round((fromDayKey(to).getTime() - fromDayKey(from).getTime()) / 86_400_000);
/** A boiled egg is bought as an egg. */
export const bought = (id: string) => (id === 'egg-boiled' ? 'egg' : id);
export const kitchenOf = (data: AppData): Map<string, KitchenItem> => new Map(data.body.kitchen.map((k) => [k.id, k]));

export const SLOT_NAMES: Record<MealSlot, string> = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snacks' };

/** The meal an hour belongs to. Between them it is a snack. */
export const slotAt = (hour: number): MealSlot => (hour >= 4 && hour < 10 ? 'breakfast' : hour >= 11 && hour < 14 ? 'lunch' : hour >= 17 && hour < 22 ? 'dinner' : 'snack');
export const slotOf = (meal: MealEntry): MealSlot => meal.slot ?? slotAt(new Date(meal.at).getHours());

export interface Cost {
  /** Pesos for one serving, from the ingredients that have a price. */
  pesos: number;
  priced: number;
  of: number;
  /** The day of the oldest price used. */
  oldest?: DayKey;
}

export function costOf(recipe: Recipe, kitchen: Map<string, KitchenItem>): Cost {
  const counted = recipe.needs.filter(([id]) => !isPinch(id));
  const cost: Cost = { pesos: 0, priced: 0, of: counted.length };
  for (const [id, grams] of counted) {
    const item = kitchen.get(bought(id));
    if (!item?.pricePerKg) continue;
    cost.pesos += (item.pricePerKg * grams) / 1000;
    cost.priced += 1;
    if (item.pricedOn && (!cost.oldest || item.pricedOn < cost.oldest)) cost.oldest = item.pricedOn;
  }
  cost.pesos = Math.round(cost.pesos);
  return cost;
}

export interface Idea {
  recipe: Recipe;
  nutrition: Nutrition;
  cost: Cost;
  /** Ingredient ids that are not at home. */
  missing: string[];
  /** Every ingredient has a price and it comes to more than the budget. */
  over: boolean;
  why: string;
}

/**
 * Every recipe that may be suggested, the best first. Foods to stay away from are never shown, and neither is what
 * was turned down today. A missed workout is not looked at: food is never cut to make up for one.
 */
export function ideas(data: AppData, today: DayKey): Idea[] {
  const kitchen = kitchenOf(data);
  const avoid = new Set(data.settings.avoid);
  const budget = data.settings.servingBudget ?? 0;
  const left = hasTargets(data.settings) ? fuelTarget(data, today) - fuelTotals(data, today).kcal : null;
  const cooked = (id: string) => data.body.meals.filter((m) => m.recipeId === id && m.date <= today);
  const scored = RECIPES.flatMap((recipe) => {
    if ([...recipeKinds(recipe)].some((kind) => avoid.has(kind))) return [];
    const no = kitchen.get(`recipe:${recipe.id}`)?.no;
    if (no === today) return [];
    const nutrition = nutritionOf(recipe);
    const cost = costOf(recipe, kitchen);
    const needs = recipe.needs.map(([id]) => bought(id)).filter((id) => !isPinch(id));
    const missing = needs.filter((id) => !kitchen.get(id)?.have);
    const over = budget > 0 && cost.priced === cost.of && cost.pesos > budget;
    const times = cooked(recipe.id);
    const last = times.map((m) => m.date).sort().at(-1);
    const old = needs.filter((id) => FRESH.has(id) && kitchen.get(id)?.have && daysBetween(kitchen.get(id)!.have!, today) >= 2);
    const fits = left !== null && left > 0 && nutrition.kcal <= left;

    let score = 60 * (1 - missing.length / needs.length) + 6 * Math.min(old.length, 3);
    if (over) score -= 40;
    if (fits) score += 8;
    score += 3 * Math.min(times.length, 3);
    if (last && daysBetween(last, today) <= 2) score -= 25;
    if (no && daysBetween(no, today) <= 7) score -= 15;

    const reasons = [
      !missing.length ? 'You have everything.' : missing.length < needs.length && missing.length <= 3 ? `You only need ${list(missing)}.` : '',
      old.length ? `Uses your ${list(old.slice(0, 2))} before ${old.length > 1 ? 'they spoil' : 'it spoils'}.` : '',
      fits ? `Fits the ${left!.toLocaleString('en-US')} kcal you have left.` : '',
      times.length >= 2 ? `You cooked it ${times.length} times.` : '',
    ].filter(Boolean);
    return [{ score, idea: { recipe, nutrition, cost, missing, over, why: reasons.slice(0, 2).join(' ') } }];
  });
  return scored.sort((a, b) => b.score - a.score || a.idea.missing.length - b.idea.missing.length || a.idea.recipe.minutes - b.idea.recipe.minutes).map(({ idea }) => idea);
}

/** "sayote, eggs and rice", in lower case inside a sentence. */
export function list(ids: string[]): string {
  const names = ids.map((id) => ingredientName(id).toLowerCase());
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

export const costLine = ({ pesos, priced, of }: Cost): string => (!priced ? 'Cost unknown' : priced === of ? `About ₱${pesos} a serving` : `₱${pesos} so far, ${priced} of ${of} priced`);

/** What a new kitchen row must say for an ingredient that comes home, and for one that is used up. */
export const atHome = (id: string, today: DayKey) => ({ id, have: today, buy: null });
export const usedUp = (id: string) => ({ id, have: null });

/* Finding a food, and reading what was typed or dictated */

export interface Portion extends Nutrition { name: string; amount: string }

export function portionOf(food: Food, grams: number): Portion {
  const of = (n: number) => Math.round((n * grams) / 100);
  return { name: food.name, amount: `${Math.round(grams)} g`, kcal: of(food.kcal), proteinG: of(food.proteinG), carbsG: of(food.carbsG), fatG: of(food.fatG) };
}

const fold = (text: string) => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

/** A typed word and a word of a food: 0 the same, 1 but for a plural, 2 only the start of it, null not at all. */
function likeness(typed: string, word: string): 0 | 1 | 2 | null {
  if (typed === word) return 0;
  if ([`${word}s`, `${word}es`].includes(typed) || [`${typed}s`, `${typed}es`].includes(word)) return 1;
  return word.startsWith(typed) ? 2 : null;
}

/**
 * The foods that have every word typed, the likeliest first: whole words before beginnings ("egg" is not an
 * eggplant), then a food called just that, a name that starts with it, a name that has it, and last the other words
 * for it and what it comes in ("sardines in oil"). What still has to be cooked goes behind what is eaten as it is.
 */
export function findFoods(query: string, { whole = false, foods = FOODS }: { whole?: boolean; foods?: Food[] } = {}): Food[] {
  const typed = fold(query).split(' ').filter(Boolean);
  if (!typed.length) return [];
  const hits = foods.flatMap((food, i) => {
    const [said = ''] = food.name.split(',');
    const called = fold(said.replace(/ in .*/, '')).split(' ');
    const best = (words: string[]) => typed.map((t) => words.map((w) => likeness(t, w)).reduce((a, b) => (a === null ? b : b === null ? a : a < b ? a : b), null));
    const [own, any] = [best(called), best(`${whole && !typed.includes('in') ? fold(food.name.replace(/ in .*/, '')) : fold(food.name)} ${fold(food.also)}`.split(' '))];
    if (any.some((like) => like === null || (whole && like === 2))) return [];
    const has = own.every((like) => like !== null && like < 2);
    const starts = has && typed.every((t, at) => called[at] !== undefined && (likeness(t, called[at]) ?? 2) < 2);
    const place = starts ? (called.length === typed.length ? 0 : 2) : has ? 3 : 4;
    const toCook = /raw|dry|uncooked/i.test(food.name) && food.id !== 'peanuts' ? 5 : 0;
    return [{ food, rank: (any.includes(2) ? 20 : any.includes(1) && !has ? 0.5 : 0) + place + toCook, i }];
  });
  return hits.sort((a, b) => a.rank - b.rank || a.i - b.i).map(({ food }) => food);
}

const NUMBERS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, half: 0.5, isa: 1, isang: 1, dalawa: 2, dalawang: 2, tatlo: 3, tatlong: 3, apat: 4, lima: 5, limang: 5, kalahating: 0.5 };
const FRACTIONS: Record<string, number> = { '½': 0.5, '¼': 0.25, '¾': 0.75, '1/2': 0.5, '1/4': 0.25, '3/4': 0.75, '1/3': 1 / 3, '2/3': 2 / 3 };
const UNITS = 'g|grams?|kg|kilos?|ml|cups?|glass(?:es)?|pcs?|pieces?|slices?|tbsp|tablespoons?|tsp|teaspoons?|cans?|servings?|medium|cloves?';
const FRACTION = Object.keys(FRACTIONS).join('|');
// A number in words needs a space behind it, or "apple" would be read as "a pple".
const PART = new RegExp(`^(?:(?:(${FRACTION})|(\\d+(?:[.,]\\d+)?)(?:\\s*(${FRACTION}))?(?![/\\d]))\\s*|(${Object.keys(NUMBERS).join('|')})\\s+(?:an?\\s+)?)?(?:(${UNITS})\\b\\s*)?(?:(?:of|ng|na)\\s+)?(.+)$`, 'i');
/** Spoons and cups in teaspoons, so that "1 tbsp sugar" is right for a food measured by the teaspoon. */
const spoons = (unit: string) => (/^(tsp|teaspoon)/i.test(unit) ? 1 : /^(tbsp|tablespoon)/i.test(unit) ? 3 : /^(cup|glass)/i.test(unit) ? 48 : 0);

export interface Said {
  text: string;
  /** The words that name the food, without the amount. */
  name: string;
  /** Whether an amount was given. */
  counted: boolean;
  food?: Food;
  grams: number;
  /** The amount in grams of any food it may have meant. */
  gramsOf: (food: Food) => number;
}

/** "2 eggs, 1 cup rice and 150 g chicken" as foods and grams. A part that names no food has none. */
export function readFoods(text: string): Said[] {
  return text.split(/,(?!\d)|\n|\+|\band\b|\bat\b/i).map((part) => part.trim()).filter(Boolean).map((part) => {
    const [, alone, digits, beside, word, unit = '', name = ''] = PART.exec(part) ?? [];
    const fraction = alone ?? beside;
    const counted = Boolean(digits || fraction || word || unit);
    const n = word ? NUMBERS[word.toLowerCase()]! : digits || fraction ? Number((digits ?? '0').replace(',', '.')) + (fraction ? FRACTIONS[fraction]! : 0) : 1;
    const gramsOf = (food: Food) => {
      if (/^(kg|kilo)/i.test(unit)) return n * 1000;
      if (/^(g|grams?|ml)$/i.test(unit)) return n;
      const [asked, measured] = [spoons(unit), spoons(food.measure)];
      return n * food.grams * (asked && measured ? asked / measured : 1);
    };
    const food = findFoods(name, { whole: true })[0];
    return { text: part, name, counted, ...(food ? { food } : {}), grams: food ? gramsOf(food) : 0, gramsOf };
  });
}

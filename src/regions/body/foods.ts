// The food list, with nothing to download: energy, protein, carbs and fat of 100 g, and one everyday measure.
// Every number is from USDA FoodData Central, SR Legacy (public domain, CC0 1.0), read on 2026-12-28 by the FDC id
// beside it. Dishes are not here: those come from the recipes and from the person's own foods.
import type { FoodKind } from '../../core/types';

export interface Food {
  id: string;
  name: string;
  /** Per 100 g. */
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  /** One everyday measure and its grams. */
  measure: string;
  grams: number;
  kinds: FoodKind[];
  fdc: number;
  /** Other words a person may use, Filipino ones first. */
  also: string;
}

type Row = [id: string, name: string, kcal: number, proteinG: number, carbsG: number, fatG: number, measure: string, grams: number, fdc: number, also?: string, kinds?: FoodKind[]];

const ROWS: Row[] = [
  // Rice, noodles and bread
  ['rice', 'Rice, uncooked', 365, 7.13, 80, 0.66, 'cup', 185, 168877, 'bigas'],
  ['rice-cooked', 'Rice, cooked', 130, 2.69, 28.2, 0.28, 'cup', 158, 168878, 'kanin sinaing'],
  ['bihon', 'Rice noodles, dry', 364, 5.95, 80.2, 0.56, 'serving', 57, 169742, 'bihon pancit'],
  ['sotanghon', 'Glass noodles, dry', 351, 0.16, 86.1, 0.06, 'cup', 140, 174258, 'sotanghon'],
  ['oats', 'Oats, dry', 379, 13.2, 67.7, 6.52, 'cup', 81, 173904, 'oatmeal'],
  ['bread', 'White bread', 266, 8.85, 49.4, 3.33, 'slice', 29, 174924, 'tinapay loaf toast', ['wheat', 'milk', 'soy']],
  ['flour', 'Flour', 364, 10.3, 76.3, 0.98, 'cup', 125, 168894, 'harina', ['wheat']],
  ['cornstarch', 'Cornstarch', 381, 0.26, 91.3, 0.05, 'cup', 128, 169698, 'gawgaw'],
  // Meat, fish, eggs and beans
  ['chicken-thigh', 'Chicken thigh, raw', 221, 16.5, 0.25, 16.6, 'thigh', 193, 172385, 'manok', ['chicken']],
  ['chicken-breast', 'Chicken breast, raw', 120, 22.5, 0, 2.62, 'piece', 272, 171077, 'manok pitso', ['chicken']],
  ['chicken-breast-cooked', 'Chicken breast, roasted', 165, 31, 0, 3.57, 'half breast', 86, 171477, 'manok', ['chicken']],
  ['chicken-roasted', 'Roast chicken with skin', 239, 27.3, 0, 13.6, 'cup', 140, 171450, 'lechon manok', ['chicken']],
  ['chicken-liver', 'Chicken liver, raw', 119, 16.9, 0.73, 4.83, 'liver', 44, 171060, 'atay', ['chicken']],
  ['pork-belly', 'Pork belly, raw', 518, 9.34, 0, 53, 'serving', 113, 167812, 'liempo baboy', ['pork']],
  ['pork-ground', 'Ground pork, raw', 263, 16.9, 0, 21.2, 'serving', 113, 167902, 'giniling baboy', ['pork']],
  ['beef-ground', 'Ground beef, raw', 254, 17.2, 0, 20, 'serving', 113, 174036, 'giniling baka', ['beef']],
  ['tilapia', 'Tilapia, raw', 96, 20.1, 0, 1.7, 'fillet', 116, 175176, 'isda', ['fish']],
  ['tilapia-cooked', 'Tilapia, cooked', 128, 26.2, 0, 2.65, 'fillet', 87, 175177, 'isda', ['fish']],
  ['shrimp', 'Shrimp, raw', 85, 20.1, 0, 0.51, 'serving', 85, 175179, 'hipon', ['shellfish']],
  ['sardines', 'Sardines in tomato sauce', 185, 20.9, 0.54, 10.4, 'sardine', 38, 175140, 'sardinas', ['fish']],
  ['sardines-oil', 'Sardines in oil', 208, 24.6, 0, 11.4, 'can', 92, 175139, 'sardinas', ['fish']],
  ['tuna', 'Canned tuna in water', 86, 19.4, 0, 0.96, 'can', 165, 173709, 'tuna', ['fish']],
  ['egg', 'Egg, raw', 143, 12.6, 0.72, 9.51, 'egg', 50, 171287, 'itlog eggs', ['egg']],
  ['egg-boiled', 'Boiled egg', 155, 12.6, 1.12, 10.6, 'egg', 50, 173424, 'nilagang itlog eggs', ['egg']],
  ['egg-fried', 'Fried egg', 196, 13.6, 0.83, 14.8, 'egg', 46, 173423, 'pritong itlog eggs', ['egg']],
  ['tofu', 'Firm tofu', 144, 17.3, 2.78, 8.72, 'quarter block', 81, 172475, 'tokwa', ['soy']],
  ['monggo', 'Monggo, dry', 347, 23.9, 62.6, 1.15, 'cup', 207, 174256, 'mung beans munggo'],
  ['monggo-cooked', 'Monggo, boiled', 105, 7.02, 19.2, 0.38, 'cup', 202, 174257, 'mung beans munggo'],
  ['lentils', 'Lentils, boiled', 116, 9.02, 20.1, 0.38, 'cup', 198, 172421],
  // Vegetables
  ['sayote', 'Sayote', 19, 0.82, 4.51, 0.13, 'piece', 203, 170402, 'chayote'],
  ['malunggay', 'Malunggay leaves', 64, 9.4, 8.28, 1.4, 'cup', 21, 168416, 'moringa'],
  ['pechay', 'Pechay', 13, 1.5, 2.18, 0.2, 'cup', 70, 170390, 'bok choy petsay'],
  ['spinach', 'Spinach', 23, 2.86, 3.63, 0.39, 'cup', 30, 168462, 'kulitis'],
  ['camote-tops', 'Sweet potato leaves', 42, 2.49, 8.82, 0.51, 'cup', 35, 169303, 'talbos ng kamote'],
  ['cabbage', 'Cabbage', 25, 1.28, 5.8, 0.1, 'cup', 89, 169975, 'repolyo'],
  ['eggplant', 'Eggplant', 25, 0.98, 5.88, 0.18, 'cup', 82, 169228, 'talong'],
  ['ampalaya', 'Ampalaya', 17, 1, 3.7, 0.17, 'piece', 124, 168393, 'bitter gourd melon'],
  ['sitaw', 'Sitaw', 47, 2.8, 8.35, 0.4, 'cup', 91, 169222, 'yardlong string beans'],
  ['green-beans', 'Green beans', 31, 1.83, 6.97, 0.22, 'cup', 100, 169961, 'baguio beans'],
  ['okra', 'Okra', 33, 1.93, 7.45, 0.19, 'cup', 100, 169260],
  ['radish', 'White radish', 18, 0.6, 4.1, 0.1, 'cup', 116, 168451, 'labanos'],
  ['taro', 'Taro', 112, 1.5, 26.5, 0.2, 'cup', 104, 169308, 'gabi'],
  ['potato', 'Potato', 77, 2.05, 17.5, 0.09, 'medium', 213, 170026, 'patatas'],
  ['sweet-potato', 'Sweet potato, raw', 86, 1.57, 20.1, 0.05, 'piece', 130, 168482, 'kamote'],
  ['sweet-potato-cooked', 'Sweet potato, baked', 90, 2.01, 20.7, 0.15, 'medium', 114, 168483, 'kamote'],
  ['carrot', 'Carrot', 41, 0.93, 9.58, 0.24, 'medium', 61, 170393, 'karot'],
  ['bell-pepper', 'Red bell pepper', 26, 0.99, 6.03, 0.3, 'medium', 119, 170108, 'siling pula'],
  ['broccoli', 'Broccoli', 34, 2.82, 6.64, 0.37, 'cup', 91, 170379],
  ['cucumber', 'Cucumber', 15, 0.65, 3.63, 0.11, 'piece', 301, 168409, 'pipino'],
  ['celery', 'Celery', 14, 0.69, 2.97, 0.17, 'stalk', 40, 169988, 'kintsay'],
  ['tomato', 'Tomato', 18, 0.88, 3.89, 0.2, 'medium', 123, 170457, 'kamatis'],
  ['onion', 'Onion', 40, 1.1, 9.34, 0.1, 'medium', 110, 170000, 'sibuyas'],
  ['garlic', 'Garlic', 149, 6.36, 33.1, 0.5, 'clove', 3, 169230, 'bawang'],
  ['ginger', 'Ginger', 80, 1.82, 17.8, 0.75, 'teaspoon', 2, 169231, 'luya'],
  // Fruit
  ['banana', 'Banana', 89, 1.09, 22.8, 0.33, 'medium', 118, 173944, 'saging bananas'],
  ['mango', 'Mango', 60, 0.82, 15, 0.38, 'cup', 165, 169910, 'mangga'],
  ['papaya', 'Papaya', 43, 0.47, 10.8, 0.26, 'cup', 145, 169926],
  ['apple', 'Apple', 52, 0.26, 13.8, 0.17, 'medium', 182, 171688, 'mansanas'],
  ['orange', 'Orange', 47, 0.94, 11.8, 0.12, 'piece', 131, 169097, 'dalandan'],
  ['watermelon', 'Watermelon', 30, 0.61, 7.55, 0.15, 'cup', 152, 167765, 'pakwan'],
  ['tamarind', 'Tamarind pulp', 239, 2.8, 62.5, 0.6, 'cup', 120, 167763, 'sampalok'],
  ['lime', 'Lime juice', 25, 0.42, 8.42, 0.07, 'lime', 44, 168156, 'dayap'],
  // Milk, fats, sauces and drinks
  ['milk', 'Whole milk', 61, 3.15, 4.8, 3.25, 'cup', 244, 171265, 'gatas', ['milk']],
  ['condensed-milk', 'Condensed milk', 321, 7.91, 54.4, 8.7, 'cup', 306, 171275, 'kondensada', ['milk']],
  ['yogurt', 'Plain yogurt', 61, 3.47, 4.66, 3.25, 'cup', 245, 171284, '', ['milk']],
  ['cheese', 'Cheddar cheese', 403, 22.9, 3.37, 33.3, 'slice', 28, 173414, 'keso', ['milk']],
  ['butter', 'Butter', 717, 0.85, 0.06, 81.1, 'tablespoon', 14.2, 173410, 'mantikilya', ['milk']],
  ['peanuts', 'Peanuts, raw', 567, 25.8, 16.1, 49.2, 'cup', 146, 172430, 'mani', ['peanut']],
  ['peanut-butter', 'Peanut butter', 598, 22.2, 22.3, 51.4, 'tablespoon', 32, 172470, '', ['peanut']],
  ['oil', 'Cooking oil', 884, 0, 0, 100, 'tablespoon', 13.6, 171411, 'mantika'],
  ['coconut-milk', 'Coconut milk', 197, 2.02, 2.81, 21.3, 'cup', 226, 170173, 'gata'],
  ['soy-sauce', 'Soy sauce', 53, 8.14, 4.93, 0.57, 'tablespoon', 16, 174277, 'toyo', ['soy', 'wheat']],
  ['vinegar', 'Vinegar', 21, 0, 0.93, 0, 'tablespoon', 14.9, 173469, 'suka'],
  ['tomato-sauce', 'Tomato sauce', 24, 1.2, 5.31, 0.3, 'cup', 245, 170054],
  ['tomato-paste', 'Tomato paste', 82, 4.32, 18.9, 0.47, 'tablespoon', 16, 170459],
  ['sugar', 'Sugar', 387, 0, 100, 0, 'teaspoon', 4.2, 169655, 'asukal'],
  ['coffee', 'Black coffee', 1, 0.12, 0, 0.02, 'cup', 237, 171890, 'kape'],
  ['cola', 'Cola', 42, 0, 10.4, 0.25, 'can', 370, 174852, 'coke softdrinks'],
];

export const FOODS: Food[] = ROWS.map(([id, name, kcal, proteinG, carbsG, fatG, measure, grams, fdc, also = '', kinds = []]) => ({ id, name, kcal, proteinG, carbsG, fatG, measure, grams, fdc, also, kinds }));

/** Used by the pinch, so they are asked for in a recipe but not counted in its numbers. */
const PINCH: Record<string, { name: string; kinds: FoodKind[] }> = {
  'fish-sauce': { name: 'Fish sauce', kinds: ['fish', 'shellfish'] },
  salt: { name: 'Salt', kinds: [] },
  pepper: { name: 'Black pepper', kinds: [] },
  'bay-leaf': { name: 'Bay leaf', kinds: [] },
};

const byId = new Map(FOODS.map((f) => [f.id, f]));
export const foodById = (id: string): Food | undefined => byId.get(id);
export const kindsOf = (id: string): FoodKind[] => byId.get(id)?.kinds ?? PINCH[id]?.kinds ?? [];
/** An ingredient's short name: "Chicken thigh", not "Chicken thigh, raw". */
export const ingredientName = (id: string): string => PINCH[id]?.name ?? byId.get(id)?.name.replace(/, .*/, '') ?? id;
export const isPinch = (id: string): boolean => id in PINCH;

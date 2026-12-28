// Fifteen everyday Filipino dishes, written for Memoria. Amounts are for one serving, as bought and cleaned.
// Their nutrition is added up from the food list, so it is an estimate of the raw ingredients.
import type { FoodKind } from '../../core/types';
import { foodById, isPinch, kindsOf } from './foods';

export interface Recipe {
  id: string;
  name: string;
  minutes: number;
  /** Food id and grams for one serving. 0 for what is used by the pinch. */
  needs: [foodId: string, grams: number][];
  steps: string[];
}

export const RECIPES: Recipe[] = [
  {
    id: 'tinola', name: 'Chicken tinola with rice', minutes: 40,
    needs: [['chicken-thigh', 130], ['sayote', 120], ['malunggay', 15], ['ginger', 6], ['onion', 30], ['garlic', 6], ['oil', 5], ['rice', 60], ['fish-sauce', 0]],
    steps: ['Cook the rice.', 'Fry the ginger, onion and garlic in the oil until they smell sweet.', 'Add the chicken and turn it until the outside is no longer pink. Season with fish sauce.', 'Cover with water and simmer for 20 minutes.', 'Add the sayote and simmer until it is soft and the chicken is cooked through.', 'Stir in the malunggay and turn off the heat.'],
  },
  {
    id: 'adobo', name: 'Chicken adobo with rice', minutes: 45,
    needs: [['chicken-thigh', 150], ['soy-sauce', 20], ['vinegar', 20], ['garlic', 10], ['oil', 5], ['rice', 60], ['bay-leaf', 0], ['pepper', 0]],
    steps: ['Cook the rice.', 'Brown the chicken in the oil, then take it out.', 'Fry the garlic for a minute. Put the chicken back with the soy sauce, bay leaf, pepper and half a cup of water.', 'Pour in the vinegar and let it boil without stirring for 2 minutes.', 'Simmer for 25 minutes, until the chicken is cooked through and the sauce is thick.'],
  },
  {
    id: 'sinigang', name: 'Pork sinigang with rice', minutes: 70,
    needs: [['pork-belly', 90], ['radish', 60], ['sitaw', 40], ['taro', 50], ['pechay', 50], ['tomato', 60], ['onion', 30], ['tamarind', 15], ['rice', 60], ['fish-sauce', 0]],
    steps: ['Boil the pork with the onion and tomato. Skim the top, then simmer until the pork is tender, about 45 minutes.', 'Cook the rice.', 'Add the taro and cook until it is soft all the way through.', 'Press the tamarind through a strainer with some of the broth, and pour the juice in.', 'Add the radish and beans for 5 minutes, then the pechay for 1 minute.', 'Season with fish sauce.'],
  },
  {
    id: 'monggo', name: 'Ginisang monggo with rice', minutes: 50,
    needs: [['monggo', 60], ['malunggay', 15], ['tomato', 50], ['onion', 30], ['garlic', 6], ['oil', 7], ['rice', 60], ['salt', 0]],
    steps: ['Boil the monggo in plenty of water until they split, about 35 minutes.', 'Cook the rice.', 'In a second pan, fry the garlic, onion and tomato in the oil until soft.', 'Stir them into the monggo and simmer for 5 minutes.', 'Season with salt, add the malunggay and turn off the heat.'],
  },
  {
    id: 'tortang-talong', name: 'Tortang talong with rice', minutes: 25,
    needs: [['eggplant', 180], ['egg', 100], ['onion', 20], ['oil', 10], ['rice', 60], ['salt', 0]],
    steps: ['Cook the rice.', 'Grill the eggplant over a flame or in a dry pan until the skin is black and the inside is soft. Peel it.', 'Beat the eggs with the chopped onion and salt.', 'Flatten the eggplant with a fork and dip it in the egg.', 'Fry in the oil until both sides are golden and the egg is set.'],
  },
  {
    id: 'fried-tilapia', name: 'Fried tilapia with tomato and rice', minutes: 25,
    needs: [['tilapia', 170], ['tomato', 100], ['onion', 30], ['oil', 12], ['rice', 60], ['salt', 0]],
    steps: ['Cook the rice.', 'Pat the fish dry and rub it with salt.', 'Fry it in hot oil, without moving it, until the first side is crisp. Turn it once and fry until it flakes.', 'Serve with chopped tomato and onion.'],
  },
  {
    id: 'sardinas', name: 'Sardines with pechay and rice', minutes: 20,
    needs: [['sardines', 110], ['pechay', 120], ['tomato', 50], ['onion', 30], ['garlic', 6], ['oil', 5], ['rice', 60]],
    steps: ['Cook the rice.', 'Fry the garlic, onion and tomato in the oil until soft.', 'Add the sardines with their sauce and a little water. Simmer for 5 minutes.', 'Add the pechay and cook for 2 minutes.'],
  },
  {
    id: 'adobong-sitaw', name: 'Adobong sitaw with tofu and rice', minutes: 25,
    needs: [['sitaw', 150], ['tofu', 120], ['soy-sauce', 15], ['vinegar', 10], ['garlic', 6], ['onion', 30], ['oil', 8], ['rice', 60]],
    steps: ['Cook the rice.', 'Fry cubes of tofu in the oil until golden, then take them out.', 'Fry the garlic and onion, then add the beans, soy sauce and a little water.', 'Pour in the vinegar and let it boil for a minute. Simmer until the beans are just soft.', 'Put the tofu back and stir.'],
  },
  {
    id: 'pancit-bihon', name: 'Pancit bihon with chicken', minutes: 35,
    needs: [['bihon', 70], ['chicken-breast', 100], ['cabbage', 60], ['carrot', 40], ['green-beans', 30], ['onion', 20], ['garlic', 6], ['soy-sauce', 15], ['oil', 8]],
    steps: ['Soak the noodles in water for 10 minutes and drain them.', 'Fry the garlic and onion in the oil. Add thin strips of chicken and cook them through.', 'Add the carrot and beans, then the cabbage. Take everything out while the vegetables are still crisp.', 'Boil the soy sauce with a cup of water. Add the noodles and toss until they drink it up.', 'Mix the chicken and vegetables back in.'],
  },
  {
    id: 'sotanghon', name: 'Chicken sotanghon soup', minutes: 35,
    needs: [['sotanghon', 45], ['chicken-breast', 110], ['egg-boiled', 50], ['carrot', 40], ['cabbage', 50], ['celery', 20], ['onion', 25], ['garlic', 6], ['oil', 5], ['salt', 0]],
    steps: ['Simmer the chicken in water until it is cooked through, about 15 minutes. Shred it and keep the broth.', 'Fry the garlic, onion and celery in the oil.', 'Add the broth, carrot and noodles. Simmer until the noodles are clear.', 'Add the chicken and cabbage for 2 minutes. Season with salt.', 'Top with the boiled egg.'],
  },
  {
    id: 'giniling', name: 'Pork giniling with rice', minutes: 35,
    needs: [['pork-ground', 110], ['potato', 80], ['carrot', 40], ['tomato-sauce', 60], ['onion', 30], ['garlic', 6], ['oil', 4], ['rice', 60], ['salt', 0]],
    steps: ['Cook the rice.', 'Fry the garlic and onion in the oil. Add the pork and break it up until no pink is left.', 'Add the tomato sauce, a splash of water, and the potato and carrot in small cubes.', 'Cover and simmer until the potato is soft, about 15 minutes. Season with salt.'],
  },
  {
    id: 'arroz-caldo', name: 'Arroz caldo', minutes: 50,
    needs: [['rice', 60], ['chicken-thigh', 110], ['egg-boiled', 50], ['ginger', 10], ['garlic', 8], ['onion', 25], ['oil', 5], ['fish-sauce', 0]],
    steps: ['Fry the ginger, garlic and onion in the oil.', 'Add the chicken and brown it lightly. Season with fish sauce.', 'Stir in the uncooked rice, then add five cups of water for each cup of rice.', 'Simmer for 35 minutes, stirring often, until the rice is thick and soft and the chicken is cooked through.', 'Top with the boiled egg.'],
  },
  {
    id: 'ginataang-sitaw', name: 'Shrimp and sitaw in coconut milk with rice', minutes: 30,
    needs: [['shrimp', 120], ['sitaw', 100], ['coconut-milk', 80], ['onion', 25], ['garlic', 6], ['ginger', 4], ['oil', 4], ['rice', 60], ['salt', 0]],
    steps: ['Cook the rice.', 'Fry the garlic, onion and ginger in the oil.', 'Add the coconut milk with a little water and bring it to a gentle simmer.', 'Add the beans and cook for 6 minutes.', 'Add the shrimp and cook until they are pink all over, about 3 minutes. Season with salt.'],
  },
  {
    id: 'ampalaya', name: 'Ampalaya with egg and rice', minutes: 20,
    needs: [['ampalaya', 150], ['egg', 100], ['tomato', 60], ['onion', 30], ['garlic', 6], ['oil', 8], ['rice', 60], ['salt', 0]],
    steps: ['Cook the rice.', 'Slice the ampalaya thin, rub it with salt, wait 10 minutes and rinse it.', 'Fry the garlic, onion and tomato in the oil.', 'Add the ampalaya and cook for 4 minutes.', 'Pour in the beaten eggs and stir until they are set.'],
  },
  {
    id: 'afritada', name: 'Chicken afritada with rice', minutes: 50,
    needs: [['chicken-thigh', 130], ['potato', 90], ['carrot', 40], ['bell-pepper', 40], ['tomato-sauce', 80], ['onion', 30], ['garlic', 6], ['oil', 5], ['rice', 60], ['salt', 0]],
    steps: ['Cook the rice.', 'Brown the chicken in the oil. Add the garlic and onion.', 'Pour in the tomato sauce and a cup of water. Simmer for 20 minutes.', 'Add the potato and carrot and cook until they are soft and the chicken is cooked through.', 'Add the bell pepper for the last 3 minutes. Season with salt.'],
  },
];

export const recipeById = (id: string): Recipe | undefined => RECIPES.find((r) => r.id === id);

export interface Nutrition { kcal: number; proteinG: number; carbsG: number; fatG: number }

/** One serving, added up from its ingredients and rounded. */
export function nutritionOf({ needs }: Pick<Recipe, 'needs'>): Nutrition {
  const sum = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 };
  for (const [id, grams] of needs) {
    const food = foodById(id);
    if (!food) continue;
    for (const key of Object.keys(sum) as (keyof Nutrition)[]) sum[key] += (food[key] * grams) / 100;
  }
  return { kcal: Math.round(sum.kcal), proteinG: Math.round(sum.proteinG), carbsG: Math.round(sum.carbsG), fatG: Math.round(sum.fatG) };
}

export const recipeKinds = ({ needs }: Pick<Recipe, 'needs'>): Set<FoodKind> => new Set(needs.flatMap(([id]) => kindsOf(id)));

/** Every ingredient the recipes ask for, those that go off first, then the rest. Pinches are taken as always there. */
export const FRESH = new Set(['chicken-thigh', 'chicken-breast', 'pork-belly', 'pork-ground', 'tilapia', 'shrimp', 'tofu', 'malunggay', 'pechay', 'sayote', 'sitaw', 'green-beans', 'eggplant', 'ampalaya', 'radish', 'cabbage', 'tomato', 'bell-pepper', 'celery', 'carrot', 'coconut-milk']);
export const INGREDIENTS: string[] = [...new Set(RECIPES.flatMap((r) => r.needs.map(([id]) => (id === 'egg-boiled' ? 'egg' : id))))].filter((id) => !isPinch(id));

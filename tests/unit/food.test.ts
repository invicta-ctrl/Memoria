import { describe, expect, it } from 'vitest';
import { DeviceAdapter, isAppData, SCHEMA_VERSION } from '../../src/core/data-adapter';
import { readBackup } from '../../src/core/backup';
import { migrate } from '../../src/core/migrate';
import { addDays } from '../../src/core/dates';
import type { AppData } from '../../src/core/types';
import { costOf, findFoods, ideas, kitchenOf, portionOf, readFoods, slotAt } from '../../src/regions/body/cooking';
import { foodById, FOODS, isPinch } from '../../src/regions/body/foods';
import { learned, usualMeals } from '../../src/regions/body/learn';
import { INGREDIENTS, nutritionOf, recipeById, recipeKinds, RECIPES } from '../../src/regions/body/recipes';
import { apply, MemoryStorage, MemoryStore, NOW, run, seed, TODAY } from './helpers';

const bare = (): AppData => { const d = seed(); return { ...d, body: { ...d.body, meals: [], sessions: [], kitchen: [] } }; };
const have = (data: AppData, ids: string[], since = TODAY) => apply(data, { type: 'kitchen.set', items: ids.map((id) => ({ id, have: since })) });
const meal = (data: AppData, name: string, day: string, more = {}) => apply(data, { type: 'meal.log', name, kcal: 500, proteinG: 30, date: day, ...more });
const needed = (id: string) => recipeById(id)!.needs.map(([need]) => need).filter((need) => !isPinch(need));

describe('the food list', () => {
  it('has one row for each food, and numbers that add up', () => {
    expect(new Set(FOODS.map((f) => f.id)).size).toBe(FOODS.length);
    expect(new Set(FOODS.map((f) => f.fdc)).size).toBe(FOODS.length);
    for (const f of FOODS) {
      expect(f.proteinG + f.carbsG + f.fatG, f.name).toBeLessThanOrEqual(101);
      // USDA uses factors of its own for each food, so leaves, sour fruit and vinegar stray from 4, 4 and 9.
      const plain = 4 * f.proteinG + 4 * f.carbsG + 9 * f.fatG;
      expect(Math.abs(plain - f.kcal), `${f.name}: ${plain}`).toBeLessThanOrEqual(Math.max(20, f.kcal * 0.13));
    }
  });

  it('finds a food by English or Filipino words, what is ready to eat first', () => {
    expect(findFoods('rice')[0]!.id).toBe('rice-cooked');
    expect(findFoods('itlog')[0]!.id).toBe('egg-boiled');
    expect(findFoods('mung beans')[0]!.id).toBe('monggo-cooked');
    // Whole words come before beginnings, and a food before what is packed in it.
    expect(findFoods('egg').map((f) => f.id).slice(0, 3)).toEqual(['egg-boiled', 'egg-fried', 'egg']);
    expect(findFoods('oil')[0]!.id).toBe('oil');
    expect(findFoods('sweet potato')[0]!.id).toBe('sweet-potato-cooked');
    expect(findFoods('gata')[0]!.id).toBe('coconut-milk');
    expect(findFoods('egg').some((f) => f.id === 'eggplant')).toBe(true);
    expect(findFoods('  ')).toEqual([]);
    expect(findFoods('zzz')).toEqual([]);
  });

  it('reads amounts as typed or said', () => {
    const read = (text: string) => readFoods(text).map((p) => [p.food?.id, p.grams]);
    expect(read('2 eggs and 1 cup rice')).toEqual([['egg-boiled', 100], ['rice-cooked', 158]]);
    expect(read('150g chicken breast, half cup rice')).toEqual([['chicken-breast-cooked', 150], ['rice-cooked', 79]]);
    expect(read('dalawang itlog\n0.5 kg tilapia')).toEqual([['egg-boiled', 100], ['tilapia-cooked', 500]]);
    expect(read('banana')).toEqual([['banana', 118]]);
    expect(read('1 egg and an apple')).toEqual([['egg-boiled', 50], ['apple', 182]]);
    expect(read('two eggs, ampalaya')).toEqual([['egg-boiled', 100], ['ampalaya', 124]]);
    expect(read('1/2 cup rice')).toEqual([['rice-cooked', 79]]);
    expect(read('1 1/2 cups of rice')).toEqual([['rice-cooked', 237]]);
    expect(read('1½ cups rice, 1,5 cups rice, half a cup of rice')).toEqual([['rice-cooked', 237], ['rice-cooked', 237], ['rice-cooked', 79]]);
    // A spoon or a cup is turned into the measure the food has.
    expect(read('1 tbsp milk')[0]![1]).toBeCloseTo(15.25);
    expect(read('1 tbsp sugar')[0]![1]).toBeCloseTo(12.6);
    // What is only the start of a word is offered while typing, but never logged by itself.
    expect(read('2 eggs and wat')[1]).toEqual([undefined, 0]);
    expect(read('2 eggs and water')[1]).toEqual([undefined, 0]);
    expect(read('sardines in oil')).toEqual([['sardines-oil', 92]]);
    expect(readFoods('two eggs')[0]).toMatchObject({ name: 'eggs', counted: true });
    expect(readFoods('eggs')[0]!.counted).toBe(false);
    expect(read('2 spaceships')).toEqual([[undefined, 0]]);
    expect(portionOf(foodById('egg-boiled')!, 100)).toMatchObject({ kcal: 155, proteinG: 13 });
  });

  it('knows which meal an hour belongs to', () => {
    expect([5, 12, 15, 19, 23].map(slotAt)).toEqual(['breakfast', 'lunch', 'snack', 'dinner', 'snack']);
  });
});

describe('recipes', () => {
  it('are fifteen, with every ingredient known and sensible numbers', () => {
    expect(RECIPES).toHaveLength(15);
    for (const recipe of RECIPES) {
      for (const [id] of recipe.needs) expect(foodById(id) || isPinch(id), id).toBeTruthy();
      const n = nutritionOf(recipe);
      expect(n.kcal, recipe.name).toBeGreaterThan(400);
      expect(n.kcal, recipe.name).toBeLessThan(900);
      expect(recipe.steps.length).toBeGreaterThan(2);
    }
    expect(INGREDIENTS.every((id) => foodById(id))).toBe(true);
  });
});

describe('ideas', () => {
  it('put what can be cooked now first, and say why', () => {
    const [best] = ideas(have(bare(), needed('tinola')), TODAY);
    expect(best).toMatchObject({ recipe: { id: 'tinola' }, missing: [], over: false });
    expect(best!.why).toContain('You have everything.');
  });

  it('use what goes off first', () => {
    const data = have(bare(), ['ampalaya'], addDays(TODAY, -4));
    expect(ideas(data, TODAY)[0]).toMatchObject({ recipe: { id: 'ampalaya' }, why: expect.stringContaining('Uses your ampalaya before it spoils.') });
  });

  it('never show a kind of food that is avoided, however well it fits', () => {
    const data = apply(have(bare(), needed('ginataang-sitaw')), { type: 'settings.update', patch: { avoid: ['shellfish', 'fish'] } });
    const shown = ideas(data, TODAY);
    expect(shown.length).toBeGreaterThan(0);
    for (const { recipe } of shown) expect([...recipeKinds(recipe)].filter((k) => k === 'fish' || k === 'shellfish'), recipe.name).toEqual([]);
    // Fish sauce counts too, though it has no numbers.
    expect(shown.some(({ recipe }) => recipe.id === 'tinola')).toBe(false);
  });

  it('put a dish that costs more than the budget behind, and never call an unpriced one cheap or dear', () => {
    const all = needed('tinola');
    let data = apply(have(bare(), all), { type: 'kitchen.set', items: all.map((id) => ({ id, pricePerKg: 1000, pricedOn: TODAY })) });
    data = apply(data, { type: 'settings.update', patch: { servingBudget: 50 } });
    expect(ideas(data, TODAY)[0]!.recipe.id).not.toBe('tinola');
    expect(ideas(data, TODAY).find((i) => i.recipe.id === 'tinola')).toMatchObject({ over: true });
    expect(ideas(data, TODAY).filter((i) => i.cost.priced < i.cost.of).every((i) => !i.over)).toBe(true);
  });

  it('add up a cost from what was paid, with the day of the oldest price', () => {
    const data = apply(bare(), { type: 'kitchen.set', items: [{ id: 'egg', pricePerKg: 180, pricedOn: '2026-03-01' }, { id: 'rice', pricePerKg: 50, pricedOn: '2026-03-10' }] });
    expect(costOf(recipeById('tortang-talong')!, kitchenOf(data))).toEqual({ pesos: 21, priced: 2, of: 5, oldest: '2026-03-01' });
  });

  it('leave out what was turned down today, and bring it back later', () => {
    const data = apply(have(bare(), needed('tinola')), { type: 'kitchen.set', items: [{ id: 'recipe:tinola', no: TODAY }] });
    expect(ideas(data, TODAY).some((i) => i.recipe.id === 'tinola')).toBe(false);
    expect(ideas(data, addDays(TODAY, 1)).some((i) => i.recipe.id === 'tinola')).toBe(true);
  });

  it('do not look at missed workouts', () => {
    const data = have(bare(), needed('monggo'));
    const trained = { ...data, body: { ...data.body, sessions: seed().body.sessions, fuelDays: data.body.fuelDays } };
    expect(ideas(trained, TODAY)).toEqual(ideas(data, TODAY));
  });
});

describe('what was learned', () => {
  const thrice = (data: AppData, name = 'Tapsilog') => [1, 2, 3].reduce((d, i) => meal(d, name, addDays(TODAY, -i), { slot: 'breakfast' }), data);

  it('is a meal once it was logged three times, until the person says it is wrong', () => {
    expect(usualMeals(meal(bare(), 'Tapsilog', TODAY, { slot: 'breakfast' }), TODAY)).toEqual([]);
    const data = thrice(bare());
    expect(usualMeals(data, TODAY)).toMatchObject([{ slot: 'breakfast', times: 3, meal: { name: 'Tapsilog' } }]);
    expect(learned(data, TODAY)[0]).toMatchObject({ text: 'Breakfast is often Tapsilog', why: '3 times in 4 weeks' });
    const wrong = apply(data, { type: 'kitchen.set', items: [{ id: 'usual:breakfast', no: TODAY }] });
    expect(learned(wrong, TODAY)).toEqual([]);
    expect(learned(data, addDays(TODAY, 40))).toEqual([]);
  });

  it('counts how often the person trains and what is usually missed, over full weeks only', () => {
    const empty = bare();
    expect(learned(empty, TODAY)).toEqual([]);
    let data = empty;
    // Every Monday for four full weeks, and nothing else.
    const monday = data.body.split.find((s) => s.weekday === 1 && s.type === 'lift')!;
    for (let week = 1; week <= 4; week += 1) data = apply(data, { type: 'workout.complete', splitId: monday.id, sessionType: 'lift', title: monday.title, sets: [], durationMin: 40, date: addDays('2026-03-09', -7 * week) });
    const said = learned(data, TODAY);
    expect(said).toContainEqual(expect.objectContaining({ id: 'train:often', text: 'You train about 1 day a week', why: '4 days in 4 weeks' }));
    expect(said.some((l) => l.id === `train:${monday.id}`)).toBe(false);
    expect(said.find((l) => l.text.endsWith('rarely happens'))).toMatchObject({ why: 'Done 0 of the last 4 weeks' });
  });

  it('changes no workout, plan or target', () => {
    const data = thrice(bare());
    const before = JSON.stringify(data);
    learned(data, TODAY);
    ideas(data, TODAY);
    expect(JSON.stringify(data)).toBe(before);
  });
});

describe('saving food', () => {
  it('keeps carbs, fat, the meal and the recipe, and a change can take the optional ones away', () => {
    let data = meal(bare(), 'Tinola', TODAY, { carbsG: 60, fatG: 0, slot: 'lunch', recipeId: 'tinola' });
    const [saved] = data.body.meals;
    expect(saved).toMatchObject({ carbsG: 60, fatG: 0, slot: 'lunch', recipeId: 'tinola' });
    data = apply(data, { type: 'meal.edit', mealId: saved!.id, name: 'Tinola', kcal: 400, proteinG: 30, slot: 'dinner' });
    expect(data.body.meals[0]).toEqual({ id: saved!.id, date: TODAY, at: saved!.at, name: 'Tinola', kcal: 400, proteinG: 30, slot: 'dinner', recipeId: 'tinola' });
    expect(run(data, { type: 'meal.log', name: 'x', kcal: 1, proteinG: 1, fatG: -1 }).ok).toBe(false);
  });

  it('keeps, changes and removes a food of the person\u2019s own', () => {
    let data = apply(bare(), { type: 'food.save', food: { name: ' Halo-halo ', kcal: 300, proteinG: 5 } });
    const own = data.body.usuals.at(-1)!;
    expect(own).toMatchObject({ name: 'Halo-halo', kcal: 300 });
    data = apply(data, { type: 'food.save', food: { ...own, kcal: 350 } });
    expect(data.body.usuals.at(-1)).toEqual({ ...own, kcal: 350 });
    data = apply(data, { type: 'food.remove', foodId: own.id });
    expect(data.body.usuals.some((u) => u.id === own.id)).toBe(false);
    expect(run(data, { type: 'food.remove', foodId: own.id })).toMatchObject({ ok: false, error: { code: 'not_found' } });
  });

  it('keeps one row for each ingredient, field by field', () => {
    let data = apply(bare(), { type: 'kitchen.set', items: [{ id: 'egg', buy: true, pricePerKg: 180, pricedOn: TODAY }] });
    data = apply(data, { type: 'kitchen.set', items: [{ id: 'egg', have: TODAY, buy: null }] });
    expect(data.body.kitchen).toEqual([{ id: 'egg', have: TODAY, pricePerKg: 180, pricedOn: TODAY }]);
    for (const bad of [{ id: 'egg', have: addDays(TODAY, 1) }, { id: 'egg', pricePerKg: 0 }, { id: '' }]) expect(run(data, { type: 'kitchen.set', items: [bad] }).ok).toBe(false);
  });

  it('upgrades data from before the kitchen, and keeps everything in it', () => {
    const old = seed();
    const { kitchen: _, ...body } = old.body;
    // To the kitchen's own version: sample-leaves.test.ts has the one after it, which takes the sample out.
    const next = migrate(8, { ...old, body } as AppData, 9)!;
    expect(isAppData(next)).toBe(true);
    expect(next).toEqual(old);
  });

  it('upgrades a version 8 database in place: every row stays, a full copy is set aside, and it happens once', async () => {
    const store = new MemoryStore();
    // Without what only the sample had, so that no later step takes anything out.
    const own = () => ({ ...seed(), core: { ...seed().core, devices: [], vault: [], telemetry: [] } });
    const open = () => new DeviceAdapter({ store, seed: own, small: new MemoryStorage(), now: () => NOW });
    const eight = open();
    await eight.dispatch({ type: 'meal.log', name: 'From before', kcal: 612.5, proteinG: 33.3 });
    await eight.dispatch({ type: 'note.capture', text: 'typed before', source: 'text' });
    const before = structuredClone((await eight.load()).data);
    store.now = { version: 8, rev: store.now!.rev };
    // In order. The upgrade writes them again and numbers them from the start.
    const rows = async () => (await store.read()).rows.map(({ c, v }) => ({ c, v }));
    const held = await rows();

    const { data, status } = await open().load();
    expect(status).toEqual({ state: 'ok' });
    expect(data).toEqual(before);
    expect(await rows()).toEqual(held);
    expect(store.now).toMatchObject({ version: SCHEMA_VERSION });
    expect(store.asides).toMatchObject([{ reason: 'upgraded' }]);
    expect(readBackup(store.asides[0]!.text)).toMatchObject({ ok: true, data: before });
    await open().load();
    expect(store.asides).toHaveLength(1);
  });

  it('checks targets, the budget and what to avoid', () => {
    for (const patch of [{ kcalTargets: { rest: 100, moderate: 2000, heavy: 2400 } }, { servingBudget: -1 }, { avoid: ['stone'] as never }]) expect(run(bare(), { type: 'settings.update', patch }).ok).toBe(false);
  });
});

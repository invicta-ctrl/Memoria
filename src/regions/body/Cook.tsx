// Cook: the best idea for today with its reason and cost, two more, and one recipe with its steps.
import { useState, type FormEvent, type ReactNode } from 'react';
import { Button, buttonVariants, GroupedList, GroupedRow, TextField } from '../../components';
import { BackIcon, CheckIcon, PlusIcon, TimerIcon } from '../../components/icons';
import { href, navigate } from '../../core/router';
import { FOOD_KINDS, type AppData, type DayKey, type FoodKind } from '../../core/types';
import { bought, costLine, costOf, ideas, kitchenOf, list, slotAt } from './cooking';
import { foodById, ingredientName, isPinch } from './foods';
import { PotIcon, SlidersIcon } from './icons';
import { shortDate, typed } from './logic';
import { nutritionOf, recipeById, type Recipe } from './recipes';
import { Choices, Outcome, useSend } from './send';

export function Page({ title, back, children }: { title: string; back: [href: string, label: string]; children: ReactNode }) {
  return (
    <div className="body-builder">
      <header className="page-bar">
        <a className="round" href={back[0]} aria-label={back[1]}><BackIcon size={22} /></a>
        <h1 className="page-bar-title">{title}</h1>
        <span className="body-bar-space" aria-hidden />
      </header>
      {children}
    </div>
  );
}

const KIND_LABELS: Record<FoodKind, string> = { pork: 'Pork', beef: 'Beef', chicken: 'Chicken', fish: 'Fish', shellfish: 'Shellfish', egg: 'Eggs', milk: 'Milk', soy: 'Soy', wheat: 'Wheat', peanut: 'Peanuts' };

function Limits({ data, onDone }: { data: AppData; onDone: () => void }) {
  const { send, status, error, setError } = useSend();
  const [budget, setBudget] = useState(data.settings.servingBudget ? String(data.settings.servingBudget) : '');
  const [avoid, setAvoid] = useState<FoodKind[]>(data.settings.avoid ?? []);
  const save = async (event: FormEvent) => {
    event.preventDefault();
    const servingBudget = budget.trim() ? typed(budget) : 0;
    if (!(servingBudget >= 0)) return setError('Enter the budget in pesos.');
    if (await send({ type: 'settings.update', patch: { servingBudget, avoid } })) onDone();
  };
  return (
    <form className="body-panel" aria-label="Budget and foods to avoid" noValidate onSubmit={(e) => void save(e)}>
      <TextField label="Most to spend on a serving (₱)" inputMode="decimal" placeholder="No limit" value={budget} onChange={(e) => { setBudget(e.target.value); setError(''); }} />
      <Choices label="Never suggest" options={FOOD_KINDS.map((value) => ({ value, label: KIND_LABELS[value] }))} picked={avoid} onPick={setAvoid} many hint="With an allergy, check labels too." />
      <div className="body-buttons">
        <Button type="submit" variant="primary">Save</Button>
        <Button variant="plain" onClick={onDone}>Cancel</Button>
      </div>
      <Outcome status={status} error={error} />
    </form>
  );
}

export function Cook({ data, today }: { data: AppData; today: DayKey }) {
  const { send, status, error, undo } = useSend();
  const [limits, setLimits] = useState(false);
  const all = ideas(data, today);
  const [best, ...rest] = all;
  const home = data.body.kitchen.some((k) => k.have);
  const { servingBudget, avoid = [] } = data.settings;
  const limitLine = [servingBudget ? `₱${servingBudget} a serving` : '', avoid.length ? `No ${avoid.map((k) => KIND_LABELS[k].toLowerCase()).join(', ')}` : ''].filter(Boolean).join('. ') || 'None set';

  return (
    <Page title="Cook" back={[href('body', 'fuel'), 'Back to Eat']}>
      {best ? (
        <section className="body-panel body-idea" aria-labelledby="body-idea">
          <p className="body-note">{best.over ? 'Closest to your budget' : 'Best for today'}</p>
          <h2 className="body-title" id="body-idea">{best.recipe.name}</h2>
          <p className="body-facts num"><span><TimerIcon size={16} />{best.recipe.minutes} min</span><span>{best.nutrition.kcal} kcal</span><span>{best.nutrition.proteinG} g protein</span></p>
          <p className={best.cost.priced ? 'body-heading num' : 'body-note'}>{costLine(best.cost)}</p>
          {best.cost.oldest && <p className="body-note num">Your prices, oldest from {shortDate(best.cost.oldest)}</p>}
          {best.why && <p>{best.why}</p>}
          <div className="body-detail-actions">
            <a className={buttonVariants({ variant: 'primary' })} href={href('body', 'cook', best.recipe.id)}>Cook this</a>
            <Button onClick={() => void send({ type: 'kitchen.set', items: [{ id: `recipe:${best.recipe.id}`, no: today }] }, `${best.recipe.name} is off for today.`, { type: 'kitchen.set', items: [{ id: `recipe:${best.recipe.id}`, no: data.body.kitchen.find((k) => k.id === `recipe:${best.recipe.id}`)?.no ?? null }] })}>Not today</Button>
          </div>
        </section>
      ) : <p className="card body-rest-day">Nothing fits what you avoid. Change it below, or come back tomorrow.</p>}
      <Outcome status={status} error={error} undo={undo} />
      {rest.length > 0 && (
        <GroupedList header="Also good">
          {rest.slice(0, 2).map(({ recipe, cost, missing }) => (
            <GroupedRow key={recipe.id} href={href('body', 'cook', recipe.id)} leading={<span className="row-tile"><PotIcon size={22} /></span>} title={recipe.name} subtitle={<span className="num">{[`${recipe.minutes} min`, cost.priced ? costLine(cost) : '', !missing.length ? 'you have everything' : missing.length <= 3 ? `buy ${list(missing)}` : ''].filter(Boolean).join(', ').replace('About', 'about')}</span>} />
          ))}
        </GroupedList>
      )}
      {!home && <a className={buttonVariants({ block: true })} href={href('body', 'kitchen')}>Say what you have at home</a>}
      {limits ? <Limits data={data} onDone={() => setLimits(false)} /> : (
        <GroupedList>
          <GroupedRow onClick={() => setLimits(true)} leading={<span className="row-tile"><SlidersIcon size={22} /></span>} title="Budget and foods to avoid" trailing="Change" subtitle={<span className="num">{limitLine}</span>} />
        </GroupedList>
      )}
      {rest.length > 2 && (
        <GroupedList header="All dishes">
          {rest.slice(2).sort((a, b) => a.recipe.name.localeCompare(b.recipe.name)).map(({ recipe, nutrition }) => <GroupedRow key={recipe.id} href={href('body', 'cook', recipe.id)} title={recipe.name} subtitle={<span className="num">{recipe.minutes} min, {nutrition.kcal} kcal</span>} />)}
        </GroupedList>
      )}
    </Page>
  );
}

export function RecipeScreen({ data, today, id, onLogged }: { data: AppData; today: DayKey; id: string; onLogged: (message: string) => void }) {
  const recipe = recipeById(id);
  const back: [string, string] = [href('body', 'cook'), 'Back to Cook'];
  if (!recipe) return <Page title="Cook" back={back}><p className="card body-rest-day">That dish is no longer here.</p></Page>;
  return <Dish data={data} today={today} recipe={recipe} back={back} onLogged={onLogged} />;
}

function Dish({ data, today, recipe, back, onLogged }: { data: AppData; today: DayKey; recipe: Recipe; back: [string, string]; onLogged: (message: string) => void }) {
  const { send, status, error } = useSend();
  const [servings, setServings] = useState(1);
  const kitchen = kitchenOf(data);
  const nutrition = nutritionOf(recipe);
  const cost = costOf(recipe, kitchen);
  const missing = recipe.needs.map(([need]) => need).filter((need) => !isPinch(need) && !kitchen.get(bought(need))?.have);
  const unlisted = missing.filter((need) => !kitchen.get(bought(need))?.buy);

  const eaten = async () => {
    if (await send({ type: 'meal.log', name: recipe.name, ...nutrition, recipeId: recipe.id, slot: slotAt(new Date().getHours()), date: today })) {
      onLogged(`${recipe.name} logged.`);
      navigate(href('body', 'fuel'), { replace: true });
    }
  };
  const amount = (id: string, grams: number) => {
    const food = foodById(id);
    if (!grams || !food) return 'To taste';
    const pieces = (grams * servings) / food.grams;
    const whole = ['egg', 'clove'].includes(food.measure) && Number.isInteger(pieces);
    return whole ? `${pieces} ${food.measure}${pieces === 1 ? '' : 's'}` : `${grams * servings} g`;
  };

  return (
    <Page title="Recipe" back={back}>
      <section className="body-panel" aria-labelledby="body-dish">
        <h2 className="body-title" id="body-dish">{recipe.name}</h2>
        <dl className="body-stats">
          {([['Minutes', recipe.minutes], ['Calories', nutrition.kcal], ['Protein', `${nutrition.proteinG} g`]] as const).map(([name, value]) => <div key={name}><dt>{name}</dt><dd className="num">{value}</dd></div>)}
        </dl>
        <p className="body-note num">For one serving. {costLine(cost)}.</p>
        <Button variant="primary" block onClick={() => void eaten()}><CheckIcon size={18} />I ate this</Button>
      </section>
      <Outcome status={status} error={error} />
      <section className="body-panel" aria-labelledby="body-needs">
        <div className="body-line">
          <h2 className="body-heading" id="body-needs">Ingredients</h2>
          <span className="body-servings">
            <Button aria-label="Fewer servings" disabled={servings === 1} onClick={() => setServings(servings - 1)}>−</Button>
            <span className="num" aria-live="polite">{servings} {servings === 1 ? 'serving' : 'servings'}</span>
            <Button aria-label="More servings" disabled={servings === 12} onClick={() => setServings(servings + 1)}>+</Button>
          </span>
        </div>
        <ul className="body-needs">
          {recipe.needs.map(([need, grams]) => {
            const have = isPinch(need) || kitchen.get(bought(need))?.have;
            return <li key={need} data-have={have || undefined}>{have ? <CheckIcon size={16} /> : <i aria-hidden />}<span>{ingredientName(need)}{!have && <span className="visually-hidden">, not at home</span>}</span><span className="num">{amount(need, grams)}</span></li>;
          })}
        </ul>
        {unlisted.length > 0 && <Button block onClick={() => void send({ type: 'kitchen.set', items: [...new Set(unlisted.map(bought))].map((item) => ({ id: item, buy: true })) }, 'Added to your shopping list.')}><PlusIcon size={18} />Add what’s missing to the list</Button>}
      </section>
      <section className="body-panel" aria-labelledby="body-steps">
        <h2 className="body-heading" id="body-steps">Steps</h2>
        <ol className="body-steps">{recipe.steps.map((step) => <li key={step}>{step}</li>)}</ol>
      </section>
    </Page>
  );
}

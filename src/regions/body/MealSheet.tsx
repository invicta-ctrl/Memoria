// One sheet to log food: search the list, type or say several at once, or give only the numbers. It also changes a meal.
import { useState, type FormEvent } from 'react';
import { Button, GroupedList, GroupedRow, SegmentedControl, Sheet, Switch, TextField } from '../../components';
import { PlusIcon } from '../../components/icons';
import type { Command, MealFields } from '../../core/commands';
import { MEAL_SLOTS, type AppData, type DayKey, type MealEntry, type MealSlot, type MealUsual } from '../../core/types';
import { findFoods, portionOf, readFoods, SLOT_NAMES, slotOf } from './cooking';
import type { Food } from './foods';
import { typed } from './logic';
import { nutritionOf, RECIPES } from './recipes';
import { Outcome, useSend } from './send';

const SLOTS = MEAL_SLOTS.map((value) => ({ value, label: value === 'snack' ? 'Snack' : SLOT_NAMES[value] }));
const SHOWN = 8;
const facts = ({ kcal, proteinG }: { kcal: number; proteinG: number }) => <span className="num">{kcal} kcal, {proteinG} g protein</span>;

interface Numbers { name: string; kcal: string; proteinG: string; carbsG: string; fatG: string }
const text = (n?: number) => (n === undefined ? '' : String(n));

export function MealSheet({ data, today, meal, slot: asked, open, onClose, onSaved }: { data: AppData; today: DayKey; meal?: MealEntry; slot: MealSlot; open: boolean; onClose: () => void; onSaved: (message: string, takeBack?: Command) => void }) {
  const { send, status, error, setError, undo } = useSend();
  const [slot, setSlot] = useState<MealSlot>(meal ? slotOf(meal) : asked);
  const [query, setQuery] = useState('');
  const [food, setFood] = useState<Food | null>(null);
  const [grams, setGrams] = useState('');
  const [numbers, setNumbers] = useState<Numbers | null>(meal ? { name: meal.name, kcal: text(meal.kcal), proteinG: text(meal.proteinG), carbsG: text(meal.carbsG), fatG: text(meal.fatG) } : null);
  const [keep, setKeep] = useState(false);
  /** The food of the person's own that is being changed, not logged. */
  const [mine, setMine] = useState<MealUsual | null>(null);
  const [part, setPart] = useState('');
  const [saving, setSaving] = useState(false);

  /** Saves the meals and closes. With words left over that name no known food, the sheet stays open to find those. */
  const log = async (meals: (MealFields & { usualId?: string; recipeId?: string })[], said: string, rest = '') => {
    if (saving) return;
    setSaving(true);
    let ok = true;
    for (const one of meals) ok = ok && await send({ type: 'meal.log', ...one, slot, date: today });
    setSaving(false);
    if (!ok) return;
    if (!rest) return onSaved(`${said} logged.`);
    setQuery(rest);
    setPart(`${said} logged. Now find the rest.`);
  };

  const words = query.trim().toLowerCase();
  const has = (name: string, sought = words) => sought.split(/\s+/).every((w) => name.toLowerCase().includes(w));
  const several = readFoods(query);
  // "2 eggs" is one food with an amount: what is looked for is "eggs", and each food found shows that amount.
  const one = several.length === 1 && several[0]!.counted ? several[0]! : null;
  const sought = one ? one.name.toLowerCase() : words;
  const known = several.length > 1 ? several.flatMap(({ food: f, grams: g }) => (f ? [portionOf(f, g)] : [])) : [];
  const unknown = several.filter((said) => !said.food).map((said) => said.text);
  const own = data.body.usuals.filter((u) => has(u.name, sought));
  const dishes = words ? RECIPES.filter((r) => has(r.name, sought)) : [];
  const found = words && !known.length ? findFoods(sought) : [];
  const gramsOf = (f: Food) => (one ? one.gramsOf(f) : f.grams);

  const pick = (next: Food) => {
    setPart('');
    setFood(next);
    setGrams(String(Math.round(gramsOf(next))));
  };
  const change = (own: MealUsual) => {
    setPart('');
    setMine(own);
    setNumbers({ name: own.name, kcal: text(own.kcal), proteinG: text(own.proteinG), carbsG: text(own.carbsG), fatG: text(own.fatG) });
  };
  const toSearch = () => {
    setNumbers(null);
    setMine(null);
    setError('');
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const n = numbers!;
    const amount = (value: string) => (value.trim() ? typed(value) : undefined);
    const fields = { name: n.name, kcal: typed(n.kcal), proteinG: amount(n.proteinG) ?? 0, carbsG: amount(n.carbsG), fatG: amount(n.fatG) };
    if (!n.name.trim() || !(fields.kcal >= 0)) return setError('Give it a name and its calories.');
    if (meal) {
      if (await send({ type: 'meal.edit', mealId: meal.id, ...fields, slot })) onSaved(`${n.name.trim()} updated.`);
      return;
    }
    if (mine) {
      if (await send({ type: 'food.save', food: { id: mine.id, ...fields } }, `${n.name.trim()} updated.`)) toSearch();
      return;
    }
    if (keep && !(await send({ type: 'food.save', food: fields }))) return;
    await log([fields], n.name.trim());
  };

  const portion = food && portionOf(food, Number(grams) > 0 ? Number(grams) : 0);

  return (
    <Sheet open={open} onOpenChange={(next) => { if (!next) onClose(); }} title={meal ? 'Change meal' : mine ? 'Change my food' : 'Log food'}>
      <div className="body-column">
        {!mine && <SegmentedControl label="Meal" options={SLOTS} value={slot} onChange={setSlot} />}
        {numbers ? (
          <form className="body-column" noValidate onSubmit={(e) => void save(e)}>
            <TextField label="Name" value={numbers.name} onChange={(e) => { setNumbers({ ...numbers, name: e.target.value }); setError(''); }} />
            <div className="body-pair">
              {([['kcal', 'Calories'], ['proteinG', 'Protein (g)'], ['carbsG', 'Carbs (g)'], ['fatG', 'Fat (g)']] as const).map(([key, label]) => (
                <TextField key={key} label={label} inputMode="decimal" placeholder={key === 'kcal' ? undefined : 'Optional'} value={numbers[key]} onChange={(e) => { setNumbers({ ...numbers, [key]: e.target.value }); setError(''); }} />
              ))}
            </div>
            {!meal && !mine && <Switch label="Keep in my foods" checked={keep} onCheckedChange={setKeep} />}
            <Button type="submit" variant="primary" block disabled={saving}>{meal || mine ? 'Save changes' : 'Log it'}</Button>
            {meal
              ? <Button variant="plain" block onClick={() => void send({ type: 'meal.remove', mealId: meal.id }).then((ok) => {
                if (!ok) return;
                const { id: _, at: _at, ...kept } = meal;
                onSaved(`${meal.name} removed.`, { type: 'meal.log', ...kept, slot: slotOf(meal) });
              })}>Remove this meal</Button>
              : <Button variant="plain" block onClick={toSearch}>Back to search</Button>}
            {mine && <Button variant="plain" block onClick={() => {
              const { id: _, ...kept } = mine;
              void send({ type: 'food.remove', foodId: mine.id }, `${mine.name} is off your foods. Logged meals stay.`, { type: 'food.save', food: kept }).then((ok) => { if (ok) toSearch(); });
            }}>Remove from my foods</Button>}
          </form>
        ) : food && portion ? (
          <form className="body-column" noValidate onSubmit={(e) => { e.preventDefault(); if (!(Number(grams) > 0 && Number(grams) <= 5000)) return setError('Enter the grams, up to 5,000.'); void log([{ name: food.name, kcal: portion.kcal, proteinG: portion.proteinG, carbsG: portion.carbsG, fatG: portion.fatG }], food.name); }}>
            <div className="body-panel">
              <h3 className="body-heading">{food.name}</h3>
              <p className="num">{portion.kcal} kcal, {portion.proteinG} g protein</p>
              <p className="body-note num">{portion.carbsG} g carbs, {portion.fatG} g fat</p>
            </div>
            <TextField label="Grams" inputMode="decimal" value={grams} hint={`1 ${food.measure} is about ${Math.round(food.grams)} g.`} onChange={(e) => { setGrams(e.target.value.replace(',', '.')); setError(''); }} />
            <div className="body-buttons">
              {[0.5, 1, 2].map((n) => <Button key={n} onClick={() => setGrams(String(Math.round(food.grams * n)))}>{n === 0.5 ? 'Half a' : n} {food.measure}{n === 2 ? 's' : ''}</Button>)}
            </div>
            <Button type="submit" variant="primary" block disabled={saving}>Log it</Button>
            <Button variant="plain" block onClick={() => setFood(null)}>Back to search</Button>
          </form>
        ) : (
          <>
            <TextField data-first-focus label="What did you eat?" autoComplete="off" enterKeyHint="search" placeholder="2 eggs, 1 cup rice" value={query} onChange={(e) => { setQuery(e.target.value); setPart(''); setError(''); }} />
            <p className="body-note" role="status">{part}</p>
            {known.length > 0 && (
              <>
                <GroupedList>
                  {several.map(({ text: said, food: f, grams: g }, i) => { const p = f && portionOf(f, g); return <GroupedRow key={i} title={p ? p.name : said} subtitle={p ? <span className="num">{p.amount}, {p.kcal} kcal</span> : 'Not on the list'} />; })}
                </GroupedList>
                <Button variant="primary" block disabled={saving} onClick={() => void log(known.map(({ amount: _, ...p }) => p), known.length === 1 ? known[0]!.name : `${known.length} foods`, unknown.join(', '))}>{unknown.length ? `Log ${known.length} of ${several.length}` : `Log all ${known.length}`}</Button>
              </>
            )}
            {own.length > 0 && (
              <GroupedList header="My foods">
                {own.slice(0, words ? SHOWN : 20).map((u) => <GroupedRow key={u.id} leading={<PlusIcon size={20} />} title={u.name} subtitle={facts(u)} onClick={() => void log([{ name: u.name, kcal: u.kcal, proteinG: u.proteinG, carbsG: u.carbsG, fatG: u.fatG, usualId: u.id }], u.name)} action={<Button variant="plain" aria-label={`Edit ${u.name}`} onClick={() => change(u)}>Edit</Button>} />)}
              </GroupedList>
            )}
            {dishes.length > 0 && (
              <GroupedList header="Dishes">
                {dishes.map((r) => { const n = nutritionOf(r); return <GroupedRow key={r.id} leading={<PlusIcon size={20} />} title={r.name} subtitle={facts(n)} onClick={() => void log([{ name: r.name, ...n, recipeId: r.id }], r.name)} />; })}
              </GroupedList>
            )}
            {found.length > 0 && (
              <GroupedList header="Food list">
                {found.slice(0, SHOWN).map((f) => { const p = portionOf(f, gramsOf(f)); return <GroupedRow key={f.id} title={f.name} subtitle={<span className="num">{one ? p.amount : `1 ${f.measure}`}, {p.kcal} kcal</span>} onClick={() => pick(f)} />; })}
              </GroupedList>
            )}
            {words && !known.length && !own.length && !dishes.length && !found.length && <p className="body-note">Not on the list. Add it with its numbers.</p>}
            <Button block onClick={() => setNumbers({ name: known.length ? '' : (one?.name ?? query).trim(), kcal: '', proteinG: '', carbsG: '', fatG: '' })}><PlusIcon size={18} />Add my own food</Button>
          </>
        )}
        <Outcome status={status} error={error} undo={undo} />
      </div>
    </Sheet>
  );
}

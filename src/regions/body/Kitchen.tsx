// Kitchen: what to buy, what is at home, and what each thing cost, in the person's own prices.
import { useState, type FormEvent } from 'react';
import { Button, GroupedList, GroupedRow, SelectField, Sheet, TextField } from '../../components';
import { CheckIcon } from '../../components/icons';
import { href } from '../../core/router';
import type { AppData, DayKey, KitchenItem } from '../../core/types';
import { atHome, kitchenOf, usedUp } from './cooking';
import { Page } from './Cook';
import { foodById, ingredientName } from './foods';
import { shortDate, typed } from './logic';
import { FRESH, INGREDIENTS } from './recipes';
import { Choices, Outcome, useSend } from './send';

const pesos = (n: number) => `₱${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
/** Sold by the piece, so its price is asked that way too. */
const BY_PIECE = ['egg', 'sayote', 'eggplant', 'ampalaya'];
const priceLine = (item?: KitchenItem) => (item?.pricePerKg ? `${pesos(item.pricePerKg)} a kg${item.pricedOn ? `, ${shortDate(item.pricedOn)}` : ''}` : 'No price yet');

function Price({ id, item, today, open, onClose }: { id: string; item?: KitchenItem; today: DayKey; open: boolean; onClose: (saved: boolean) => void }) {
  const { send, status, error, setError } = useSend();
  const food = foodById(id)!;
  const piece = BY_PIECE.includes(id);
  const [paid, setPaid] = useState('');
  const [amount, setAmount] = useState('1');
  const [unit, setUnit] = useState<'kg' | 'g' | 'piece'>(piece ? 'piece' : 'kg');
  const save = async (event: FormEvent) => {
    event.preventDefault();
    const [cost, n] = [typed(paid), typed(amount)];
    if (!(cost > 0 && n > 0)) return setError('Enter what you paid and for how much.');
    const kg = unit === 'kg' ? n : unit === 'g' ? n / 1000 : (n * food.grams) / 1000;
    if (await send({ type: 'kitchen.set', items: [{ id, pricePerKg: Math.round((cost / kg) * 100) / 100, pricedOn: today }] })) onClose(true);
  };
  return (
    <Sheet open={open} onOpenChange={(next) => { if (!next) onClose(false); }} title={ingredientName(id)} description={priceLine(item)}>
      <form className="body-column" noValidate onSubmit={(e) => void save(e)}>
        <TextField data-first-focus label="You paid (₱)" inputMode="decimal" value={paid} onChange={(e) => { setPaid(e.target.value); setError(''); }} />
        <div className="body-pair">
          <TextField label="For" inputMode="decimal" value={amount} onChange={(e) => { setAmount(e.target.value); setError(''); }} />
          <SelectField label="Unit" value={unit} onChange={(e) => setUnit(e.target.value as typeof unit)}>
            <option value="kg">kg</option>
            <option value="g">g</option>
            {piece && <option value="piece">pieces</option>}
          </SelectField>
        </div>
        <Button type="submit" variant="primary" block>Save price</Button>
        <Outcome status={status} error={error} />
      </form>
    </Sheet>
  );
}

export function Kitchen({ data, today }: { data: AppData; today: DayKey }) {
  const { send, status, error } = useSend();
  const [pricing, setPricing] = useState<{ id: string; open: boolean } | null>(null);
  const kitchen = kitchenOf(data);
  const known = INGREDIENTS.filter((id) => foodById(id));
  const buy = known.filter((id) => kitchen.get(id)?.buy);
  const have = known.filter((id) => kitchen.get(id)?.have);
  const option = (id: string) => ({ value: id, label: ingredientName(id) });
  const byName = (a: string, b: string) => ingredientName(a).localeCompare(ingredientName(b));

  // Choices hands back the whole list, so only what changed is saved.
  const change = (group: string[]) => (next: string[]) => {
    const items = group.flatMap((id) => (next.includes(id) === have.includes(id) ? [] : [next.includes(id) ? atHome(id, today) : usedUp(id)]));
    if (items.length) void send({ type: 'kitchen.set', items });
  };
  const fresh = known.filter((id) => FRESH.has(id)).sort(byName);
  const shelf = known.filter((id) => !FRESH.has(id)).sort(byName);

  return (
    <Page title="Kitchen" back={[href('body', 'fuel'), 'Back to Eat']}>
      <GroupedList header="To buy">
        {!buy.length && <GroupedRow title="Nothing to buy" subtitle="Recipes add what is missing." />}
        {buy.map((id) => (
          <GroupedRow key={id} title={ingredientName(id)} subtitle={<span className="num">{priceLine(kitchen.get(id))}</span>} onClick={() => setPricing({ id, open: true })} action={<Button aria-label={`Got it: ${ingredientName(id)}`} onClick={() => void send({ type: 'kitchen.set', items: [atHome(id, today)] }, `${ingredientName(id)} is at home.`)}><CheckIcon size={18} />Got it</Button>} />
        ))}
      </GroupedList>
      <Outcome status={status} error={error} />
      <section className="body-panel" aria-label="At home">
        <h2 className="body-heading">At home</h2>
        <Choices label="Fresh" options={fresh.map(option)} picked={have} onPick={change(fresh)} many />
        <Choices label="Keeps longer" options={shelf.map(option)} picked={have} onPick={change(shelf)} many />
      </section>
      {have.length > 0 && (
        <GroupedList header="What you paid" footer="Cook works out the cost of a serving from these.">
          {[...have].sort(byName).map((id) => <GroupedRow key={id} trailing={kitchen.get(id)?.pricePerKg ? 'Change' : 'Add'} title={ingredientName(id)} subtitle={<span className="num">{priceLine(kitchen.get(id))}</span>} onClick={() => setPricing({ id, open: true })} />)}
        </GroupedList>
      )}
      {pricing && <Price key={pricing.id} id={pricing.id} item={kitchen.get(pricing.id)} today={today} open={pricing.open} onClose={() => setPricing({ ...pricing, open: false })} />}
    </Page>
  );
}

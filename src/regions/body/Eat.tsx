// Eat: what is left today, one button to log, the day's meals, and the ways to Cook, the kitchen and what was learned.
import { useState } from 'react';
import { Button, buttonVariants, GroupedList, GroupedRow, Meter, SegmentedControl } from '../../components';
import { PlusIcon } from '../../components/icons';
import { fuelTarget, fuelTotals, hasTargets, kcalFor } from '../../core/rules';
import { href } from '../../core/router';
import { MEAL_SLOTS, type AppData, type DayIntensity, type DayKey } from '../../core/types';
import { SLOT_NAMES, slotAt, slotOf } from './cooking';
import { BasketIcon, DropIcon, LearnedIcon, PotIcon, SLOT_ICONS } from './icons';
import { learned, usualMeals } from './learn';
import { Outcome, useSend } from './send';
import { Bars, letter, Top } from './charts';
import { dayName } from './plan';
import { proteinWeek } from './progress';
import { Ring } from '../rhythm/parts/Ring';
import { Targets } from './Targets';

const DAYS: DayIntensity[] = ['rest', 'moderate', 'heavy'];
const DAY_LABELS: Record<DayIntensity, string> = { rest: 'Rest', moderate: 'Moderate', heavy: 'Heavy' };

export function Eat({ data, today }: { data: AppData; today: DayKey }) {
  const { send, status, error } = useSend();
  const [setting, setSetting] = useState(false);
  const targets = hasTargets(data.settings);
  const intensity = data.body.fuelDays.find((f) => f.date === today)?.intensity ?? 'rest';
  const total = fuelTotals(data, today);
  const meals = data.body.meals.filter((m) => m.date === today);
  const next = slotAt(new Date().getHours());
  const usual = usualMeals(data, today).find((u) => u.slot === next && !meals.some((m) => slotOf(m) === next));
  // One without a target or with another unit is still counted in Rhythm, only not from here.
  const water = data.rhythm.habits.find((h) => h.icon === 'drop' && h.target && !h.archivedOn);
  const drunk = water ? data.rhythm.logs.find((l) => l.habitId === water.id && l.date === today)?.amount ?? 0 : 0;
  const home = data.body.kitchen.filter((k) => k.have).length;
  const buy = data.body.kitchen.filter((k) => k.buy).length;
  const noticed = learned(data, today).length;
  const target = fuelTarget(data, today);
  const left = target - total.kcal;
  const goal = data.settings.proteinTargetG;
  const protein = proteinWeek(data, today);

  return (
    <div className="body-grid body-eat">
      <div className="body-column">
        <a className={buttonVariants({ variant: 'primary', block: true, className: 'body-main' })} href={href('body', 'fuel', 'log', next)}><PlusIcon size={20} />Log {next === 'snack' ? 'food' : next}</a>
        {usual && (
          <Button block onClick={() => void send({ type: 'meal.log', name: usual.meal.name, kcal: usual.meal.kcal, proteinG: usual.meal.proteinG, carbsG: usual.meal.carbsG, fatG: usual.meal.fatG, recipeId: usual.meal.recipeId, slot: next, date: today }, `${usual.meal.name} logged.`)}>
            Same as usual: {usual.meal.name}
          </Button>
        )}
        {setting ? <Targets settings={data.settings} onDone={() => setSetting(false)} /> : targets ? (
          <section className="body-panel body-fuel" aria-label="Fuel left today">
            <Top title="Fuel today" aside={`Target ${target.toLocaleString('en-US')} kcal`} />
            <Ring size={216} width={16} share={target > 0 ? total.kcal / target : 0} className="is-mark">
              <span className="body-ring"><span className="hero-number">{Math.abs(left).toLocaleString('en-US')}<small> kcal {left < 0 ? 'over' : 'left'}</small></span></span>
            </Ring>
            <SegmentedControl label="Kind of day" options={DAYS.map((d) => ({ value: d, label: DAY_LABELS[d] }))} value={intensity} onChange={(d) => void send({ type: 'fuel.setIntensity', intensity: d, date: today }, `${DAY_LABELS[d]} day, ${kcalFor(data.settings, d)} kcal.`)} />
            <Meter label="Calories" value={total.kcal} max={target} unit="kcal" />
            <Meter label="Protein" value={total.proteinG} max={goal} unit="g" />
            <Button variant="plain" onClick={() => setSetting(true)}>Change targets</Button>
          </section>
        ) : <Button block onClick={() => setSetting(true)}>Set food targets</Button>}
        <Outcome status={status} error={error} />
      </div>
      <div className="body-column">
        {protein.some((p) => p.value !== null) && (
          <section className="body-panel" aria-labelledby="body-protein">
            <Top id="body-protein" title="Protein, last 7 days" aside={goal ? `Goal ${goal} g` : undefined} />
            <Bars label="Protein, last seven days" goal={goal || undefined} max={Math.max(goal * 1.15, ...protein.map((p) => p.value ?? 0))} bars={protein.map(({ day, value }) => ({ key: day, label: letter(day), value, said: `${dayName(day)}, ${value === null ? 'nothing logged' : `${value} g`}` }))} />
          </section>
        )}
        <GroupedList header="Meals">
          {MEAL_SLOTS.flatMap((slot) => {
            const Icon = SLOT_ICONS[slot];
            const own = meals.filter((m) => slotOf(m) === slot);
            const leading = <span className="row-tile"><Icon size={22} /></span>;
            if (!own.length) return [<GroupedRow key={slot} href={href('body', 'fuel', 'log', slot)} leading={leading} title={SLOT_NAMES[slot]} subtitle="Nothing yet" />];
            return own.map((meal) => <GroupedRow key={meal.id} href={href('body', 'meal', meal.id)} leading={leading} title={meal.name} subtitle={<span className="num">{SLOT_NAMES[slot]}, {meal.kcal} kcal, {meal.proteinG} g protein</span>} />);
          })}
        </GroupedList>
        <GroupedList>
          <GroupedRow href={href('body', 'cook')} leading={<span className="row-tile"><PotIcon size={22} /></span>} title="Cook" subtitle={home ? 'Ideas from what you have' : 'Ideas for today'} />
          <GroupedRow href={href('body', 'kitchen')} leading={<span className="row-tile"><BasketIcon size={22} /></span>} title="Kitchen" subtitle={<span className="num">{home || buy ? `${home} at home, ${buy} to buy` : 'Say what you have'}</span>} />
          <GroupedRow href={href('body', 'learned')} leading={<span className="row-tile"><LearnedIcon size={22} /></span>} title="What I’ve learned" subtitle={<span className="num">{noticed ? `${noticed} so far` : 'Nothing yet'}</span>} />
        </GroupedList>
        {water && (
          <GroupedList>
            <GroupedRow leading={<span className="row-tile"><DropIcon size={22} /></span>} title={water.label} subtitle={<span className="num">{drunk} of {water.target} {water.unit}</span>} action={<Button onClick={() => void send({ type: 'habit.add', habitId: water.id, by: water.step ?? 1, date: today })} aria-label={`Add ${water.step ?? 1} ${water.unit}`}><span className="num">+{water.step ?? 1} {water.unit}</span></Button>} />
          </GroupedList>
        )}
      </div>
    </div>
  );
}

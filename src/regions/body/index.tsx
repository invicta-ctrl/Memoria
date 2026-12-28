import { useEffect, useState } from 'react';
import { SegmentedTabs } from '../../components';
import { useAppData } from '../../core/data-context';
import { MEAL_SLOTS, type AppData, type DayKey, type MealSlot } from '../../core/types';
import type { Command } from '../../core/commands';
import { useDraft } from '../../core/drafts';
import { fuelTotals, hasTargets } from '../../core/rules';
import type { RegionProps } from '../../core/regions.manifest';
import { href, navigate } from '../../core/router';
import { useToday } from '../../core/use-today';
import { FuelHero } from './BodyHero';
import { Builder } from './Builder';
import { Cook, RecipeScreen } from './Cook';
import { slotAt } from './cooking';
import { Detail } from './Detail';
import { Eat } from './Eat';
import { Kitchen } from './Kitchen';
import { LearnedScreen } from './LearnedScreen';
import { MealSheet } from './MealSheet';
import { LiftScreen } from './Lift';
import { timeline } from './logic';
import { parseLift, SESSION_DRAFT, written } from './session';
import { ModelPanel } from './ModelPanel';
import { yearSoFar } from './progress';
import { Logger } from './Logger';
import { Outcome } from './send';
import { SessionSheet } from './SessionSheet';
import { Today } from './Today';
import { Train } from './Train';
import './body.css';

type Tab = 'today' | 'train' | 'fuel' | '3d';
/** The addresses that belong to Train without naming it: a run to add and a workout to change. */
const TRAIN = ['train', 'run', 'session'];
/** The food screens that stand alone, with a way back to Eat. */
const FOOD = ['cook', 'kitchen', 'learned'];

const counted = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** The bold second line under the area's name: something true, in a few words. */
function headline(data: AppData, today: DayKey, tab: Tab): string {
  if (tab === 'fuel') {
    const protein = data.settings.proteinTargetG - fuelTotals(data, today).proteinG;
    return !hasTargets(data.settings) ? 'What you ate today' : protein > 0 ? `${protein} g protein to go` : 'Protein done today';
  }
  if (tab === '3d') {
    const { trained } = yearSoFar(data, today);
    return trained ? `${counted(trained, 'day')} trained this year` : 'Your year starts here';
  }
  if (!data.body.workouts.length && (tab === 'train' || !data.body.split.length)) return 'No workouts yet';
  if (tab === 'train') return counted(data.body.workouts.length, 'workout');
  const sessions = timeline(data, today).filter((item) => item.kind !== 'meals').length;
  return sessions ? `${counted(sessions, 'session')} today` : 'Rest day';
}

export default function BodyRegion({ path }: RegionProps) {
  const { data, dispatch } = useAppData();
  const today = useToday();
  const tab: Tab = path[0] === 'fuel' || path[0] === '3d' ? path[0] : path[0] === 'meal' ? 'fuel' : TRAIN.includes(path[0] ?? '') ? 'train' : 'today';
  const startId = path[0] === 'train' ? path[1] : undefined;
  // #/body/workout/<id>/details reads a workout; without the last part it is the builder.
  const reading = path[0] === 'workout' && path[2] === 'details';
  const building = path[0] === 'workout' && !reading;
  const [draft] = useDraft(SESSION_DRAFT);
  // A lift is done set by set on its own screen. A run or a class is logged on one form under Train.
  const liftId = data && startId && (written(data, startId) || parseLift(draft)?.startId === startId) ? startId : undefined;
  const row = data?.body.split.find((s) => s.id === startId);
  const logging = row && row.type !== 'lift' ? row : undefined;
  const food = data && FOOD.includes(path[0] ?? '');
  const alone = data && (building || reading || liftId || food);

  // The sheet that the address asks for. It stays mounted while it slides away.
  const [sheet, setSheet] = useState<{ id?: string; key: number } | null>(null);
  const [{ text: saved, back }, say] = useState<{ text: string; back?: Command | undefined }>({ text: '' });
  const setSaved = (text: string, takeBack?: Command) => say({ text, back: takeBack });
  const undo = back && (() => {
    document.getElementById('main')?.focus({ preventScroll: true });
    void dispatch(back).then((result) => setSaved(result.ok ? 'Undone.' : result.error.message));
  });
  const asked = path[0] === 'run' ? '' : path[0] === 'session' && data?.body.sessions.some((s) => s.id === path[1]) ? path[1] : undefined;
  useEffect(() => {
    if (asked === undefined) return;
    setSaved('');
    setSheet((last) => ({ ...(asked ? { id: asked } : {}), key: (last?.key ?? 0) + 1 }));
  }, [asked]);
  const logged = data?.body.sessions.find((s) => s.id === sheet?.id);
  useEffect(() => {
    if (building || liftId || food) setSaved('');
  }, [building, liftId, food]);

  // The same for the sheet that logs or changes a meal.
  const [mealSheet, setMealSheet] = useState<{ id?: string; slot: MealSlot; key: number } | null>(null);
  const askedMeal = path[0] === 'fuel' && path[1] === 'log' ? `log/${path[2] ?? ''}` : path[0] === 'meal' && data?.body.meals.some((m) => m.id === path[1]) ? path[1]! : undefined;
  useEffect(() => {
    if (askedMeal === undefined) return;
    setSaved('');
    const slot = MEAL_SLOTS.find((s) => askedMeal === `log/${s}`) ?? slotAt(new Date().getHours());
    setMealSheet((last) => ({ ...(askedMeal.startsWith('log/') ? {} : { id: askedMeal }), slot, key: (last?.key ?? 0) + 1 }));
  }, [askedMeal]);
  const eaten = data?.body.meals.find((m) => m.id === mealSheet?.id);
  const leaveMeal = () => navigate(href('body', 'fuel'), { replace: true });
  // Replaced, so back does not reopen it.
  const leave = () => navigate(href('body', 'train'), { replace: true });

  return (
    <div className="screen" data-area="body">
      {!alone && <header className="headline"><h1>Body</h1>{data && <p className="headline-say">{headline(data, today, tab)}</p>}</header>}
      {!data && <p className="loading">Opening your saved plan.</p>}
      {/* Outside what changes below, so that a message set on the way out of a screen is announced. */}
      <Outcome status={saved} error="" undo={undo} />
      {data && reading && <Detail key={path[1]} data={data} today={today} id={path[1]!} />}
      {data && building && <Builder key={path[1]} data={data} id={path[1] === 'new' ? undefined : path[1]} onDone={setSaved} />}
      {data && liftId && <LiftScreen key={liftId} data={data} today={today} startId={liftId} onDone={setSaved} />}
      {food && path[0] === 'cook' && (path[1] ? <RecipeScreen key={path[1]} data={data} today={today} id={path[1]} onLogged={setSaved} /> : <Cook data={data} today={today} />)}
      {food && path[0] === 'kitchen' && <Kitchen data={data} today={today} />}
      {food && path[0] === 'learned' && <LearnedScreen data={data} today={today} />}
      {data && !alone && (
        <>
          {tab === 'fuel' && <FuelHero data={data} today={today} />}
          <div className="body-tabs"><SegmentedTabs
            label="Body views"
            value={tab}
            onChange={(next) => navigate(next === 'today' ? href('body') : href('body', next), { replace: true })}
            tabs={[
              { value: 'today', label: 'Today', content: <Today data={data} today={today} /> },
              { value: 'train', label: 'Train', content: logging ? <Logger key={`${logging.id}:${today}`} data={data} session={logging} today={today} /> : <Train data={data} today={today} /> },
              { value: 'fuel', label: 'Eat', content: <Eat data={data} today={today} /> },
              { value: '3d', label: 'Progress', content: <ModelPanel data={data} today={today} /> },
            ]}
          /></div>
          {sheet && <SessionSheet key={sheet.key} data={data} today={today} session={logged} open={asked !== undefined} onClose={leave} onSaved={(message) => { setSaved(message); leave(); }} />}
          {mealSheet && (!mealSheet.id || eaten || askedMeal === undefined) && <MealSheet key={`meal-${mealSheet.key}`} data={data} today={today} meal={eaten} slot={mealSheet.slot} open={askedMeal !== undefined} onClose={leaveMeal} onSaved={(message, takeBack) => { setSaved(message, takeBack); leaveMeal(); }} />}
        </>
      )}
    </div>
  );
}

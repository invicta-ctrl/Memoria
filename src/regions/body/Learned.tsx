// What I've learned: each pattern that changes a suggestion, what it sees now, and how to stop it.
import { Button, buttonVariants, ScreenHeader, Switch } from '../../components';
import { CaretLeftIcon } from '../../components/icons';
import { href } from '../../core/router';
import { PLAN_RULES, type AppData, type DayKey, type PlanMark, type PlanRule } from '../../core/types';
import { ease, liftPlan, runPlan, suggestions } from './plan';
import { shortDate } from './logic';
import { Outcome, useSend } from './send';

const TITLES: Record<PlanRule, [string, string]> = {
  load: ['Loads follow your last sets', 'Up a step when every set is strong. Down a little after two hard sessions.'],
  longrun: ['Long runs grow slowly', 'At most a tenth longer than your longest lately.'],
  break: ['Lighter after days off', 'A gentler first week back.'],
  slot: ['Sessions you keep missing', 'Missed 3 weeks out of 4? It gets a better day.'],
  size: ['A plan that fits', 'Fewer sessions than planned, three weeks running, suggests a smaller plan.'],
};

function seen(data: AppData, rule: PlanRule, today: DayKey): string {
  const { split } = data.body;
  if (rule === 'load') {
    const n = split.flatMap((s) => s.exercises.map((e) => liftPlan(data, s, e, today))).filter((l) => l.change?.key).length;
    return n ? `Changes ${n} ${n === 1 ? 'lift' : 'lifts'} in the plan now.` : 'Changes nothing now.';
  }
  if (rule === 'longrun') return split.map((s) => runPlan(data, s, today)?.reason).find((r) => r?.startsWith('Kept')) ?? 'Holds nothing back now.';
  if (rule === 'break') return ease(data, today)?.reason ?? 'No long gap in the last week.';
  const found = suggestions(data, today).filter((s) => s.key.startsWith(rule));
  return found.length ? found.map((s) => `${s.title}?`).join(' ') : 'Nothing to suggest now.';
}

export function Learned({ data, today }: { data: AppData; today: DayKey }) {
  const { send, status, error } = useSend();
  return (
    <>
      <div>
        <a className={buttonVariants({ variant: 'plain', className: 'body-back' })} href={href('body')}><CaretLeftIcon size={18} />Body</a>
        <ScreenHeader title="What I’ve learned" subtitle="These shape your training, never your food." />
      </div>
      <div className="body-column body-narrow">
        {PLAN_RULES.map((rule) => {
          const [title, how] = TITLES[rule];
          const mark = data.body.plan.find((m): m is Extract<PlanMark, { kind: 'rule' }> => m.kind === 'rule' && m.rule === rule);
          const base = { id: `rule:${rule}`, kind: 'rule', date: today, rule, ...(mark?.since ? { since: mark.since } : {}) } as const;
          return (
            <section key={rule} className="body-panel" aria-label={title}>
              <Switch label={title} description={how} checked={!mark?.off} onCheckedChange={(on) => void send({ type: 'plan.mark', mark: { ...base, off: !on } })} />
              <p className="body-note">{mark?.off ? (mark.wrong ? 'Off. You said it was wrong.' : 'Off, so it changes nothing.') : seen(data, rule, today)}{mark?.since ? ` It looks at nothing before ${shortDate(mark.since)}.` : ''}</p>
              <div className="body-buttons">
                {!mark?.off && <Button variant="plain" aria-label={`That’s wrong: ${title}`} onClick={() => void send({ type: 'plan.mark', mark: { ...base, off: true, wrong: true } }, `${title}: turned off.`)}>That’s wrong</Button>}
                {rule !== 'break' && mark?.since !== today && <Button variant="plain" aria-label={`Forget: ${title}`} onClick={() => void send({ type: 'plan.mark', mark: { ...base, off: Boolean(mark?.off), since: today } }, `${title}: starts again from today. Your workouts are kept.`)}>Forget</Button>}
              </div>
            </section>
          );
        })}
        <Outcome status={status} error={error} />
      </div>
    </>
  );
}

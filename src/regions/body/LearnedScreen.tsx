// What was noticed, each with the count behind it and a way to say it is wrong.
import { Button, GroupedList, GroupedRow } from '../../components';
import { href } from '../../core/router';
import type { AppData, DayKey } from '../../core/types';
import { Page } from './Cook';
import { learned } from './learn';
import { Outcome, useSend } from './send';

export function LearnedScreen({ data, today }: { data: AppData; today: DayKey }) {
  const { send, status, error, undo } = useSend();
  const all = learned(data, today);
  return (
    <Page title="What I’ve learned" back={[href('body', 'fuel'), 'Back to Eat']}>
      {!all.length && <p className="card body-rest-day">Nothing yet. Patterns show after a few weeks of logging.</p>}
      {([['food', 'Food'], ['training', 'Training']] as const).map(([kind, header]) => {
        const own = all.filter((l) => l.kind === kind);
        return own.length > 0 && (
          <GroupedList key={kind} header={header}>
            {own.map(({ id, text, why }) => <GroupedRow key={id} title={text} subtitle={<span className="num">{why}</span>} action={<Button variant="plain" aria-label={`That’s wrong: ${text}`} onClick={() => void send({ type: 'kitchen.set', items: [{ id, no: today }] }, 'Forgotten.', { type: 'kitchen.set', items: [{ id, no: data.body.kitchen.find((k) => k.id === id)?.no ?? null }] })}>Wrong</Button>} />)}
          </GroupedList>
        );
      })}
      <Outcome status={status} error={error} undo={undo} />
      {all.length > 0 && <p className="body-note">These only shape suggestions. Your workouts and targets stay as you set them.</p>}
    </Page>
  );
}

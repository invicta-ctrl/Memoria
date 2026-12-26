// First use: three questions, then a light first week.
import { useState } from 'react';
import { Button } from '../../components';
import { EQUIPMENT, type DayKey, type Equipment, type LastTrained } from '../../core/types';
import { Choices, Outcome, useSend } from './send';
import { buildPlan, DAY_CHOICES, EQUIPMENT_LABELS, LAST_LABELS } from './setup';

export function SetupForm({ today }: { today: DayKey }) {
  const { send, status, error, setError } = useSend();
  const [days, setDays] = useState(3);
  const [equipment, setEquipment] = useState<Equipment[]>([]);
  const [last, setLast] = useState<LastTrained | null>(null);

  const build = () => {
    if (!equipment.length) return setError('Pick at least one thing you can use.');
    if (!last) return setError('Say when you last trained regularly.');
    void send({ type: 'plan.start', setup: { id: 'setup', kind: 'setup', date: today, daysPerWeek: days, equipment, last }, ...buildPlan(days, equipment) });
  };

  return (
    <div className="body-column">
      <section className="hero" aria-label="First time here">
        <p className="hero-label">First time here</p>
        <p className="hero-title">Three answers, then a light first week</p>
        <p className="hero-note">You can change any session later.</p>
      </section>
      <div className="body-panel"><Choices label="How many days a week can you train?" options={DAY_CHOICES.map((n) => ({ value: n, label: String(n) }))} picked={[days]} onPick={([next]) => { if (next) setDays(next); }} /></div>
      <div className="body-panel"><Choices many label="What can you use?" options={EQUIPMENT.map((value) => ({ value, label: EQUIPMENT_LABELS[value] }))} picked={equipment} onPick={setEquipment} /></div>
      <div className="body-panel"><Choices label="When did you last train regularly?" options={(Object.keys(LAST_LABELS) as LastTrained[]).map((value) => ({ value, label: LAST_LABELS[value] }))} picked={last ? [last] : []} onPick={([next]) => { if (next) setLast(next); }} /></div>
      <Button variant="primary" block onClick={build}>Build my first week</Button>
      <Outcome status={status} error={error} />
    </div>
  );
}

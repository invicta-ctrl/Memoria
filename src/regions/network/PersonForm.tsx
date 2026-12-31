// One person, added or changed by hand. Adding asks for a name, how near they are and, if wanted, the @handle that notes
// can use; changing also has their groups, closeness and what you know about them.
import { useState, type FormEvent } from 'react';
import { Button, SelectField, TextArea, TextField } from '../../components';
import { useAppData } from '../../core/data-context';
import { PROFILE_LIMITS } from '../../core/profile';
import { RING_LABELS } from '../../core/rules';
import { RINGS, type Fact, type Person, type Ring } from '../../core/types';
import './network.css';

const TENS = Array.from({ length: 10 }, (_, i) => i + 1);
/** The form takes the place of the button that opened it, so it takes the focus too. */
const arrive = (form: HTMLElement | null) => {
  form?.closest('.sheet-body')?.scrollTo(0, 0);
  form?.focus({ preventScroll: true });
};
/** What was typed, one to a part, without spaces around it, blanks or repeats. */
const parts = (text: string, by: string) => [...new Set(text.split(by).map((part) => part.trim()).filter(Boolean))];

export function PersonForm({ person, onSaved, onCancel }: { person?: Person; onSaved: () => void; onCancel?: () => void }) {
  const { dispatch } = useAppData();
  const mine = person?.facts.filter((f) => f.origin === 'own') ?? [];
  const [name, setName] = useState(person?.name ?? '');
  const [ring, setRing] = useState<Ring>(person?.ring ?? 'friend');
  const [handle, setHandle] = useState(person?.handle ?? '');
  const [groups, setGroups] = useState(person?.groups.join(', ') ?? '');
  const [closeness, setCloseness] = useState(person?.closeness ? String(person.closeness) : '');
  const [facts, setFacts] = useState(mine.map((f) => f.text).join('\n'));
  const [error, setError] = useState('');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const own = parts(facts, '\n').map((text): Fact => mine.find((f) => f.text === text) ?? { id: `fact-${crypto.randomUUID()}`, text, origin: 'own' });
    const { closeness: _, ...kept } = person ?? { type: 'person' as const, tags: ['person'], private: true, facts: [] };
    const result = await dispatch({
      type: 'person.save',
      person: { ...kept, name, ring, handle, groups: parts(groups, ','), facts: [...own, ...kept.facts.filter((f) => f.origin !== 'own')], ...(closeness ? { closeness: Number(closeness) } : {}) },
    });
    if (result.ok) onSaved();
    else setError(result.error.message);
  };

  return (
    <form ref={person && arrive} tabIndex={-1} className="network-form" aria-label={person ? `Edit ${person.name}` : 'Add a person'} onSubmit={(e) => void submit(e)} noValidate>
      <TextField label="Name" autoComplete="off" value={name} maxLength={80} onChange={(e) => { setName(e.target.value); setError(''); }} />
      <SelectField label="How near" value={ring} onChange={(e) => setRing(e.target.value as Ring)}>
        {RINGS.filter((r) => r !== 'self').map((r) => <option key={r} value={r}>{RING_LABELS[r]}</option>)}
      </SelectField>
      <TextField label="Handle" hint="Optional. Then @handle in a note means them." autoComplete="off" autoCapitalize="none" value={handle} maxLength={40} onChange={(e) => { setHandle(e.target.value); setError(''); }} />
      {person && (
        <>
          <TextField label="Groups" hint="With a comma between them" autoComplete="off" value={groups} maxLength={PROFILE_LIMITS.group * PROFILE_LIMITS.groups} onChange={(e) => setGroups(e.target.value)} />
          <SelectField label="Closeness" value={closeness} onChange={(e) => setCloseness(e.target.value)}>
            <option value="">Not set</option>
            {TENS.map((n) => <option key={n} value={n}>{n} of 10</option>)}
          </SelectField>
          <TextArea label="Your own facts" hint="One on each line" value={facts} onChange={(e) => setFacts(e.target.value)} />
        </>
      )}
      <p className="field-error" role="alert">{error}</p>
      <Button type="submit" variant="primary" block>{person ? 'Save' : 'Add person'}</Button>
      {onCancel && <Button block onClick={onCancel}>Cancel</Button>}
    </form>
  );
}

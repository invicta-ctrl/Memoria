// One person added by hand: a name, how near they are and, if wanted, the @handle that notes can use.
import { useState, type FormEvent } from 'react';
import { Button, SelectField, TextField } from '../../components';
import { useAppData } from '../../core/data-context';
import { RING_LABELS } from '../../core/rules';
import { RINGS, type Ring } from '../../core/types';

export function PersonForm({ onAdded }: { onAdded: () => void }) {
  const { dispatch } = useAppData();
  const [name, setName] = useState('');
  const [ring, setRing] = useState<Ring>('friend');
  const [handle, setHandle] = useState('');
  const [error, setError] = useState('');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const result = await dispatch({ type: 'person.save', person: { type: 'person', tags: ['person'], name, ring, groups: [], private: true, facts: [], ...(handle.trim() ? { handle } : {}) } });
    if (result.ok) onAdded();
    else setError(result.error.message);
  };

  return (
    <form className="network-form" onSubmit={(e) => void submit(e)} noValidate>
      <TextField label="Name" autoComplete="off" value={name} maxLength={80} onChange={(e) => { setName(e.target.value); setError(''); }} />
      <SelectField label="How near" value={ring} onChange={(e) => setRing(e.target.value as Ring)}>
        {RINGS.filter((r) => r !== 'self').map((r) => <option key={r} value={r}>{RING_LABELS[r]}</option>)}
      </SelectField>
      <TextField label="Handle" hint="Optional. Then @handle in a note means them." autoComplete="off" autoCapitalize="none" value={handle} maxLength={40} onChange={(e) => { setHandle(e.target.value); setError(''); }} />
      <p className="field-error" role="alert">{error}</p>
      <Button type="submit" variant="primary" block>Add person</Button>
    </form>
  );
}

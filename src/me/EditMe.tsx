// The edit screen: photo on top, then a few fields.
import { useState, type FormEvent } from 'react';
import { Button, Sheet, TextField } from '../components';
import { useAppData } from '../core/data-context';
import { LIFE_EXPECTANCY, ME_LIMITS, ownDetails } from '../core/me';
import type { Me } from '../core/types';
import { useToday } from '../core/use-today';
import { readPhoto } from './photo';
import { Portrait } from './Portrait';

export function EditMe({ me, open, onClose }: { me: Me; open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onOpenChange={(next) => { if (!next) onClose(); }} title="Edit profile">
      <Form me={me} onDone={onClose} />
    </Sheet>
  );
}

function Form({ me, onDone }: { me: Me; onDone: () => void }) {
  const { data, dispatch } = useAppData();
  const self = data?.people.find((p) => p.is_self);
  const today = useToday();
  const [draft, setDraft] = useState({ nickname: me.nickname ?? '', line: me.line ?? '', birthday: me.birthday ?? '', expectedAge: String(me.expectedAge ?? LIFE_EXPECTANCY) });
  const [photo, setPhoto] = useState(me.photo);
  const [error, setError] = useState('');
  const field = (key: keyof typeof draft) => ({ value: draft[key], onChange: (event: { currentTarget: HTMLInputElement }) => setDraft({ ...draft, [key]: event.currentTarget.value }) });

  const pick = async (file: File | undefined) => {
    if (!file) return;
    try {
      setPhoto(await readPhoto(file));
      setError('');
    } catch {
      setError('That photo could not be opened. Try another one.');
    }
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const [nickname, line] = [draft.nickname.trim(), draft.line.trim()];
    const expectedAge = Number(draft.expectedAge);
    const result = await dispatch({
      type: 'me.save',
      me: ownDetails({
        nickname,
        photo,
        birthday: draft.birthday,
        ...(line && { line }),
        // Only an age chosen by hand is kept, so a newer average reaches the others.
        ...(expectedAge !== LIFE_EXPECTANCY && { expectedAge }),
      }, self),
    });
    if (result.ok) onDone();
    else setError(result.error.message);
  };

  return (
    <form className="me-form" onSubmit={(event) => void save(event)} noValidate>
      <div className="me-form-photo">
        <Portrait photo={photo} name={draft.nickname || 'You'} />
        <div>
          {/* The input lies over its button, so the whole of it is the target. */}
          <span className="btn me-pick">
            <span aria-hidden>{photo ? 'Change photo' : 'Choose a photo'}</span>
            <input type="file" accept="image/*" aria-label={photo ? 'Change photo' : 'Choose a photo'} onChange={(event) => void pick(event.currentTarget.files?.[0])} />
          </span>
          {/* The person's own picture is not the profile's to remove. */}
          {photo && photo !== self?.picture && <Button variant="plain" onClick={() => setPhoto(self?.picture)}>Remove</Button>}
        </div>
      </div>
      <TextField label="Nickname" autoComplete="nickname" maxLength={ME_LIMITS.nickname} {...field('nickname')} />
      <TextField label="One line about you" maxLength={ME_LIMITS.line} {...field('line')} />
      <TextField label="Birthday" type="date" max={today} autoComplete="bday" {...field('birthday')} />
      <TextField label="Life bar goes up to" type="number" inputMode="numeric" min={30} max={120} hint={`${LIFE_EXPECTANCY} is the average for men in the Philippines.`} {...field('expectedAge')} />
      <p className="field-error" role="alert">{error}</p>
      <Button type="submit" variant="primary" block>Save</Button>
    </form>
  );
}

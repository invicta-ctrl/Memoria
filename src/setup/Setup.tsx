// The end of the journey, inside the app: a quick profile, then "This device is linked". A device that has just signed
// in gets only that last screen. #/setup/profile edits the profile alone.
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Button } from '../components/Button';
import { TextArea, TextField } from '../components/Field';
import { Pill } from '../components/Pill';
import { saveProfile, getProfile } from '../core/account';
import { useAppData } from '../core/data-context';
import { dayKey } from '../core/dates';
import { asPerson, emptyProfile, PROFILE_LIMITS, readProfile, type Profile } from '../core/profile';
import { navigate } from '../core/router';
import { onSyncChoice, syncChosen } from '../core/sync-choice';
import { deviceKind } from '../core/device-kind';
import { useSync } from '../core/sync-client';
import type { AppData } from '../core/types';
import { Constellation } from './Constellation';
import { Picture } from './Picture';
import { PROGRESS, Step } from './Step';

type StepId = 'name' | 'facts' | 'linked';

export default function Setup({ only, data }: { only: 'all' | 'profile' | 'linked'; data: AppData }) {
  const { dispatch } = useAppData();
  const [step, setStep] = useState<StepId>(only === 'linked' ? 'linked' : 'name');
  const [profile, setProfile] = useState<Profile | null>(null);
  const [was, setWas] = useState(emptyProfile);
  const [confirmed, setConfirmed] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    document.title = 'Setup · Memoria';
    void getProfile().then((answer) => {
      const saved = (answer.ok && answer.value.profile) || emptyProfile;
      setProfile(saved);
      setWas(saved);
      if (answer.ok) setConfirmed(answer.value.confirmed);
      else setError(answer.message);
    });
  }, []);

  // A device that only signed in needs no profile to say that it is linked.
  if (step === 'linked') return <Linked onOpen={() => navigate(only === 'linked' && !confirmed ? '#/setup' : '#/')} />;
  if (!profile) return <p className="loading" role="status">Loading your profile</p>;

  const go = (to: StepId) => {
    setError('');
    setStep(to);
  };

  /** Keeps the profile behind the sign-in and, once it is settled, puts it on this device. */
  const keep = async (settled: boolean): Promise<boolean> => {
    const tidy = readProfile(profile);
    if (!tidy) {
      setError('Something is too long, or your name has [ ] or | in it.');
      return false;
    }
    setBusy(true);
    const me = data.people.find((p) => p.is_self);
    const placed = settled && me && tidy.name ? await dispatch({ type: 'person.save', person: asPerson(me, tidy) }) : null;
    // The name can clash with someone in Network, so the device goes first and the server only gets what fits.
    const saved = placed && !placed.ok ? null : await saveProfile(tidy, settled);
    // A photo or birthday given anew here is shown, even where the profile had removed the one before.
    const card = data.settings.me;
    const hidden = { photo: card?.photo === '' && tidy.picture !== was.picture, birthday: card?.birthday === '' && tidy.birthDate !== was.birthDate };
    if (settled && saved?.ok && (hidden.photo || hidden.birthday)) {
      const { photo, birthday, ...rest } = card!;
      await dispatch({ type: 'me.save', me: { ...rest, ...(!hidden.photo && photo !== undefined && { photo }), ...(!hidden.birthday && birthday !== undefined && { birthday }) } });
    }
    setBusy(false);
    if (placed && !placed.ok) setError(placed.error.message);
    else if (saved && !saved.ok) setError(saved.message);
    else {
      setProfile(tidy);
      return true;
    }
    return false;
  };
  const finish = async () => {
    if (!(await keep(true))) return;
    if (only === 'profile') navigate('#/');
    else go('linked');
  };
  const asides = only === 'all'
    ? [{ label: 'Skip for now', onClick: () => void finish() }]
    : step === 'name' ? [{ label: 'Cancel', onClick: () => navigate('#/') }] : [];

  if (step === 'name') {
    // What a prepared profile says about the person is checked before it is kept.
    const facts = only === 'profile' || profile.facts.length > 0;
    const next = async () => {
      if (!profile.name.trim()) return setError('Type your name first.');
      if (profile.birthDate && profile.birthDate >= dayKey(new Date())) return setError('Check your birthday.');
      if (!facts) return finish();
      if (await keep(false)) go('facts');
    };
    return (
      <Step id="name" at={only === 'all' ? PROGRESS.profile : undefined} title={only === 'all' ? 'About you' : 'Your profile'} next="Continue" busy={busy} error={error} onNext={() => void next()} asides={asides}>
        <Picture value={profile.picture} onChange={(picture) => { setError(picture === null ? 'That picture could not be opened. Try another one.' : ''); if (picture !== null) setProfile({ ...profile, picture }); }} />
        <TextField label="Name" hint="What Memoria calls you." autoComplete="nickname" value={profile.name} maxLength={PROFILE_LIMITS.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} />
        <TextField label="Birthday (optional)" hint="For your life bar." type="date" autoComplete="bday" min="1900-01-01" max={dayKey(new Date())} value={profile.birthDate ?? ''} onChange={(e) => setProfile({ ...profile, birthDate: e.target.value || undefined })} />
      </Step>
    );
  }
  return (
    <Step id="facts" at={only === 'all' ? PROGRESS.facts : undefined} title={profile.facts.length ? 'Is this you?' : 'Tell Memoria about you'} next={only === 'all' ? 'Looks good' : 'Save'} busy={busy} error={error} onBack={() => go('name')} onNext={() => void finish()} asides={asides}>
      <Facts profile={profile} onChange={setProfile} />
    </Step>
  );
}

/** The last screen. It says how the first sync stands, and never holds anyone back. */
function Linked({ onOpen }: { onOpen: () => void }) {
  const chosen = useSyncExternalStore(onSyncChoice, syncChosen);
  const { state, at: synced } = useSync();
  const done = chosen && state === 'ok' && synced !== null;
  const status = !chosen
    ? 'Sync is off on this device. You can turn it on in Core.'
    : done
      ? 'Sync is ready.'
      : ['offline', 'trouble', 'signed-out', 'update', 'full', 'too-big'].includes(state)
        ? 'Sync will catch up later. You can go on.'
        : 'Getting sync ready.';
  return (
    <Step id="linked" center at={PROGRESS.linked} art={<Constellation show={done ? 'linked' : 'pair'} device={deviceKind()} />} title="This device is linked" next="Open Memoria" onNext={onOpen}>
      <p className="setup-status" role="status" data-done={done ? '' : undefined} data-off={chosen ? undefined : ''}>{status}</p>
    </Step>
  );
}

function Facts({ profile, onChange }: { profile: Profile; onChange: (profile: Profile) => void }) {
  const [editing, setEditing] = useState<number | null>(null);
  const put = (index: number, fact: Profile['facts'][number]) => onChange({ ...profile, facts: profile.facts.map((f, i) => (i === index ? fact : f)) });
  const remove = (index: number) => {
    setEditing(null);
    onChange({ ...profile, facts: profile.facts.filter((_, i) => i !== index) });
  };
  return (
    <>
      <ul className="setup-list">
        {profile.facts.map((fact, i) => (
          <li key={i} className="setup-card">
            {editing === i
              ? <TextArea label={`Fact ${i + 1}`} rows={3} autoFocus value={fact.text} maxLength={PROFILE_LIMITS.fact} onChange={(e) => put(i, { text: e.target.value, guess: false })} />
              : <p>{fact.text}</p>}
            {fact.guess && <div><Pill tone="warning">Please check</Pill></div>}
            <div className="setup-actions">
              {fact.guess && <Button onClick={() => put(i, { text: fact.text, guess: false })} aria-label={`That’s right: ${fact.text}`}>That’s right</Button>}
              {editing === i
                ? <Button onClick={() => (fact.text.trim() ? setEditing(null) : remove(i))}>Done</Button>
                : <Button onClick={() => setEditing(i)} aria-label={`Change: ${fact.text}`}>Change</Button>}
              <Button variant="plain" onClick={() => remove(i)} aria-label={`Remove: ${fact.text || 'empty fact'}`}>Remove</Button>
            </div>
          </li>
        ))}
      </ul>
      {profile.facts.length < PROFILE_LIMITS.facts && (
        <div><Button onClick={() => { onChange({ ...profile, facts: [...profile.facts, { text: '', guess: false }] }); setEditing(profile.facts.length); }}>Add a fact</Button></div>
      )}
    </>
  );
}

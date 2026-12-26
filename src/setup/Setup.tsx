// The first-time setup inside the app: check the profile, then learn by doing three small things. Every step can be
// skipped, and what is done here is real: the note and today's one thing are saved like any other.
import { useEffect, useState } from 'react';
import { Button } from '../components/Button';
import { TextArea, TextField } from '../components/Field';
import { Pill } from '../components/Pill';
import { saveProfile, getProfile } from '../core/account';
import { useAppData } from '../core/data-context';
import { dayKey } from '../core/dates';
import { asPerson, emptyProfile, PROFILE_LIMITS, readProfile, type Profile } from '../core/profile';
import { REGIONS } from '../core/regions.manifest';
import { navigate } from '../core/router';
import type { AppData, RegionId } from '../core/types';
import { Picture } from './Picture';
import { ACCOUNT_STEPS, Step } from './Step';

const STEPS = ['name', 'facts', 'today', 'note', 'areas', 'done'] as const;
type StepId = (typeof STEPS)[number];

const ABOUT: Record<RegionId, string> = {
  pulse: 'Your day at a glance.',
  focus: 'Projects, tasks and deadlines.',
  body: 'Training and food.',
  rhythm: 'Your daily habits.',
  mind: 'A map of all you saved.',
  notes: 'Thoughts you type or say.',
  network: 'The people in your life.',
};

export default function Setup({ only, data }: { only: 'all' | 'profile'; data: AppData }) {
  const { dispatch } = useAppData();
  const [step, setStep] = useState<StepId>('name');
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [today, setToday] = useState('');
  const [note, setNote] = useState('');
  const [area, setArea] = useState<RegionId | null>(null);

  useEffect(() => {
    document.title = 'Setup · Memoria';
    void getProfile().then((answer) => {
      setProfile((answer.ok && answer.value.profile) || emptyProfile);
      if (!answer.ok) setError(answer.message);
    });
  }, []);

  if (!profile) return <p className="loading" role="status">Loading your profile</p>;

  const at = only === 'all' ? ACCOUNT_STEPS + STEPS.indexOf(step) + 1 : undefined;
  const go = (to: StepId) => {
    setError('');
    setStep(to);
  };
  const back = () => go(STEPS[STEPS.indexOf(step) - 1] as StepId);

  /** Keeps the profile behind the sign-in and, once it is settled, puts it on this device. */
  const keep = async (settled: boolean): Promise<boolean> => {
    const tidy = readProfile(profile);
    if (!tidy) {
      setError('Something is too long, or your nickname has [ ] or | in it.');
      return false;
    }
    setBusy(true);
    const me = data.people.find((p) => p.is_self);
    const placed = settled && me && tidy.name ? await dispatch({ type: 'person.save', person: asPerson(me, tidy) }) : null;
    // The name can clash with someone in Network, so the device goes first and the server only gets what fits.
    const saved = placed && !placed.ok ? null : await saveProfile(tidy, settled);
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
    if (await keep(true)) navigate('#/');
  };
  const skip = { label: 'Skip the rest', onClick: () => void finish() };

  if (step === 'name') {
    const next = async () => {
      if (!profile.name.trim()) return setError('Type your nickname first.');
      if (profile.birthDate && profile.birthDate >= dayKey(new Date())) return setError('Check your birth date.');
      if (await keep(false)) go('facts');
    };
    return (
      <Step at={at} title="Your profile" next="Continue" busy={busy} error={error} onNext={() => void next()} aside={only === 'all' ? skip : { label: 'Cancel', onClick: () => navigate('#/') }}>
        <Picture value={profile.picture} onChange={(picture) => { setError(picture ? '' : 'That picture could not be opened. Try another one.'); if (picture) setProfile({ ...profile, picture }); }} />
        <TextField label="Nickname" autoComplete="nickname" value={profile.name} maxLength={PROFILE_LIMITS.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} />
        <TextField label="Birth date" hint="For your life bar." type="date" autoComplete="bday" min="1900-01-01" max={dayKey(new Date())} value={profile.birthDate ?? ''} onChange={(e) => setProfile({ ...profile, birthDate: e.target.value || undefined })} />
      </Step>
    );
  }
  if (step === 'facts') {
    return (
      <Step at={at} title={profile.facts.length ? 'Is this you?' : 'Tell Memoria about you'} next={only === 'all' ? 'Looks good' : 'Save'} busy={busy} error={error} onBack={back} onNext={() => { if (only === 'profile') void finish(); else void keep(false).then((ok) => { if (ok) go('today'); }); }} aside={only === 'all' ? skip : undefined}>
        <Facts profile={profile} onChange={setProfile} />
      </Step>
    );
  }
  if (step === 'today') {
    const next = async () => {
      if (!today.trim()) return go('note');
      const result = await dispatch({ type: 'priority.set', title: today });
      if (result.ok) go('note');
      else setError(result.error.message);
    };
    return (
      <Step at={at} title="What is today’s one thing?" next={today.trim() ? 'Set it' : 'Not now'} error={error} onNext={() => void next()} onBack={back} aside={skip}>
        <TextField label="Today’s one thing" value={today} maxLength={120} onChange={(e) => setToday(e.target.value)} />
      </Step>
    );
  }
  if (step === 'note') {
    const next = async () => {
      if (!note.trim()) return go('areas');
      const result = await dispatch({ type: 'note.capture', text: note, source: 'text' });
      if (!result.ok) return setError(result.error.message);
      // Going back does not save it twice.
      setNote('');
      go('areas');
    };
    return (
      <Step at={at} title="Save your first thought" lead="Write it the way it comes." next={note.trim() ? 'Save it' : 'Not now'} error={error} onNext={() => void next()} onBack={back} aside={skip}>
        <TextArea label="Your thought" value={note} onChange={(e) => setNote(e.target.value)} />
      </Step>
    );
  }
  if (step === 'areas') {
    return (
      <Step at={at} title="Tap to look around" next="Continue" onNext={() => go('done')} onBack={back} aside={skip}>
        <ul className="setup-areas">
          {REGIONS.map(({ id, name, icon: Icon }) => (
            <li key={id}><button type="button" data-area={id} aria-pressed={area === id} onClick={() => setArea(id)}><Icon size={26} filled />{name}</button></li>
          ))}
        </ul>
        <p className="setup-lead setup-about" role="status">{area ? ABOUT[area] : ''}</p>
      </Step>
    );
  }
  return (
    <Step mark at={at} title={profile.name ? `You’re all set, ${profile.name.split(' ')[0]}` : 'You’re all set'} lead="What you see next is sample data until you add your own. It stays on this device for now." next="Open Memoria" busy={busy} error={error} onNext={() => void finish()} onBack={back} />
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

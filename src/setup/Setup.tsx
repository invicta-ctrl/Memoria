// The first-time setup inside the app: check the profile, then learn by doing three small things. Every step can be
// skipped, and what is done here is real: the note and today's one thing are saved like any other.
import { useEffect, useState } from 'react';
import { Button } from '../components/Button';
import { TextArea, TextField } from '../components/Field';
import { Pill } from '../components/Pill';
import { saveProfile, getProfile } from '../core/account';
import { useAppData } from '../core/data-context';
import { asPerson, emptyProfile, parseProfileFile, PROFILE_LIMITS, readProfile, type Profile } from '../core/profile';
import { REGIONS } from '../core/regions.manifest';
import { navigate } from '../core/router';
import type { AppData, RegionId } from '../core/types';
import { ACCOUNT_STEPS, Step } from './Step';

const STEPS = ['name', 'facts', 'today', 'note', 'areas', 'done'] as const;
type StepId = (typeof STEPS)[number];

const ABOUT: Record<RegionId, string> = {
  pulse: 'How today stands: your sleep, your one thing, your meals and what is still open.',
  focus: 'Your projects, your tasks and the next deadline.',
  body: 'Your training and your food.',
  rhythm: 'The habits you want to keep, and a short reset when you need one.',
  mind: 'A map of everything you saved and how it connects.',
  notes: 'Thoughts you type or say. Your own words always come first.',
  network: 'The people in your life and how you know them.',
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
      setError(`Keep your name under ${PROFILE_LIMITS.name} characters without [ ] or |, and each line under ${PROFILE_LIMITS.fact}.`);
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
    const take = async (file?: File) => {
      if (!file) return;
      const read = parseProfileFile(await file.text());
      if (!read) return setError('That file is not a Memoria profile.');
      setError('');
      setProfile(read);
    };
    return (
      <Step at={at} title="What should Memoria call you?" lead={profile.facts.length ? `Your profile is here, with ${profile.facts.length} ${profile.facts.length === 1 ? 'fact' : 'facts'} to check next.` : undefined} next="Continue" busy={busy} error={error} onNext={() => { if (!profile.name.trim()) setError('Type a name first, or skip.'); else void keep(false).then((ok) => { if (ok) go('facts'); }); }} aside={only === 'all' ? skip : { label: 'Cancel', onClick: () => navigate('#/') }}>
        <TextField label="Your name" autoComplete="name" value={profile.name} maxLength={PROFILE_LIMITS.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} />
        <TextField label="A few words under it" hint="Optional. Separate them with commas, like Student, Climber." defaultValue={profile.groups.join(', ')} key={profile.groups.join()} onBlur={(e) => setProfile({ ...profile, groups: e.target.value.split(',').map((g) => g.trim()).filter(Boolean) })} />
        <div className="setup-card">
          <b>Have a prepared profile?</b>
          <p>Choose the file. It is saved behind your sign-in, so your other devices get it too.</p>
          <span className="setup-file">
            <Button tabIndex={-1} aria-hidden>Choose a profile file</Button>
            <input type="file" accept="application/json,.json" aria-label="Choose a profile file" onChange={(e) => void take(e.target.files?.[0])} />
          </span>
        </div>
      </Step>
    );
  }
  if (step === 'facts') {
    const guesses = profile.facts.filter((f) => f.guess).length;
    return (
      <Step at={at} title={profile.facts.length ? 'Is this right?' : 'Anything Memoria should know?'} lead={guesses ? `${guesses} ${guesses === 1 ? 'needs' : 'need'} a look and ${guesses === 1 ? 'is' : 'are'} marked. Keep, change or remove each one. What you leave marked stays a guess.` : 'These are the facts on your profile. You can come back to them any time.'} next={only === 'all' ? 'Looks right' : 'Save'} busy={busy} error={error} onBack={back} onNext={() => { if (only === 'profile') void finish(); else void keep(false).then((ok) => { if (ok) go('today'); }); }} aside={only === 'all' ? skip : undefined}>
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
      <Step at={at} title="What is today’s one thing?" lead="Memoria keeps one thing at the top of your day. Everything else can wait behind it." next={today.trim() ? 'Set it' : 'Not now'} error={error} onNext={() => void next()} onBack={back} aside={skip}>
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
      <Step at={at} title="Save your first thought" lead="Write it the way it comes. Add a #tag to find it with others like it, or [[a link]] to connect it." next={note.trim() ? 'Save it' : 'Not now'} error={error} onNext={() => void next()} onBack={back} aside={skip}>
        <TextArea label="Your thought" value={note} onChange={(e) => setNote(e.target.value)} />
      </Step>
    );
  }
  if (step === 'areas') {
    return (
      <Step at={at} title="Tap an area to meet it" lead="They all live on your Home screen." next="Continue" onNext={() => go('done')} onBack={back} aside={skip}>
        <ul className="setup-areas">
          {REGIONS.map(({ id, name, icon: Icon }) => (
            <li key={id}><button type="button" data-area={id} aria-pressed={area === id} onClick={() => setArea(id)}><Icon size={26} filled />{name}</button></li>
          ))}
        </ul>
        <p className="setup-lead setup-about" role="status">{area ? ABOUT[area] : 'Pick any one to start.'}</p>
      </Step>
    );
  }
  return (
    <Step mark at={at} title={profile.name ? `You’re all set, ${profile.name.split(' ')[0]}` : 'You’re all set'} lead="Your profile and your sign-in are in the Core sheet, at the top right. The rest of what you see is made-up sample data, and what you save stays on this device for now." next="Open Memoria" busy={busy} error={error} onNext={() => void finish()} onBack={back} />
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
            {fact.guess && fact.note && <p className="setup-note">{fact.note}</p>}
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

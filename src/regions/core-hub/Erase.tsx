// "Erase everything and start over": the passphrase, what goes in plain words, a copy first, and a last yes.
import { useEffect, useState, type FormEvent } from 'react';
import { Button, TextField } from '../../components';
import { CLAIM, getAccount, resetAll } from '../../core/account';
import { eraseDevice } from '../../core/erase-device';
import { useSaveCopy } from './use-save-copy';

export function Erase() {
  const [salt, setSalt] = useState<string | null>(null);
  const [step, setStep] = useState<'closed' | 'ask' | 'sure'>('closed');
  const [passphrase, setPassphrase] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { save, saving, said } = useSaveCopy();
  useEffect(() => {
    void getAccount().then((answer) => {
      if (!answer.ok || !answer.value.signedIn) return;
      // There is an account, so a claim left from an earlier try was never used and is no longer any good.
      localStorage.removeItem(CLAIM);
      setSalt(answer.value.salt);
    });
  }, []);
  if (!salt) return null;

  const close = () => {
    setStep('closed');
    setPassphrase('');
    setError('');
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (!passphrase) return setError('Type your passphrase.');
    if (step === 'ask') return setStep('sure');
    setBusy(true);
    const answer = await resetAll(passphrase, salt);
    if (!answer.ok) {
      setBusy(false);
      setStep('ask');
      return setError(answer.message);
    }
    // The server is empty. This device follows, and keeps only the claim, with which setup goes on.
    await eraseDevice();
    window.location.replace('/signin');
  };

  return (
    <section className="core-hub-section" aria-labelledby="core-hub-erase">
      <h2 className="group-header" id="core-hub-erase">Start over</h2>
      <div className="core-hub-panel">
        {step === 'closed' ? <Button onClick={() => setStep('ask')}>Erase everything and start over</Button> : (
          <form className="setup-email" onSubmit={(event) => void submit(event)} noValidate>
            <p className="core-hub-text">This erases your account, notes, people, health records and everything else, on the server and on this device. Your other devices are asked the next time they connect. It cannot be undone.</p>
            <Button onClick={() => void save()} disabled={saving}>Save a copy first</Button>
            <p className="core-hub-text" role="status">{said.text}</p>
            <TextField label="Passphrase" type="password" autoComplete="current-password" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={passphrase} onChange={(e) => setPassphrase(e.target.value)} />
            {step === 'sure' && <p className="core-hub-text" role="alert">Last check: erase everything now?</p>}
            <p className="core-hub-error" role="alert">{error}</p>
            <div className="core-hub-actions">
              <Button type="submit" variant="primary" disabled={busy}>{step === 'sure' ? 'Yes, erase everything' : 'Continue'}</Button>
              <Button variant="plain" onClick={close} disabled={busy}>Keep everything</Button>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}

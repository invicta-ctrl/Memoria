// The owner's place in the Core sheet: the profile, the email address and the way out.
import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '../components/Button';
import { TextField } from '../components/Field';
import { getAccount, sendCode, setEmail, signOut, type AccountState, type Answer } from '../core/account';
import { CODE, EMAIL, tidyEmail } from '../core/account-api';
import { navigate } from '../core/router';
import { goToSignIn } from '../core/signed-out';
import { CodeField } from './CodeField';

export function AccountPanel() {
  const [account, setAccount] = useState<AccountState | null>(null);
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    void getAccount().then((answer) => { if (answer.ok) setAccount(answer.value); });
  }, []);
  const leave = async () => {
    const answer = await signOut();
    if (answer.ok) goToSignIn();
    else setError(answer.message);
  };
  const as = account?.email ?? account?.username;
  return (
    <section className="core-hub-section" aria-labelledby="core-hub-account">
      <h2 className="group-header" id="core-hub-account">Account</h2>
      <div className="core-hub-panel">
        <p className="core-hub-text">{as ? `Signed in as ${as}. ` : ''}Signing out keeps what is saved on this device.</p>
        <div className="core-hub-actions">
          <Button onClick={() => navigate('#/setup/profile')}>Your profile</Button>
          {account?.emailOn && !editing && <Button onClick={() => { setSaved(''); setEditing(true); }}>{account.email ? 'Change email' : 'Add email'}</Button>}
          <Button onClick={() => void leave()}>Sign out</Button>
        </div>
        {editing && account?.salt && (
          <AddEmail
            salt={account.salt}
            onCancel={() => setEditing(false)}
            onDone={(email, told) => {
              setEditing(false);
              setSaved(!account.email || account.email === email ? 'Email saved.' : told ? 'Email saved. Your old address was told.' : 'Email saved. Your old address could not be told.');
              setAccount({ ...account, email });
            }}
          />
        )}
        <p className="core-hub-text" role="status">{saved}</p>
        <p className="core-hub-error" role="alert">{error}</p>
      </div>
    </section>
  );
}

/** A code is sent to the address, and typing it back with the passphrase saves the address. */
function AddEmail({ salt, onDone, onCancel }: { salt: string; onDone: (email: string, told: boolean) => void; onCancel: () => void }) {
  const [passphrase, setPassphrase] = useState('');
  const [email, setAddress] = useState('');
  const [againAt, setAgainAt] = useState<number | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const hold = async <T,>(work: () => Promise<Answer<T>>): Promise<Answer<T>> => {
    setError('');
    setBusy(true);
    const answer = await work();
    setBusy(false);
    if (!answer.ok) setError(answer.message);
    return answer;
  };
  const send = async () => {
    const tidy = tidyEmail(email);
    if (!EMAIL.test(tidy)) return setError('Check the email address.');
    const answer = await hold(() => sendCode(tidy, 'add'));
    if (answer.ok) setAgainAt(Date.now() + answer.value.again * 1000);
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (againAt === null) return send();
    if (!CODE.test(code)) return setError('Type the 6 digits from the email.');
    if (!passphrase) return setError('Type your passphrase.');
    const tidy = tidyEmail(email);
    const answer = await hold(() => setEmail(tidy, code, passphrase, salt));
    if (answer.ok) onDone(tidy, answer.value.told);
  };

  return (
    <form className="setup-email" onSubmit={(event) => void submit(event)} noValidate>
      {againAt === null
        ? <TextField label="Email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} autoFocus value={email} onChange={(e) => setAddress(e.target.value)} />
        : (
          <>
            <p className="core-hub-text">Type the code sent to {tidyEmail(email)}.</p>
            <CodeField value={code} onChange={setCode} againAt={againAt} busy={busy} onAgain={() => void send()} />
            <TextField label="Passphrase" type="password" autoComplete="current-password" autoCapitalize="none" autoCorrect="off" spellCheck={false} hint="This address can open your Memoria, so confirm it is you." value={passphrase} onChange={(e) => setPassphrase(e.target.value)} />
          </>
        )}
      <p className="core-hub-error" role="alert">{error}</p>
      <div className="core-hub-actions">
        <Button type="submit" variant="primary" disabled={busy}>{againAt === null ? 'Send code' : 'Save email'}</Button>
        <Button variant="plain" onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}

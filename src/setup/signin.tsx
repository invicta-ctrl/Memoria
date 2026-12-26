// The page at /signin, the only one served without a sign-in. It creates the one account, signs in, and replaces a
// forgotten password with the recovery code.
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Button } from '../components/Button';
import { TextField } from '../components/Field';
import { createAccount, enterApp, getAccount, passwordProblem, PASSWORD_MIN, recoverAccount, signIn, usernameProblem, type AccountState } from '../core/account';
import { applyTheme } from '../core/theme';
import { Step } from './Step';
import '../styles/theme.css';
import '../components/components.css';
import '../styles/shell.css';

function PasswordField({ value, onChange, isNew, hint, error, autoFocus }: { value: string; onChange: (value: string) => void; isNew?: boolean; hint?: string; error?: string; autoFocus?: boolean }) {
  const [shown, setShown] = useState(false);
  return (
    <>
      <TextField label={isNew ? 'New password' : 'Password'} type={shown ? 'text' : 'password'} name="password" autoComplete={isNew ? 'new-password' : 'current-password'} autoCapitalize="none" autoCorrect="off" spellCheck={false} value={value} hint={hint} error={error} autoFocus={autoFocus} onChange={(e) => onChange(e.target.value)} />
      <div><Button aria-pressed={shown} onClick={() => setShown(!shown)}>{shown ? 'Hide password' : 'Show password'}</Button></div>
    </>
  );
}

const usernameProps = { name: 'username', autoComplete: 'username', autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false, maxLength: 32 } as const;

/** Lets a password manager save the username with the password when they are asked one after the other. */
const SavedUsername = ({ username }: { username: string }) => <input hidden type="text" name="username" autoComplete="username" value={username} readOnly />;

function RecoveryCode({ code, at, onNext }: { code: string; at?: number; onNext: () => void }) {
  const [copied, setCopied] = useState('');
  return (
    <Step at={at} title="Save your recovery code" lead="If you ever forget your password, this is the way back in. It is shown only now, so keep it somewhere safe, like your password manager." next="I saved it" onNext={onNext}>
      <p className="setup-code num">{code}</p>
      <div className="setup-actions">
        <Button onClick={() => navigator.clipboard.writeText(code).then(() => setCopied('Copied'), () => setCopied('Copying did not work. Write it down instead.'))}>Copy code</Button>
      </div>
      <p role="status">{copied}</p>
    </Step>
  );
}

function SetUp() {
  const [step, setStep] = useState<'welcome' | 'username' | 'password' | 'code'>('welcome');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState('');
  const go = (to: typeof step) => {
    setError('');
    setStep(to);
  };

  if (step === 'welcome') {
    return (
      <Step mark at={1} title="Welcome to Memoria" lead="Your second brain, in one place. First you make your sign-in, then we check your profile and take a short tour." next="Get started" onNext={() => go('username')} />
    );
  }
  if (step === 'username') {
    const next = () => {
      const problem = usernameProblem(username);
      if (problem) setError(problem);
      else go('password');
    };
    return (
      <Step at={2} title="Pick a username" lead="You type it when you sign in. Nobody else sees it." next="Continue" onNext={next} onBack={() => go('welcome')}>
        <TextField label="Username" {...usernameProps} autoFocus value={username} error={error} onChange={(e) => setUsername(e.target.value)} />
      </Step>
    );
  }
  if (step === 'password') {
    const next = async () => {
      const problem = passwordProblem(password, username);
      if (problem) return setError(problem);
      setError('');
      setBusy(true);
      const answer = await createAccount(username, password);
      setBusy(false);
      if (!answer.ok) return setError(answer.message);
      setCode(answer.value.recovery);
      go('code');
    };
    return (
      <Step at={3} title="Make a strong password" lead="Only a scrambled form of it leaves this device." next="Create my account" onNext={() => void next()} busy={busy} onBack={() => go('username')}>
        <SavedUsername username={username} />
        <PasswordField isNew autoFocus value={password} onChange={setPassword} hint={`At least ${PASSWORD_MIN} characters. A few words together work well.`} error={error} />
      </Step>
    );
  }
  return <RecoveryCode at={4} code={code} onNext={() => enterApp('#/setup')} />;
}

function Recover({ onBack }: { onBack: () => void }) {
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [fresh, setFresh] = useState('');
  if (fresh) return <RecoveryCode code={fresh} onNext={() => enterApp()} />;
  const next = async () => {
    const problem = passwordProblem(password);
    if (problem) return setError(problem);
    setError('');
    setBusy(true);
    const answer = await recoverAccount(code, password);
    setBusy(false);
    if (answer.ok) setFresh(answer.value.recovery);
    else setError(answer.message);
  };
  return (
    <Step title="Set a new password" lead="Type the recovery code you saved during setup. Every other device is signed out." next="Save and sign in" onNext={() => void next()} busy={busy} onBack={onBack} error={error}>
      <TextField label="Recovery code" name="code" autoComplete="off" autoCapitalize="characters" spellCheck={false} autoFocus value={code} onChange={(e) => setCode(e.target.value)} />
      <PasswordField isNew value={password} onChange={setPassword} hint={`At least ${PASSWORD_MIN} characters.`} />
    </Step>
  );
}

function SignIn({ salt }: { salt: string }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [forgot, setForgot] = useState(false);
  if (forgot) return <Recover onBack={() => setForgot(false)} />;
  const next = async () => {
    if (!username.trim() || !password) return setError('Type your username and password.');
    setError('');
    setBusy(true);
    const answer = await signIn(username, password, salt);
    if (answer.ok) return enterApp();
    setBusy(false);
    setError(answer.message);
  };
  return (
    <Step mark title="Welcome back" next="Sign in" onNext={() => void next()} busy={busy} error={error} aside={{ label: 'I forgot my password', onClick: () => setForgot(true) }}>
      <TextField label="Username" {...usernameProps} value={username} onChange={(e) => setUsername(e.target.value)} />
      <PasswordField value={password} onChange={setPassword} />
    </Step>
  );
}

function Page() {
  const [account, setAccount] = useState<AccountState | null>(null);
  const [error, setError] = useState('');
  const load = async () => {
    const answer = await getAccount();
    if (!answer.ok) return setError(answer.message);
    if (answer.value.signedIn) return enterApp();
    setAccount(answer.value);
  };
  useEffect(() => void load(), []);
  if (!account) return error ? <Step mark title="Memoria is out of reach" lead={error} next="Try again" onNext={() => window.location.reload()} /> : <p className="loading" role="status">Loading</p>;
  return account.setUp && account.salt ? <SignIn salt={account.salt} /> : <SetUp />;
}

applyTheme('system');
createRoot(document.getElementById('root') as HTMLElement).render(<StrictMode><Page /></StrictMode>);

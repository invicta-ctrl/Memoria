// The page at /signin, the only one served without a sign-in: the start of the one journey that ends in the app. It
// makes the one account, signs a device in, and replaces a forgotten passphrase. What is typed lives only here, so a
// reload starts over and nothing is left on the device.
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Button } from '../components/Button';
import { TextField } from '../components/Field';
import { createAccount, enterApp, getAccount, passwordProblem, PASSWORD_MIN, recoverAccount, sendCode, signIn, signInWithCode, usernameProblem, verifyCode, type AccountState, type Answer } from '../core/account';
import { CODE, EMAIL, LIMITS, tidyEmail, type CodeUse, type DeviceInfo } from '../core/account-api';
import { deviceKind } from '../core/device-kind';
import { syncChosen } from '../core/sync-choice';
import { applySolid, applyTheme } from '../core/theme';
import { CodeField } from './CodeField';
import { Constellation } from './Constellation';
import { PcStep } from './PcStep';
import { PROGRESS, Step } from './Step';
import '../styles/theme.css';
import '../components/components.css';
import '../styles/shell.css';

type Screen = 'welcome' | 'none' | 'pc' | 'identify' | 'code' | 'passphrase' | 'recovery' | 'forgot-email' | 'forgot-code' | 'forgot-new';
/** create: a new account. signin: an owner's device. recover: a new passphrase with an emailed code. */
type Flow = Exclude<CodeUse, 'add'>;
interface Sent { email: string; use: Flow; at: number; againAt: number }

const kind = deviceKind();
const device: DeviceInfo = { kind, name: { pc: 'Computer', phone: 'Phone', tablet: 'Tablet' }[kind] };

function Passphrase({ value, onChange, isNew }: { value: string; onChange: (value: string) => void; isNew?: boolean }) {
  const [shown, setShown] = useState(false);
  return (
    <>
      <TextField label={isNew ? 'New passphrase' : 'Passphrase'} type={shown ? 'text' : 'password'} name="password" autoComplete={isNew ? 'new-password' : 'current-password'} autoCapitalize="none" autoCorrect="off" spellCheck={false} value={value} hint={isNew ? `At least ${PASSWORD_MIN} characters. A few words together work well.` : undefined} onChange={(e) => onChange(e.target.value)} />
      <div><Button aria-pressed={shown} onClick={() => setShown(!shown)}>{shown ? 'Hide passphrase' : 'Show passphrase'}</Button></div>
    </>
  );
}

const plain = { autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false } as const;
const emailProps = { ...plain, type: 'email', name: 'email', inputMode: 'email', autoComplete: 'email', maxLength: 254 } as const;

/** Lets a password manager save the name with the passphrase when they are asked one after the other. */
const SavedName = ({ name }: { name: string }) => <input hidden type="text" name="username" autoComplete="username" value={name} readOnly />;

function Journey({ first, look }: { first: AccountState; look: () => Promise<Answer<AccountState>> }) {
  const [account, setAccount] = useState(first);
  const [screen, setScreen] = useState<Screen>('welcome');
  const [flow, setFlow] = useState<Flow>('signin');
  const [name, setName] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState<Sent | null>(null);
  const [ticket, setTicket] = useState('');
  const [recovery, setRecovery] = useState('');
  const [copied, setCopied] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const go = (to: Screen, message = '') => {
    setError(message);
    setScreen(to);
  };
  /** Runs a call with the button held, and says what went wrong. */
  const hold = async <T,>(work: () => Promise<Answer<T>>): Promise<Answer<T>> => {
    setError('');
    setBusy(true);
    const answer = await work();
    setBusy(false);
    if (!answer.ok) setError(answer.message);
    return answer;
  };
  const refresh = async () => {
    const answer = await look();
    if (answer.ok) {
      if (answer.value.signedIn) enterApp();
      setAccount(answer.value);
    }
    return answer;
  };

  /** A device that syncs already goes back to the screen it asked for. Any other is told that it is linked, and asked
   * about sync, on the way there. */
  const finish = () => {
    const to = ['', '#', '#/'].includes(window.location.hash) ? null : window.location.hash;
    if (to && syncChosen()) return enterApp(to);
    enterApp(to ? `#/setup/linked?to=${encodeURIComponent(to)}` : '#/setup/linked');
  };
  /** Someone else, such as a second tab, made the account first. */
  const taken = async () => {
    await refresh();
    setFlow('signin');
    setPassphrase('');
    go('identify', 'This Memoria already has an account. Sign in to it.');
  };

  const start = (kind: Flow, state = account) => {
    setFlow(kind);
    setPassphrase('');
    go(kind === 'signin' && !state.setUp ? 'none' : 'identify');
  };
  const getStarted = (state = account) => start(state.setUp ? 'signin' : 'create', state);
  const welcome = async (choice: 'start' | 'signin') => {
    setBusy(true);
    const answer = await refresh();
    setBusy(false);
    const state = answer.ok ? answer.value : account;
    if (choice === 'signin') return start('signin', state);
    if (device.kind !== 'pc' && state.pcReady === false) return go('pc');
    getStarted(state);
  };

  /** Sends a code and shows where to type it. One sent a moment ago is still good, so it is not sent twice. */
  const ask = async (email: string, use: Flow, again = false) => {
    if (!again && sent?.email === email && sent.use === use && Date.now() < sent.againAt) return go('code');
    const answer = await hold(() => sendCode(email, use));
    if (answer.ok) {
      setCode('');
      setSent({ email, use, at: Date.now(), againAt: Date.now() + answer.value.again * 1000 });
      return go('code');
    }
    if (answer.status === 409) return void taken();
    if (answer.status === 429 && answer.wait && sent?.email === email) setSent({ ...sent, againAt: Date.now() + answer.wait * 1000 });
    if (answer.status === 501) {
      setAccount({ ...account, emailOn: false });
      // Only a new account starts its name over: an owner goes on with the passphrase or the recovery code.
      if (use === 'create') setName('');
      go(use === 'create' ? 'identify' : use === 'recover' ? 'forgot-code' : 'passphrase', answer.message);
    }
  };

  const create = async () => {
    const problem = passwordProblem(passphrase, name.trim());
    if (problem) return setError(problem);
    const who = account.emailOn ? { email: tidyEmail(name), ticket } : { username: name.trim() };
    const answer = await hold(() => createAccount(who, passphrase, device));
    if (!answer.ok) {
      if (answer.status === 409) return void taken();
      // The proof of the address lasts a quarter of an hour.
      if (answer.status === 401 && account.emailOn) {
        setSent(null);
        go('identify', answer.message);
      }
      return;
    }
    setRecovery(answer.value.recovery);
    go('recovery');
  };

  const isAddress = EMAIL.test(tidyEmail(name));

  if (screen === 'welcome') {
    return (
      <Step
        id="welcome"
        center
        at={PROGRESS.welcome}
        art={<Constellation show="brain" />}
        title={<><span className="setup-title-soft">Welcome to </span>Memoria</>}
        lead="Your second brain, in one place."
        next="Get Started"
        busy={busy}
        error={error}
        onNext={() => void welcome('start')}
        asides={[{ label: 'I Already Have an Account', outlined: true, onClick: () => void welcome('signin') }]}
      />
    );
  }

  if (screen === 'none') {
    return <Step id="none" at={PROGRESS.welcome} title="No account here yet" lead="This Memoria is new. Make your account first." next="Get Started" busy={busy} error={error} onNext={() => void welcome('start')} onBack={() => go('welcome')} />;
  }

  if (screen === 'pc') {
    return <PcStep account={account} look={refresh} device={device.kind} onReady={() => getStarted()} onBack={() => go('welcome')} onSignIn={() => start('signin')} />;
  }

  if (screen === 'identify') {
    const creating = flow === 'create';
    const next = () => {
      const email = tidyEmail(name);
      if (creating && account.emailOn) return EMAIL.test(email) ? void ask(email, 'create') : setError('Check the email address.');
      if (creating) {
        const problem = usernameProblem(name);
        return problem ? setError(problem) : go('passphrase');
      }
      const problem = name.includes('@') ? (EMAIL.test(email) ? null : 'Check the email address.') : usernameProblem(name) && 'Type your email or your username.';
      return problem ? setError(problem) : go('passphrase');
    };
    const byEmail = creating && account.emailOn;
    return (
      <Step
        id={`identify-${flow}`}
        at={PROGRESS.identify}
        title={byEmail ? 'What is your email?' : creating ? 'Pick a username' : 'Welcome back'}
        lead={byEmail ? 'We send a code there to check that it is yours.' : undefined}
        next="Continue"
        busy={busy}
        error={error}
        onNext={next}
        onBack={() => go('welcome')}
      >
        {byEmail
          ? <TextField key="email" label="Email" {...emailProps} value={name} onChange={(e) => setName(e.target.value)} />
          : <TextField key="name" label={creating ? 'Username' : 'Email or username'} name="username" autoComplete="username" {...plain} inputMode={creating ? 'text' : 'email'} maxLength={creating ? 32 : 254} value={name} onChange={(e) => setName(e.target.value)} />}
      </Step>
    );
  }

  if (screen === 'code' && sent) {
    const next = async () => {
      if (!CODE.test(code)) return setError('Type the 6 digits from the email.');
      if (Date.now() - sent.at > LIMITS.codeMinutes * 60_000) return setError('That code is too old. Send a new one.');
      // A new passphrase is sent with the code, so it is checked there.
      if (sent.use === 'recover') return go('forgot-new');
      if (sent.use === 'signin') {
        const answer = await hold(() => signInWithCode(sent.email, code, device));
        if (answer.ok) finish();
        return;
      }
      const answer = await hold(() => verifyCode(sent.email, code));
      if (answer.ok) {
        setTicket(answer.value.ticket);
        go('passphrase');
      }
    };
    return (
      <Step
        id="code"
        at={PROGRESS.code}
        title="Check your email"
        // The same words whoever the address belongs to.
        lead={<>Type the code sent to <span className="setup-host">{sent.email}</span>. It works for {LIMITS.codeMinutes} minutes.</>}
        next="Continue"
        busy={busy}
        error={error}
        onNext={() => void next()}
        onBack={() => go(sent.use === 'create' ? 'identify' : sent.use === 'recover' ? 'forgot-email' : 'passphrase')}
      >
        <CodeField value={code} onChange={setCode} againAt={sent.againAt} busy={busy} onAgain={() => void ask(sent.email, sent.use, true)} />
      </Step>
    );
  }

  if (screen === 'passphrase') {
    if (flow === 'create') {
      return (
        <Step id="passphrase-new" at={PROGRESS.passphrase} title="Make a passphrase" lead="It never leaves this device." next="Create my account" busy={busy} error={error} onNext={() => void create()} onBack={() => go('identify')}>
          <SavedName name={name.trim()} />
          <Passphrase isNew value={passphrase} onChange={setPassphrase} />
        </Step>
      );
    }
    const next = async () => {
      if (!passphrase) return setError('Type your passphrase.');
      const { salt } = account;
      if (!salt) return go('none');
      const answer = await hold(() => signIn(name, passphrase, salt, device));
      if (answer.ok) finish();
    };
    const byCode = account.emailOn && isAddress;
    return (
      <Step
        id="passphrase"
        at={PROGRESS.passphrase}
        title="Your passphrase"
        lead="The one you made for Memoria. An older password works here too."
        next="Sign in"
        busy={busy}
        error={error}
        onNext={() => void next()}
        onBack={() => go('identify')}
        asides={[
          ...(byCode ? [{ label: 'Email me a code', outlined: true, onClick: () => void ask(tidyEmail(name), 'signin') }] : []),
          { label: 'I forgot my passphrase', onClick: () => { setPassphrase(''); setCode(''); go(byCode ? 'forgot-email' : 'forgot-code'); } },
        ]}
      >
        <SavedName name={name.trim()} />
        <Passphrase value={passphrase} onChange={setPassphrase} />
      </Step>
    );
  }

  if (screen === 'forgot-email') {
    const next = () => (isAddress ? void ask(tidyEmail(name), 'recover') : setError('Check the email address.'));
    return (
      <Step id="forgot-email" at={PROGRESS.identify} title="Get a code by email" lead="Use the address saved with your account." next="Email me a code" busy={busy} error={error} onNext={next} onBack={() => go('passphrase')} asides={[{ label: 'Use my recovery code instead', onClick: () => { setCode(''); go('forgot-code'); } }]}>
        <TextField label="Email" {...emailProps} value={name} onChange={(e) => setName(e.target.value)} />
      </Step>
    );
  }

  if (screen === 'forgot-code' || screen === 'forgot-new') {
    const emailed = screen === 'forgot-new';
    const next = async () => {
      const problem = passwordProblem(passphrase);
      if (problem) return setError(problem);
      const answer = await hold(() => recoverAccount(emailed ? { email: sent!.email, code } : { code }, passphrase));
      if (!answer.ok) {
        if (emailed && answer.status === 401) go('code', answer.message);
        return;
      }
      // The older recovery code is gone with the reset, so the new one is always shown.
      setRecovery(answer.value.recovery);
      go('recovery');
    };
    return (
      <Step
        id={screen}
        at={PROGRESS.passphrase}
        title="Set a new passphrase"
        lead={!emailed && !account.emailOn ? 'Email codes are off here, so use the recovery code you saved. Your other devices will be signed out.' : 'Your other devices will be signed out.'}
        next="Save and sign in"
        busy={busy}
        error={error}
        onNext={() => void next()}
        onBack={() => go(emailed ? 'code' : 'passphrase')}
        asides={!emailed && account.emailOn ? [{ label: 'Email me a code instead', onClick: () => go('forgot-email') }] : []}
      >
        {!emailed && <TextField label="Recovery code" name="recovery" autoComplete="off" autoCapitalize="characters" spellCheck={false} value={code} onChange={(e) => setCode(e.target.value)} />}
        <Passphrase isNew value={passphrase} onChange={setPassphrase} />
      </Step>
    );
  }

  return (
    <Step id="recovery" at={PROGRESS.recovery} title="Save your recovery code" lead="It is your way back in if you forget your passphrase and cannot get email, and it shows only once." next="I saved it" onNext={() => (flow === 'create' ? enterApp('#/setup') : finish())}>
      <p className="setup-code num">{recovery}</p>
      <div className="setup-actions setup-center">
        <Button onClick={() => navigator.clipboard.writeText(recovery).then(() => setCopied('Copied'), () => setCopied('Copying did not work. Write it down instead.'))}>Copy code</Button>
      </div>
      <p role="status">{copied}</p>
    </Step>
  );
}

function Page() {
  const [account, setAccount] = useState<AccountState | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    void getAccount().then((answer) => {
      if (!answer.ok) return setError(answer.message);
      if (answer.value.signedIn) return enterApp();
      setAccount(answer.value);
    });
  }, []);
  if (account) return <Journey first={account} look={getAccount} />;
  return error ? <Step id="unreachable" title="Memoria is out of reach" lead={error} next="Try again" onNext={() => window.location.reload()} /> : <p className="loading" role="status">Loading</p>;
}

applyTheme('system');
applySolid();
createRoot(document.getElementById('root') as HTMLElement).render(<StrictMode><Page /></StrictMode>);

// The page at /signin, the only one served without a sign-in: the start of the one journey that ends in the app. It
// makes the one account, signs a device in, and replaces a forgotten passphrase. What is typed lives only here, so a
// reload starts over and nothing is left on the device.
import { lazy, StrictMode, Suspense, useEffect, useState, type ComponentType } from 'react';
import { createRoot } from 'react-dom/client';
import { Button } from '../components/Button';
import { TextField } from '../components/Field';
import { CLAIM, createAccount, enterApp, getAccount, passwordProblem, PASSWORD_MIN, recoverAccount, sendCode, signIn, signInWithCode, signInWithLink, usernameProblem, verifyCode, type AccountState, type Answer } from '../core/account';
import { CODE, EMAIL, LIMITS, tidyEmail, type CodeUse, type DeviceInfo } from '../core/account-api';
import { deviceKind } from '../core/device-kind';
import { eraseDevice } from '../core/erase-device';
import { setSync, syncChosen } from '../core/sync-choice';
import { mark } from '../core/signed-out';
import { applySolid, applyTheme } from '../core/theme';
import { CodeField } from './CodeField';
import { Constellation } from './Constellation';
import { canScan, linkIn } from './scanner';
import type { ScanProps } from './Scan';
import { PROGRESS, Step } from './Step';
import '../styles/theme.css';
import '../components/components.css';
import '../styles/shell.css';

/** In place of a scan screen that could not be loaded: typing the code is the way on. */
function NoScan({ onType }: ScanProps) {
  useEffect(() => onType(), []);
  return null;
}
const Scan = lazy<ComponentType<ScanProps>>(() => import('./Scan').catch(() => ({ default: NoScan })));

/** Whether something is saved on this device already, as far as the browser says. */
const holdsData = async () => (await indexedDB.databases?.().catch(() => []))?.some(({ name }) => name === 'memoria') ?? false;

type Screen = 'welcome' | 'none' | 'scan' | 'link' | 'link-here' | 'claimed' | 'leftover' | 'claim' | 'identify' | 'code' | 'passphrase' | 'recovery' | 'forgot-email' | 'forgot-code' | 'forgot-new';
/** create: a new account. signin: an owner's device. recover: a new passphrase with an emailed code. */
type Flow = Exclude<CodeUse, 'add'>;
interface Sent { email: string; use: Flow; at: number; againAt: number }

const kind = deviceKind();
const device: DeviceInfo = { kind, name: /iPhone|iPad|Android/.exec(navigator.userAgent)?.[0] ?? { pc: 'Computer', phone: 'Phone', tablet: 'Tablet' }[kind] };


/** A code the phone's own camera put in the address. It is taken out of the address at once, and used only on a press. */
const scanned = linkIn(window.location.hash);
if (scanned) window.history.replaceState(null, '', window.location.pathname);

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
  const [claim, setClaim] = useState(() => (first.claimNeeded ? localStorage.getItem(CLAIM) ?? '' : ''));
  const [screen, setScreen] = useState<Screen>(scanned ? 'link-here' : first.claimNeeded && claim ? 'claimed' : 'welcome');
  const [linkCode, setLinkCode] = useState(scanned);
  const [flow, setFlow] = useState<Flow>('signin');
  const [name, setName] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState<Sent | null>(null);
  const [ticket, setTicket] = useState('');
  /** The claim says enough: the account is made with a username, and an address can be added in Core later. */
  const [noEmail, setNoEmail] = useState(false);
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
    setNoEmail(false);
    setPassphrase('');
    go('identify', 'This Memoria already has an account. Sign in to it.');
  };

  const byEmail = account.emailOn && !noEmail;
  const start = (kind: Flow, state = account) => {
    setFlow(kind);
    setNoEmail(false);
    setPassphrase('');
    go(kind === 'signin' && !state.setUp ? 'none' : 'identify');
  };
  /** On to a new account: with the claim that is at hand, by typing it, or with none where none is asked for. */
  const setUp = (state = account) => (state.claimNeeded && !claim ? go('claim') : start('create', state));
  /** What was kept here before would go into the new account with the first sync, so it is asked about first. */
  const askLeftover = async (state = account) => ((await holdsData()) ? go('leftover') : setUp(state));
  const getStarted = (state = account) => (state.setUp ? start('signin', state) : askLeftover(state));
  const welcome = async (choice: 'start' | 'signin') => {
    setBusy(true);
    const answer = await refresh();
    setBusy(false);
    const state = answer.ok ? answer.value : account;
    if (choice === 'signin') return start('signin', state);
    void getStarted(state);
  };

  /**
   * A link code signs this device in in full: sync goes on, and the app opens. Where something was kept here without
   * sync, it may be from before an erase, so the person is asked before it goes anywhere.
   */
  const link = async (code: string) => {
    if (!code.trim()) return setError('Type the code from your PC.');
    const answer = await hold(() => signInWithLink(code.trim(), device));
    // A code that was scanned and did not work is not scanned again and again: typing a new one is the way on.
    if (!answer.ok) return go(screen === 'link-here' ? 'link-here' : 'link', answer.message);
    if (!syncChosen() && (await holdsData())) return enterApp('#/setup/linked');
    setSync(true);
    enterApp('#/');
  };
  const scan = canScan();

  /** Sends a code and shows where to type it. One sent a moment ago is still good, so it is not sent twice. */
  const ask = async (email: string, use: Flow, again = false) => {
    if (!again && sent?.email === email && sent.use === use && Date.now() < sent.againAt) return go('code');
    const answer = await hold(() => sendCode(email, use, use === 'create' && claim ? claim : undefined));
    if (answer.ok) {
      setCode('');
      setSent({ email, use, at: Date.now(), againAt: Date.now() + answer.value.again * 1000 });
      return go('code');
    }
    if (answer.status === 409) return void taken();
    // Asking for a new account's code is refused for its claim alone.
    if (answer.status === 401 && use === 'create') return go('claim', answer.message);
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
    const who = byEmail ? { email: tidyEmail(name), ticket } : { username: name.trim() };
    const answer = await hold(() => createAccount(who, passphrase, device, claim || undefined));
    if (!answer.ok) {
      if (answer.status === 409) return void taken();
      // The proof of the address lasts a quarter of an hour.
      if (answer.status === 401 && byEmail) {
        setSent(null);
        go('identify', answer.message);
      } else if (answer.status === 401) go('claim', answer.message);
      return;
    }
    localStorage.removeItem(CLAIM);
    setRecovery(answer.value.recovery);
    go('recovery');
  };

  const isAddress = EMAIL.test(tidyEmail(name));

  // A page left open looks again when it comes back to the front: the account may have been made on another device.
  useEffect(() => {
    if (screen !== 'welcome') return;
    const back = () => { if (document.visibilityState === 'visible') void refresh(); };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [screen]);

  if (screen === 'welcome') {
    // Only a PC that is signed in shows a code to link a phone with, so before there is an account none is asked for.
    const byCode = device.kind !== 'pc' && account.setUp;
    return (
      <Step
        id="welcome"
        center
        at={PROGRESS.welcome}
        art={<Constellation show="brain" />}
        title={<><span className="setup-title-soft">Welcome to </span>Memoria</>}
        lead={byCode || device.kind === 'pc' ? 'Your second brain, in one place.' : 'Make your account here. Your PC signs in to it afterwards.'}
        next={byCode ? (scan ? 'Scan the code on your PC' : 'Type the code on your PC') : device.kind === 'pc' ? 'Get Started' : 'Set Up Memoria'}
        busy={busy}
        error={error}
        onNext={() => (byCode ? go(scan ? 'scan' : 'link') : void welcome('start'))}
        asides={[
          ...(byCode && scan ? [{ label: 'Type the code', outlined: true, onClick: () => go('link') }] : []),
          { label: 'I Already Have an Account', outlined: true, onClick: () => void welcome('signin') },
        ]}
      />
    );
  }

  if (screen === 'scan') {
    return (
      <Suspense fallback={<p className="loading" role="status">Loading</p>}>
        <Scan onCode={(code) => void link(code)} onType={() => go('link')} onBack={() => go('welcome')} />
      </Suspense>
    );
  }

  if (screen === 'link' || screen === 'link-here') {
    const here = screen === 'link-here';
    return (
      <Step
        id={screen}
        at={PROGRESS.identify}
        title={here ? 'Link this browser?' : 'Type the code on your PC'}
        lead={here ? 'To use Memoria from your Home Screen, open it there instead and type the code your PC shows.' : 'On your PC, choose to link a phone. The code works once, for 5 minutes.'}
        next={here ? 'Link this browser' : 'Link this phone'}
        busy={busy}
        error={error}
        onNext={() => void link(linkCode)}
        onBack={() => go('welcome')}
      >
        {!here && <TextField label="Code from your PC" name="link" autoComplete="one-time-code" autoCapitalize="characters" autoCorrect="off" spellCheck={false} value={linkCode} onChange={(e) => setLinkCode(e.target.value)} />}
      </Step>
    );
  }

  if (screen === 'claimed') {
    return (
      <Step id="claimed" at={PROGRESS.welcome} title="Memoria is new again" lead="Keep this claim code until your account is made. Only it can set Memoria up again, from this or another device." next="Set up now" busy={busy} error={error} onNext={() => void welcome('start')} asides={[{ label: 'Use another code', onClick: () => { setClaim(''); void holdsData().then((holds) => go(holds ? 'leftover' : 'claim')); } }]}>
        <p className="setup-code num">{claim}</p>
        <div className="setup-actions setup-center">
          <Button onClick={() => navigator.clipboard.writeText(claim).then(() => setCopied('Copied'), () => setCopied('Copying did not work. Write it down instead.'))}>Copy code</Button>
        </div>
        <p role="status">{copied}</p>
      </Step>
    );
  }

  if (screen === 'leftover') {
    const empty = async () => {
      setBusy(true);
      await eraseDevice();
      // The saved app stays shut until there is an account, or it would open and keep something here again.
      mark(true);
      setBusy(false);
      setUp();
    };
    return (
      <Step id="leftover" at={PROGRESS.welcome} title="Start empty on this device?" lead="It still holds what you saved in Memoria before. Erasing that cannot be undone." next="Erase it and start empty" busy={busy} error={error} onNext={() => void empty()} onBack={() => go('welcome')} asides={[{ label: 'Keep what is here', onClick: () => setUp() }]} />
    );
  }

  if (screen === 'claim') {
    // Typed again after it was refused, it goes on the way that was chosen: with an email, or without one.
    const next = () => {
      if (!claim.trim()) return setError('Type the claim code.');
      setFlow('create');
      setPassphrase('');
      go('identify');
    };
    return (
      <Step id="claim" at={PROGRESS.welcome} title="Type the claim code" lead="You were given it when this Memoria was erased. It is not the code a PC shows to link a phone." next="Continue" error={error} onNext={next} onBack={() => go('welcome')}>
        <TextField label="Claim code" name="claim" autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} value={claim} onChange={(e) => setClaim(e.target.value)} />
      </Step>
    );
  }

  if (screen === 'none') {
    return <Step id="none" at={PROGRESS.welcome} title="No account here yet" lead="This Memoria is new. Make your account first." next="Get Started" busy={busy} error={error} onNext={() => void welcome('start')} onBack={() => go('welcome')} />;
  }

  if (screen === 'identify') {
    const creating = flow === 'create';
    const next = () => {
      const email = tidyEmail(name);
      if (creating && byEmail) return EMAIL.test(email) ? void ask(email, 'create') : setError('Check the email address.');
      if (creating) {
        const problem = usernameProblem(name);
        return problem ? setError(problem) : go('passphrase');
      }
      const problem = name.includes('@') ? (EMAIL.test(email) ? null : 'Check the email address.') : usernameProblem(name) && 'Type your email or your username.';
      return problem ? setError(problem) : go('passphrase');
    };
    const asksEmail = creating && byEmail;
    /** From the email to a username and back; what was typed for the one is no good for the other. */
    const swap = () => { setNoEmail(!noEmail); setName(''); setError(''); };
    return (
      <Step
        id={`identify-${flow}${noEmail ? '-name' : ''}`}
        at={PROGRESS.identify}
        title={asksEmail ? 'What is your email?' : creating ? 'Pick a username' : 'Welcome back'}
        lead={asksEmail ? 'We send a code there to check that it is yours.' : creating && noEmail ? 'You sign in with it on your other devices. You can add an email in Core later.' : undefined}
        next="Continue"
        busy={busy}
        error={error}
        onNext={next}
        // Back to the claim, so that a wrong one can be typed again, also after too many tries.
        onBack={() => (noEmail ? swap() : go(creating && account.claimNeeded ? 'claim' : 'welcome'))}
        asides={asksEmail && account.claimNeeded ? [{ label: 'Go on without email', outlined: true, onClick: swap }] : []}
      >
        {asksEmail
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

// "Set up your PC first", for a phone or tablet. The account is made on the PC, and this screen waits until that PC
// has synced once. It looks again every few seconds while it is on screen.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AccountState, Answer } from '../core/account';
import { Constellation } from './Constellation';
import { PROGRESS, Step } from './Step';

export const LOOK_EVERY = 4000;
/** Long enough to read that the PC is ready. */
const READY_PAUSE = 1800;

interface Props {
  account: AccountState;
  look: () => Promise<Answer<AccountState>>;
  device: 'phone' | 'tablet' | 'pc';
  onReady: () => void;
  onBack: () => void;
  onSignIn: () => void;
}

export function PcStep({ account, look, device, onReady, onBack, onSignIn }: Props) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [notYet, setNotYet] = useState(false);
  const ready = account.pcReady !== false;
  const thing = device === 'tablet' ? 'tablet' : 'phone';

  const latest = useRef({ look, onReady });
  useEffect(() => { latest.current = { look, onReady }; });

  const check = useCallback(async () => {
    const answer = await latest.current.look();
    setProblem(answer.ok ? '' : answer.message);
    return answer;
  }, []);

  useEffect(() => {
    if (ready) {
      const go = setTimeout(() => latest.current.onReady(), READY_PAUSE);
      return () => clearTimeout(go);
    }
    let timer: ReturnType<typeof setInterval> | undefined;
    const watch = () => {
      clearInterval(timer);
      if (document.visibilityState !== 'visible') return;
      void check();
      timer = setInterval(() => void check(), LOOK_EVERY);
    };
    watch();
    document.addEventListener('visibilitychange', watch);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', watch);
    };
  }, [ready, check]);

  const press = async () => {
    if (ready) return onReady();
    setBusy(true);
    setNotYet(false);
    const answer = await check();
    setBusy(false);
    setNotYet(answer.ok && answer.value.pcReady === false);
  };

  const status = ready
    ? 'Your PC is ready.'
    : notYet
      ? 'Not yet. Finish on your PC, then check again.'
      : account.setUp ? 'Your account is made. Now turn on sync on your PC.' : 'Waiting for your PC.';

  return (
    <Step
      id="pc"
      split
      at={PROGRESS.pc}
      art={<Constellation show={ready ? 'linked' : 'pair'} device={device} />}
      title="Set up your PC first"
      next={ready ? 'Continue' : 'Check Connection'}
      busy={busy}
      onNext={() => void press()}
      onBack={onBack}
      error={problem}
      asides={[{ label: 'I Already Have an Account', onClick: onSignIn }]}
    >
      <ol className="setup-how">
        <li><span>On your PC, open Memoria at <span className="setup-host">{window.location.host}</span> , {account.setUp ? 'sign in' : 'make your account'} and turn on sync.</span></li>
        <li><span>That links your PC to your own private cloud.</span></li>
        <li><span>Then turn on sync here too, and your {thing} stays in step with it.</span></li>
      </ol>
      <p className="setup-status" role="status" data-done={ready ? '' : undefined}>{status}</p>
    </Step>
  );
}

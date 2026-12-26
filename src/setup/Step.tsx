// One question or idea at a time, with the way on always at the bottom. The sign-in page and the first-time setup share it.
import { useEffect, useRef, type FormEvent, type ReactNode } from 'react';
import { Button } from '../components/Button';
import { BackIcon } from '../components/icons';
import './setup.css';

/** Welcome, username, password and recovery code happen before the app opens; the rest inside it. */
export const ACCOUNT_STEPS = 4;
export const SETUP_STEPS = ACCOUNT_STEPS + 6;

interface StepProps {
  title: string;
  lead?: ReactNode;
  /** Which step this is, from 1. Left out where there is no journey, such as signing in. */
  at?: number;
  next: string;
  onNext: () => void;
  busy?: boolean;
  onBack?: () => void;
  /** A quieter way on, such as Skip. */
  aside?: { label: string; onClick: () => void };
  error?: string;
  mark?: boolean;
  children?: ReactNode;
}

export function Step({ title, lead, at, next, onNext, busy = false, onBack, aside, error, mark, children }: StepProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    // A field that asked for the focus keeps it.
    if (!document.activeElement?.closest('.setup-body')) heading.current?.focus({ preventScroll: true });
  }, [title]);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!busy) onNext();
  };
  return (
    <form className="setup" onSubmit={submit} noValidate>
      <header className="setup-top">
        {onBack && <button type="button" className="round" aria-label="Back" onClick={onBack} disabled={busy}><BackIcon size={20} /></button>}
        {at !== undefined && (
          <div className="setup-progress" role="progressbar" aria-label="Setup" aria-valuemin={0} aria-valuemax={SETUP_STEPS} aria-valuenow={at} aria-valuetext={`Step ${at} of ${SETUP_STEPS}`}>
            <span style={{ transform: `translateX(${(at / SETUP_STEPS - 1) * 100}%)` }} />
          </div>
        )}
      </header>
      <main className="setup-body" key={title}>
        {mark && <img className="setup-mark" src="/icons/mark.svg" alt="" width={72} height={72} />}
        <h1 ref={heading} tabIndex={-1}>{title}</h1>
        {lead && <p className="setup-lead">{lead}</p>}
        {children}
      </main>
      <footer className="setup-foot">
        <p className="setup-error" role="alert">{error}</p>
        <Button type="submit" variant="primary" block disabled={busy}>{busy ? 'One moment' : next}</Button>
        {aside && <Button variant="plain" block onClick={aside.onClick} disabled={busy}>{aside.label}</Button>}
      </footer>
    </form>
  );
}

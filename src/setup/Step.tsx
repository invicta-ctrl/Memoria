// One focused screen at a time, with a progress bar on top and the way on at the bottom. The sign-in page and the
// first-time setup are one journey, so both use it.
import { useEffect, useRef, type FormEvent, type ReactNode } from 'react';
import { Button } from '../components/Button';
import { BackIcon } from '../components/icons';
import './setup.css';

/** How far along each screen is, in percent. One scale for both pages, so the bar never steps back on the way on. */
export const PROGRESS = { welcome: 6, pc: 14, identify: 28, code: 42, passphrase: 56, recovery: 68, profile: 80, facts: 90, linked: 100 };

interface StepProps {
  /** Which screen this is. Its heading takes the focus when it changes. */
  id: string;
  title: ReactNode;
  lead?: ReactNode;
  /** One of PROGRESS. Left out where there is no journey, such as editing the profile. */
  at?: number;
  next: string;
  onNext: () => void;
  busy?: boolean;
  onBack?: () => void;
  /** Quieter ways on. An outlined one is a choice of its own; the others are links. */
  asides?: { label: string; onClick: () => void; outlined?: boolean }[];
  error?: string;
  /** The moving object. It sits above the words on a phone, and beside them from 768 px where `split` is set. */
  art?: ReactNode;
  center?: boolean;
  split?: boolean;
  children?: ReactNode;
}

export function Step({ id, title, lead, at, next, onNext, busy = false, onBack, asides = [], error, art, center, split, children }: StepProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [id]);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!busy) onNext();
  };
  return (
    <form className="setup" data-center={center ? '' : undefined} data-split={split ? '' : undefined} onSubmit={submit} noValidate>
      <header className="setup-top">
        {onBack ? <button type="button" className="round" aria-label="Back" onClick={onBack} disabled={busy}><BackIcon size={20} /></button> : <span aria-hidden />}
        {at !== undefined && (
          <div className="setup-progress" role="progressbar" aria-label="Setup" aria-valuemin={0} aria-valuemax={100} aria-valuenow={at}>
            <span style={{ transform: `scaleX(${at / 100})` }} />
          </div>
        )}
        <span aria-hidden />
      </header>
      {art && <div className="setup-art">{art}</div>}
      <main className="setup-body" key={id}>
        <h1 ref={heading} tabIndex={-1}>{title}</h1>
        {lead && <p className="setup-lead">{lead}</p>}
        {children}
      </main>
      <footer className="setup-foot">
        <p className="setup-error" role="alert">{error}</p>
        <Button type="submit" variant="primary" block disabled={busy}>{busy ? 'One moment' : next}</Button>
        {asides.map((aside) => <Button key={aside.label} variant={aside.outlined ? 'secondary' : 'plain'} block onClick={aside.onClick} disabled={busy}>{aside.label}</Button>)}
      </footer>
    </form>
  );
}

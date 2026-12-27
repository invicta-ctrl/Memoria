// The six-digit code from an email: one real input, so a phone can fill it in and pasting works, and "Send again".
import { useEffect, useState } from 'react';
import { Button } from '../components/Button';
import { TextField } from '../components/Field';
import { useCountdown } from '../core/countdown';
import './setup.css';

interface Props {
  value: string;
  onChange: (code: string) => void;
  /** When another code may be asked for, in milliseconds. */
  againAt: number;
  onAgain: () => void;
  busy?: boolean;
}

export function CodeField({ value, onChange, againAt, onAgain, busy }: Props) {
  const { remaining, start } = useCountdown();
  const [said, setSaid] = useState(false);
  useEffect(() => {
    if (againAt > Date.now()) start((againAt - Date.now()) / 1000);
    // start is new on every render, and only a new time restarts the count.
  }, [againAt]);
  return (
    <>
      <div className="setup-code-input">
        {/* No maxLength: it would cut a pasted "123 456" short. Only the digits are kept. */}
        <TextField label="6-digit code" name="code" inputMode="numeric" autoComplete="one-time-code" autoCorrect="off" spellCheck={false} value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 6))} />
      </div>
      <div className="setup-actions setup-center">
        <Button variant="plain" className="num" disabled={busy || remaining > 0} onClick={() => { setSaid(true); onAgain(); }}>{remaining > 0 ? `Send again in ${remaining < 120 ? `${remaining} s` : `${Math.ceil(remaining / 60)} min`}` : 'Send again'}</Button>
      </div>
      <p className="visually-hidden" role="status">{said && remaining > 0 ? 'A new code is on its way.' : ''}</p>
    </>
  );
}

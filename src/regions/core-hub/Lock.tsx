// The two questions a locked copy asks: the passphrase to lock one with, and the one that opens one. A passphrase
// lives only in these fields, and goes when they do.
import { useRef, useState, type FormEvent } from 'react';
import { Button, TextField } from '../../components';

/** A floor only: a short or common passphrase can still be guessed by whoever has the file. */
const SHORTEST = 12;

/** How to save a copy: locked, which is offered first, or plain. */
export function SaveChoice({ busy, onSave, onCancel }: { busy: boolean; onSave: (passphrase?: string) => void; onCancel: () => void }) {
  const [first, setFirst] = useState('');
  const [again, setAgain] = useState('');
  const [wrong, setWrong] = useState<{ first?: string; again?: string }>({});
  const lock = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const at = [...first].length < SHORTEST ? 0 : first !== again ? 1 : null;
    setWrong(at === 0 ? { first: `Use at least ${SHORTEST} characters.` } : at === 1 ? { again: 'The two are not the same.' } : {});
    if (at === null) onSave(first);
    else (event.currentTarget.elements[at] as HTMLInputElement).focus();
  };
  return (
    <form className="core-hub-lock" onSubmit={lock} aria-label="Save a copy">
      <p className="core-hub-text">A copy holds everything here, the people you keep among it. Lock it with a passphrase. A lost passphrase cannot be recovered, and the copy then cannot be opened.</p>
      <TextField label="Passphrase" hint={`At least ${SHORTEST} characters.`} type="password" autoComplete="new-password" autoFocus value={first} error={wrong.first} onChange={(e) => setFirst(e.target.value)} />
      <TextField label="Type it again" type="password" autoComplete="new-password" value={again} error={wrong.again} onChange={(e) => setAgain(e.target.value)} />
      <div className="core-hub-actions">
        <Button type="submit" variant="primary" disabled={busy}>Save locked copy</Button>
        <Button onClick={onCancel} disabled={busy}>Cancel</Button>
      </div>
      <p className="core-hub-text">Without a lock, anyone who gets the file can read everything in it.</p>
      <Button variant="plain" onClick={() => onSave()} disabled={busy}>Save without a lock</Button>
      <p className="core-hub-text" role="status">{busy ? 'Saving the copy' : ''}</p>
    </form>
  );
}

/** Why a locked file did not open. Only a wrong passphrase is the field's fault. */
const NOT_OPENED = {
  passphrase: 'That passphrase does not open this copy.',
  damaged: 'This file is damaged and cannot be opened. Nothing here was changed.',
  newer: 'That backup is from a newer version of Memoria. Update the app first.',
  failed: 'The copy could not be opened. Try again.',
};

/** A locked file was chosen: nothing is read from it until its passphrase opens all of it. */
export function Unlock({ file, onOpened, onCancel }: { file: Uint8Array<ArrayBuffer>; onOpened: (text: string) => void; onCancel: () => void }) {
  const [passphrase, setPassphrase] = useState('');
  const [why, setWhy] = useState<keyof typeof NOT_OPENED | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const open = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setWhy(null);
    const opened = await import('../../core/lock').then(({ openCopy }) => openCopy(file, passphrase)).catch(() => null);
    setBusy(false);
    if (opened?.ok) return onOpened(opened.text);
    setWhy(opened?.why ?? 'failed');
    input.current?.focus();
  };
  return (
    <form className="core-hub-lock" onSubmit={open} aria-label="Open a locked copy">
      <p className="core-hub-text">This copy is locked. Type its passphrase.</p>
      <TextField ref={input} label="Passphrase" type="password" autoComplete="off" autoFocus value={passphrase} error={why === 'passphrase' ? NOT_OPENED[why] : ''} onChange={(e) => setPassphrase(e.target.value)} />
      {why && why !== 'passphrase' && <p className="core-hub-error" role="alert">{NOT_OPENED[why]}</p>}
      <div className="core-hub-actions">
        <Button type="submit" variant="primary" disabled={busy || !passphrase}>Open the copy</Button>
        <Button onClick={onCancel} disabled={busy}>Cancel</Button>
      </div>
      <p className="core-hub-text" role="status">{busy ? 'Opening the copy' : ''}</p>
    </form>
  );
}

// The list of kept copies, opened from "Your data". Loaded only when it is opened.
import { useEffect, useMemo, useState } from 'react';
import { Button } from '../../components';
import { useAppData } from '../../core/data-context';
import type { KeptAside } from '../../core/device-store';
import { describe, type Change, type Kept } from '../../core/replaced';
import { copyHolds, LEFT_OUT } from './logic';

const when = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
/** How long a dismissal can be taken back. */
const UNDO_MS = 8000;
/** A whole copy can be very long; all of it is copied, this much is shown. */
const SHOWN = 4000;

export default function Replaced({ copies, onChanged, onRestore }: { copies: KeptAside[]; onChanged: () => void; onRestore: (text: string) => void }) {
  const { data, dispatch, dropCopy, keepCopy } = useAppData();
  const [open, setOpen] = useState<number | null>(null);
  const [said, setSaid] = useState('');
  const [dismissed, setDismissed] = useState<KeptAside | null>(null);
  // Newest first, by when each was made: one brought back goes to its old place.
  const list = useMemo(() => copies.map((aside) => describe(aside, data, dispatch)).sort((a, b) => b.at.localeCompare(a.at) || b.key - a.key), [copies, data, dispatch]);

  useEffect(() => {
    if (!dismissed) return;
    const timer = setTimeout(() => setDismissed(null), UNDO_MS);
    return () => clearTimeout(timer);
  }, [dismissed]);

  const tried = async (work: () => Promise<unknown>, done: string, failed: string) => {
    setSaid('');
    try {
      await work();
      setSaid(done);
    } catch {
      setSaid(failed);
    }
  };

  const dismiss = (item: Kept) => {
    const aside = copies.find((c) => c.key === item.key)!;
    void tried(async () => {
      await dropCopy(item.key);
      setDismissed(aside);
      setOpen(null);
      onChanged();
    }, 'Dismissed.', 'That could not be dismissed. Try again.');
  };

  const undo = (aside: KeptAside) =>
    void tried(async () => {
      await keepCopy(aside);
      setDismissed(null);
      onChanged();
    }, 'Kept again.', 'That could not be undone. Try again.');

  const putBack = async (change: Change) => {
    setSaid('');
    const result = await change.putBack!().catch(() => null);
    // Why it failed is said: it may be that what stood before is gone.
    setSaid(result?.ok ? 'Put back as a new change.' : `${result?.error.message ?? 'That could not be put back.'} Copy its text instead.`);
  };

  return (
    <div className="core-hub-panel">
      {!list.length && <p className="core-hub-text">Nothing has been replaced.</p>}
      <ul className="core-hub-kept">
        {list.map((item) => (
          <li key={item.key}>
            <Button aria-expanded={open === item.key} onClick={() => { setSaid(''); setOpen(open === item.key ? null : item.key); }}>
              <span className="core-hub-kept-title">{item.title}</span>
              <span className="core-hub-text num">{when.format(new Date(item.at))} · {item.name}</span>
            </Button>
            {open === item.key && (
              <div className="core-hub-kept-open">
                {item.data && <p className="core-hub-text">It holds {copyHolds(item.data)}.</p>}
                {item.loses && <p className="core-hub-text">{LEFT_OUT}</p>}
                {item.changes.length ? (
                  item.changes.map((change, i) => (
                    <div key={i}>
                      <p className="core-hub-text">{change.name}</p>
                      <pre tabIndex={0}>{change.text.slice(0, SHOWN)}</pre>
                      {change.putBack && <Button onClick={() => void putBack(change)}>{change.label ?? 'Put it back'}</Button>}
                    </div>
                  ))
                ) : <pre tabIndex={0}>{item.text.slice(0, SHOWN)}</pre>}
                {(item.restore || item.unreadable !== undefined) && <p className="core-hub-text">A saved file is not locked: anyone who gets it can read it.</p>}
                <div className="core-hub-actions">
                  <Button onClick={() => void tried(() => navigator.clipboard.writeText(item.text), 'Copied.', 'The text could not be copied.')}>Copy text</Button>
                  {item.restore && <Button onClick={() => onRestore(item.restore!)}>Restore this copy…</Button>}
                  {item.restore && item.unreadable === undefined && <Button onClick={() => void tried(async () => (await import('../../core/save-file')).saveKept(item.restore!, item.at), 'Copy saved.', 'The copy could not be saved. Try again.')}>Save as a file</Button>}
                  {item.unreadable !== undefined && <Button onClick={() => void tried(async () => (await import('../../core/save-file')).saveDamaged(item.unreadable!), 'Copy saved.', 'The copy could not be saved. Try again.')}>Save the unreadable copy</Button>}
                  <Button onClick={() => dismiss(item)}>Dismiss</Button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
      <p className="core-hub-text" role="status">{said}</p>
      {dismissed && <Button onClick={() => undo(dismissed)}>Undo</Button>}
    </div>
  );
}

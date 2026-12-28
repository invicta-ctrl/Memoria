// Copies of everything: save one outside the app, bring one back, and see how safely this device keeps the data.
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Button, GroupedList, GroupedRow } from '../../components';
import { readBackup } from '../../core/backup';
import { useAppData } from '../../core/data-context';
import { dayKey } from '../../core/dates';
import type { KeptAside, Space } from '../../core/device-store';
import { useSaveCopy } from './use-save-copy';
import { copyAge, copyHolds, formatSize, LEFT_OUT } from './logic';

const Replaced = lazy(() => import('./Replaced'));
const when = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
/** A restore turns sync off on this device, whether or not it then works. */
const OFF = 'Sync is off on this device.';

/** A chosen file that was read and checked, waiting for a yes. */
interface Chosen {
  text: string;
  holds: string;
  savedAt: string | null;
  loses: boolean;
}

export function Copies() {
  const { data, backup, restore, space, copies } = useAppData();
  const { save, saving, said } = useSaveCopy();
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; bad?: boolean }>({ text: '' });
  /** What a restore replaced, to put back. Kept until the sheet is closed for good. */
  const [before, setBefore] = useState<string | null>(null);
  const [room, setRoom] = useState<Space | null>(null);
  /** The copies this device kept of what was replaced or could not be read. */
  const [kept, setKept] = useState<KeptAside[]>([]);
  const [showKept, setShowKept] = useState(false);
  const look = useCallback(() => void copies().then(setKept, () => undefined), [copies]);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let live = true;
    space().then((s) => live && setRoom(s), () => undefined);
    look();
    return () => { live = false; };
  }, [space, look, data]);

  const choose = async (picked: File | undefined) => {
    if (!picked) return;
    offer(await picked.text().catch(() => ''));
  };

  /** A copy from a file or from the kept ones is read and checked, then waits for a yes. */
  const offer = (text: string) => {
    setMessage({ text: '' });
    const read = readBackup(text);
    if (!read.ok) return setMessage({ text: read.message, bad: true });
    setChosen({ text, holds: copyHolds(read.data), savedAt: read.savedAt, loses: read.loses });
  };

  const put = async (text: string, done: string, keep: boolean) => {
    setBusy(true);
    try {
      const old = keep ? await backup() : null;
      const result = await restore(text);
      if (result.ok) setBefore(old);
      setMessage(result.ok ? { text: `${done} ${OFF}` } : { text: `${result.error.message} ${OFF}`, bad: true });
    } catch {
      setMessage({ text: `That did not work, and nothing was changed. ${OFF} Try again.`, bad: true });
    }
    setBusy(false);
    setChosen(null);
  };

  const exportNotes = async () => {
    if (!data) return;
    setMessage({ text: '' });
    try {
      const [{ noteFiles }, { zip }, { saveFile }] = await Promise.all([import('../../core/export'), import('../../core/zip'), import('../../core/save-file')]);
      const now = new Date();
      if (await saveFile(`memoria-notes-${dayKey(now)}.zip`, zip(noteFiles(data.notes, data), now), 'application/zip')) setMessage({ text: 'Notes saved, one file each.' });
    } catch {
      setMessage({ text: 'The notes could not be saved as files. Try again.', bad: true });
    }
  };

  const copiedAt = data?.settings.copiedAt;
  const status = message.text ? message : said;

  return (
    <section className="core-hub-section core-hub-copies" aria-labelledby="core-hub-copies">
      <h2 className="group-header" id="core-hub-copies">Your data</h2>
      <GroupedList footer="Keep a copy somewhere else too.">
        <GroupedRow title="Last copy" subtitle={copiedAt ? when.format(new Date(copiedAt)) : 'None saved yet'} trailing={copiedAt ? copyAge(copiedAt, new Date()) : undefined} />
        <GroupedRow title="Space used" subtitle={room?.kept ? 'Kept safe on this device' : 'Could be cleared if this device runs out of space'} trailing={room?.usedBytes == null ? undefined : formatSize(room.usedBytes / 1024)} />
      </GroupedList>
      <div className="core-hub-panel">
        {chosen ? (
          <>
            <p className="core-hub-text" id="core-hub-restore-warning">
              This copy has {chosen.holds}{chosen.savedAt ? `, saved ${when.format(new Date(chosen.savedAt))}` : ''}. It replaces everything here. {chosen.loses && `${LEFT_OUT} `}Sync turns off on this device, and your other devices keep what they have.
            </p>
            <div className="core-hub-actions" role="group" aria-labelledby="core-hub-restore-warning">
              <Button autoFocus onClick={() => setChosen(null)} disabled={busy}>Cancel</Button>
              <Button variant="primary" onClick={() => void put(chosen.text, 'Copy restored.', true)} disabled={busy}>Restore this copy</Button>
            </div>
          </>
        ) : (
          <div className="core-hub-actions">
            <Button variant="primary" onClick={() => { setMessage({ text: '' }); void save(); }} disabled={saving || !data}>Save a copy</Button>
            <Button onClick={() => file.current?.click()} disabled={!data}>Restore a copy</Button>
            <Button onClick={() => void exportNotes()} disabled={!data}>Save notes as files</Button>
          </div>
        )}
        <input ref={file} type="file" accept=".json,application/json" hidden aria-label="Copy to restore" onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = ''; }} />
        <p className={status.bad ? 'core-hub-error' : 'core-hub-text'} role="status">{status.text}</p>
        {before && !chosen && <Button onClick={() => void put(before, 'What was here before is back.', false)} disabled={busy}>Undo the restore</Button>}
      </div>
      {(kept.length > 0 || showKept) && (
        <>
          <GroupedList>
            <li className="row-item core-hub-switch">
              <Button aria-expanded={showKept} onClick={() => setShowKept(!showKept)}>Replaced copies ({kept.length})</Button>
            </li>
          </GroupedList>
          {showKept && (
            <Suspense fallback={<p className="loading" role="status">Loading</p>}>
              <Replaced copies={kept} onChanged={look} onRestore={offer} />
            </Suspense>
          )}
        </>
      )}
    </section>
  );
}

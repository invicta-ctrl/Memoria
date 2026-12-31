// The owner's other devices: how sync stands, and the choice to have it on this one.
import { useState, useSyncExternalStore } from 'react';
import { Button, GroupedList, GroupedRow, Switch } from '../../components';
import { dayKey } from '../../core/dates';
import { saveFile } from '../../core/save-file';
import { onSyncChoice, setSync, syncChosen } from '../../core/sync-choice';
import { retryHeld, textOfHeld, useSync, type SyncStatus } from '../../core/sync-client';
import { eraseDevice } from '../../core/erase-device';
import { useSaveCopy } from './use-save-copy';

const clock = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });

function subtitle({ state, at, waiting }: SyncStatus): string {
  switch (state) {
    case 'off': return 'Off on this device';
    case 'starting': return waiting ? 'Sending your changes' : 'Checking for changes';
    case 'working': return 'Sending your changes';
    case 'ok': return waiting || at === null ? 'Sending your changes' : `Up to date, ${clock.format(at)}`;
    case 'offline': return !waiting ? 'Offline. Changes are kept here.' : waiting === 1 ? '1 change waiting. It goes when you are online.' : `${waiting} changes waiting. They go when you are online.`;
    case 'signed-out': return 'Sign in to sync';
    case 'update': return 'Update Memoria to sync';
    case 'erased': return 'This Memoria was erased. Nothing here is sent.';
    case 'full': return 'Paused until tomorrow. Changes are kept here.';
    case 'too-big': return 'Too much here to sync. Changes are kept here.';
    case 'trouble': return 'Could not sync. Trying again.';
  }
}

const lostLine = (lost: number) =>
  !lost ? '' : lost === 1 ? '1 older change was replaced by a newer one. A copy is kept on this device.' : `${lost} older changes were replaced by newer ones. A copy is kept on this device.`;

function pausedLine(names: string[]): string {
  if (!names.length) return '';
  const named = names.filter(Boolean).map((name) => `“${name}”`).join(', ');
  return names.length === 1
    ? `One item${named ? `, ${named},` : ''} is over 1.5 MB and was paused. Other changes still sync.`
    : `${names.length} items are over 1.5 MB and were paused${named ? `: ${named}` : ''}. Other changes still sync.`;
}

type Item = SyncStatus['held'][number];
/** As the sync rules count before setting a record aside (TRIES in sync.ts, which this screen does not load). */
const TRIES = 5;
const KINDS: Record<string, string> = { notes: 'A note', 'focus.tasks': 'A task', events: 'An entry of what you did' };
const nameOfItem = ({ name, c }: Item) => name || (KINDS[c] ?? 'An item');

function why({ why, tries }: Item): string {
  if (why === 'key') return 'It may hold a password or a key, so it stays on this device. Edit it and it syncs.';
  const aside = tries >= TRIES;
  if (why === 'refused') return aside ? 'The server did not accept it 5 times, so it is set aside. Everything else still syncs.' : `The server did not accept it. Tried ${tries} of ${TRIES}.`;
  return aside ? 'It came from another device and could not be read, so it is set aside. What this device had stays as it was.' : `It came from another device and could not be read. Tried ${tries} of ${TRIES}.`;
}

/** The records held back for a reason the person can act on, each with another try and a copy to keep. */
function SetAside({ items }: { items: Item[] }) {
  const [said, setSaid] = useState('');
  if (!items.length) return null;
  const save = async (item: Item) => {
    const text = await textOfHeld(item);
    if (text === null) return setSaid('That is no longer here.');
    setSaid((await saveFile(`memoria-set-aside-${dayKey(new Date())}.json`, text, 'application/json')) ? 'Saved as a file.' : '');
  };
  return (
    <>
      <GroupedList header="Not syncing yet" footer="Nothing is lost. Each stays on this device as it is. A saved file is not locked: anyone who gets it can read it.">
        {items.map((item) => (
          <li key={`${item.c} ${item.id}`} className="row-item core-hub-held">
            <div className="row">
              <span className="row-text">
                <span className="row-title">{nameOfItem(item)}</span>
                <span className="row-subtitle">{why(item)}</span>
              </span>
            </div>
            <div className="core-hub-actions">
              <Button aria-label={`Try again: ${nameOfItem(item)}`} onClick={() => void retryHeld(item).then(() => setSaid('Trying again.'), () => setSaid('That could not be tried. Try once more.'))}>Try again</Button>
              <Button variant="plain" aria-label={`Save as a file: ${nameOfItem(item)}`} onClick={() => void save(item).catch(() => setSaid('That could not be saved.'))}>Save as a file</Button>
            </div>
          </li>
        ))}
      </GroupedList>
      <p className="core-hub-text" role="status">{said}</p>
    </>
  );
}

/** This device still holds the account that was erased. Nothing of it is sent, and nothing goes without a yes. */
function ErasedChoice() {
  const { save, saving, said } = useSaveCopy();
  const erase = () => void eraseDevice().then(() => window.location.replace('/signin'));
  return (
    <div className="core-hub-panel" role="alert">
      <p className="core-hub-text">This device still holds what was in Memoria before it was erased. Save a copy if you want it, then erase this device to go on.</p>
      <div className="core-hub-actions">
        <Button onClick={() => void save()} disabled={saving}>Save a copy</Button>
        <Button variant="primary" onClick={erase}>Erase this device</Button>
      </div>
      <p className="core-hub-text" role="status">{said.text}</p>
    </div>
  );
}

export function Sync() {
  const chosen = useSyncExternalStore(onSyncChoice, syncChosen);
  const held = useSync();
  // Just turned on, or a development server with nothing to connect to.
  const status: SyncStatus = { ...held, state: !chosen ? 'off' : held.state === 'off' ? 'starting' : held.state };
  const text = subtitle(status);
  // Read aloud only where things stand, not every round on the way: no time, no count, nothing while sending.
  const passing = status.state === 'starting' || status.state === 'working' || (status.state === 'ok' && status.waiting > 0);
  const settled = status.state === 'ok' ? 'Up to date' : status.state === 'offline' ? 'Offline. Changes are kept here.' : text;
  const [said, setSaid] = useState(settled);
  if (!passing && said !== settled) setSaid(settled);

  return (
    <div className="core-hub-section">
      <GroupedList header="Sync" footer={<>People stay on each device.<span className="core-hub-lost" role="status">{lostLine(status.lost)}</span><span className="core-hub-lost" role="status">{pausedLine(status.held.flatMap((item) => (item.why === 'big' ? [item.name] : [])))}</span></>}>
        <GroupedRow title="Your devices" subtitle={<span className="num">{text}</span>} />
        <li className="row-item core-hub-switch">
          <Switch label="Automatic sync" description="Same notes, tasks and logs on every device where this is on" checked={chosen} onCheckedChange={setSync} />
        </li>
      </GroupedList>
      {status.state === 'erased' && <ErasedChoice />}
      <SetAside items={status.held.filter((item) => item.why !== 'big')} />
      <p className="visually-hidden" role="status">{said}</p>
    </div>
  );
}

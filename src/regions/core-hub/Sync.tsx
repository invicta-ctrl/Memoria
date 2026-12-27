// The owner's other devices: how sync stands, and the choice to have it on this one.
import { useState, useSyncExternalStore } from 'react';
import { GroupedList, GroupedRow, Switch } from '../../components';
import { onSyncChoice, setSync, syncChosen } from '../../core/sync-choice';
import { useSync, type SyncStatus } from '../../core/sync-client';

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
      <GroupedList header="Sync" footer={<>People stay on each device.<span className="core-hub-lost" role="status">{lostLine(status.lost)}</span><span className="core-hub-lost" role="status">{pausedLine(status.paused)}</span></>}>
        <GroupedRow title="Your devices" subtitle={<span className="num">{text}</span>} />
        <li className="row-item core-hub-switch">
          <Switch label="Sync this device" description="Same notes, tasks and logs on every device you sign in to" checked={chosen} onCheckedChange={setSync} />
        </li>
      </GroupedList>
      <p className="visually-hidden" role="status">{said}</p>
    </div>
  );
}

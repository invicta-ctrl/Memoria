// The owner's devices: link a phone with a code, see who is signed in, and remove any.
import { useCallback, useEffect, useState } from 'react';
import { Button, GroupedList, GroupedRow } from '../../components';
import { getDevices, getLink, makeLink, removeDevice } from '../../core/account';
import type { DeviceHeld } from '../../core/account-api';

const when = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
/** How often a code on screen is asked after. */
const LOOK_EVERY = 2000;

export function Devices() {
  /** null until the server has answered: without a session or a server there is nothing to show. */
  const [devices, setDevices] = useState<DeviceHeld[] | null>(null);
  const [link, setLink] = useState<{ id: string; code: string } | null>(null);
  const [said, setSaid] = useState('');
  const load = useCallback(() => getDevices().then((answer) => {
    if (answer.ok) setDevices(answer.value.devices);
  }), []);

  useEffect(() => void load(), [load]);
  useEffect(() => {
    if (!link) return;
    const timer = setInterval(() => void getLink(link.id).then((answer) => {
      if (!answer.ok || answer.value.state === 'waiting') return;
      setLink(null);
      setSaid(answer.value.state === 'linked' ? `${answer.value.device!.name} is linked.` : 'That code has run out.');
      void load();
    }), LOOK_EVERY);
    return () => clearInterval(timer);
  }, [link, load]);
  if (!devices) return null;

  const make = async () => {
    const answer = await makeLink();
    setSaid(answer.ok ? '' : answer.message);
    if (answer.ok) setLink(answer.value);
  };
  const remove = async (id: string) => {
    const answer = await removeDevice(id);
    setSaid(answer.ok ? '' : answer.message);
    await load();
  };

  return (
    <div className="core-hub-section">
      <GroupedList header="Devices" footer="A linked phone is signed in in full, and syncs. Removing a device signs it out.">
        {devices.map((device) => (
          <GroupedRow key={device.id} title={device.current ? `${device.name} (this one)` : device.name} subtitle={device.at ? `Signed in ${when.format(device.at)}` : 'Signed in before'}
            action={device.current ? undefined : <Button variant="plain" aria-label={`Remove ${device.name}`} onClick={() => void remove(device.id)}>Remove</Button>} />
        ))}
        {link
          ? <GroupedRow title={<span className="num">{link.code}</span>} subtitle="Type this in Memoria on your phone. It works once, for 5 minutes." />
          : <GroupedRow title="Link a phone" onClick={() => void make()} />}
      </GroupedList>
      <p className="core-hub-text" role="status">{said}</p>
    </div>
  );
}

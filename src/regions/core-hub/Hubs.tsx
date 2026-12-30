// Programs on the owner's PC that sync notes, such as Astral Brain: paired here with a one-time code, listed and removed.
import { useEffect, useState } from 'react';
import { Button, GroupedList, GroupedRow } from '../../components';
import { getHubs, makePairCode, removeHub } from '../../core/account';
import type { HubInfo } from '../../core/account-api';

const when = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export function Hubs() {
  /** null until the server has answered: without a session or a server there is nothing to show. */
  const [hubs, setHubs] = useState<HubInfo[] | null>(null);
  const [pairing, setPairing] = useState<{ code: string; expiresAt: number; before: number } | null>(null);
  const [said, setSaid] = useState('');
  const load = () => getHubs().then((answer) => {
    if (answer.ok) setHubs(answer.value.hubs);
  });

  useEffect(() => void load(), []);
  // While a code is out, the list is read again until the program that typed it shows, or the code has run out.
  useEffect(() => {
    if (!pairing) return;
    const timer = setInterval(() => (Date.now() < pairing.expiresAt ? void load() : setPairing(null)), 3000);
    return () => clearInterval(timer);
  }, [pairing]);
  if (pairing && hubs && hubs.length > pairing.before) setPairing(null);
  if (!hubs) return null;

  const pair = async () => {
    const answer = await makePairCode();
    setSaid(answer.ok ? '' : answer.message);
    if (answer.ok) setPairing({ ...answer.value, before: hubs.length });
  };
  const remove = async (id: string) => {
    const answer = await removeHub(id);
    setSaid(answer.ok ? '' : answer.message);
    await load();
  };

  return (
    <div className="core-hub-section">
      <GroupedList header="PC programs" footer="A paired program syncs notes, topics and links. It gets no people, tasks or logs. One not seen for 30 days is removed.">
        {hubs.map((hub) => (
          <GroupedRow key={hub.id} title={hub.name} subtitle={hub.lastSeenAt === null ? 'Paired. Not seen yet.' : `Last seen ${when.format(hub.lastSeenAt)}`}
            action={<Button variant="plain" aria-label={`Remove ${hub.name}`} onClick={() => void remove(hub.id)}>Remove</Button>} />
        ))}
        {pairing ? <GroupedRow title={<span className="num">{pairing.code}</span>} subtitle="Type this into the program. It works once, for 10 minutes." /> : <GroupedRow title="Pair a PC program" onClick={() => void pair()} />}
      </GroupedList>
      <p className="core-hub-text" role="status">{said}</p>
    </div>
  );
}

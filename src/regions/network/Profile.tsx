// A person's profile: their ring, relations, and facts, with your own words kept apart from derived ones.
import { Lock } from 'lucide-react';
import { GroupedList, GroupedRow, Pill, Sheet } from '../../components';
import { personLinks, RING_LABELS } from '../../core/rules';
import type { AppData, Fact, Person } from '../../core/types';
import { isFriction, KIND_LABELS } from './model';

function Facts({ header, footer, facts }: { header: string; footer?: string; facts: Fact[] }) {
  return (
    <GroupedList header={header} footer={footer}>
      {facts.length ? facts.map((fact) => <GroupedRow key={fact.id} title={fact.text} />) : <GroupedRow title="None recorded." />}
    </GroupedList>
  );
}

export function Profile({ data, person, open, onClose, onSelect }: { data: AppData; person: Person | undefined; open: boolean; onClose: () => void; onSelect: (id: string) => void }) {
  const links = person ? personLinks(data) : [];
  const nameOf = (id: string) => data.people.find((p) => p.id === id)?.name ?? '';
  const relations = [
    ...links.filter((l) => l.source === person?.id).map((l) => ({ key: `out-${l.kind}-${l.target}`, id: l.target, text: KIND_LABELS[l.kind] })),
    ...links.filter((l) => l.target === person?.id).map((l) => ({ key: `in-${l.kind}-${l.source}`, id: l.source, text: l.kind === 'knows' ? `Knows ${person?.name}` : `Lists ${person?.name} as ${KIND_LABELS[l.kind].toLowerCase()}` })),
  ];

  return (
    <Sheet open={open && person !== undefined} onOpenChange={(next) => { if (!next) onClose(); }} title={person?.name ?? 'Person'}>
      {person && (
        <>
          <p className="network-badges">
            <Pill tone={isFriction(person.ring) ? 'danger' : 'neutral'}>{RING_LABELS[person.ring]}</Pill>
            {person.private && <Pill tone="accent"><Lock aria-hidden size={14} strokeWidth={1.5} />Private</Pill>}
          </p>
          <GroupedList header="About">
            <GroupedRow title="Handle" trailing={person.handle ? `@${person.handle}` : 'None'} />
            <GroupedRow title="Closeness" trailing={<span className="num">{person.closeness === undefined ? 'Not set' : `${person.closeness} of 10`}</span>} />
            <GroupedRow title="Groups" trailing={person.groups.join(', ') || 'None'} />
          </GroupedList>
          <Facts header="Your own facts" facts={person.facts.filter((f) => f.origin === 'own')} />
          <Facts header="Derived facts" footer="Machine-made, not your words. Check before relying on them." facts={person.facts.filter((f) => f.origin === 'derived')} />
          {relations.length > 0 && (
            <GroupedList header="Relations">
              {relations.map(({ key, id, text }) => <GroupedRow key={key} title={nameOf(id)} subtitle={text} onClick={() => onSelect(id)} />)}
            </GroupedList>
          )}
        </>
      )}
    </Sheet>
  );
}

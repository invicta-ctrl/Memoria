// A person's profile: a compact card, then facts, with your own words kept apart from derived ones, then relations.
import { useCallback, useRef, type ReactNode } from 'react';
import { CaretRightIcon, LockIcon, WarningIcon } from '../../components/icons';
import { buttonVariants, GroupedList, GroupedRow, Meter, Pill, Sheet } from '../../components';
import { personLinks, RING_LABELS } from '../../core/rules';
import { href } from '../../core/router';
import type { AppData, Fact, Person } from '../../core/types';
import { isFriction, KIND_LABELS } from './model';

const initials = (name: string) => name.split(' ').filter(Boolean).slice(0, 2).map((word) => [...word][0]).join('');

function Facts({ header, footer, facts }: { header: string; footer?: ReactNode; facts: Fact[] }) {
  return (
    <GroupedList header={header} footer={footer}>
      {facts.length ? facts.map((fact) => <GroupedRow key={fact.id} title={fact.text} />) : <GroupedRow title="None recorded." />}
    </GroupedList>
  );
}

export function Profile({ data, person, open, onClose, onSelect }: { data: AppData; person: Person | undefined; open: boolean; onClose: () => void; onSelect: (id: string) => void }) {
  const ring = person?.is_self ? 'self' : person?.ring;
  const own = person?.facts.filter((f) => f.origin === 'own') ?? [];
  const derived = person?.facts.filter((f) => f.origin === 'derived') ?? [];
  // A relation press swaps the person in the open sheet and removes the pressed row, so the new card takes the focus.
  const moved = useRef(false);
  const arrive = useCallback((card: HTMLElement | null) => {
    if (!card || !moved.current) return;
    moved.current = false;
    card.closest('.sheet-body')?.scrollTo(0, 0);
    card.focus({ preventScroll: true });
  }, []);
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
          <section key={person.id} ref={arrive} tabIndex={-1} className="hero network-profile" data-area="network" aria-label={person.name}>
            <div className="network-profile-top">
              <span className="network-profile-initials" aria-hidden>{initials(person.name)}</span>
              <div className="network-profile-who">
                <p className="network-badges">
                  <Pill tone={ring && isFriction(ring) ? 'danger' : 'neutral'}>{ring && RING_LABELS[ring]}</Pill>
                  {person.private && <Pill tone="accent"><LockIcon size={14} />Private</Pill>}
                </p>
                {person.handle && <p className="network-profile-handle">@{person.handle}</p>}
              </div>
            </div>
            {ring && isFriction(ring) && <p className="network-profile-friction">With friction. Drawn with a dashed link.</p>}
            <p><b>Groups:</b> {person.groups.join(', ') || 'None'}</p>
            {person.closeness === undefined
              ? <p className="meter-text"><span className="meter-label">Closeness</span><span className="meter-value">Not set</span></p>
              : <Meter label="Closeness" value={person.closeness} max={10} />}
          </section>
          {!person.is_self && <a className={buttonVariants({ variant: 'secondary' })} href={href('notes', 'living', 'for', 'person', person.id)}>Keep a living note</a>}
          <Facts header="Your own facts" facts={own} />
          <div className={derived.length ? 'network-profile-derived' : undefined}>
            <Facts header="Derived facts" footer={<><WarningIcon size={14} /> Machine-made, not your words. Check before relying on them.</>} facts={derived} />
          </div>
          {relations.length > 0 && (
            <GroupedList header="Relations">
              {relations.map(({ key, id, text }) => <GroupedRow key={key} title={nameOf(id)} subtitle={text} trailing={<CaretRightIcon className="row-chevron" size={18} />} onClick={() => { moved.current = true; onSelect(id); }} />)}
            </GroupedList>
          )}
        </>
      )}
    </Sheet>
  );
}

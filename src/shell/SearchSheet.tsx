// One search for everything, from any screen.
import { useDeferredValue, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { Button, buttonVariants, EmptyState, GroupedList, GroupedRow, Sheet, TextField } from '../components';
import { BarbellIcon, CheckSquareIcon, DesktopIcon, NotePencilIcon, UserIcon, type IconType } from '../components/icons';
import { useCards } from '../core/card-store';
import { cardLine, searchCards } from '../core/card-view';
import { useAppData } from '../core/data-context';
import { flyToDot } from '../core/dots';
import { noteTitle } from '../core/notes';
import { lineWith, pieces, searchAll, topMarks, type Found, type FoundKind } from '../core/search';
import { href } from '../core/router';
import type { RegionId } from '../core/types';

const KINDS: Record<FoundKind, { icon: IconType; area: RegionId; name: string }> = {
  note: { icon: NotePencilIcon, area: 'notes', name: 'Note' },
  task: { icon: CheckSquareIcon, area: 'focus', name: 'Task' },
  person: { icon: UserIcon, area: 'network', name: 'Person' },
  workout: { icon: BarbellIcon, area: 'body', name: 'Workout' },
};
const WHOSE: Partial<Record<NonNullable<Found['origin']>, string>> = { other: 'someone else’s words', ai: 'AI’s words', derived: 'AI’s version' };
const TIMES = ['Today', 'Last night', 'Yesterday', 'This week', 'Last week'];
const RECENT = 5;
/** Cards of what is on the PC, under everything that is here. */
const CARDS = 20;
const DAY = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const DAY_YEAR = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

const when = (at: string) => {
  const date = new Date(at);
  return (date.getFullYear() === new Date().getFullYear() ? DAY : DAY_YEAR).format(date);
};

function Row({ found, words }: { found: Found; words: string[] }) {
  const { icon: Icon, area, name } = KINDS[found.kind];
  return (
    <GroupedRow
      href={found.href}
      leading={<span className={`row-tile accent-${area}`}><Icon size={22} /></span>}
      title={<span className="search-line">{pieces(found.title, words).map((p, i) => (p.hit ? <mark key={i}>{p.text}</mark> : p.text))}</span>}
      subtitle={[name, found.private && 'Private', found.origin && WHOSE[found.origin], found.detail, found.kind !== 'person' && found.kind !== 'task' && found.at && when(found.at)].filter(Boolean).join(' · ')}
    />
  );
}

export default function SearchSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data } = useAppData();
  const [query, setQuery] = useState('');
  // Typing stays smooth while a long history is searched.
  const settled = useDeferredValue(query);
  const results = useMemo(() => (data ? searchAll(data, settled, new Date()) : null), [data, settled]);
  const recent = useMemo(
    () => (data?.notes ?? []).slice(0, RECENT).map((note): Found => ({ kind: 'note', id: note.id, title: note.private ? 'Private note' : lineWith(noteTitle(note), []), at: note.createdAt, href: href('notes', note.id) })),
    [data],
  );
  const held = useCards();
  const cards = useMemo(() => searchCards(held, settled, new Date()), [held, settled]);
  const marks = useMemo(() => (data ? topMarks(data) : []), [data]);
  const left = useRef(false);
  /** Set when the chosen result was a dot in the view behind, which is then flown to. */
  const land = useRef<(() => HTMLElement | null) | null>(null);
  useEffect(() => {
    if (!open) return;
    left.current = false;
    land.current = null;
  }, [open]);
  const box = useRef<HTMLInputElement>(null);
  const ask = (text: string) => {
    setQuery(text);
    box.current?.focus();
  };
  const asking = settled.trim() !== '';
  const here = results?.total ?? 0;
  const count = here + cards.length;
  const nothing = !!data && !data.notes.length && !data.focus.tasks.length && data.people.length < 2 && !data.body.sessions.length;

  const choose = (event: MouseEvent) => {
    const link = (event.target as Element).closest('a');
    if (!link) return;
    const to = link.getAttribute('href');
    const found = (asking ? results?.found : recent)?.find((one) => one.href === to);
    // A press that opens another tab or window stays a link.
    const plain = !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);
    const flight = found && plain ? flyToDot(`${found.kind}:${found.id}`) : null;
    if (flight) {
      event.preventDefault();
      land.current = flight;
    } else left.current = true;
    onClose();
  };

  return (
    <Sheet open={open} onOpenChange={(next) => { if (!next) onClose(); }} title="Search" returnTo={() => (land.current ? land.current() : left.current ? document.getElementById('main') : null)}>
      <TextField ref={box} data-first-focus label="Search everything" type="search" enterKeyHint="search" autoComplete="off" placeholder="A word, a name, or last night" value={query} onChange={(event) => setQuery(event.target.value)} />
      {!asking && !nothing && (
        <div className="search-chips" role="group" aria-label="Browse">
          {[...TIMES, ...marks].map((text) => <Button key={text} onClick={() => ask(text)}>{text}</Button>)}
        </div>
      )}
      <p role="status" className={asking ? 'search-count' : 'visually-hidden'}>
        {!asking ? '' : !count ? 'Nothing found. Try fewer words.' : results?.close && !cards.length ? 'No exact match. These come close.' : `${count} ${count === 1 ? 'result' : 'results'}`}
      </p>
      <div onClick={choose}>
        {asking
          ? (
            <>
              {here > 0 && <GroupedList>{results!.found.map((found) => <Row key={`${found.kind}-${found.id}`} found={found} words={results!.words} />)}</GroupedList>}
              {cards.length > 0 && (
                <GroupedList header={<>On your PC <span className="num">{cards.length}</span></>}>
                  {cards.slice(0, CARDS).map((card) => <GroupedRow key={card.id} href={href('notes', 'card', card.id)} leading={<span className="row-tile accent-notes"><DesktopIcon size={22} /></span>} title={<span className="search-line">{card.title}</span>} subtitle={cardLine(card)} />)}
                </GroupedList>
              )}
            </>
          )
          : recent.length > 0 && <GroupedList header="Recent">{recent.map((found) => <Row key={found.id} found={found} words={[]} />)}</GroupedList>}
        {!asking && nothing && <EmptyState title="Your notes, tasks, people and workouts are found here." action={<a className={buttonVariants({ variant: 'primary' })} href={href('notes', 'new')}>Write a note</a>} />}
      </div>
    </Sheet>
  );
}

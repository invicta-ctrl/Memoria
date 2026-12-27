// One search for everything, from any screen.
import { useDeferredValue, useMemo, useRef, useState } from 'react';
import { Button, buttonVariants, EmptyState, GroupedList, GroupedRow, Sheet, TextField } from '../components';
import { BarbellIcon, CheckSquareIcon, NotePencilIcon, UserIcon, type IconType } from '../components/icons';
import { useAppData } from '../core/data-context';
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
      subtitle={[name, found.origin && WHOSE[found.origin], found.detail, found.kind !== 'person' && found.kind !== 'task' && found.at && when(found.at)].filter(Boolean).join(' · ')}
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
    () => (data?.notes ?? []).slice(0, RECENT).map((note): Found => ({ kind: 'note', id: note.id, title: lineWith(noteTitle(note), []), at: note.createdAt, href: href('notes', note.id) })),
    [data],
  );
  const marks = useMemo(() => (data ? topMarks(data) : []), [data]);
  const left = useRef(false);
  const box = useRef<HTMLInputElement>(null);
  const ask = (text: string) => {
    setQuery(text);
    box.current?.focus();
  };
  const asking = settled.trim() !== '';
  const count = results?.total ?? 0;
  const nothing = !!data && !data.notes.length && !data.focus.tasks.length && data.people.length < 2 && !data.body.sessions.length;

  return (
    <Sheet open={open} onOpenChange={(next) => { if (!next) onClose(); }} title="Search" returnTo={() => (left.current ? document.getElementById('main') : null)}>
      <TextField ref={box} data-first-focus label="Search everything" type="search" enterKeyHint="search" autoComplete="off" placeholder="A word, a name, or last night" value={query} onChange={(event) => setQuery(event.target.value)} />
      {!asking && !nothing && (
        <div className="search-chips" role="group" aria-label="Browse">
          {[...TIMES, ...marks].map((text) => <Button key={text} onClick={() => ask(text)}>{text}</Button>)}
        </div>
      )}
      <p role="status" className={asking ? 'search-count' : 'visually-hidden'}>
        {!asking ? '' : !count ? 'Nothing found. Try fewer words.' : results?.close ? 'No exact match. These come close.' : `${count} ${count === 1 ? 'result' : 'results'}`}
      </p>
      <div onClick={(event) => { if ((event.target as Element).closest('a')) { left.current = true; onClose(); } }}>
        {asking
          ? count > 0 && <GroupedList>{results!.found.map((found) => <Row key={`${found.kind}-${found.id}`} found={found} words={results!.words} />)}</GroupedList>
          : recent.length > 0 && <GroupedList header="Recent">{recent.map((found) => <Row key={found.id} found={found} words={[]} />)}</GroupedList>}
        {!asking && nothing && <EmptyState title="Your notes, tasks, people and workouts are found here." action={<a className={buttonVariants({ variant: 'primary' })} href={href('notes', 'new')}>Write a note</a>} />}
      </div>
    </Sheet>
  );
}

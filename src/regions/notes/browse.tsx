// Ways to browse beside the list: by topic, by person and by date.
import { useState } from 'react';
import { Button, buttonVariants, EmptyState, GroupedList, GroupedRow } from '../../components';
import { fromDayKey } from '../../core/dates';
import { href } from '../../core/router';
import { byDate } from '../../core/topics';
import type { Note } from '../../core/types';
import { PossibleTopics } from './possible';
import { PAGE, subjectHref, type Browsed, type BrowseView } from './logic';
import { NoteRow } from './parts';

const VIEWS: [BrowseView, string][] = [['all', 'All'], ['topics', 'Topics'], ['people', 'People'], ['dates', 'Dates']];
const DAY = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
const write = <a className={buttonVariants({ variant: 'primary' })} href={href('notes', 'new')}>New note</a>;

/** Links, since each view has its own address. */
export function BrowseNav({ view, counts }: { view: BrowseView; counts: Record<BrowseView, number> }) {
  return (
    <nav className="notes-browse" aria-label="Browse notes">
      {VIEWS.map(([to, label]) => (
        <a key={to} href={to === 'all' ? href('notes') : href('notes', to)} aria-current={to === view ? 'page' : undefined}>
          {label} <span className="num">{counts[to]}</span>
        </a>
      ))}
    </nav>
  );
}

function Things({ header, list }: { header: string; list: Browsed[] }) {
  if (!list.length) return null;
  return (
    <GroupedList header={header}>
      {list.map((thing) => <GroupedRow key={thing.key} href={subjectHref(thing.key)} title={thing.title} trailing={<span className="num">{thing.count}</span>} />)}
    </GroupedList>
  );
}

export function Topics({ topics, projects, tags }: { topics: Browsed[]; projects: Browsed[]; tags: Browsed[] }) {
  return (
    <>
      <PossibleTopics />
      {topics.length ? <Things header="Topics" list={topics} /> : <EmptyState title="No topics yet" description="Write [[a name]] in a note to make one." action={write} />}
      <Things header="Projects" list={projects} />
      <Things header="Tags" list={tags} />
    </>
  );
}

export function People({ people }: { people: Browsed[] }) {
  return people.length ? <Things header="People" list={people} /> : <EmptyState title="No one named yet" description="Write @ and a handle in a note." action={write} />;
}

export function Dates({ notes }: { notes: Note[] }) {
  const [limit, setLimit] = useState(PAGE);
  if (!notes.length) return <EmptyState title="No notes yet" description="Write or record the first one." />;
  const days = new Map<string, Note[]>();
  for (const note of [...notes].sort(byDate).slice(0, limit)) days.set(note.date, [...(days.get(note.date) ?? []), note]);
  return (
    <>
      {[...days].map(([day, list]) => (
        <GroupedList key={day} header={DAY.format(fromDayKey(day))}>
          {list.map((note) => <NoteRow key={note.id} note={note} />)}
        </GroupedList>
      ))}
      {notes.length > limit && <Button block onClick={() => setLimit(limit + PAGE)}>Show more</Button>}
    </>
  );
}

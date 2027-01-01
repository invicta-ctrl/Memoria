// Ways to browse beside the list: by topic, by person and by date.
import { useState } from 'react';
import { Button, buttonVariants, EmptyState, GroupedList, GroupedRow, Sheet } from '../../components';
import { PlusIcon } from '../../components/icons';
import { fromDayKey } from '../../core/dates';
import { topicHref } from '../../core/one-mind';
import { usePcMap } from '../../core/pc-store';
import { href } from '../../core/router';
import { byDate } from '../../core/topics';
import type { Note, Person } from '../../core/types';
import { PersonForm } from '../network/PersonForm';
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
          {label} <span className="num">{counts[to].toLocaleString('en-US')}</span>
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
  const areas = (usePcMap()?.topics ?? []).filter((topic) => topic.kind === 'area');
  return (
    <>
      <PossibleTopics />
      {topics.length ? <Things header="Topics" list={topics} /> : areas.length ? null : <EmptyState title="No topics yet" description="Write [[a name]] in a note to make one." action={write} />}
      <Things header="Projects" list={projects} />
      <Things header="Tags" list={tags} />
      {areas.length > 0 && (
        <GroupedList header="Areas">
          {areas.map((area) => <GroupedRow key={area.id} href={topicHref(area.id)} title={area.name} trailing={<span className="num">{area.notes.toLocaleString('en-US')}</span>} />)}
        </GroupedList>
      )}
    </>
  );
}

/** The people your notes name, with how many do, then everyone else you saved. */
export function People({ people, saved }: { people: Browsed[]; saved: Person[] }) {
  const [adding, setAdding] = useState(false);
  const rest = saved.filter((p) => !p.is_self && !people.some((named) => named.id === p.id)).sort((a, b) => a.name.localeCompare(b.name));
  const some = people.length + rest.length > 0;
  const add = <Button variant={some ? 'secondary' : 'primary'} icon={PlusIcon} onClick={() => setAdding(true)}>Add person</Button>;
  return (
    <>
      {some ? (
        <>
          {add}
          <Things header="People" list={people} />
          {rest.length > 0 && (
            <GroupedList header="Not in a note yet">
              {rest.map((person) => <GroupedRow key={person.id} href={subjectHref(`person:${person.id}`)} title={person.name} />)}
            </GroupedList>
          )}
        </>
      ) : <EmptyState title="No one saved yet" description="Add someone, and the notes that name them gather here." action={add} />}
      <Sheet open={adding} onOpenChange={setAdding} title="Add a person"><PersonForm onSaved={() => setAdding(false)} /></Sheet>
    </>
  );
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

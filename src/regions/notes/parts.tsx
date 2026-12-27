import { useEffect, useState } from 'react';
import { buttonVariants, GroupedRow, Pill } from '../../components';
import { BackIcon } from '../../components/icons';
import { formatClock } from '../../core/countdown';
import { lead, thoughts } from '../../core/notes';
import { parseInput } from '../../core/parse-input';
import type { Origin } from '../../core/recall';
import type { Recording } from '../../core/recordings';
import { href } from '../../core/router';
import type { Note, Person } from '../../core/types';
import { useWords } from '../../core/words';
import { formatWhen, FOUND_IN } from './logic';

export function BackToNotes() {
  return (
    <a className={buttonVariants({ variant: 'plain', className: 'notes-back' })} href={href('notes')}>
      <BackIcon size={18} />
      All notes
    </a>
  );
}

/** What a private recording says where its words would be. */
export const PRIVATE_WORDS = 'Kept private, no words made';

/** Stands where a recording's words will be. */
export function NoWords({ note, silent = 'Nothing was heard' }: { note: Note; silent?: string }) {
  const state = useWords(note.id);
  return <>{note.private || state === 'private' ? PRIVATE_WORDS : state === 'silent' ? silent : 'Waiting for words'}</>;
}

/** A note in a list: its first words, when it was saved and what it holds. `origin` says where a search found it. */
export function NoteRow({ note, origin }: { note: Note; origin?: Origin }) {
  // Not said when the words shown are the ones that matched.
  const found = origin && !(origin === 'derived' && lead(note).kind === 'derived') && FOUND_IN[origin];
  return (
    <GroupedRow
      href={href('notes', note.id)}
      title={<span className="notes-clamp">{lead(note).text ? <Highlighted text={lead(note).text} /> : <NoWords note={note} />}</span>}
      subtitle={
        <>
          {found && <span className="notes-origin">{found}</span>}
          <span className="num">
            <time dateTime={note.createdAt}>{formatWhen(note.createdAt)}</time>
            {note.source === 'voice' && ` · Voice${note.durationSec === undefined ? '' : ` ${formatClock(note.durationSec)}`}`}
            {thoughts(note).length > 0 && ` · ${thoughts(note).length} added`}
          </span>
        </>
      }
    />
  );
}

/** The text as typed, with its #tags, [[links]] and @handles picked out. */
export function Highlighted({ text }: { text: string }) {
  return <>{parseInput(text).tokens.map((t) => (t.type === 'text' ? t.raw : <span key={t.start} className="notes-token">{t.raw}</span>))}</>;
}

/** What the parser finds, shown while typing. */
export function Found({ text, people }: { text: string; people: Person[] }) {
  const { tags, links, handles } = parseInput(text);
  const named = (handle: string) => people.find((p) => p.handle === handle)?.name;
  const groups = [
    { label: 'Tags', items: tags.map((t) => `#${t}`) },
    { label: 'Links', items: links },
    { label: 'People', items: handles.map((h) => (named(h) ? `@${h} (${named(h)})` : `@${h}`)) },
  ].filter((g) => g.items.length);
  return (
    <div className="notes-found" aria-live="polite">
      {groups.map((group) => (
        <div key={group.label} className="notes-found-row">
          <span className="notes-found-label">{group.label}</span>
          <ul aria-label={group.label}>
            {group.items.map((item) => <li key={item}><Pill tone="accent">{item}</Pill></li>)}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** A recording, played from memory. */
export function Playback({ recording }: { recording: Recording }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const made = URL.createObjectURL(new Blob([recording.sound], { type: recording.type }));
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [recording]);
  return url ? <audio className="notes-player" controls src={url} aria-label="Your recording" /> : null;
}

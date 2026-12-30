// What has been decided about this note, each with the way back: the links made, and the pairs said not to be related.
// Beside the lists that ask, so that neither Link nor "Not related" is a door that only closes.
import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '../../components';
import { useAppData } from '../../core/data-context';
import { lead } from '../../core/notes';
import { href } from '../../core/router';
import { subject } from '../../core/topics';
import type { NoteLink } from '../../core/types';
import { subjectHref } from './logic';

interface Pair {
  link: NoteLink;
  title: string;
  to: string;
}

function List({ state, noteId }: { state: NoteLink['state']; noteId: string }) {
  const { data, dispatch } = useAppData();
  const [last, setLast] = useState<Pair | null>(null);
  const [error, setError] = useState('');
  const heading = useId();
  const back = useRef<HTMLButtonElement>(null);
  const all = data!;
  const linked = state === 'linked';
  // The row that was pressed is gone, so the focus moves to what takes it back.
  useEffect(() => {
    if (last) back.current?.focus();
  }, [last]);

  const pairs = all.noteLinks.flatMap((link): Pair[] => {
    if (link.state !== state || (link.noteId !== noteId && link.to !== `note:${noteId}`)) return [];
    const other = link.noteId === noteId ? link.to : `note:${link.noteId}`;
    if (!other.startsWith('note:')) {
      const thing = subject(all, other);
      return thing ? [{ link, title: thing.title, to: subjectHref(other) }] : [];
    }
    const note = all.notes.find((n) => n.id === other.slice(5));
    return note ? [{ link, title: lead(note).text || 'Voice note', to: href('notes', note.id) }] : [];
  });
  if (!pairs.length && !last) return null;

  const take = async (pair: Pair) => {
    const result = await dispatch({ type: 'link.undo', linkId: pair.link.id, was: state });
    if (!result.ok) return setError(result.error.message);
    setError('');
    // A link taken away can be made again. A "Not related" taken back is simply gone: the pair may be suggested again.
    setLast(linked ? pair : null);
  };
  const again = async () => {
    const { noteId: from, to, why } = last!.link;
    const result = await dispatch({ type: 'link.accept', noteId: from, to, why });
    if (!result.ok) return setError(result.error.message);
    setError('');
    setLast(null);
  };

  return (
    <section className="group notes-decide" aria-labelledby={heading}>
      <h2 className="group-header" id={heading}>{linked ? 'Linked' : 'Not related'}</h2>
      <div className="notes-saved">
        <p role="status">{last ? 'Unlinked.' : ''}</p>
        {last && <Button ref={back} onClick={() => void again()}>Undo</Button>}
      </div>
      <p className="notes-problem" role="alert">{error}</p>
      <ul className="group-list">
        {pairs.map((pair) => (
          <li key={pair.link.id} className="row-item">
            <a className="row row-press" href={pair.to}>
              <span className="row-text"><span className="row-title notes-clamp">{pair.title}</span></span>
            </a>
            <div className="notes-answer">
              <Button aria-label={`${linked ? 'Unlink' : 'Undo not related'}: ${pair.title}`} onClick={() => void take(pair)}>{linked ? 'Unlink' : 'Undo'}</Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Decided({ noteId }: { noteId: string }) {
  return (
    <>
      {/* Keyed by note, so that what was just undone on one note is not offered on the next. */}
      <List key={`linked ${noteId}`} state="linked" noteId={noteId} />
      <List key={`dismissed ${noteId}`} state="dismissed" noteId={noteId} />
    </>
  );
}

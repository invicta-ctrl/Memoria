// Suggested links, each with Link and Not related, and the Undo that follows either. Only a press saves anything.
import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '../../components';
import { useAppData } from '../../core/data-context';

export interface Candidate {
  noteId: string;
  /** What the note would be linked to, as a key. */
  to: string;
  why: string;
  title: string;
  subtitle: string;
  href: string;
}

export function Decide({ heading, items }: { heading: string; items: Candidate[] }) {
  const { dispatch } = useAppData();
  const [last, setLast] = useState<{ id: string; said: string } | null>(null);
  const [error, setError] = useState('');
  const headingId = useId();
  const undo = useRef<HTMLButtonElement>(null);
  const section = useRef<HTMLElement>(null);
  // The row that was pressed is gone, so the focus moves to what takes it back.
  useEffect(() => {
    if (last) undo.current?.focus();
  }, [last]);

  if (!items.length && !last) return null;

  const decide = async ({ noteId, to, why }: Candidate, type: 'link.accept' | 'link.dismiss') => {
    const result = await dispatch({ type, noteId, to, why });
    if (!result.ok) return setError(result.error.message);
    setError('');
    setLast({ id: result.id!, said: type === 'link.accept' ? 'Linked.' : 'Hidden.' });
  };
  const takeBack = async () => {
    const result = await dispatch({ type: 'link.undo', linkId: last!.id });
    if (!result.ok) return setError(result.error.message);
    setError('');
    setLast(null);
    section.current?.focus();
  };

  return (
    <section className="group notes-decide" aria-labelledby={headingId} ref={section} tabIndex={-1}>
      <h2 className="group-header" id={headingId}>{heading}</h2>
      <div className="notes-saved">
        <p role="status">{last?.said}</p>
        {last && <Button ref={undo} onClick={() => void takeBack()}>Undo</Button>}
      </div>
      <p className="notes-problem" role="alert">{error}</p>
      <ul className="group-list">
        {items.map((item) => (
          <li key={`${item.noteId} ${item.to}`} className="row-item">
            <a className="row row-press" href={item.href}>
              <span className="row-text">
                <span className="row-title notes-clamp">{item.title}</span>
                <span className="row-subtitle">{item.subtitle}</span>
              </span>
            </a>
            <div className="notes-answer">
              <Button aria-label={`Link: ${item.title}`} onClick={() => void decide(item, 'link.accept')}>Link</Button>
              <Button variant="plain" aria-label={`Not related: ${item.title}`} onClick={() => void decide(item, 'link.dismiss')}>Not related</Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

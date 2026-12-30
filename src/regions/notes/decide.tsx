// Suggestions the person answers: suggested links, each with Link and Not related, and any other list that asks the same way.
// The Undo that follows either answer. Only a press saves anything.
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Button } from '../../components';
import { useAppData } from '../../core/data-context';
import { linkId } from '../../core/topics';

export interface Candidate {
  noteId: string;
  /** What the note would be linked to, as a key. */
  to: string;
  why: string;
  title: string;
  subtitle: string;
  href: string;
}

/** What an answer did, with the way back; or why it could not, with what would clear the way where something would. */
export type Answered = { said: string; undo: () => Promise<string | undefined> } | { problem: string; fix: { label: string; answer: () => Promise<Answered> } } | string;
type Done = Extract<Answered, { said: string }>;

export interface Question {
  key: string;
  title: string;
  subtitle: ReactNode;
  href?: string;
  yes: { label: string; answer: () => Promise<Answered> };
  no: { label: string; answer: () => Promise<Answered> };
}

export function Questions({ heading, items }: { heading: string; items: Question[] }) {
  const [last, setLast] = useState<Done | null>(null);
  const [error, setError] = useState('');
  const [fix, setFix] = useState<Extract<Answered, { fix: object }>['fix'] | null>(null);
  const headingId = useId();
  const undo = useRef<HTMLButtonElement>(null);
  const section = useRef<HTMLElement>(null);
  // The row that was pressed is gone, so the focus moves to what takes it back.
  useEffect(() => {
    if (last) undo.current?.focus();
  }, [last]);

  if (!items.length && !last) return null;

  const take = async (answer: () => Promise<Answered>) => {
    const result = await answer();
    setFix(null);
    if (typeof result === 'string') return setError(result);
    if ('problem' in result) {
      setFix(result.fix);
      return setError(result.problem);
    }
    setError('');
    setLast(result);
  };
  const takeBack = async () => {
    const problem = await last!.undo();
    setError(problem ?? '');
    if (problem) return;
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
      {fix && <Button onClick={() => void take(fix.answer)}>{fix.label}</Button>}
      <ul className="group-list">
        {items.map(({ key, title, subtitle, href, yes, no }) => {
          const text = (
            <span className="row-text">
              <span className="row-title notes-clamp">{title}</span>
              <span className="row-subtitle">{subtitle}</span>
            </span>
          );
          return (
            <li key={key} className="row-item">
              {href ? <a className="row row-press" href={href}>{text}</a> : <div className="row">{text}</div>}
              <div className="notes-answer">
                <Button aria-label={`${yes.label}: ${title}`} onClick={() => void take(yes.answer)}>{yes.label}</Button>
                <Button variant="plain" aria-label={`${no.label}: ${title}`} onClick={() => void take(no.answer)}>{no.label}</Button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function Decide({ heading, items }: { heading: string; items: Candidate[] }) {
  const { dispatch } = useAppData();
  /** The link that stands in the way of "Not related", taken away; Undo makes it again. */
  const unlink = async ({ noteId, to, why }: Candidate): Promise<Answered> => {
    const result = await dispatch({ type: 'link.undo', linkId: linkId(noteId, to), was: 'linked' });
    if (!result.ok) return result.error.message;
    return {
      said: 'Unlinked.',
      undo: async () => {
        const back = await dispatch({ type: 'link.accept', noteId, to, why });
        return back.ok ? undefined : back.error.message;
      },
    };
  };
  const decide = async (item: Candidate, type: 'link.accept' | 'link.dismiss'): Promise<Answered> => {
    const { noteId, to, why } = item;
    const result = await dispatch({ type, noteId, to, why });
    if (!result.ok) {
      const { message } = result.error;
      return message.startsWith('These two are already linked') ? { problem: message, fix: { label: 'Unlink them', answer: () => unlink(item) } } : message;
    }
    return {
      said: type === 'link.accept' ? 'Linked.' : 'Hidden.',
      undo: async () => {
        const back = await dispatch({ type: 'link.undo', linkId: result.id!, was: type === 'link.accept' ? 'linked' : 'dismissed' });
        return back.ok ? undefined : back.error.message;
      },
    };
  };
  return (
    <Questions
      heading={heading}
      items={items.map((item) => ({
        key: `${item.noteId} ${item.to}`,
        title: item.title,
        subtitle: item.subtitle,
        href: item.href,
        yes: { label: 'Link', answer: () => decide(item, 'link.accept') },
        no: { label: 'Not related', answer: () => decide(item, 'link.dismiss') },
      }))}
    />
  );
}

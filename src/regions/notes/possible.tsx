// Topics the notes seem to have, by the words they share. Each can be made or turned down, with the Undo that follows.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '../../components';
import { useAppData } from '../../core/data-context';
import { hideGroup, showGroupAgain } from '../../core/learned';
import { noteTitle } from '../../core/notes';
import { possibleTopics, type PossibleTopic } from '../../core/suggest';

export function PossibleTopics() {
  const { data, dispatch } = useAppData();
  const all = data!;
  const [last, setLast] = useState<{ said: string; undo: () => Promise<string | undefined> } | null>(null);
  const [error, setError] = useState('');
  // Turning one down changes nothing in the data, so it is what makes the list again.
  const [answers, setAnswers] = useState(0);
  const found = useMemo(() => possibleTopics(all), [all, answers]);
  const undo = useRef<HTMLButtonElement>(null);
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    if (last) undo.current?.focus();
  }, [last]);

  if (!found.length && !last) return null;

  const make = async ({ name, why, noteIds }: PossibleTopic) => {
    const result = await dispatch({ type: 'topic.gather', name, noteIds, why });
    if (!result.ok) return setError(result.error.message);
    setError('');
    setLast({
      said: `Made ${name}.`,
      undo: async () => {
        const back = await dispatch({ type: 'topic.scatter', topicId: result.id!, noteIds });
        return back.ok ? undefined : back.error.message;
      },
    });
  };
  const refuse = ({ noteIds }: PossibleTopic) => {
    hideGroup(noteIds);
    setAnswers((n) => n + 1);
    setError('');
    setLast({ said: 'Hidden.', undo: async () => { showGroupAgain(noteIds); setAnswers((n) => n + 1); return undefined; } });
  };
  const takeBack = async () => {
    const problem = await last!.undo();
    setError(problem ?? '');
    if (problem) return;
    setLast(null);
    section.current?.focus();
  };
  const first = (id: string) => noteTitle(all.notes.find((n) => n.id === id)!);

  return (
    <section className="group notes-decide" aria-labelledby="notes-possible" ref={section} tabIndex={-1}>
      <h2 className="group-header" id="notes-possible">Possible topics</h2>
      <div className="notes-saved">
        <p role="status">{last?.said}</p>
        {last && <Button ref={undo} onClick={() => void takeBack()}>Undo</Button>}
      </div>
      <p className="notes-problem" role="alert">{error}</p>
      <ul className="group-list">
        {found.map((topic) => (
          <li key={topic.noteIds.join()} className="row-item">
            <div className="row">
              <span className="row-text">
                <span className="row-title">{topic.name}</span>
                <span className="row-subtitle notes-clamp"><span className="num">{topic.noteIds.length}</span> notes, such as “{first(topic.noteIds[0]!)}”</span>
              </span>
            </div>
            <div className="notes-answer">
              <Button aria-label={`Make topic: ${topic.name}`} onClick={() => void make(topic)}>Make topic</Button>
              <Button variant="plain" aria-label={`Not a topic: ${topic.name}`} onClick={() => refuse(topic)}>Not a topic</Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

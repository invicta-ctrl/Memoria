// Topics the notes seem to have, by the words they share. Each can be made or turned down.
import { useMemo, useState } from 'react';
import { useAppData } from '../../core/data-context';
import { hideGroup, showGroupAgain } from '../../core/learned';
import { noteTitle } from '../../core/notes';
import { possibleTopics, type PossibleTopic } from '../../core/suggest';
import { Questions, type Answered } from './decide';

export function PossibleTopics() {
  const { data, dispatch } = useAppData();
  const all = data!;
  // Turning one down changes nothing in the data, so it is what makes the list again.
  const [answers, setAnswers] = useState(0);
  const found = useMemo(() => possibleTopics(all), [all, answers]);

  const make = async ({ name, why, noteIds }: PossibleTopic): Promise<Answered> => {
    const result = await dispatch({ type: 'topic.gather', name, noteIds, why });
    if (!result.ok) return result.error.message;
    return {
      said: `Made ${name}.`,
      undo: async () => {
        const back = await dispatch({ type: 'topic.scatter', topicId: result.id!, noteIds });
        return back.ok ? undefined : back.error.message;
      },
    };
  };
  const refuse = async ({ noteIds }: PossibleTopic): Promise<Answered> => {
    hideGroup(noteIds);
    setAnswers((n) => n + 1);
    return {
      said: 'Hidden.',
      undo: async () => {
        showGroupAgain(noteIds);
        setAnswers((n) => n + 1);
        return undefined;
      },
    };
  };
  const example = (topic: PossibleTopic) => noteTitle(all.notes.find((n) => n.id === topic.noteIds[0])!);

  return (
    <Questions
      heading="Possible topics"
      items={found.map((topic) => ({
        key: topic.noteIds.join(),
        title: topic.name,
        subtitle: <><span className="num">{topic.noteIds.length}</span> notes, such as “{example(topic)}”</>,
        yes: { label: 'Make topic', answer: () => make(topic) },
        no: { label: 'Not a topic', answer: () => refuse(topic) },
      }))}
    />
  );
}

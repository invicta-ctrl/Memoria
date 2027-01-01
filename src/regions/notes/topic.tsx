// One thing that gathers notes: a topic, tag, person or project. Its notes by date, then the notes that only name
// it. A topic can also be renamed, given other names, or merged into another.
import { useMemo, useState, type FormEvent } from 'react';
import { Button, buttonVariants, EmptyState, SelectField, Sheet, TextField } from '../../components';
import { NotePencilIcon } from '../../components/icons';
import type { Command } from '../../core/commands';
import { useAppData } from '../../core/data-context';
import { PersonForm } from '../network/PersonForm';
import { lead } from '../../core/notes';
import { href, navigate } from '../../core/router';
import { mentionsOf } from '../../core/suggest';
import { notesIn, subject, type SubjectKind } from '../../core/topics';
import type { Topic } from '../../core/types';
import { useCards } from '../../core/card-store';
import { cardsOf } from '../../core/card-view';
import { cardIn, topicOf } from '../../core/one-mind';
import { GoesWith, useOne } from '../mind/Pc';
import { AllNotes } from './all';
import { Decide } from './decide';
import { formatWhen, PAGE, subjectHref, subjectKey } from './logic';
import { BackToNotes } from './parts';

const KIND: Record<SubjectKind, string> = { topic: 'Topic', tag: 'Tag', person: 'Person', project: 'Project' };

export function SubjectPage({ part }: { part: string }) {
  const { data } = useAppData();
  const key = subjectKey(part);
  const [editing, setEditing] = useState(false);
  const all = data!;
  const thing = subject(all, key);
  const notes = useMemo(() => notesIn(all, key), [all, key]);
  const cards = useCards();
  const { one, map } = useOne(all);
  const same = one && topicOf(one, map, key);
  const light = useMemo(() => [...new Set([...cardsOf(cards, key), ...(same ? cards.filter((card) => cardIn(card, same)) : [])])], [cards, key, same]);
  const mentions = useMemo(() => mentionsOf(all, key), [all, key]);

  if (!thing) {
    return (
      <>
        <BackToNotes />
        <EmptyState icon={NotePencilIcon} title="Nothing here" description="It may have been merged or removed." />
      </>
    );
  }
  const topic = thing.kind === 'topic' ? all.topics.find((t) => t.id === thing.id) : undefined;
  const person = thing.kind === 'person' ? all.people.find((p) => p.id === thing.id && !p.is_self) : undefined;
  const also = thing.names.slice(1);

  return (
    <div className="notes-detail">
      <BackToNotes />
      <div className="notes-subject">
        <div>
          <h2 className="notes-subject-title">{thing.title}</h2>
          <p className="notes-muted">{KIND[thing.kind]}{also.length > 0 && `, also ${also.join(', ')}`}</p>
        </div>
        {(topic || person) && <Button onClick={() => setEditing(true)}>Edit</Button>}
        {thing.kind === 'person' && <a className={buttonVariants()} href={href('network', 'person', thing.id)}>Profile</a>}
        {thing.kind === 'project' && <a className={buttonVariants()} href={href('focus')}>Focus</a>}
      </div>
      <GoesWith of={key} />
      {notes.length + light.length > 0 || same ? <AllNotes saved={notes} cards={light} topic={same?.id} count={same?.notes} /> : <p className="group-footer">No notes yet.</p>}
      <Decide
        key={key}
        heading="Also mention it"
        items={mentions.slice(0, PAGE).map((note) => ({ noteId: note.id, to: key, why: `Names “${thing.title}”`, title: lead(note).text, subtitle: formatWhen(note.createdAt), href: href('notes', note.id) }))}
      />
      {topic && (
        <Sheet open={editing} onOpenChange={setEditing} title="Edit topic">
          <TopicForm topic={topic} onMerged={() => setEditing(false)} />
        </Sheet>
      )}
      {person && (
        <Sheet open={editing} onOpenChange={setEditing} title={`Edit ${person.name}`}>
          <PersonForm person={person} onSaved={() => setEditing(false)} />
        </Sheet>
      )}
    </div>
  );
}

function TopicForm({ topic, onMerged }: { topic: Topic; onMerged: () => void }) {
  const { data, dispatch } = useAppData();
  const [name, setName] = useState(topic.name);
  const [other, setOther] = useState('');
  const [into, setInto] = useState('');
  const [sure, setSure] = useState(false);
  const [error, setError] = useState<{ at: 'name' | 'other' | 'merge'; text: string } | null>(null);
  const others = data!.topics.filter((t) => t.id !== topic.id).sort((a, b) => a.name.localeCompare(b.name));
  const target = others.find((t) => t.id === into);

  const send = async (command: Command, at: 'name' | 'other' | 'merge') => {
    const result = await dispatch(command);
    setError(result.ok ? null : { at, text: result.error.message });
    return result.ok;
  };
  const rename = (event: FormEvent) => {
    event.preventDefault();
    void send({ type: 'topic.rename', topicId: topic.id, name }, 'name');
  };
  const add = async (event: FormEvent) => {
    event.preventDefault();
    if (await send({ type: 'topic.addName', topicId: topic.id, name: other }, 'other')) setOther('');
  };
  const merge = async () => {
    if (!(await send({ type: 'topic.merge', topicId: topic.id, intoId: into }, 'merge'))) return;
    onMerged();
    navigate(subjectHref(`topic:${into}`), { replace: true });
  };

  return (
    <div className="notes-form">
      <form className="notes-form" onSubmit={rename}>
        <TextField label="Name" autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} error={error?.at === 'name' ? error.text : undefined} />
        <Button type="submit">Rename</Button>
      </form>
      {topic.also.length > 0 && (
        <ul className="notes-names" aria-label="Other names">
          {topic.also.map((alias) => (
            <li key={alias}>
              <span>{alias}</span>
              <Button variant="plain" aria-label={`Remove ${alias}`} onClick={() => void send({ type: 'topic.removeName', topicId: topic.id, name: alias }, 'other')}>Remove</Button>
            </li>
          ))}
        </ul>
      )}
      <form className="notes-form" onSubmit={add}>
        <TextField label="Another name for it" autoComplete="off" value={other} onChange={(e) => setOther(e.target.value)} error={error?.at === 'other' ? error.text : undefined} />
        <Button type="submit">Add name</Button>
      </form>
      {others.length > 0 && (
        <div className="notes-form">
          <SelectField label="Merge into another topic" value={into} onChange={(e) => { setInto(e.target.value); setSure(false); }} error={error?.at === 'merge' ? error.text : undefined}>
            <option value="">Pick a topic</option>
            {others.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </SelectField>
          {sure && target ? (
            <>
              <p role="status">“{topic.name}” and its notes move into “{target.name}”. This cannot be undone.</p>
              <Button variant="destructive" onClick={() => void merge()}>Merge them</Button>
              <Button onClick={() => setSure(false)}>Cancel</Button>
            </>
          ) : <Button disabled={!target} onClick={() => setSure(true)}>Merge</Button>}
        </div>
      )}
    </div>
  );
}

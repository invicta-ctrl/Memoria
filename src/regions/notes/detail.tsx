// One note: its versions, its timeline and the box that appends to it.
import { BackIcon } from '../../components/icons';
import { useState, type FormEvent } from 'react';
import { Button, buttonVariants, GroupedList, GroupedRow, Pill, SegmentedControl, TextArea } from '../../components';
import { formatClock } from '../../core/countdown';
import { useAppData } from '../../core/data-context';
import { useDraft } from '../../core/drafts';
import { relatedNotes } from '../../core/recall';
import { href } from '../../core/router';
import type { Note } from '../../core/types';
import { formatWhen, timeline } from './logic';
import { Found, Highlighted } from './parts';

export function BackToNotes() {
  return (
    <a className={buttonVariants({ variant: 'plain', className: 'notes-back' })} href={href('notes')}>
      <BackIcon size={18} />
      All notes
    </a>
  );
}

export function NoteDetail({ note }: { note: Note }) {
  const { data, dispatch } = useAppData();
  const [version, setVersion] = useState<'own' | 'derived'>('own');
  const [thought, setThought] = useDraft(`thought:${note.id}`);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const related = relatedNotes(data?.notes ?? [], note);

  const add = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    const result = await dispatch({ type: 'note.addThought', noteId: note.id, text: thought });
    setBusy(false);
    if (!result.ok) return setError(result.error.message);
    setError('');
    setThought('');
  };

  return (
    <div className="notes-detail">
      <BackToNotes />
      <div className="notes-meta">
        <Pill>{note.source === 'voice' ? 'Voice' : 'Text'}</Pill>
        {note.durationSec !== undefined && <Pill>{formatClock(note.durationSec)}</Pill>}
        {note.tags.map((tag) => <Pill key={tag} tone="accent">#{tag}</Pill>)}
      </div>
      {note.derived && (
        <SegmentedControl label="Version" options={[{ value: 'own', label: 'Own words' }, { value: 'derived', label: 'Derived' }]} value={version} onChange={setVersion} />
      )}
      <section aria-labelledby="notes-timeline">
        <h2 className="group-header" id="notes-timeline">Timeline</h2>
        <ol className="group-list">
          {timeline(note).map((entry) => {
            const derived = entry.kind === 'captured' && version === 'derived' && note.derived;
            return (
              <li key={entry.id} className="notes-entry">
                <p className="notes-muted num">
                  {entry.kind === 'captured' ? 'Captured' : 'Added thought'} · <time dateTime={entry.at}>{formatWhen(entry.at)}</time>
                </p>
                <p className="notes-text"><Highlighted text={derived || entry.text} /></p>
                {derived && <p className="notes-muted">Sample example of a derived version. This app did not transcribe or generate it.</p>}
              </li>
            );
          })}
        </ol>
        <p className="group-footer">New thoughts are added below. Earlier entries are never rewritten.</p>
      </section>
      {/* Nothing in common, nothing shown. */}
      {related.length > 0 && (
        <GroupedList header="Related notes">
          {related.map(({ note: other, shares }) => (
            <GroupedRow key={other.id} href={href('notes', other.id)} title={<span className="notes-clamp">{other.own}</span>} subtitle={<span className="num">{`Shares ${shares.join(', ')} · ${formatWhen(other.createdAt)}`}</span>} />
          ))}
        </GroupedList>
      )}
      <form className="notes-composer" onSubmit={add}>
        <TextArea label="Add a thought" rows={2} error={error} value={thought} onChange={(e) => setThought(e.target.value)} />
        <Found text={thought} people={data?.people ?? []} />
        <Button type="submit" variant="primary" disabled={busy}>Add thought</Button>
      </form>
    </div>
  );
}

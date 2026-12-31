// One note: the person's own words first, what it is joined to, what was added, and the box that appends more.
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Button, buttonVariants, Pill, SegmentedControl, TextArea } from '../../components';
import { LockIcon } from '../../components/icons';
import { formatClock } from '../../core/countdown';
import { useAppData } from '../../core/data-context';
import { useDraft } from '../../core/drafts';
import { noteOpened, openedWith } from '../../core/learned';
import { authorLabel, derivedVersion, lead, originals, thoughts as thoughtsOf } from '../../core/notes';
import { relatedNotes } from '../../core/recall';
import { href } from '../../core/router';
import { suggestionsFor } from '../../core/suggest';
import { noteKeys, toldApart } from '../../core/topics';
import { Decided } from './decided';
import type { Note } from '../../core/types';
import { LinkedCards } from './cards';
import { Decide } from './decide';
import { formatWhen, noteMarks, subjectHref } from './logic';
import { NoteMap } from './map';
import { BackToNotes, Found, Highlighted, NoWords } from './parts';
import { VoiceNote } from './voice';

export function NoteDetail({ note }: { note: Note }) {
  const { data, dispatch } = useAppData();
  const [version, setVersion] = useState<'own' | 'derived'>('own');
  const [thought, setThought] = useDraft(`thought:${note.id}`);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const all = data!;
  const marks = useMemo(() => noteMarks(note, all), [note, all]);
  const suggested = useMemo(() => suggestionsFor(all, note), [all, note]);
  // A note already linked or suggested above is not listed a second time.
  // The visit is counted after the first drawing, so the list is read again once it has been.
  const [visited, setVisited] = useState('');
  const related = useMemo(() => {
    // Nor is one the person has said is not related.
    const shown = new Set([...noteKeys(all).get(note.id)!, ...suggested.map((s) => s.to), ...[...toldApart(all, note.id)].map((id) => `note:${id}`)]);
    // What is already shown or hidden is left out before the top three are taken, not after.
    const often = openedWith(note.id).filter((id) => !shown.has(`note:${id}`)).flatMap((id) => all.notes.find((n) => n.id === id) ?? []).slice(0, 3).map((other) => ({ note: other, why: 'Often opened together' }));
    const alike = relatedNotes(all.notes, note).map((r) => ({ note: r.note, why: `Shares ${r.shares.join(', ')}` }));
    return [...often, ...alike].filter((r) => !shown.has(`note:${r.note.id}`) && shown.add(`note:${r.note.id}`)).slice(0, 4);
  }, [all, note, suggested, visited]);
  useEffect(() => {
    noteOpened(note.id);
    setVisited(note.id);
  }, [note.id]);
  const thoughts = thoughtsOf(note);
  const machine = derivedVersion(note);
  // A recording starts with no words of the person's, and may have only the machine's.
  const words = originals(note).filter((block) => block.text);
  const derived = version === 'derived' || !words.length ? machine : undefined;
  // Someone else's words are in it too, so every turn says whose it is.
  const mixed = words.some((block) => block.by !== 'me');
  const spoken = machine?.from?.name === 'your voice';
  // Only a note that was saved as a recording; one saved with typed words stays as it was.
  const recorded = note.source === 'voice' && !note.blocks[0]?.text;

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

  const meta = (who: string, at: string) => (
    <p className="notes-muted num">
      {who} · <time dateTime={at}>{formatWhen(at)}</time> · {note.source === 'voice' ? 'Voice' : 'Text'}
      {note.durationSec !== undefined && ` ${formatClock(note.durationSec)}`}
    </p>
  );

  return (
    <div className="notes-detail">
      <BackToNotes />
      {note.private && <div><Pill tone="accent"><LockIcon size={14} />Private</Pill></div>}
      {machine && words.length > 0 && (
        <SegmentedControl label="Version" options={[{ value: 'own', label: 'Own words' }, { value: 'derived', label: spoken ? 'From your voice' : 'Derived' }]} value={version} onChange={setVersion} />
      )}
      {/* The hero is the person's own words; words that are not theirs take a plain dashed card instead. */}
      {(derived ? [derived] : words).map((block) => (
        <section key={block.id} className={`${block.by === 'me' ? 'hero' : 'card'} notes-entry notes-words`} aria-label={derived ? (spoken ? 'Words from your voice' : 'Derived version') : mixed ? authorLabel(block) : 'Captured words'}>
          {meta(derived ? (spoken ? authorLabel(block) : 'Derived version · not your words') : mixed ? authorLabel(block) : recorded ? 'You' : 'Captured', block.at)}
          <p className="notes-text"><Highlighted text={block.text} /></p>
        </section>
      ))}
      {!words.length && !machine && (
        <section className="card notes-entry notes-words" aria-label="Recording">
          {meta('You', note.createdAt)}
          <p className="notes-text"><NoWords noteId={note.id} silent="No words" /></p>
        </section>
      )}
      {recorded && <VoiceNote note={note} />}
      {marks.length > 0 && (
        <ul className="notes-meta" aria-label="Tags, people and links">
          {marks.map((mark) => (
            <li key={mark.href ?? mark.label}>
              {mark.href ? <a className={buttonVariants({ variant: 'secondary' })} href={mark.href}>{mark.label}</a> : <Pill tone="accent">{mark.label}</Pill>}
            </li>
          ))}
        </ul>
      )}
      <NoteMap noteId={note.id} />
      {thoughts.length > 0 && (
        <section aria-labelledby="notes-thoughts">
          <h2 className="group-header" id="notes-thoughts">Added thoughts</h2>
          <ol className="group-list">
            {thoughts.map((entry) => (
              <li key={entry.id} className="notes-entry">
                <p className="notes-muted num">Added thought · <time dateTime={entry.at}>{formatWhen(entry.at)}</time></p>
                <p className="notes-text"><Highlighted text={entry.text} /></p>
              </li>
            ))}
          </ol>
        </section>
      )}
      <p className="group-footer">New thoughts are added below. Earlier entries are never rewritten.</p>
      <form className="notes-composer" onSubmit={add}>
        <TextArea label="Add a thought" rows={2} error={error} value={thought} onChange={(e) => setThought(e.target.value)} />
        <Found text={thought} people={all.people} />
        <Button type="submit" variant="primary" disabled={busy}>Add thought</Button>
      </form>
      <Decide
        heading="Suggested links"
        items={suggested.map(({ to, title, why }) => ({
          noteId: note.id,
          to,
          why,
          title,
          subtitle: why,
          href: to.startsWith('note:') ? href('notes', to.slice(5)) : subjectHref(to),
        }))}
      />
      {/* Nothing in common, nothing shown. */}
      <Decide
        heading="Related notes"
        items={related.map(({ note: other, why }) => ({ noteId: note.id, to: `note:${other.id}`, why, title: lead(other).text, subtitle: `${why} · ${formatWhen(other.createdAt)}`, href: href('notes', other.id) }))}
      />
      <Decided noteId={note.id} />
      <LinkedCards to={`note:${note.id}`} />
    </div>
  );
}

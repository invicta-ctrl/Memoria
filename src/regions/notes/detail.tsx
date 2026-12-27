// One note: the person's own words first, what it is joined to, what was added, and the box that appends more.
import { useCallback, useMemo, useState, type FormEvent } from 'react';
import { Button, buttonVariants, GroupedList, GroupedRow, Pill, SegmentedControl, Switch, TextArea } from '../../components';
import { formatClock } from '../../core/countdown';
import { useAppData } from '../../core/data-context';
import { useDraft } from '../../core/drafts';
import { authorLabel, derivedVersion, lead, originals, thoughts as thoughtsOf } from '../../core/notes';
import { relatedNotes } from '../../core/recall';
import { href } from '../../core/router';
import { suggestionsFor } from '../../core/suggest';
import { noteKeys } from '../../core/topics';
import type { Note } from '../../core/types';
import { keepPrivate } from '../../core/words';
import { passagesOf, textKey } from '../../living/sources';
import { Decide } from './decide';
import { formatWhen, noteMarks, subjectHref } from './logic';
import { NoteMap } from './map';
import { BackToNotes, Found, Highlighted, NoWords } from './parts';
import { VoiceNote } from './voice';

/** The text of a block with the quoted part marked, when a living note's "Open note" led here. */
function Words({ text, at }: { text: string; at?: string }) {
  // A long note is brought to the place once, so later typing does not move the page again.
  const show = useCallback((mark: HTMLElement | null) => mark?.scrollIntoView({ block: 'center' }), []);
  const piece = at ? passagesOf('', [{ text, date: '', by: 'me' }]).find((p) => textKey(p.id) === at)?.text : undefined;
  if (!piece) return <Highlighted text={text} />;
  const from = text.indexOf(piece);
  return from < 0 ? (
    <mark ref={show} className="notes-quoted"><Highlighted text={text} /></mark>
  ) : (
    <>
      <Highlighted text={text.slice(0, from)} />
      <mark ref={show} className="notes-quoted"><Highlighted text={piece} /></mark>
      <Highlighted text={text.slice(from + piece.length)} />
    </>
  );
}

export function NoteDetail({ note, at }: { note: Note; at?: string }) {
  const { data, dispatch } = useAppData();
  const [version, setVersion] = useState<'own' | 'derived'>('own');
  const [thought, setThought] = useDraft(`thought:${note.id}`);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const all = data!;
  const marks = useMemo(() => noteMarks(note, all), [note, all]);
  const suggested = useMemo(() => suggestionsFor(all, note), [all, note]);
  // A note already linked or suggested above is not listed a second time.
  const related = useMemo(() => {
    const shown = new Set([...noteKeys(all).get(note.id)!, ...suggested.map((s) => s.to)]);
    return relatedNotes(all.notes, note).filter((r) => !shown.has(`note:${r.note.id}`));
  }, [all, note, suggested]);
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

  const setPrivate = (on: boolean) => {
    void dispatch({ type: 'note.setPrivate', noteId: note.id, private: on });
    if (on && note.source === 'voice') void keepPrivate(note.id);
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
      {machine && words.length > 0 && (
        <SegmentedControl label="Version" options={[{ value: 'own', label: 'Own words' }, { value: 'derived', label: spoken ? 'From your voice' : 'Derived' }]} value={version} onChange={setVersion} />
      )}
      {/* The hero is the person's own words; words that are not theirs take a plain dashed card instead. */}
      {(derived ? [derived] : words).map((block) => (
        <section key={block.id} className={`${block.by === 'me' ? 'hero' : 'card'} notes-entry notes-words`} aria-label={derived ? (spoken ? 'Words from your voice' : 'Derived version') : mixed ? authorLabel(block) : 'Captured words'}>
          {meta(derived ? (spoken ? authorLabel(block) : 'Derived version · not your words') : mixed ? authorLabel(block) : recorded ? 'You' : 'Captured', block.at)}
          <p className="notes-text"><Words text={block.text} at={at} /></p>
          {derived && !spoken && <p className="notes-muted">Sample example of a derived version. This app did not transcribe or generate it.</p>}
        </section>
      ))}
      {!words.length && !machine && (
        <section className="card notes-entry notes-words" aria-label="Recording">
          {meta('You', note.createdAt)}
          <p className="notes-text"><NoWords note={note} silent="No words" /></p>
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
                <p className="notes-text"><Words text={entry.text} at={at} /></p>
              </li>
            ))}
          </ol>
        </section>
      )}
      <p className="group-footer">New thoughts are added below. Earlier entries are never rewritten.</p>
      <Switch label="Private" description="Never sent to AI." checked={Boolean(note.private)} onCheckedChange={setPrivate} />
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
      {related.length > 0 && (
        <GroupedList header="Related notes">
          {related.map(({ note: other, shares }) => (
            <GroupedRow key={other.id} href={href('notes', other.id)} title={<span className="notes-clamp">{lead(other).text || 'Voice note'}</span>} subtitle={<span className="num">{`Shares ${shares.join(', ')} · ${formatWhen(other.createdAt)}`}</span>} />
          ))}
        </GroupedList>
      )}
    </div>
  );
}

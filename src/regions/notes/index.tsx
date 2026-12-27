import { MicrophoneIcon, NotePencilIcon, PencilIcon } from '../../components/icons';
import { lazy, Suspense, useEffect, useState } from 'react';
import { Button, EmptyState, GroupedList, GroupedRow, ScreenHeader, SegmentedControl, SelectField, Sheet, TextField } from '../../components';
import { formatClock } from '../../core/countdown';
import { useAppData } from '../../core/data-context';
import { returnToDraft, useDraft } from '../../core/drafts';
import { lead, thoughts } from '../../core/notes';
import { searchNotes } from '../../core/recall';
import type { RegionProps } from '../../core/regions.manifest';
import { href, navigate } from '../../core/router';
import { holdKeyboard } from '../../core/viewport';
import { TextCapture, VoiceCapture } from './capture';
import { BackToNotes, NoteDetail } from './detail';
import { allTags, formatWhen, FOUND_IN } from './logic';
import { Highlighted } from './parts';
import './notes.css';

const Living = lazy(() => import('./living'));

/** Rows drawn at once. Thousands of them would make the screen slow to open. */
const PAGE = 60;

export default function NotesRegion({ path }: RegionProps) {
  const { data, dispatch } = useAppData();
  const [sheet, setSheet] = useState<'text' | 'voice' | null>(null);
  const [draft, setDraft] = useDraft('note');
  const [words, setWords] = useDraft('voice');
  const [query, setQuery] = useState('');
  const [tag, setTag] = useState('');
  const [saved, setSaved] = useState<{ id: string; text: string; source: 'text' | 'voice' } | null>(null);
  const [limit, setLimit] = useState(PAGE);

  // #/notes/voice, where the Add sheet and Home link, is voice capture and never a note's id.
  const asked = path[0] === 'voice';
  // #/notes/living is the pages Memoria writes from the notes; #/notes/<id>/<place> opens a note where it was quoted.
  const living = path[0] === 'living';
  const id = asked || living ? undefined : path[0];
  const mode = asked ? 'voice' : sheet;
  // The kind that was open stays until the sheet is gone, so closing voice does not flash "New note".
  const [kind, setKind] = useState(mode);
  if (mode && mode !== kind) setKind(mode);
  // Replaced, so Back does not return to voice capture.
  const leave = () => {
    if (asked) navigate(href('notes'), { replace: true });
  };
  // The address wins over a sheet that was already open; its unsent words are kept, and Back returns to the list.
  useEffect(() => {
    if (!asked) return;
    setSaved(null);
    setSheet(null);
  }, [asked]);

  const open = (mode: 'text' | 'voice') => {
    setSaved(null);
    setSheet(mode);
    if (mode === 'text') holdKeyboard();
  };
  const onSaved = (id: string, text: string) => {
    leave();
    setSheet(null);
    setSaved({ id, text, source: mode === 'voice' ? 'voice' : 'text' });
  };
  const undo = async () => {
    if (!saved) return;
    if (saved.source === 'text') holdKeyboard();
    const result = await dispatch({ type: 'note.undoCapture', noteId: saved.id });
    setSaved(null);
    if (!result.ok) return;
    // The words go back to the box they came from.
    returnToDraft(saved.source === 'voice' ? 'voice' : 'note', saved.text);
    if (saved.source === 'text') setSheet('text');
  };

  const note = id ? data?.notes.find((n) => n.id === id) : undefined;
  const tags = allTags(data?.notes ?? []);
  // A tag that no longer exists, as after a reset, stops filtering.
  const activeTag = tags.includes(tag) ? tag : '';
  const shown = searchNotes(data?.notes ?? [], query).filter(({ note: n }) => !activeTag || n.tags.includes(activeTag));
  const newest = data?.notes.reduce((latest, n) => (n.createdAt > latest ? n.createdAt : latest), '');

  const capture = (
    <>
      <Button variant="primary" icon={PencilIcon} onClick={() => open('text')}>New note</Button>
      <Button icon={MicrophoneIcon} onClick={() => open('voice')}>Record</Button>
    </>
  );

  return (
    <div className="screen notes-screen" data-area="notes">
      {/* On the list, capture is the hero; on one note it shrinks to the header. */}
      <ScreenHeader title="Notes" actions={id ? capture : undefined} />
      {!id && !(living && path[1]) && (
        <SegmentedControl label="Browse" options={[{ value: 'notes', label: 'Notes' }, { value: 'living', label: 'Living' }]} value={living ? 'living' : 'notes'} onChange={(next) => navigate(next === 'living' ? href('notes', 'living') : href('notes'), { replace: true })} />
      )}
      {!id && !living && (
        <section className="hero notes-hero" aria-label="Capture">
          <p className="hero-label"><NotePencilIcon size={20} />Capture a thought</p>
          {data && (
            <div className="notes-count">
              <p className="hero-number">{data.notes.length} <small>{data.notes.length === 1 ? 'note' : 'notes'}</small></p>
              {newest && <p className="hero-note num">Newest <time dateTime={newest}>{formatWhen(newest)}</time></p>}
            </div>
          )}
          <div className="hero-actions">{capture}</div>
        </section>
      )}
      {/* Always present, so the message is announced when it appears. */}
      <div className="notes-saved">
        <p role="status">{saved ? 'Note added.' : ''}</p>
        {saved && <Button onClick={() => void undo()}>Undo</Button>}
      </div>

      {!data ? null : living ? (
        <Suspense fallback={<p className="loading" role="status">Loading</p>}><Living path={path.slice(1)} /></Suspense>
      ) : id ? (
        note ? <NoteDetail key={`${note.id}/${path[1] ?? ''}`} note={note} at={path[1]} /> : (
          <>
            <BackToNotes />
            <EmptyState icon={NotePencilIcon} title="Note not found" description="It may have been removed by a reset." />
          </>
        )
      ) : (
        <>
          <div className="notes-filters">
            <TextField label="Search notes" type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
            <SelectField label="Tag" value={activeTag} onChange={(e) => setTag(e.target.value)}>
              <option value="">All tags</option>
              {tags.map((t) => <option key={t} value={t}>#{t}</option>)}
            </SelectField>
          </div>
          <p role="status" className="visually-hidden">{query || activeTag ? `${shown.length} of ${data.notes.length} notes shown` : ''}</p>
          {shown.length ? (
            <>
            <GroupedList header={<span className="num">{shown.length === 1 ? '1 note' : `${shown.length} notes`}</span>}>
              {shown.slice(0, limit).map(({ note: n, origin }) => (
                <GroupedRow
                  key={n.id}
                  href={href('notes', n.id)}
                  title={<span className="notes-clamp"><Highlighted text={lead(n).text} /></span>}
                  subtitle={
                    <>
                      {FOUND_IN[origin] && <span className="notes-origin">{FOUND_IN[origin]}</span>}
                      <span className="num">
                        <time dateTime={n.createdAt}>{formatWhen(n.createdAt)}</time>
                        {n.source === 'voice' && ` · Voice${n.durationSec === undefined ? '' : ` ${formatClock(n.durationSec)}`}`}
                        {thoughts(n).length > 0 && ` · ${thoughts(n).length} added`}
                      </span>
                    </>
                  }
                />
              ))}
            </GroupedList>
            {shown.length > limit && <Button block onClick={() => setLimit(limit + PAGE)}>Show more</Button>}
            </>
          ) : data.notes.length ? (
            <EmptyState title="No matching notes" description="Every word has to be in the note. Try fewer words." action={<Button onClick={() => { setQuery(''); setTag(''); }}>Clear filters</Button>} />
          ) : (
            <EmptyState icon={NotePencilIcon} title="No notes yet" description="Write or record the first one." />
          )}
        </>
      )}

      <Sheet open={mode !== null} onOpenChange={(next) => { if (!next) { leave(); setSheet(null); } }} title={kind === 'voice' ? 'Voice note' : 'New note'}>
        {kind === 'voice'
          ? <VoiceCapture open={mode !== null} words={words} onWords={setWords} onSaved={onSaved} onWriteInstead={() => { leave(); open('text'); }} />
          : <TextCapture draft={draft} onDraft={setDraft} onSaved={onSaved} />}
      </Sheet>
    </div>
  );
}

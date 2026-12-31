import { MicrophoneIcon, NotePencilIcon, PencilIcon } from '../../components/icons';
import { useEffect, useMemo, useState } from 'react';
import { Button, EmptyState, GroupedList, ScreenHeader, SelectField, Sheet, TextField } from '../../components';
import { useAppData } from '../../core/data-context';
import { dayKey, daysBetween, fromDayKey } from '../../core/dates';
import { returnToDraft, useDraft } from '../../core/drafts';
import { searchNotes } from '../../core/recall';
import { deleteRecording } from '../../core/recordings';
import type { RegionProps } from '../../core/regions.manifest';
import { href, navigate } from '../../core/router';
import { unlinkedNotes } from '../../core/topics';
import { holdKeyboard } from '../../core/viewport';
import { BrowseNav, Dates, People, Topics } from './browse';
import { CardList, CardPage, OnYourPc } from './cards';
import { TextCapture, VoiceCapture } from './capture';
import { NoteDetail } from './detail';
import { allTags, browse, formatWhen, PAGE, type BrowseView } from './logic';
import { BackToNotes, NoteRow } from './parts';
import { SubjectPage } from './topic';
import './notes.css';

/** When the last note was written, in a few words. */
function newestWords(newest: string): string {
  if (!newest) return 'Write the first one';
  const day = dayKey(new Date(newest));
  const ago = daysBetween(day, dayKey(new Date()));
  return `Last one ${ago <= 0 ? 'today' : ago === 1 ? 'yesterday' : fromDayKey(day).toLocaleDateString(undefined, ago < 7 ? { weekday: 'long' } : { month: 'short', day: 'numeric' })}`;
}

export default function NotesRegion({ path }: RegionProps) {
  const { data, dispatch } = useAppData();
  const [sheet, setSheet] = useState<'text' | 'voice' | null>(null);
  const [draft, setDraft] = useDraft('note');
  const [query, setQuery] = useState('');
  const [tag, setTag] = useState('');
  const [onlyLoose, setOnlyLoose] = useState(false);
  const [saved, setSaved] = useState<{ id: string; text: string; source: 'text' | 'voice' } | null>(null);
  const [limit, setLimit] = useState(PAGE);

  // #/notes/voice, where the Add sheet and Home link, is voice capture and never a note's id.
  const asked = path[0] === 'voice';
  // /notes/new, where an empty Mind, search or list links, opens the box to write in.
  const writing = path[0] === 'new';
  const view: BrowseView = path[0] === 'topics' || path[0] === 'people' || path[0] === 'dates' ? path[0] : 'all';
  const part = path[0] === 'topic' ? path[1] : undefined;
  // What stays on the PC: the list at /notes/pc, and one at /notes/card/<id>.
  const pc = path[0] === 'pc' || (path[0] === 'card' && !!path[1]);
  const id = asked || writing || pc || view !== 'all' || part !== undefined ? undefined : path[0];
  const mode = asked ? 'voice' : writing ? 'text' : sheet;
  // The kind that was open stays until the sheet is gone, so closing voice does not flash "New note".
  const [kind, setKind] = useState(mode);
  if (mode && mode !== kind) setKind(mode);
  // Replaced, so Back does not return to voice capture.
  const leave = () => {
    if (asked || writing) navigate(href('notes'), { replace: true });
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
    setSaved({ id, text, source: 'text' });
  };
  // A recording's page is where its words arrive.
  const onRecorded = (id: string) => {
    leave();
    setSheet(null);
    setSaved({ id, text: '', source: 'voice' });
    navigate(href('notes', id));
  };
  const undo = async () => {
    if (!saved) return;
    if (saved.source === 'text') holdKeyboard();
    const result = await dispatch({ type: 'note.undoCapture', noteId: saved.id });
    setSaved(null);
    if (!result.ok) return;
    if (saved.source === 'voice') {
      void deleteRecording(saved.id);
      return navigate(href('notes'), { replace: true });
    }
    // The words go back to the box they came from.
    returnToDraft('note', saved.text);
    setSheet('text');
  };

  const note = id ? data?.notes.find((n) => n.id === id) : undefined;
  // Worked out when the data changes, not at each letter typed.
  const known = useMemo(() => data && { tags: allTags(data.notes), loose: unlinkedNotes(data), found: browse(data) }, [data]);
  // A tag that no longer exists, as after a restore, stops filtering.
  const activeTag = known?.tags.includes(tag) ? tag : '';
  const loose = onlyLoose && known?.loose.size ? known.loose : null;
  const shown = useMemo(() => searchNotes(data?.notes ?? [], query).filter(({ note: n }) => (!activeTag || n.tags.includes(activeTag)) && (!loose || loose.has(n.id))), [data, query, activeTag, loose]);
  const newest = data?.notes.reduce((latest, n) => (n.createdAt > latest ? n.createdAt : latest), '');
  // Nothing written yet: one line and the way to the first note, without counts, views or filters.
  const blank = data !== null && !data.notes.length && !data.topics.length && !id && !pc && part === undefined && !(view === 'people' && data.people.some((p) => !p.is_self));
  const home = !id && !pc && part === undefined && view === 'all';

  const capture = (
    <>
      <Button variant="primary" icon={PencilIcon} onClick={() => open('text')}>New note</Button>
      <Button icon={MicrophoneIcon} onClick={() => open('voice')}>Record</Button>
    </>
  );

  return (
    <div className="screen notes-screen" data-area="notes">
      {/* On the list, capture is the hero; anywhere else it shrinks to the header. */}
      <ScreenHeader title="Notes" say={newest === undefined || id || pc || part !== undefined ? undefined : newestWords(newest)} actions={home || blank ? undefined : capture} />
      {blank && <EmptyState icon={NotePencilIcon} title="The thoughts you write or say show here." action={<div className="hero-actions">{capture}</div>} />}
      {blank && <OnYourPc />}
      {home && !blank && (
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

      {!data || !known || blank ? null : pc ? (path[0] === 'card' ? <CardPage key={path[1]} id={path[1]!} /> : <CardList />) : part !== undefined ? <SubjectPage key={part} part={part} /> : id ? (
        note ? <NoteDetail key={note.id} note={note} /> : (
          <>
            <BackToNotes />
            <EmptyState icon={NotePencilIcon} title="Note not found" description="It may have been removed." />
          </>
        )
      ) : (
        <>
          <BrowseNav view={view} counts={{ all: data.notes.length, topics: known.found.topics.length, people: known.found.people.length, dates: new Set(data.notes.map((n) => n.date)).size }} />
          {view === 'topics' ? <Topics {...known.found} /> : view === 'people' ? <People people={known.found.people} saved={data.people} /> : view === 'dates' ? <Dates notes={data.notes} /> : (
            <>
              <div className="notes-filters">
                <TextField label="Search notes" type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
                <SelectField label="Tag" value={activeTag} onChange={(e) => setTag(e.target.value)}>
                  <option value="">All tags</option>
                  {known.tags.map((t) => <option key={t} value={t}>#{t}</option>)}
                </SelectField>
              </div>
              {known.loose.size > 0 && (
                <Button className="notes-loose" aria-pressed={onlyLoose} onClick={() => setOnlyLoose(!onlyLoose)}>No links yet <span className="num">{known.loose.size}</span></Button>
              )}
              <OnYourPc />
              <p role="status" className="visually-hidden">{query || activeTag || loose ? `${shown.length} of ${data.notes.length} notes shown` : ''}</p>
              {shown.length ? (
                <>
                  <GroupedList header={<span className="num">{shown.length === 1 ? '1 note' : `${shown.length} notes`}</span>}>
                    {shown.slice(0, limit).map(({ note: n, origin }) => <NoteRow key={n.id} note={n} origin={origin} />)}
                  </GroupedList>
                  {shown.length > limit && <Button block onClick={() => setLimit(limit + PAGE)}>Show more</Button>}
                </>
              ) : data.notes.length ? (
                <EmptyState title="No matching notes" description="Every word has to be in the note. Try fewer words." action={<Button onClick={() => { setQuery(''); setTag(''); setOnlyLoose(false); }}>Clear filters</Button>} />
              ) : (
                <EmptyState icon={NotePencilIcon} title="No notes yet" description="Write or record the first one." />
              )}
            </>
          )}
        </>
      )}

      <Sheet open={mode !== null} onOpenChange={(next) => { if (!next) { leave(); setSheet(null); } }} title={kind === 'voice' ? 'Voice note' : 'New note'}>
        {kind === 'voice'
          ? <VoiceCapture open={mode !== null} onSaved={onRecorded} onWriteInstead={() => { leave(); open('text'); }} />
          : <TextCapture draft={draft} onDraft={setDraft} onSaved={onSaved} />}
      </Sheet>
    </div>
  );
}

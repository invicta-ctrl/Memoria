import { MicrophoneIcon, NotePencilIcon, PencilIcon, SlidersIcon } from '../../components/icons';
import { useEffect, useMemo, useState } from 'react';
import { Button, EmptyState, GroupedList, GroupedRow, ScreenHeader, SelectField, Sheet, TextField } from '../../components';
import { useAppData } from '../../core/data-context';
import { dayKey, daysBetween, fromDayKey } from '../../core/dates';
import { returnToDraft, useDraft } from '../../core/drafts';
import { searchNotes } from '../../core/recall';
import { deleteRecording } from '../../core/recordings';
import type { RegionProps } from '../../core/regions.manifest';
import { href, navigate } from '../../core/router';
import { unlinkedNotes } from '../../core/topics';
import { useToday } from '../../core/use-today';
import { holdKeyboard } from '../../core/viewport';
import { BrowseNav, Dates, People, Topics } from './browse';
import { useCards } from '../../core/card-store';
import { searchCards } from '../../core/card-view';
import { fold } from '../../core/recall';
import { CardPage } from './cards';
import { CardRow } from './all';
import { TextCapture, VoiceCapture } from './capture';
import { Cover } from './Cover';
import { NoteDetail } from './detail';
import { DiaryScreen } from './DiaryScreen';
import { allTags, browse, formatWhen, PAGE, type BrowseView } from './logic';
import { BackToNotes, NoteRow } from './parts';
import { ALL, DIARY, setFromDiary } from './place';
import { SubjectPage } from './topic';
import './notes.css';
import './diary.css';

const DAY = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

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
  /** The diary: closed at #/notes, open at #/notes/diary. Every note, wherever it is kept, is at #/notes/all. */
  const closed = path[0] === undefined || asked || writing;
  const reading = path[0] === DIARY;
  const diary = closed || reading;
  const today = useToday();
  const [menu, setMenu] = useState(false);
  const view: BrowseView = path[0] === 'topics' || path[0] === 'people' || path[0] === 'dates' ? path[0] : 'all';
  const part = path[0] === 'topic' ? path[1] : undefined;
  const cardId = path[0] === 'card' ? path[1] : undefined;
  const card = cardId !== undefined;
  // An address from when what the PC keeps had a list of its own.
  const old = path[0] === 'pc' || (path[0] === 'card' && !card);
  useEffect(() => {
    if (old) navigate(href('notes', ALL), { replace: true });
  }, [old]);
  const id = diary || path[0] === ALL || old || card || view !== 'all' || part !== undefined ? undefined : path[0];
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
    if (!closed) leave();
    setSheet(null);
    setSaved({ id, text, source: 'text' });
    // The book opens at the page the words went on.
    if (closed) navigate(href('notes', DIARY), { replace: asked || writing });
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

  const cards = useCards();
  const note = id ? data?.notes.find((n) => n.id === id) : undefined;
  // Worked out when the data changes, not at each letter typed.
  const known = useMemo(() => data && { tags: allTags(data.notes), loose: unlinkedNotes(data), found: browse(data) }, [data]);
  // A tag that no longer exists, as after a restore, stops filtering.
  const activeTag = known?.tags.includes(tag) ? tag : '';
  const loose = onlyLoose && known?.loose.size ? known.loose : null;
  const shown = useMemo(() => searchNotes(data?.notes ?? [], query).filter(({ note: n }) => (!activeTag || n.tags.includes(activeTag)) && (!loose || loose.has(n.id))), [data, query, activeTag, loose]);
  /** Every note and card that is asked for: as found while searching, else the newest first. */
  const rows = useMemo(() => {
    const light = (query.trim() ? searchCards(cards, query, new Date()) : cards).filter((one) => !loose && (!activeTag || one.tags.some((t) => fold(t) === fold(activeTag))));
    const all = [...shown.map(({ note: n, origin }) => ({ at: n.createdAt, row: <NoteRow key={n.id} note={n} origin={origin} /> })), ...light.map((one) => ({ at: `${one.date}T12:00:00.000Z`, row: <CardRow key={one.id} card={one} /> }))];
    return query.trim() || !light.length ? all : all.sort((a, b) => b.at.localeCompare(a.at));
  }, [shown, cards, query, loose, activeTag]);
  const total = (data?.notes.length ?? 0) + cards.length;
  const newest = data?.notes.reduce((latest, n) => (n.createdAt > latest ? n.createdAt : latest), '');
  // Nothing written yet: one line and the way to the first note, without counts, views or filters.
  const blank = !diary && data !== null && !total && !data.topics.length && !id && !card && part === undefined && !(view === 'people' && data.people.some((p) => !p.is_self));
  const home = path[0] === ALL;
  useEffect(() => { if (home || view !== 'all' || closed) setFromDiary(false); }, [home, view, closed]);
  useEffect(() => setMenu(false), [path]);

  const capture = (
    <>
      <Button variant="primary" icon={PencilIcon} onClick={() => open('text')}>New note</Button>
      <Button icon={MicrophoneIcon} onClick={() => open('voice')}>Record</Button>
    </>
  );

  const list = rows.length ? (
    <>
      <GroupedList header={<span className="num">{rows.length === 1 ? '1 note' : `${rows.length.toLocaleString('en-US')} notes`}</span>}>
        {rows.slice(0, limit).map(({ row }) => row)}
      </GroupedList>
      {rows.length > limit && <Button block onClick={() => setLimit(limit + PAGE)}>Show more</Button>}
    </>
  ) : total ? (
    <EmptyState title="No matching notes" description="Every word has to be in the note. Try fewer words." action={<Button onClick={() => { setQuery(''); setTag(''); setOnlyLoose(false); }}>{diary ? 'Clear search' : 'Clear filters'}</Button>} />
  ) : (
    <EmptyState icon={NotePencilIcon} title="No notes yet" description="Write or record the first one." />
  );
  const searching = diary && query.trim() !== '';
  const message = (
    <div className="notes-saved">
      {/* Always present, so the message is announced when it appears. */}
      <p role="status">{saved ? 'Note added.' : ''}</p>
      {saved && <Button onClick={() => void undo()}>Undo</Button>}
    </div>
  );

  return (
    <div className="screen notes-screen" data-area="notes" data-diary={diary ? (closed ? 'closed' : 'open') : undefined}>
      {diary ? (
        <>
          <h1 className="visually-hidden">Notes</h1>
          <header className="diary-top">
            <p className="num">{DAY.format(fromDayKey(today))}</p>
            <button type="button" aria-label="Ways to browse" aria-haspopup="dialog" onClick={() => setMenu(true)}><SlidersIcon size={22} /></button>
          </header>
          {message}
          {!data || !known ? null : closed ? <Cover data={data} onRecord={() => open('voice')} onType={() => open('text')} /> : (
            <>
              <p className="diary-headline">{searching ? 'Found in your notes' : 'Leaf through your days'}</p>
              <DiaryScreen data={data} today={today} asked={path[1]} show={saved?.id} searching={searching} onWrite={() => open('text')}>
                <div className="diary-find"><TextField label="Search notes" type="search" placeholder="Search all your notes" value={query} onChange={(e) => setQuery(e.target.value)} /></div>
                <p role="status" className="visually-hidden">{searching ? `${rows.length} of ${total} notes shown` : ''}</p>
                {searching && list}
              </DiaryScreen>
            </>
          )}
        </>
      ) : (
        <>
      {/* On the list, capture is the hero; anywhere else it shrinks to the header. */}
      <ScreenHeader title="Notes" say={newest === undefined || id || card || part !== undefined ? undefined : newestWords(newest)} actions={home || blank ? undefined : capture} />
      {blank && <EmptyState icon={NotePencilIcon} title="The thoughts you write or say show here." action={<div className="hero-actions">{capture}</div>} />}
      {home && !blank && (
        <section className="hero notes-hero" aria-label="Capture">
          <p className="hero-label"><NotePencilIcon size={20} />Capture a thought</p>
          {data && (
            <div className="notes-count">
              <p className="hero-number">{total.toLocaleString('en-US')} <small>{total === 1 ? 'note' : 'notes'}</small></p>
              {newest && <p className="hero-note num">Newest <time dateTime={newest}>{formatWhen(newest)}</time></p>}
            </div>
          )}
          <div className="hero-actions">{capture}</div>
        </section>
      )}
      {message}

      {!data || !known || blank ? null : card ? <CardPage key={cardId} id={cardId} /> : part !== undefined ? <SubjectPage key={part} part={part} /> : id ? (
        note ? <NoteDetail key={note.id} note={note} /> : (
          <>
            <BackToNotes />
            <EmptyState icon={NotePencilIcon} title="Note not found" description="It may have been removed." />
          </>
        )
      ) : (
        <>
          <BrowseNav view={view} counts={{ all: total, topics: known.found.topics.length, people: known.found.people.length, dates: new Set(data.notes.map((n) => n.date)).size }} />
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
              <p role="status" className="visually-hidden">{query || activeTag || loose ? `${rows.length} of ${total} notes shown` : ''}</p>
              {list}
            </>
          )}
        </>
      )}
        </>
      )}

      <Sheet open={menu} onOpenChange={setMenu} title="Ways to browse">
        <GroupedList>
          <GroupedRow href={href('notes', ALL)} title="All notes" trailing={<span className="num">{total.toLocaleString('en-US')}</span>} />
          <GroupedRow href={href('notes', 'topics')} title="Topics" />
          <GroupedRow href={href('notes', 'people')} title="People" />
          <GroupedRow href={href('notes', 'dates')} title="Dates" />
        </GroupedList>
        <p className="notes-muted">The diary holds what you write or say in Memoria. Your chats, imports and what is on your PC are in All notes, and search looks through all of it.</p>
      </Sheet>
      <Sheet open={mode !== null} onOpenChange={(next) => { if (!next) { leave(); setSheet(null); } }} title={kind === 'voice' ? 'Voice note' : 'New note'}>
        {kind === 'voice'
          ? <VoiceCapture open={mode !== null} onSaved={onRecorded} onWriteInstead={() => { leave(); open('text'); }} />
          : <TextCapture draft={draft} onDraft={setDraft} onSaved={onSaved} />}
      </Sheet>
    </div>
  );
}

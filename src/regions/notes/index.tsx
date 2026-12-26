import { MicrophoneIcon, NotePencilIcon, PencilIcon } from '../../components/icons';
import { useState } from 'react';
import { Button, EmptyState, GroupedList, GroupedRow, ScreenHeader, SelectField, Sheet, TextField } from '../../components';
import { formatClock } from '../../core/countdown';
import { useAppData } from '../../core/data-context';
import { useDraft } from '../../core/drafts';
import { searchNotes } from '../../core/recall';
import type { RegionProps } from '../../core/regions.manifest';
import { href } from '../../core/router';
import { TextCapture, VoiceCapture } from './capture';
import { BackToNotes, NoteDetail } from './detail';
import { allTags, formatWhen, FOUND_IN } from './logic';
import { Highlighted } from './parts';
import './notes.css';

export default function NotesRegion({ path }: RegionProps) {
  const { data } = useAppData();
  const [sheet, setSheet] = useState<'text' | 'voice' | null>(null);
  const [draft, setDraft] = useDraft('note');
  const [words, setWords] = useDraft('voice');
  const [query, setQuery] = useState('');
  const [tag, setTag] = useState('');
  const [saved, setSaved] = useState(false);

  const open = (mode: 'text' | 'voice') => {
    setSaved(false);
    setSheet(mode);
  };
  const onSaved = () => {
    setSheet(null);
    setSaved(true);
  };

  const [id] = path;
  const note = id ? data?.notes.find((n) => n.id === id) : undefined;
  const tags = allTags(data?.notes ?? []);
  // A tag that no longer exists, as after a reset, stops filtering.
  const activeTag = tags.includes(tag) ? tag : '';
  const shown = searchNotes(data?.notes ?? [], query).filter(({ note: n }) => !activeTag || n.tags.includes(activeTag));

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
      {!id && (
        <section className="hero notes-hero" aria-label="Capture">
          <p className="hero-label">Capture a thought</p>
          <div className="hero-actions">{capture}</div>
        </section>
      )}
      {/* Always present, so the message is announced when it appears. */}
      <p role="status" className="notes-saved">{saved ? 'Note added.' : ''}</p>

      {!data ? null : id ? (
        note ? <NoteDetail key={note.id} note={note} /> : (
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
            <GroupedList header={<span className="num">{shown.length === 1 ? '1 note' : `${shown.length} notes`}</span>}>
              {shown.map(({ note: n, origin }) => (
                <GroupedRow
                  key={n.id}
                  href={href('notes', n.id)}
                  title={<span className="notes-clamp"><Highlighted text={n.own} /></span>}
                  subtitle={<span className="num">{[formatWhen(n.createdAt), FOUND_IN[origin], n.source === 'voice' && `Voice${n.durationSec === undefined ? '' : ` ${formatClock(n.durationSec)}`}`, n.thoughts.length > 0 && `${n.thoughts.length} added`].filter(Boolean).join(' · ')}</span>}
                />
              ))}
            </GroupedList>
          ) : data.notes.length ? (
            <EmptyState title="No matching notes" description="Every word has to be in the note. Try fewer words." action={<Button onClick={() => { setQuery(''); setTag(''); }}>Clear filters</Button>} />
          ) : (
            <EmptyState icon={NotePencilIcon} title="No notes yet" description="Write or record the first one." />
          )}
        </>
      )}

      <Sheet open={sheet !== null} onOpenChange={(next) => { if (!next) setSheet(null); }} title={sheet === 'voice' ? 'Voice note' : 'New note'}>
        {sheet === 'voice'
          ? <VoiceCapture words={words} onWords={setWords} onSaved={onSaved} onWriteInstead={() => setSheet('text')} />
          : <TextCapture draft={draft} onDraft={setDraft} onSaved={onSaved} />}
      </Sheet>
    </div>
  );
}

// What a voice note has beside its words: the recording, where its words stand, and writing them by hand.
import { useEffect, useState, type FormEvent } from 'react';
import { Button, TextArea } from '../../components';
import { useAppData } from '../../core/data-context';
import { useDraft } from '../../core/drafts';
import { derivedVersion, originals } from '../../core/notes';
import { getRecording, type Recording } from '../../core/recordings';
import type { Note } from '../../core/types';
import { tryAgain, useWords, type WordsState } from '../../core/words';
import { Found, Playback, PRIVATE_WORDS } from './parts';

const WORDS_SAID: Record<WordsState, string> = {
  none: 'The recording is not on this device.',
  waiting: 'Saved.',
  sending: 'Turning it into words.',
  offline: 'Waiting until you are online.',
  'signed-out': 'Waiting until you sign in.',
  full: 'Voice notes are full for today. The recording is kept here.',
  off: 'Voice to words is off. The recording is kept here.',
  busy: 'Voice to words is busy. The recording is kept here.',
  silent: 'Nothing was heard.',
  failed: 'It could not be turned into words. The recording is kept here.',
  private: `${PRIVATE_WORDS}.`,
  done: 'Saved.',
};
/** Where pressing again can change the answer. */
const RETRY: WordsState[] = ['offline', 'signed-out', 'full', 'off', 'busy', 'silent', 'failed', 'done'];

/** The note's recording, played from this device. Nothing when it is not here. */
function Player({ noteId }: { noteId: string }) {
  const [recording, setRecording] = useState<Recording>();
  useEffect(() => {
    void getRecording(noteId).then(setRecording);
  }, [noteId]);
  return recording ? <Playback recording={recording} /> : null;
}

export function VoiceNote({ note }: { note: Note }) {
  const { data, dispatch, read } = useAppData();
  const state = useWords(note.id);
  const machine = derivedVersion(note);
  const written = originals(note).filter((block) => block.text);
  // What a correction starts from: the newest the person wrote, or else what the machine made.
  const base = written.at(-1)?.text ?? machine?.text ?? '';
  const [draft, setDraft] = useDraft(`words:${note.id}`);
  const [writing, setWriting] = useState(false);
  // The box takes the focus when its button was pressed, and hands it back, so a keyboard is never left nowhere.
  const [pressed, setPressed] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const open = writing || Boolean(draft);
  const text = draft || base;

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    // A machine's words saved unchanged would pass for the person's own.
    if (text.trim() === base.trim()) return setError(base ? 'Change something first.' : 'Write the words first.');
    setBusy(true);
    const result = await dispatch({ type: 'note.addWords', noteId: note.id, text, by: 'me' });
    setBusy(false);
    if (!result.ok) return setError(result.error.message);
    setError('');
    close();
  };
  const close = () => {
    setDraft('');
    setError('');
    setWriting(false);
  };

  return (
    <div className="notes-voice">
      <Player noteId={note.id} />
      <p role="status" className={machine ? 'visually-hidden' : 'notes-state'}>{machine ? (state === 'done' ? 'The words are here.' : '') : note.private ? WORDS_SAID.private : state ? WORDS_SAID[state] : ''}</p>
      {!machine && !note.private && state && RETRY.includes(state) && <Button block onClick={() => void tryAgain(note.id, dispatch, read)}>Try again</Button>}
      {/* Made open again: nothing is sent until this is pressed. */}
      {!machine && !note.private && state === 'private' && <Button block onClick={() => void tryAgain(note.id, dispatch, read)}>Turn it into words</Button>}
      {open ? (
        <form className="notes-form" onSubmit={save}>
          <TextArea autoFocus={pressed} label={base ? 'Corrected words' : 'What you said'} hint="Saved as your words. Nothing above is changed." error={error} value={text} onChange={(e) => setDraft(e.target.value)} />
          <Found text={text} people={data?.people ?? []} />
          <div className="notes-actions">
            <Button type="button" onClick={close}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={busy}>Save words</Button>
          </div>
        </form>
      ) : (
        <Button block autoFocus={pressed} onClick={() => { setPressed(true); setWriting(true); }}>{base ? 'Correct the words' : 'Write it yourself'}</Button>
      )}
    </div>
  );
}

// The two capture sheets: typed text, and a recording that is saved as it stops.
import { MicrophoneIcon, StopIcon, TrashIcon } from '../../components/icons';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button, TextArea } from '../../components';
import { formatClock } from '../../core/countdown';
import { useAppData } from '../../core/data-context';
import { readDraft, returnToDraft, writeDraft } from '../../core/drafts';
import { deleteRecording, getRecording, keepRecording, UNSAVED, type Recording } from '../../core/recordings';
import { sendWords } from '../../core/words';
import { Found, Playback } from './parts';
import { MAX_SECONDS, useRecorder } from './use-recorder';

const HINT = 'Use #tag, [[link]] and @handle.';

interface FormProps {
  draft: string;
  onDraft: (text: string) => void;
  onSaved: (id: string, text: string) => void;
}

export function TextCapture({ draft, onDraft, onSaved }: FormProps) {
  const { data, dispatch } = useAppData();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  // A frame later, so the sheet has noted which button to give the focus back to.
  useEffect(() => {
    const frame = requestAnimationFrame(() => box.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, []);
  // The words stay in the box until the save really happened.
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    const result = await dispatch({ type: 'note.capture', text: draft, source: 'text' });
    setBusy(false);
    if (!result.ok) return setError(result.error.message);
    setError('');
    onDraft('');
    onSaved(result.id ?? '', draft);
  };
  return (
    <form className="notes-form" onSubmit={submit}>
      <TextArea ref={box} data-first-focus label="Note" hint={HINT} error={error} value={draft} onChange={(e) => onDraft(e.target.value)} />
      {/* Save stays right under the box; what the parser finds grows below it and never pushes it away. */}
      <Button type="submit" variant="primary" block disabled={busy}>Save note</Button>
      <Found text={draft} people={data?.people ?? []} />
    </form>
  );
}

interface VoiceProps {
  /** False while the sheet is on its way out. */
  open: boolean;
  onSaved: (id: string) => void;
  onWriteInstead: () => void;
}

export function VoiceCapture({ open, onSaved, onWriteInstead }: VoiceProps) {
  const { dispatch } = useAppData();
  /** A recording with no note yet. undefined until the device has been asked for one. */
  const [held, setHeld] = useState<Recording | null>();
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const record = useRef<HTMLButtonElement>(null);

  // The note first, then the sound under the note's id, then off to be turned into words.
  const save = async (recording: Recording) => {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    setError('');
    const result = await dispatch({ type: 'note.capture', text: '', source: 'voice', durationSec: recording.seconds });
    if (result.ok) {
      const noteId = result.id!;
      await keepRecording({ ...recording, noteId });
      await deleteRecording(UNSAVED);
      setHeld(null);
      onSaved(noteId);
      void sendWords(dispatch);
    } else setError(result.error.message);
    busy.current = false;
    setSaving(false);
  };
  const { state, elapsed, start, stop, discard, close } = useRecorder((sound, seconds, stopped) => {
    void (async () => {
      const recording: Recording = { noteId: UNSAVED, sound: await sound.arrayBuffer(), type: sound.type, seconds };
      // On the device before anything else can go wrong. shortcut: one slot, so two tabs recording at once keep the later one.
      await keepRecording(recording);
      setHeld(recording);
      // Stopping is saving; closing only keeps.
      if (stopped) await save(recording);
    })();
  });
  const { phase } = state;

  useEffect(() => {
    void getRecording(UNSAVED).then((found) => setHeld((now) => now ?? found ?? null));
  }, []);
  // Words typed under a voice recording by an earlier version, and never saved, move to the text note's box.
  useEffect(() => {
    const typed = readDraft('voice');
    if (!typed) return;
    returnToDraft('note', typed);
    writeDraft('voice', '');
  }, []);
  // The content outlives the sheet's exit, so the microphone is let go here, including one granted during it.
  useEffect(() => {
    if (!open) close();
  }, [open, close]);
  // Focus only: the microphone is asked for on a press. A frame later, as in TextCapture, and again when the
  // button is another one.
  useEffect(() => {
    const back = () => record.current?.focus();
    const frame = requestAnimationFrame(back);
    // A closing sheet (Add) hands the focus to <main> after the button took it, so take it back once.
    const main = document.getElementById('main');
    main?.addEventListener('focus', back, { once: true });
    return () => {
      cancelAnimationFrame(frame);
      main?.removeEventListener('focus', back);
    };
  }, [Boolean(held)]);

  const kept = held && phase !== 'recording' ? held : null;
  const status = kept ? (saving ? 'Saving.' : error || 'Not saved yet.')
    : phase === 'unsupported' ? 'This browser cannot record audio. Nothing was recorded.'
      : phase === 'denied' || phase === 'failed' ? state.message
        : phase === 'requesting' ? 'Waiting for microphone permission.'
          : phase === 'recording' ? 'Recording.'
            : 'Ready to record.';
  const bad = kept ? Boolean(error) : phase === 'denied' || phase === 'failed' || phase === 'unsupported';
  const idle = !kept && (phase === 'idle' || phase === 'requesting');

  return (
    <div className="notes-form" data-area="notes">
      {idle && <p className="notes-muted">Memoria writes down what you say. The sound goes to Cloudflare for that and is kept only on this device.</p>}
      <div className="notes-state" data-phase={phase}>
        <p role="status" className={bad ? 'notes-problem' : undefined}>{status}</p>
        {phase === 'recording' && <p className="notes-timer num" role="timer" aria-label="Recorded time">{formatClock(elapsed)}</p>}
        {phase === 'recording' && <p className="notes-muted">Stops at {formatClock(MAX_SECONDS)}</p>}
        {kept && <p className="notes-muted num">Length {formatClock(kept.seconds)}</p>}
      </div>
      {kept ? (
        // Saved or discarded before another is started, so there is never a second one.
        <>
          <Playback recording={kept} />
          <Button ref={record} variant="primary" aria-disabled={saving} onClick={() => void save(kept)} block>Save recording</Button>
          <Button variant="destructive" icon={TrashIcon} disabled={saving} onClick={() => { void deleteRecording(UNSAVED); setHeld(null); setError(''); }} block>Discard recording</Button>
        </>
      ) : (
        <>
          {/* Above Stop, so a second tap on Start lands on Stop, which loses nothing. */}
          {phase === 'recording' && (
            <Button variant="destructive" icon={TrashIcon} onClick={() => { discard(); record.current?.focus(); }}>Discard recording</Button>
          )}
          {/* One button throughout, so keyboard focus stays on it as the state changes. */}
          {phase !== 'unsupported' && (
            <Button
              ref={record}
              className="notes-record"
              variant="primary"
              icon={phase === 'recording' ? StopIcon : MicrophoneIcon}
              aria-disabled={phase === 'requesting' || held === undefined}
              onClick={() => { if (phase === 'recording') stop(); else if (phase !== 'requesting' && held !== undefined) void start(); }}
              block
            >
              {phase === 'recording' ? 'Stop and save' : 'Start recording'}
            </Button>
          )}
        </>
      )}
      {(idle || kept) && <Button onClick={onWriteInstead} block>Write or dictate instead</Button>}
      {!kept && (phase === 'unsupported' || phase === 'denied' || phase === 'failed') && <Button onClick={onWriteInstead} block>Write a text note instead</Button>}
    </div>
  );
}

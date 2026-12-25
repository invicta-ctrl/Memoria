// The two capture sheets: typed text, and a recording with the words typed by hand.
import { MicrophoneIcon, StopIcon } from '../../components/icons';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button, TextArea } from '../../components';
import { formatClock } from '../../core/countdown';
import { useAppData } from '../../core/data-context';
import { Found } from './parts';
import { useRecorder } from './use-recorder';

const HINT = 'Use #tag, [[link]] and @handle.';

interface FormProps {
  draft: string;
  onDraft: (text: string) => void;
  onSaved: () => void;
}

/** Saves a note and keeps the words in the box until the save really happened. */
function useCapture(draft: string, onDraft: (text: string) => void, onSaved: () => void) {
  const { dispatch } = useAppData();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async (source: 'text' | 'voice', durationSec?: number) => {
    if (busy) return;
    setBusy(true);
    const result = await dispatch({ type: 'note.capture', text: draft, source, ...(durationSec ? { durationSec } : {}) });
    setBusy(false);
    if (!result.ok) return setError(result.error.message);
    setError('');
    onDraft('');
    onSaved();
  };
  return { save, error, busy };
}

export function TextCapture({ draft, onDraft, onSaved }: FormProps) {
  const { data } = useAppData();
  const { save, error, busy } = useCapture(draft, onDraft, onSaved);
  const box = useRef<HTMLTextAreaElement>(null);
  // A frame later, so the sheet has noted which button to give the focus back to.
  useEffect(() => {
    const frame = requestAnimationFrame(() => box.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, []);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void save('text');
  };
  return (
    <form className="notes-form" onSubmit={submit}>
      <TextArea ref={box} label="Note" hint={HINT} error={error} value={draft} onChange={(e) => onDraft(e.target.value)} />
      <Found text={draft} people={data?.people ?? []} />
      <Button type="submit" variant="primary" block disabled={busy}>Save note</Button>
    </form>
  );
}

interface VoiceProps {
  words: string;
  onWords: (text: string) => void;
  onSaved: () => void;
  onWriteInstead: () => void;
}

export function VoiceCapture({ words, onWords, onSaved, onWriteInstead }: VoiceProps) {
  const { data } = useAppData();
  const { save, error, busy } = useCapture(words, onWords, onSaved);
  const { state, elapsed, start, stop } = useRecorder();
  const { phase } = state;

  const status = phase === 'unsupported' ? 'This browser cannot record audio. Nothing was recorded.'
    : phase === 'denied' || phase === 'failed' ? state.message
      : phase === 'requesting' ? 'Waiting for microphone permission.'
        : phase === 'recording' ? 'Recording.'
          : phase === 'recorded' ? 'Recording stopped. It is not saved yet.'
            : 'Ready to record.';

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (state.phase === 'recorded') void save('voice', state.durationSec);
  };

  return (
    <div className="notes-form">
      <p className="notes-muted">Nothing is transcribed. After recording, type what you said. The note keeps your words and the length; the audio is not saved, and closing discards it. Typed words are kept for your next recording.</p>
      <p role="status" className={phase === 'denied' || phase === 'failed' || phase === 'unsupported' ? 'notes-problem' : undefined}>{status}</p>
      {phase === 'recording' && <p className="notes-timer num" role="timer" aria-label="Recorded time">{formatClock(elapsed)}</p>}
      {/* One button throughout, so keyboard focus stays on it as the state changes. */}
      {phase !== 'unsupported' && (
        <Button
          variant={phase === 'recording' ? 'destructive' : phase === 'recorded' ? 'secondary' : 'primary'}
          icon={phase === 'recording' ? StopIcon : MicrophoneIcon}
          aria-disabled={phase === 'requesting'}
          onClick={() => { if (phase === 'recording') stop(); else if (phase !== 'requesting') void start(); }}
          block
        >
          {phase === 'recording' ? 'Stop recording' : phase === 'recorded' ? 'Record again' : 'Start recording'}
        </Button>
      )}
      {state.phase === 'recorded' && (
        <form className="notes-form" onSubmit={submit}>
          <audio controls src={state.url} aria-label="Your recording" />
          <p className="notes-muted num">Length {formatClock(state.durationSec)}</p>
          <TextArea label="What you said" hint={HINT} error={error} value={words} onChange={(e) => onWords(e.target.value)} />
          <Found text={words} people={data?.people ?? []} />
          <Button type="submit" variant="primary" block disabled={busy}>Save voice note</Button>
        </form>
      )}
      {(phase === 'unsupported' || phase === 'denied' || phase === 'failed') && <Button onClick={onWriteInstead} block>Write a text note instead</Button>}
    </div>
  );
}

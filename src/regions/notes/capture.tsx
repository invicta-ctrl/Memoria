// The two capture sheets: typed text, and a recording with the words typed by hand.
import { MicrophoneIcon, StopIcon, TrashIcon } from '../../components/icons';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button, Switch, TextArea } from '../../components';
import { formatClock } from '../../core/countdown';
import { useAppData } from '../../core/data-context';
import { Found } from './parts';
import { useRecorder } from './use-recorder';

const HINT = 'Use #tag, [[link]] and @handle.';

interface FormProps {
  draft: string;
  onDraft: (text: string) => void;
  onSaved: (id: string, text: string) => void;
}

/** Saves a note and keeps the words in the box until the save really happened. */
function useCapture(draft: string, onDraft: (text: string) => void, onSaved: FormProps['onSaved']) {
  const { dispatch } = useAppData();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // Set before saving, so a private note is private from its first moment.
  const [secret, setSecret] = useState(false);
  const save = async (source: 'text' | 'voice', durationSec?: number) => {
    if (busy) return;
    setBusy(true);
    const result = await dispatch({ type: 'note.capture', text: draft, source, ...(durationSec ? { durationSec } : {}), ...(secret ? { private: true } : {}) });
    setBusy(false);
    if (!result.ok) return setError(result.error.message);
    setError('');
    setSecret(false);
    onDraft('');
    onSaved(result.id ?? '', draft);
  };
  const privacy = <Switch label="Private" description="Never sent to AI." checked={secret} onCheckedChange={setSecret} />;
  return { save, error, busy, privacy };
}

export function TextCapture({ draft, onDraft, onSaved }: FormProps) {
  const { data } = useAppData();
  const { save, error, busy, privacy } = useCapture(draft, onDraft, onSaved);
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
      <TextArea ref={box} data-first-focus label="Note" hint={HINT} error={error} value={draft} onChange={(e) => onDraft(e.target.value)} />
      {/* Save stays right under the box; what the parser finds grows below it and never pushes it away. */}
      <Button type="submit" variant="primary" block disabled={busy}>Save note</Button>
      {privacy}
      <Found text={draft} people={data?.people ?? []} />
    </form>
  );
}

interface VoiceProps {
  /** False while the sheet is on its way out. */
  open: boolean;
  words: string;
  onWords: (text: string) => void;
  onSaved: FormProps['onSaved'];
  onWriteInstead: () => void;
}

export function VoiceCapture({ open, words, onWords, onSaved, onWriteInstead }: VoiceProps) {
  const { data } = useAppData();
  const { save, error, busy, privacy } = useCapture(words, onWords, onSaved);
  const { state, elapsed, start, stop, discard } = useRecorder();
  const { phase } = state;
  const record = useRef<HTMLButtonElement>(null);
  // The content outlives the sheet's exit, so the microphone is let go here, including one granted during it.
  useEffect(() => {
    if (!open && (phase === 'recording' || phase === 'requesting')) discard();
  }, [open, phase, discard]);
  // Focus only: the microphone is asked for on a press. A frame later, as in TextCapture.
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
  }, []);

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
    <div className="notes-form" data-area="notes">
      {(phase === 'idle' || phase === 'requesting') && (
        <>
          <p className="notes-muted">To turn speech into words, use the mic on your keyboard.</p>
          <Button variant="primary" onClick={onWriteInstead} block>Speak with the keyboard</Button>
          <p className="notes-muted">Or record, then type what you said. The sound itself is not kept.</p>
        </>
      )}
      <div className="notes-state" data-phase={phase}>
        <p role="status" className={phase === 'denied' || phase === 'failed' || phase === 'unsupported' ? 'notes-problem' : undefined}>{status}</p>
        {phase === 'recording' && <p className="notes-timer num" role="timer" aria-label="Recorded time">{formatClock(elapsed)}</p>}
        {state.phase === 'recorded' && <p className="notes-muted num">Length {formatClock(state.durationSec)}</p>}
      </div>
      {/* Above Stop, so a second tap on Start lands on Stop, which loses nothing. */}
      {phase === 'recording' && (
        <Button variant="destructive" icon={TrashIcon} onClick={() => { discard(); record.current?.focus(); }}>Discard recording</Button>
      )}
      {/* One button throughout, so keyboard focus stays on it as the state changes. */}
      {phase !== 'unsupported' && (
        <Button
          ref={record}
          className="notes-record"
          variant={phase === 'recording' ? 'primary' : 'secondary'}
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
          <TextArea label="What you said" hint={HINT} error={error} value={words} onChange={(e) => onWords(e.target.value)} />
          <Button type="submit" variant="primary" block disabled={busy}>Save voice note</Button>
          {privacy}
          <Found text={words} people={data?.people ?? []} />
        </form>
      )}
      {(phase === 'unsupported' || phase === 'denied' || phase === 'failed') && <Button onClick={onWriteInstead} block>Write a text note instead</Button>}
    </div>
  );
}

// MediaRecorder with honest states. It hands over the recording and keeps nothing itself.
import { useCallback, useEffect, useRef, useState } from 'react';
import { micFailure } from './logic';

export type RecorderState =
  | { phase: 'idle' | 'requesting' | 'recording' | 'unsupported' }
  | { phase: 'denied' | 'failed'; message: string };

/** The longest recording that is turned into words (worker/transcribe.ts). It stops there by itself. */
export const MAX_SECONDS = 10 * 60;

const supported = () => typeof MediaRecorder !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);
const release = (stream: MediaStream) => stream.getTracks().forEach((track) => track.stop());
/** Stops without keeping anything and lets the microphone go. */
function drop(recorder: MediaRecorder | null) {
  if (!recorder) return;
  recorder.onstop = null;
  if (recorder.state !== 'inactive') recorder.stop();
  release(recorder.stream);
}

/**
 * `onSound` is handed every recording that ends: `stopped` when the person pressed Stop or the time ran out, false
 * when the sheet closed on it. Only `discard` throws one away. It may be called after the screen is gone.
 */
export function useRecorder(onSound: (sound: Blob, seconds: number, stopped: boolean) => void) {
  const [state, setState] = useState<RecorderState>(() => ({ phase: supported() ? 'idle' : 'unsupported' }));
  const [elapsed, setElapsed] = useState(0);
  const recorder = useRef<MediaRecorder | null>(null);
  /** Ends the current recording and keeps it. */
  const aside = useRef<() => void>(undefined);
  /** Goes up when what was asked for is no longer wanted, so a microphone granted late is let go at once. */
  const wanted = useRef(0);
  const startedAt = useRef(0);
  const hand = useRef(onSound);
  hand.current = onSound;

  /** The sheet is going: keep what there is and let the microphone go. */
  const close = useCallback(() => {
    wanted.current += 1;
    aside.current?.();
    aside.current = undefined;
    setState((now) => (now.phase === 'recording' || now.phase === 'requesting' ? { phase: 'idle' } : now));
  }, []);
  // Also when the screen behind the sheet is left, as Back does.
  useEffect(() => close, [close]);

  useEffect(() => {
    if (state.phase !== 'recording') return;
    const timer = window.setInterval(() => {
      const seconds = Math.floor((Date.now() - startedAt.current) / 1000);
      setElapsed(seconds);
      if (seconds >= MAX_SECONDS && recorder.current?.state === 'recording') recorder.current.stop();
    }, 250);
    return () => window.clearInterval(timer);
  }, [state.phase]);

  const start = useCallback(async () => {
    setState({ phase: 'requesting' });
    const asked = (wanted.current += 1);
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      // The sheet may have closed while the browser was asking.
      if (asked !== wanted.current) return release(stream);
      // The two the server takes: webm, or mp4 on an iPhone. Speech needs no more than 32 kbit a second.
      const mimeType = ['audio/webm', 'audio/mp4'].find((type) => MediaRecorder.isTypeSupported?.(type));
      const next = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 32_000 });
      const chunks: Blob[] = [];
      let stopped = true;
      next.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
      next.onstop = () => {
        release(next.stream);
        if (stopped) setState(chunks.length ? { phase: 'idle' } : { phase: 'failed', message: 'No sound was captured. Nothing was saved.' });
        if (!chunks.length) return;
        const seconds = Math.min(MAX_SECONDS, Math.max(1, Math.round((Date.now() - startedAt.current) / 1000)));
        hand.current(new Blob(chunks, { type: next.mimeType || mimeType }), seconds, stopped);
      };
      next.start();
      recorder.current = next;
      aside.current = () => {
        if (next.state !== 'recording') return;
        stopped = false;
        next.stop();
        release(next.stream);
      };
      startedAt.current = Date.now();
      setElapsed(0);
      setState({ phase: 'recording' });
    } catch (error) {
      if (stream) release(stream);
      if (asked === wanted.current) setState(micFailure(error));
    }
  }, []);

  const stop = useCallback(() => { if (recorder.current?.state === 'recording') recorder.current.stop(); }, []);

  const discard = useCallback(() => {
    wanted.current += 1;
    drop(recorder.current);
    recorder.current = null;
    aside.current = undefined;
    setState({ phase: 'idle' });
  }, []);

  return { state, elapsed, start, stop, discard, close };
}

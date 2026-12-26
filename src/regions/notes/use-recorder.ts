// MediaRecorder with honest states. The audio stays in memory for playback and is never stored.
import { useCallback, useEffect, useRef, useState } from 'react';
import { micFailure } from './logic';

export type RecorderState =
  | { phase: 'idle' | 'requesting' | 'recording' | 'unsupported' }
  | { phase: 'denied' | 'failed'; message: string }
  | { phase: 'recorded'; url: string; durationSec: number };

const supported = () => typeof MediaRecorder !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);
const release = (stream: MediaStream) => stream.getTracks().forEach((track) => track.stop());
/** Stops without keeping anything and lets the microphone go. */
function drop(recorder: MediaRecorder | null) {
  if (!recorder) return;
  recorder.onstop = null;
  if (recorder.state !== 'inactive') recorder.stop();
  release(recorder.stream);
}

export function useRecorder() {
  const [state, setState] = useState<RecorderState>(() => ({ phase: supported() ? 'idle' : 'unsupported' }));
  const [elapsed, setElapsed] = useState(0);
  const recorder = useRef<MediaRecorder | null>(null);
  const startedAt = useRef(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      drop(recorder.current);
    };
  }, []);

  useEffect(() => {
    if (state.phase !== 'recording') return;
    const timer = window.setInterval(() => setElapsed(Math.floor((Date.now() - startedAt.current) / 1000)), 250);
    return () => window.clearInterval(timer);
  }, [state.phase]);

  const url = state.phase === 'recorded' ? state.url : null;
  useEffect(() => (url ? () => URL.revokeObjectURL(url) : undefined), [url]);

  const start = useCallback(async () => {
    setState({ phase: 'requesting' });
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      // The sheet may have closed while the browser was asking.
      if (!mounted.current) return release(stream);
      const next = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      next.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
      next.onstop = () => {
        release(next.stream);
        if (!mounted.current) return;
        if (!chunks.length) return setState({ phase: 'failed', message: 'No sound was captured. Nothing was saved.' });
        const durationSec = Math.max(1, Math.round((Date.now() - startedAt.current) / 1000));
        setState({ phase: 'recorded', url: URL.createObjectURL(new Blob(chunks, { type: next.mimeType })), durationSec });
      };
      next.start();
      recorder.current = next;
      startedAt.current = Date.now();
      setElapsed(0);
      setState({ phase: 'recording' });
    } catch (error) {
      if (stream) release(stream);
      if (mounted.current) setState(micFailure(error));
    }
  }, []);

  const stop = useCallback(() => { if (recorder.current?.state === 'recording') recorder.current.stop(); }, []);

  const discard = useCallback(() => {
    drop(recorder.current);
    recorder.current = null;
    setState({ phase: 'idle' });
  }, []);

  return { state, elapsed, start, stop, discard };
}

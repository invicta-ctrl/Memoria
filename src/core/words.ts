// Turning recordings into words. Each is sent when there is a connection and a sign-in, one at a time and by one
// tab, until it has an answer. The words are added to its note as a machine's. Nothing here changes the person's.
import { useEffect, useSyncExternalStore } from 'react';
import type { useAppData } from './data-context';
import { endRecording, getRecording, recordingIds, type Recording } from './recordings';
import { sessionState } from './session';

/** Where a note's recording stands. 'none' is a note whose recording is not on this device. */
export type WordsState = 'none' | 'waiting' | 'sending' | 'offline' | 'signed-out' | 'full' | 'off' | 'busy' | 'silent' | 'failed' | 'done';
type Dispatch = ReturnType<typeof useAppData>['dispatch'];

const states = new Map<string, WordsState>();
const listeners = new Set<() => void>();
function say(noteId: string, state: WordsState): void {
  states.set(noteId, state);
  for (const listener of listeners) listener();
}

/** When the server said the day is full until, so that the sound is not uploaded again just to hear it once more. */
let fullUntil = 0;

/** Why nothing more is tried until something changes. */
// shortcut: a shorter recording behind one that no longer fits the day waits too; send each if that is ever felt.
const STOP: WordsState[] = ['offline', 'signed-out', 'full', 'off'];

/** Sent and answered, or given up on, since the run began: a run asked for meanwhile does not send these again. */
const answered = new Set<string>();

async function send(recording: Recording, dispatch: Dispatch): Promise<WordsState> {
  if (!navigator.onLine) return 'offline';
  if (Date.now() < fullUntil) return 'full';
  say(recording.noteId, 'sending');
  let response: Response;
  let text: unknown;
  try {
    response = await fetch('/api/transcribe', {
      method: 'POST',
      redirect: 'manual',
      cache: 'no-store',
      signal: AbortSignal.timeout?.(120_000),
      headers: { 'Content-Type': recording.type, 'X-Audio-Seconds': String(recording.seconds) },
      body: recording.sound,
    });
    answered.add(recording.noteId);
    if (sessionState(response) === 'out') return 'signed-out';
    if (response.status === 429) {
      fullUntil = Date.now() + 1000 * Number(response.headers.get('Retry-After') ?? 0);
      return 'full';
    }
    if ([400, 413, 415, 502].includes(response.status)) return 'failed';
    if (response.status === 501) return 'off';
    if (!response.ok) return 'busy';
  } catch (error) {
    // With no answer in time the server may have it all, so that counts as sent too.
    if ((error as Error).name !== 'TimeoutError') return 'offline';
    answered.add(recording.noteId);
    return 'busy';
  }
  try {
    ({ text } = (await response.json()) as { text?: unknown });
  } catch {
    // It answered, so this is not the connection.
    return 'busy';
  }
  if (typeof text !== 'string') return 'busy';
  if (!text) return 'silent';
  const result = await dispatch({ type: 'note.addWords', noteId: recording.noteId, text, by: 'ai' });
  // Refused means the note has its words already, or is gone. Either way there is nothing left to send.
  return result.ok || result.error.code !== 'unavailable' ? 'done' : 'busy';
}

async function sendAll(dispatch: Dispatch): Promise<void> {
  let stopped: WordsState | undefined;
  for (const noteId of await recordingIds()) {
    const recording = await getRecording(noteId);
    if (!recording || recording.end || answered.has(noteId)) continue;
    const state = stopped ?? (await send(recording, dispatch));
    if (state === 'done' || state === 'silent' || state === 'failed') await endRecording(noteId, state);
    else if (STOP.includes(state)) stopped = state;
    say(noteId, state);
  }
}

let dispatcher: Dispatch | undefined;
let running: Promise<void> | undefined;
let again = false;

/** Sends what is waiting. Asked for while it runs, it runs once more, so nothing kept meanwhile is missed. */
function run(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  const work = () => sendAll(dispatcher!);
  // One tab at a time, so a recording is not sent twice.
  running = (navigator.locks ? navigator.locks.request('memoria-words', work) : work())
    .catch(() => undefined)
    .then(() => {
      running = undefined;
      if (again) {
        again = false;
        return run();
      }
      answered.clear();
    });
  return running;
}

/** Sends what is waiting, now and whenever the app comes back to the front or the connection returns. */
export function sendWords(dispatch: Dispatch): Promise<void> {
  if (!dispatcher) {
    window.addEventListener('online', () => void run());
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void run(); });
  }
  dispatcher = dispatch;
  return run();
}

/** Tries one again, also after nothing was heard or it could not be read. */
export async function tryAgain(noteId: string, dispatch: Dispatch): Promise<void> {
  fullUntil = 0;
  answered.delete(noteId);
  say(noteId, 'waiting');
  await endRecording(noteId, undefined);
  await sendWords(dispatch);
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** undefined until the device has been asked for the recording. */
export function useWords(noteId: string): WordsState | undefined {
  const state = useSyncExternalStore(subscribe, () => states.get(noteId));
  useEffect(() => {
    if (states.has(noteId)) return;
    void getRecording(noteId).then((recording) => {
      if (!states.has(noteId)) say(noteId, recording ? (recording.end ?? 'waiting') : 'none');
    });
  }, [noteId]);
  return state;
}

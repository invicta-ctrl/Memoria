import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Recording } from '../../src/core/recordings';
import type { AppData } from '../../src/core/types';

// The device's recordings, in memory.
const kept = vi.hoisted(() => new Map<string, unknown>());
vi.mock('../../src/core/recordings', () => ({
  recordingIds: async () => [...kept.keys()],
  getRecording: async (id: string) => kept.get(id),
  endRecording: async (id: string, end: string | undefined) => void (kept.has(id) && kept.set(id, { ...(kept.get(id) as object), end })),
}));

const recording = (noteId: string): Recording => ({ noteId, sound: new ArrayBuffer(8), type: 'audio/webm', seconds: 2 });
const answer = (status: number, body: unknown = {}) => Response.json(body, { status });
const end = (id: string) => (kept.get(id) as Recording).end;

let online = true;
let replies: Response[] = [];
const sent: { url: string; init: RequestInit }[] = [];
const dispatch = vi.fn();
/** The notes as saved now: what says which recordings are private. */
let notes: { id: string; private?: boolean }[] = [];
const read = () => ({ notes }) as unknown as AppData;
let words: typeof import('../../src/core/words');
const listeners: Record<string, () => void> = {};

beforeEach(async () => {
  kept.clear();
  kept.set('a', recording('a'));
  kept.set('b', recording('b'));
  notes = [{ id: 'a' }, { id: 'b' }];
  online = true;
  replies = [];
  sent.length = 0;
  dispatch.mockReset().mockResolvedValue({ ok: true, events: [] });
  vi.stubGlobal('navigator', { get onLine() { return online; } });
  vi.stubGlobal('window', { addEventListener: (type: string, listener: () => void) => { listeners[type] = listener; } });
  vi.stubGlobal('document', { addEventListener: () => undefined, visibilityState: 'visible' });
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    sent.push({ url, init });
    return replies.shift() ?? answer(200, { text: 'words' });
  });
  vi.resetModules();
  words = await import('../../src/core/words');
});
afterEach(() => vi.unstubAllGlobals());

describe('sending recordings', () => {
  it('sends each once and adds the words as the machine’s', async () => {
    await words.sendWords(dispatch, read);
    await words.sendWords(dispatch, read);
    expect(sent).toHaveLength(2);
    expect(sent[0]).toMatchObject({ url: '/api/transcribe', init: { method: 'POST', headers: { 'Content-Type': 'audio/webm', 'X-Audio-Seconds': '2' } } });
    expect(dispatch.mock.calls.map(([c]) => c)).toEqual([
      { type: 'note.addWords', noteId: 'a', text: 'words', by: 'ai' },
      { type: 'note.addWords', noteId: 'b', text: 'words', by: 'ai' },
    ]);
    expect([end('a'), end('b')]).toEqual(['done', 'done']);
  });

  it('does not send one twice when asked twice at once', async () => {
    await Promise.all([words.sendWords(dispatch, read), words.sendWords(dispatch, read)]);
    expect(sent).toHaveLength(2);
  });

  it('does not send one the server has answered again because it was asked again meanwhile', async () => {
    replies = [answer(503)];
    await Promise.all([words.sendWords(dispatch, read), words.sendWords(dispatch, read)]);
    expect(sent).toHaveLength(2);
    expect([end('a'), end('b')]).toEqual([undefined, 'done']);
    // The next time the app asks, it goes again.
    await words.sendWords(dispatch, read);
    expect(sent).toHaveLength(3);
    expect(end('a')).toBe('done');
  });

  it('waits while offline and sends when the connection returns', async () => {
    online = false;
    await words.sendWords(dispatch, read);
    expect(sent).toHaveLength(0);
    online = true;
    listeners.online!();
    await vi.waitFor(() => expect([end('a'), end('b')]).toEqual(['done', 'done']));
    expect(sent).toHaveLength(2);
  });

  it.each([
    ['the day is full', answer(429)],
    ['signed out', answer(401)],
    ['voice to words is off', answer(501)],
  ])('stops at the first when %s and keeps both', async (_, reply) => {
    replies = [reply];
    await words.sendWords(dispatch, read);
    expect(sent).toHaveLength(1);
    expect([end('a'), end('b')]).toEqual([undefined, undefined]);
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('does not upload again while the day is full, unless asked', async () => {
    replies = [Response.json({}, { status: 429, headers: { 'Retry-After': '3600' } })];
    await words.sendWords(dispatch, read);
    await words.sendWords(dispatch, read);
    expect(sent).toHaveLength(1);
    await words.tryAgain('a', dispatch, read);
    expect([end('a'), end('b')]).toEqual(['done', 'done']);
  });

  it('keeps a busy one for next time, and one that was not saved', async () => {
    replies = [answer(503)];
    dispatch.mockResolvedValueOnce({ ok: false, error: { code: 'unavailable', message: '' } });
    await words.sendWords(dispatch, read);
    expect([end('a'), end('b')]).toEqual([undefined, undefined]);
    await words.sendWords(dispatch, read);
    expect([end('a'), end('b')]).toEqual(['done', 'done']);
    expect(sent).toHaveLength(4);
  });

  it('adds nothing for silence, and leaves an unreadable one until asked again', async () => {
    replies = [answer(200, { text: '' }), answer(502)];
    await words.sendWords(dispatch, read);
    await words.sendWords(dispatch, read);
    expect([end('a'), end('b')]).toEqual(['silent', 'failed']);
    expect(dispatch).not.toHaveBeenCalled();
    expect(sent).toHaveLength(2);
    await words.tryAgain('b', dispatch, read);
    expect(end('b')).toBe('done');
    expect(sent).toHaveLength(3);
  });

  it('stops when the note has its words already or is gone', async () => {
    dispatch.mockResolvedValue({ ok: false, error: { code: 'not_found', message: '' } });
    await words.sendWords(dispatch, read);
    await words.sendWords(dispatch, read);
    expect(sent).toHaveLength(2);
  });

  it('never sends a private one, and marks it so that nothing sends it later by itself', async () => {
    notes = [{ id: 'a', private: true }, { id: 'b' }];
    await words.sendWords(dispatch, read);
    expect(sent.map((r) => r.init.body)).toHaveLength(1);
    expect([end('a'), end('b')]).toEqual(['private', 'done']);
    notes = [{ id: 'a' }, { id: 'b' }];
    await words.sendWords(dispatch, read);
    expect(sent).toHaveLength(1);
    // Until it is asked for.
    await words.tryAgain('a', dispatch, read);
    expect(sent).toHaveLength(2);
  });

  it('cancels one that is waiting when its note is made private', async () => {
    online = false;
    await words.sendWords(dispatch, read);
    notes = [{ id: 'a', private: true }, { id: 'b', private: true }];
    await words.keepPrivate('a');
    online = true;
    listeners.online!();
    await vi.waitFor(() => expect([end('a'), end('b')]).toEqual(['private', 'private']));
    expect(sent).toHaveLength(0);
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('stops one on its way and keeps no words when its note is made private meanwhile', async () => {
    kept.delete('b');
    let signal: AbortSignal | undefined;
    vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
      sent.push({ url, init });
      signal = init.signal!;
      return new Promise<Response>((_, reject) => init.signal!.addEventListener('abort', () => reject(new DOMException('stopped', 'AbortError'))));
    });
    const run = words.sendWords(dispatch, read);
    await vi.waitFor(() => expect(sent).toHaveLength(1));
    notes = [{ id: 'a', private: true }];
    await words.keepPrivate('a');
    await run;
    expect(signal!.aborted).toBe(true);
    expect(end('a')).toBe('private');
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('keeps no words that arrive after the note was made private in another tab', async () => {
    kept.delete('b');
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      sent.push({ url, init });
      notes = [{ id: 'a', private: true }];
      return answer(200, { text: 'too late' });
    });
    await words.sendWords(dispatch, read);
    expect(end('a')).toBe('private');
    expect(dispatch).not.toHaveBeenCalled();
  });
});

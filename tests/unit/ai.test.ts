import { beforeEach, describe, expect, it } from 'vitest';
import { aiTrouble, Allowance, ALLOWANCES, type Model } from '../../worker/ai';
import { FULL, MAX_AUDIO, transcribe, WHISPER, wordsFrom } from '../../worker/transcribe';
import type { Store } from '../../worker/owner';

const memory = (): Store => {
  const map = new Map<string, unknown>();
  return {
    get: <T>(key: string) => map.get(key) as T | undefined,
    put: (key, value) => void map.set(key, value),
    delete: (key) => map.delete(key),
    list: <T>({ prefix }: { prefix: string }) => [...map].filter(([key]) => key.startsWith(prefix)) as [string, T][],
  };
};

const NOON = Date.UTC(2026, 2, 11, 12);
let now = NOON;
let allowance: Allowance;
beforeEach(() => {
  now = NOON;
  allowance = new Allowance(memory(), () => now);
});

const WEBM = [0x1a, 0x45, 0xdf, 0xa3];
const MP4 = [0, 0, 0, 24, ...[...'ftyp'].map((c) => c.charCodeAt(0))];
/** A made-up recording: how the file begins, then filler. */
const sound = (bytes: number, head: number[]) => {
  const made = new Uint8Array(bytes).fill(7);
  if (bytes) made.set(head);
  return made;
};
const recording = ({ bytes = 4000, seconds = '2', type = 'audio/webm;codecs=opus', length, head = WEBM }: { bytes?: number; seconds?: string; type?: string; length?: string; head?: number[] } = {}) =>
  new Request('https://memoria.example/api/transcribe', {
    method: 'POST',
    headers: { 'Content-Type': type, 'Content-Length': length ?? String(bytes), 'X-Audio-Seconds': seconds },
    body: sound(bytes, head),
  });

/** Stands in for the AI binding. */
function fake(result: unknown) {
  const calls: { model: string; input: Record<string, unknown> }[] = [];
  const ai: Model = {
    async run(model, input) {
      calls.push({ model, input });
      if (result instanceof Error) throw result;
      return result;
    },
  };
  return { ai, calls };
}

const used = (use: keyof typeof ALLOWANCES = 'voice') => ALLOWANCES[use] - allowance.left(use);

describe('the daily allowances', () => {
  it('counts each use by itself and refuses what does not fit, taking nothing', () => {
    expect(allowance.take('voice', 3599)).toBe(true);
    expect(allowance.take('voice', 2)).toBe(false);
    expect(allowance.left('voice')).toBe(1);
    expect([allowance.left('living'), allowance.left('search')]).toEqual([1500, 500]);
    expect(allowance.take('living', 1500)).toBe(true);
    expect(allowance.take('living', 1)).toBe(false);
    expect(allowance.left('search')).toBe(500);
    expect(allowance.take('voice', 1)).toBe(true);
    expect(allowance.take('voice', Number.NaN)).toBe(false);
    expect(allowance.take('voice', -100)).toBe(false);
  });

  it('starts again on the next UTC day', () => {
    allowance.take('voice', ALLOWANCES.voice);
    now = Date.UTC(2026, 2, 11, 23, 59);
    expect(allowance.left('voice')).toBe(0);
    now = Date.UTC(2026, 2, 12);
    expect(allowance.left('voice')).toBe(ALLOWANCES.voice);
  });
});

describe('turning a recording into words', () => {
  const heard = { text: ' Bili ng gatas, then call the supplier. ', transcription_info: { duration: 2.4, duration_after_vad: 2 } };

  it('sends the sound to whisper with no language, never translating, and counts the true length', async () => {
    const { ai, calls } = fake(heard);
    const response = await transcribe(recording(), ai, allowance);
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(await response.json()).toEqual({ text: 'Bili ng gatas, then call the supplier.' });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.model).toBe(WHISPER);
    expect(calls[0]!.input).toMatchObject({ task: 'transcribe', vad_filter: true });
    expect(calls[0]!.input).not.toHaveProperty('language');
    expect(Uint8Array.from(atob(calls[0]!.input.audio as string), (c) => c.charCodeAt(0))).toEqual(sound(4000, WEBM));
    expect(used()).toBe(3);
  });

  it('charges by the size when the claimed length is too short', async () => {
    await transcribe(recording({ bytes: 320_000, seconds: '1' }), fake({ text: 'words' }).ai, allowance);
    expect(used()).toBe(10);
  });

  it('refuses past the day, with the words for it, before any model runs', async () => {
    allowance.take('voice', ALLOWANCES.voice - 1);
    const { ai, calls } = fake(heard);
    const response = await transcribe(recording(), ai, allowance);
    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({ message: FULL });
    expect(calls).toEqual([]);
    expect(used()).toBe(ALLOWANCES.voice - 1);
  });

  it.each([
    ['a type the app does not record', { type: 'audio/mpeg' }, 415],
    ['not audio', { type: 'application/json' }, 415],
    ['no length of time', { seconds: '' }, 400],
    ['longer than ten minutes', { seconds: '601' }, 400],
    ['half a second', { seconds: '0.5' }, 400],
    ['too large', { length: String(MAX_AUDIO + 1) }, 413],
    ['no size', { length: 'unknown' }, 413],
    ['nothing', { bytes: 0, length: '5' }, 413],
    ['bytes that are not a recording', { head: [1, 2, 3, 4] }, 415],
  ])('refuses %s', async (_, given, status) => {
    const { ai, calls } = fake(heard);
    expect((await transcribe(recording(given), ai, allowance)).status).toBe(status);
    expect(calls).toEqual([]);
    expect(used()).toBe(0);
  });

  it('takes an iPhone recording', async () => {
    expect((await transcribe(recording({ type: 'audio/mp4', head: MP4 }), fake(heard).ai, allowance)).status).toBe(200);
  });

  it.each([
    [new Error('3040: Capacity temporarily exceeded, please try again.'), 503],
    [new Error('3036: You have used up your daily free allocation of 10,000 neurons.'), 429],
    [new Error('5004: Invalid input: bili ng gatas'), 502],
  ])('says so and counts nothing when the model answers "%s"', async (error, status) => {
    const response = await transcribe(recording(), fake(error).ai, allowance);
    expect(response.status).toBe(status);
    // The error's own text, which may quote what was sent, stays here.
    expect(await response.text()).not.toContain('gatas');
    expect(used()).toBe(0);
  });

  it('keeps the count when the model ran out of time, as it may have done the work', async () => {
    const response = await transcribe(recording(), fake(new Error('3007: Request timeout')).ai, allowance);
    expect([response.status, response.headers.get('Retry-After')]).toEqual([503, '60']);
    expect(used()).toBe(2);
  });

  it.each([
    ['there is no binding', undefined],
    ['the binding has no model behind it', fake(new Error('Binding AI needs to be run remotely')).ai],
  ])('says plainly that it is off when %s, and counts nothing', async (_, ai) => {
    const response = await transcribe(recording(), ai, allowance);
    expect(response.status).toBe(501);
    expect(await response.json()).toEqual({ message: 'Voice to words is off. The recording is kept here.' });
    expect(used()).toBe(0);
  });

  it('gives no words for silence', () => {
    expect(wordsFrom({ text: 'Thank you.', transcription_info: { duration_after_vad: 0 } })).toBe('');
    expect(wordsFrom({ text: ' . ' })).toBe('');
    expect(wordsFrom({ text: 'a' })).toBe('');
    expect(wordsFrom({})).toBe('');
    expect(wordsFrom({ text: 'Oo' })).toBe('Oo');
  });

  it('reads the reason a model gave no answer', () => {
    expect(aiTrouble(new Error('3007: Request timeout'))).toBe('slow');
    expect(aiTrouble(new Error('3040: Capacity temporarily exceeded'))).toBe('busy');
    expect(aiTrouble(new Error('Binding AI needs to be run remotely'))).toBe('off');
    expect(aiTrouble('something else')).toBe('failed');
  });
});

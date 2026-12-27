// Where the branches meet: voice notes, living notes and the one Durable Object they share.
import { describe, expect, it, vi } from 'vitest';
import { DeviceAdapter, isAppData, SCHEMA_VERSION } from '../../src/core/data-adapter';
import { CURRENT_VERSION, migrate } from '../../src/core/migrate';
import type { AppData } from '../../src/core/types';
import { refreshOf, readSources, waiting } from '../../src/living/engine';
import { noteStore } from '../../src/living/sources';
import { CHECKER, WRITER } from '../../src/living/prompt';
import { ALLOWANCES } from '../../worker/ai';
import { WHISPER } from '../../worker/transcribe';
import { apply, MemoryStorage, MemoryStore, NOW, seed } from './helpers';
// As text: these tests are typed for the browser, without Node.
import packageJson from '../../package.json?raw';
import playwright from '../../playwright.config.ts?raw';
import serve from '../../tests/e2e/serve.mjs?raw';
import wrangler from '../../wrangler.jsonc?raw';

vi.mock('cloudflare:workers', () => ({
  DurableObject: class {
    constructor(readonly ctx: unknown, readonly env: unknown) {}
  },
}));

describe('one Durable Object for both uses of AI', () => {
  const kv = () => {
    const map = new Map<string, unknown>();
    return { map, get: (key: string) => map.get(key), put: (key: string, value: unknown) => void map.set(key, value), delete: (key: string) => map.delete(key), list: () => [] };
  };

  it('tells the two routes apart by their path and counts both in one table', async () => {
    // Not a literal, so that the Worker's own types, which clash with the browser's, stay out of this check.
    const worker: string = '../../worker/index';
    const { OwnerObject } = (await import(/* @vite-ignore */ worker)) as { OwnerObject: unknown };
    const called: string[] = [];
    const ai = {
      run: async (model: string) => {
        called.push(model);
        if (model === WHISPER) return { text: 'words', transcription_info: { duration: 3 } };
        return model === CHECKER ? { answers: { q: { probabilities: { machine: 0, person: 1 }, noul: 0 } } } : { response: '{"steps":[]}' };
      },
    };
    const store = kv();
    const object = new (OwnerObject as unknown as new (ctx: unknown, env: unknown) => { fetch(request: Request): Promise<Response> })({ storage: { kv: store } }, { AI: ai });
    const sound = new Uint8Array(2000).fill(7);
    sound.set([0x1a, 0x45, 0xdf, 0xa3]);
    const heard = await object.fetch(new Request('https://memoria.example/api/transcribe', { method: 'POST', headers: { 'Content-Type': 'audio/webm', 'Content-Length': '2000', 'X-Audio-Seconds': '3' }, body: sound }));
    expect(await heard.json()).toEqual({ text: 'words' });
    expect(called).toEqual([WHISPER]);

    called.length = 0;
    const revised = await object.fetch(
      new Request('https://memoria.example/api/revise', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Site', lines: [], old: [], new: { date: '2026-03-11', by: 'me', text: 'Curing is 7 days.' } }),
      }),
    );
    expect(((await revised.json()) as { state: string }).state).toMatch(/done|failed/);
    expect(called).not.toContain(WHISPER);
    expect(called.slice(0, 2)).toEqual([CHECKER, WRITER]);
    expect([...store.map.keys()].filter((k) => k.startsWith('ai:')).sort()).toEqual(['ai:living', 'ai:voice']);
    expect(ALLOWANCES).toEqual({ voice: 3600, living: 1500, search: 500 });
  });

  it('has one binding, and every local run leaves it without a model', () => {
    // --local is "run locally with remote bindings disabled". tests/e2e/ai.spec.ts shows both routes finding none.
    expect(wrangler.match(/"ai"\s*:/g)).toHaveLength(1);
    expect(wrangler).not.toMatch(/"remote"\s*:\s*true/);
    expect(serve).toMatch(/'dev', '--local',/);
    const { scripts } = JSON.parse(packageJson) as { scripts: Record<string, string> };
    for (const script of Object.values(scripts).filter((s) => /wrangler dev/.test(s))) expect(script).toContain('--local');
    expect(playwright).toContain('tests/e2e/serve.mjs');
  });
});

describe('one upgrade path from every earlier version', () => {
  /** A version 1 to 6 note keeps its words beside each other; from 3 on, in blocks. */
  const without = (data: AppData, ...keys: string[]) => Object.fromEntries(Object.entries(data).filter(([k]) => !keys.includes(k))) as unknown as AppData;
  /** Version 7 and 8 with what only real use brings: a recording with no words, one only a machine wrote, odd marks. */
  const odd = () => {
    let data = apply(seed(), { type: 'note.capture', text: '', source: 'voice', durationSec: 4 });
    data = apply(data, { type: 'note.capture', text: '', source: 'voice', durationSec: 600 });
    data = apply(data, { type: 'note.addWords', noteId: data.notes[0]!.id, text: '[[ ]] #x @nobody [[Sm\u00f6rg\u00e5s  Plan]] \ud83d\ude00', by: 'ai' });
    return without(data, 'living');
  };

  it.each([7, 8])('from version %i: nothing saved changes but the empty living pages', (from) => {
    const before = odd();
    const next = migrate(from, before)!;
    expect(next).toEqual({ ...before, living: { pages: [], lines: [], changes: [] } });
    expect(isAppData(next)).toBe(true);
    expect([SCHEMA_VERSION, CURRENT_VERSION]).toEqual([9, 9]);
  });

  it('keeps pages a trial build saved under the number 8', () => {
    const before = apply(seed(), { type: 'living.create', kind: 'topic', title: 'Site' });
    expect(migrate(8, before)!.living).toBe(before.living);
  });

  it('runs from each of the eight earlier versions, with no version lost', () => {
    const data = seed();
    // Each step undone, newest first, the way the fixtures in notes-topics.test.ts do it.
    const six = without(data, 'living', 'topics', 'noteLinks');
    const { logs: _logs, ...rhythm } = six.rhythm;
    const five = { ...six, rhythm } as unknown as AppData;
    const { workouts: _w, ...body } = five.body;
    const four = { ...five, body: { ...body, split: body.split.map(({ workoutId: _, ...row }) => row) } } as unknown as AppData;
    const { plan: _p, ...unplanned } = four.body;
    const three = { ...four, body: unplanned } as unknown as AppData;
    const two = { ...three, notes: three.notes.filter((n) => n.id !== 'note-chat').map(({ blocks, ...n }) => ({ ...n, own: blocks[0]!.text, derived: blocks.find((b) => b.kind === 'derived')?.text, thoughts: blocks.filter((b) => b.kind === 'thought') })) } as unknown as AppData;
    const one = { ...two, body: { ...two.body, sessions: two.body.sessions.map(({ muscles: _, intensity: __, ...s }) => s), fuelDays: two.body.fuelDays.map(({ hand: _, ...day }) => day) } } as unknown as AppData;
    [one, two, three, four, five, six, without(data, 'living'), without(data, 'living')].forEach((saved, i) => {
      const next = migrate(i + 1, saved)!;
      expect(isAppData(next), `version ${i + 1}`).toBe(true);
      expect(next.living).toEqual({ pages: [], lines: [], changes: [] });
      expect(next.notes.length).toBe(saved.notes.length);
    });
  });

  it('upgrades a version 8 database in place, with a copy of what it was', async () => {
    const store = new MemoryStore();
    const open = () => new DeviceAdapter({ store, seed, small: new MemoryStorage(), now: () => NOW });
    await open().dispatch({ type: 'note.capture', text: '', source: 'voice', durationSec: 9 });
    const notes = (await open().load()).data.notes;
    for (const [key, row] of store.rows) if (row.c.startsWith('living.')) store.rows.delete(key);
    store.now = { version: 8, rev: store.now!.rev };
    const { data, status } = await open().load();
    expect(status).toEqual({ state: 'ok' });
    expect(data.notes).toEqual(notes);
    expect(data.living).toEqual({ pages: [], lines: [], changes: [] });
    expect(store.now).toMatchObject({ version: SCHEMA_VERSION });
    expect(store.asides).toMatchObject([{ reason: 'upgraded' }]);
  });
});

describe('words made from a recording, in living notes', () => {
  const recorded = () => {
    const data = apply(seed(), { type: 'note.capture', text: '', source: 'voice', durationSec: 4 });
    const id = data.notes[0]!.id;
    return { id, data: apply(data, { type: 'note.addWords', noteId: id, text: 'The zebrafence order is 40 bags.', by: 'ai' }) };
  };
  const passages = (data: AppData, id: string) => noteStore(() => data.notes, () => () => undefined).read(`note:${id}`) as { id: string; text: string; by: string }[];

  it('count as the owner’s words for who said it', () => {
    const { id, data } = recorded();
    expect(passages(data, id).map((p) => [p.text, p.by])).toEqual([['The zebrafence order is 40 bags.', 'me']]);
    // The note itself still says a machine wrote it down.
    expect(data.notes[0]!.blocks[1]).toMatchObject({ by: 'ai', from: { name: 'your voice' } });
  });

  it('are replaced by a correction: the old passage goes, its line is retired and the new one is read', async () => {
    const made = recorded();
    let data = apply(made.data, { type: 'living.create', kind: 'topic', title: 'zebrafence' });
    const page = data.living.pages[0]!;
    const old = passages(data, made.id);
    data = apply(data, { type: 'living.apply', pageId: page.id, read: [old[0]!.id], steps: [{ do: 'add', section: 'open', text: 'The order is 40 bags.', quotes: old as never }] });
    data = apply(data, { type: 'note.addWords', noteId: made.id, text: 'The zebrafence order is 14 bags.', by: 'me' });
    data = apply(data, { type: 'note.addWords', noteId: made.id, text: 'The zebrafence order is 45 bags.', by: 'me' });
    expect(passages(data, made.id).map((p) => [p.text, p.by])).toEqual([['The zebrafence order is 45 bags.', 'me']]);
    const { sources, gone } = await readSources([noteStore(() => data.notes, () => () => undefined)], data.living);
    expect(gone).toEqual([old[0]!.id]);
    data = apply(data, refreshOf(data.living.pages[0]!, data, sources, gone));
    expect(data.living.lines.filter((l) => !l.removed)).toEqual([]);
    expect(waiting(data.living.pages[0]!, data, sources).map((p) => p.text)).toContain('The zebrafence order is 45 bags.');
  });

  it('are kept out of every page when the recording’s note is private', () => {
    const made = recorded();
    const data = apply(made.data, { type: 'note.setPrivate', noteId: made.id, private: true });
    expect(passages(data, made.id)).toEqual([]);
  });
});

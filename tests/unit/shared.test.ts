import { beforeEach, describe, expect, it } from 'vitest';
import { isLocal, type SyncAnswer, type SyncRequest, type WireRow } from '../../src/core/shared';
import { MAX_DAY, PAGE_ROWS, PAGE_SIZE, readRequest, Shared } from '../../worker/sync';
import { sqlite } from './helpers';

const NOW = Date.UTC(2026, 2, 11, 12);
const DAY = 86_400_000;
const note = (p: number, text = `n${p}`): WireRow => ({ c: 'notes', p, v: JSON.stringify({ id: text }) });
const many = (count: number, from = 0) => Array.from({ length: count }, (_, i) => note(from + i));
const ok = (answer: SyncAnswer) => {
  if (answer.state !== 'ok') throw new Error(answer.state);
  return answer;
};

let shared: Shared;
beforeEach(() => {
  shared = new Shared(sqlite(), 'epoch-one');
});

const ask = (more: Partial<SyncRequest> = {}, now = NOW) => shared.exchange({ device: 'device-aaaa', epoch: null, since: 0, version: 8, ...more }, now);
const push = (rows: WireRow[], more: Partial<SyncRequest> = {}, seq = 1, now = NOW) => ask({ ...more, push: { seq, rows } }, now);
const all = () => {
  const rows: (WireRow & { at: number })[] = [];
  for (let since = 0, more = true; more;) {
    const answer = ok(ask({ since, epoch: 'epoch-one' }));
    rows.push(...answer.rows);
    ({ cursor: since, more } = answer);
  }
  return rows;
};

describe('the shared copy', () => {
  it('takes a change from a device that has seen everything, and numbers each row', () => {
    expect(ok(push([note(0), note(1)]))).toMatchObject({ applied: true, head: 2, rows: [], seen: 1, epoch: 'epoch-one', version: 8 });
    expect(ok(push([note(2)], { epoch: 'epoch-one', since: 2 }, 2))).toMatchObject({ applied: true, head: 3, seen: 2 });
    expect(all().map((r) => r.p)).toEqual([0, 1, 2]);
  });

  it('takes nothing from a device that is behind, and answers with what it missed', () => {
    push([note(0)]);
    push([note(1)], { epoch: 'epoch-one', since: 1 });
    const behind = ok(push([note(9)], { device: 'device-bbbb', epoch: 'epoch-one', since: 1 }));
    expect(behind).toMatchObject({ applied: false, head: 2, seen: 0, fresh: false, cursor: 2, more: false, rows: [{ c: 'notes', p: 1 }] });
    // No epoch is only for a copy with nothing in it.
    expect(ok(push([note(9)], { device: 'device-bbbb', since: 2 }))).toMatchObject({ applied: false });
    expect(all()).toHaveLength(2);
  });

  it('keeps a removed row, without its value, and moves it to the end of the order', () => {
    push([note(0), note(1)]);
    push([{ c: 'notes', p: 0, v: null }], { epoch: 'epoch-one', since: 2 }, 2);
    expect(all()).toEqual([{ ...note(1), at: NOW }, { c: 'notes', p: 0, v: null, at: NOW }]);
  });

  it('keeps the newest time of a change, never one later than its own clock', () => {
    push([{ ...note(0), at: NOW - 100 }, { ...note(1), at: NOW + DAY }]);
    expect(all().map((r) => r.at)).toEqual([NOW - 100, NOW]);
    push([{ ...note(0, 'older'), at: NOW - 500 }], { epoch: 'epoch-one', since: 2 }, 2);
    expect(all().find((r) => r.p === 0)).toMatchObject({ at: NOW - 100, v: '{"id":"older"}' });
  });

  it('starts a device over when it knows another copy, or one further on than this', () => {
    push([note(0)]);
    expect(ok(push([note(1)], { epoch: 'gone-epoch', since: 1 }))).toMatchObject({ applied: false, fresh: true, rows: [{ p: 0 }] });
    expect(ok(push([note(1)], { epoch: 'epoch-one', since: 7 }))).toMatchObject({ applied: false, fresh: true, rows: [{ p: 0 }] });
  });

  it('neither gives nor takes anything from an older version', () => {
    push([note(0)]);
    expect(push([note(1)], { epoch: 'epoch-one', since: 1, version: 7 })).toEqual({ state: 'newer' });
    expect(ask({ version: 7 })).toEqual({ state: 'newer' });
    // A newer one raises the version.
    expect(ok(push([note(1)], { epoch: 'epoch-one', since: 1, version: 9 }))).toMatchObject({ applied: true, version: 9 });
    expect(ask({ version: 8 })).toEqual({ state: 'newer' });
  });

  it('answers in pages, by rows and by size', () => {
    for (let i = 0; i < 2; i += 1) push(many(400, i * 400), { epoch: 'epoch-one', since: i * 400 }, i + 1);
    const first = ok(ask({ epoch: 'epoch-one' }));
    expect(first.rows).toHaveLength(PAGE_ROWS);
    expect(first).toMatchObject({ cursor: PAGE_ROWS, more: true, head: 800 });
    expect(all()).toHaveLength(800);
    shared = new Shared(sqlite(), 'epoch-one');
    const big = 'x'.repeat(PAGE_SIZE - 100);
    push([note(0, big), note(1, big), note(2)]);
    expect(ok(ask())).toMatchObject({ cursor: 1, more: true, rows: [{ p: 0 }] });
    expect(all().map((r) => r.p)).toEqual([0, 1, 2]);
  });

  it('takes a push in parts only as a whole', () => {
    const part = (index: number, last: boolean, rows: WireRow[], id = 'push-0001', since = 0) => ask({ epoch: 'epoch-one', since, push: { seq: 3, rows, part: { id, index, last } } });
    expect(ok(part(0, false, many(2)))).toMatchObject({ applied: false, rows: [], head: 0 });
    expect(all()).toEqual([]);
    // Part 1 never arrived.
    expect(ok(part(2, true, [note(9)]))).toMatchObject({ applied: false, seen: 0 });
    // And what was put aside for it is gone.
    expect(ok(part(1, true, [note(9)]))).toMatchObject({ applied: false });
    part(0, false, many(2), 'push-0002');
    part(0, false, many(2), 'push-0002');
    expect(ok(part(1, true, [note(2), { c: 'notes', p: 0, v: null }], 'push-0002'))).toMatchObject({ applied: true, head: 4, seen: 3 });
    expect(all().map((r) => [r.p, r.v === null])).toEqual([[1, false], [2, false], [0, true]]);
  });

  it('drops a push in parts when another device was first', () => {
    ask({ epoch: 'epoch-one', push: { seq: 1, rows: [note(0)], part: { id: 'push-0001', index: 0, last: false } } });
    push([note(5)], { device: 'device-bbbb' });
    expect(ok(ask({ epoch: 'epoch-one', push: { seq: 1, rows: [note(1)], part: { id: 'push-0001', index: 1, last: true } } }))).toMatchObject({ applied: false, rows: [{ p: 5 }] });
    expect(all().map((r) => r.p)).toEqual([5]);
  });

  it('stops for the day before the free limit, writing nothing, and counts a part for more', () => {
    const fit = Math.floor(MAX_DAY / 2 / 1000);
    let since = 0;
    for (let i = 0; i < fit; i += 1) since = ok(push(many(1000, since), { epoch: 'epoch-one', since }, i + 1)).head;
    expect(push([note(since)], { epoch: 'epoch-one', since }, 99)).toEqual({ state: 'full' });
    expect(ask({ epoch: 'epoch-one', since, push: { seq: 99, rows: [note(since)], part: { id: 'push-0001', index: 0, last: false } } })).toEqual({ state: 'full' });
    expect(ok(ask({ epoch: 'epoch-one', since }))).toMatchObject({ head: since, rows: [] });
    // Reading goes on, and the next day writes again.
    expect(ok(push([note(since)], { epoch: 'epoch-one', since }, 99, NOW + DAY))).toMatchObject({ applied: true });

    shared = new Shared(sqlite(), 'epoch-one');
    const part = (index: number, rows: WireRow[]) => ask({ push: { seq: 1, rows, part: { id: 'push-0001', index, last: false } } });
    for (let i = 0; i < MAX_DAY / 5 / 1000; i += 1) expect(ok(part(i, many(1000, i * 1000))).applied).toBe(false);
    expect(part(99, [note(0)])).toEqual({ state: 'full' });
  });

  it('keeps everything through being opened again', () => {
    const sql = sqlite();
    shared = new Shared(sql, 'first-epoch');
    push([note(0)]);
    shared = new Shared(sql, 'second-epoch');
    expect(ok(ask())).toMatchObject({ epoch: 'first-epoch', head: 1, version: 8 });
  });
});

describe('what stays on a device', () => {
  const node = (kind: string) => ({ id: `${kind}:1`, kind });
  it('says people, links to them and the part of Mind made here', () => {
    expect(isLocal('people', { id: 'ana' })).toBe(true);
    expect(['hub', 'workout', 'task'].map((k) => isLocal('mind.nodes', node(k)))).toEqual([false, false, false]);
    expect(['person', 'note', 'thought', 'tag', 'topic', 'project'].every((k) => isLocal('mind.nodes', node(k)))).toBe(true);
    expect(isLocal('mind.edges', { source: 'task:1', target: 'hub:focus' })).toBe(false);
    expect(isLocal('mind.edges', { source: 'person:ana', target: 'hub:network' })).toBe(true);
    expect(isLocal('mind.edges', { source: 'note:1', target: 'person:ana' })).toBe(true);
    expect(isLocal('noteLinks', { to: 'person:ana' })).toBe(true);
    expect(isLocal('noteLinks', { to: 'topic:x' })).toBe(false);
    expect(isLocal('notes', { id: 'n' })).toBe(false);
  });
});

describe('reading a request', () => {
  const good: SyncRequest = { device: 'device-aaaa', epoch: null, since: 0, version: 8, push: { seq: 1, rows: [note(-1.5), { c: 'body.fuelDays', p: 0, v: null, at: 1 }], part: { id: 'push-0001', index: 0, last: true } } };
  const rows = (row: unknown) => ({ ...good, push: { seq: 1, rows: [row] } });

  it('takes a good one as it is', () => {
    expect(readRequest(JSON.parse(JSON.stringify(good)))).toEqual(good);
    expect(readRequest({ ...good, extra: 1, push: undefined })).toEqual({ device: 'device-aaaa', epoch: null, since: 0, version: 8 });
  });

  it.each([
    ['no object', null],
    ['a short device', { ...good, device: 'a' }],
    ['a device with a space', { ...good, device: 'device aaaa' }],
    ['a number as epoch', { ...good, epoch: 1 }],
    ['a negative since', { ...good, since: -1 }],
    ['a version with a point', { ...good, version: 8.5 }],
    ['rows that are not a list', { ...good, push: { seq: 1, rows: {} } }],
    ['too many rows', { ...good, push: { seq: 1, rows: Array.from({ length: 1001 }, () => note(1)) } }],
    ['a part without an end', { ...good, push: { seq: 1, rows: [], part: { id: 'push-0001', index: 0 } } }],
    ['a list name with a mark', rows({ c: 'notes;drop', p: 0, v: null })],
    ['an endless position', rows({ c: 'notes', p: Infinity, v: null })],
    ['a value that is not text', rows({ c: 'notes', p: 0, v: { a: 1 } })],
    ['a value too long', rows({ c: 'notes', p: 0, v: 'x'.repeat(1_500_001) })],
    ['a person', rows({ c: 'people', p: 0, v: '{"id":"ana"}' })],
    ['a removed person', rows({ c: 'people', p: 0, v: null })],
    ['the node of a person', rows({ c: 'mind.nodes', p: 0, v: '{"kind":"person"}' })],
    ['the edge to a person', rows({ c: 'mind.edges', p: 0, v: '{"source":"note:1","target":"person:ana"}' })],
    ['a link to a person', rows({ c: 'noteLinks', p: 0, v: '{"to":"person:ana"}' })],
    ['a Mind node that cannot be read', rows({ c: 'mind.nodes', p: 0, v: 'not json' })],
  ])('refuses %s', (_, value) => {
    expect(readRequest(value)).toBeNull();
  });
});

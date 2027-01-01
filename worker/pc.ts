// The owner's PC, seen from the phone. Two things, and only the first is kept here: the light map of its topics, and a
// line that the PC itself opens and holds while it is on, over which a signed-in device may ask it to read something
// (docs/sync/hub.md, sections 7 and 8). Questions and answers pass through memory; none is stored or logged.
import { MAP_SIZE, readAsk, readMap, type MapAnswer, type PcMap } from '../src/core/pc-map';
import type { Scope } from '../src/core/shared';
import { aboutPeople, answer, holdsKey, SESSION_HEADER, type Shared, type Sql } from './sync';

/** A row and its index entry, as `Shared` counts them. */
const COST = 2;
const refuse = (status: number, message: string) => answer({ message }, status);

export class PcMaps {
  constructor(private readonly sql: Sql, private readonly shared: Shared) {
    sql.all('CREATE TABLE IF NOT EXISTS pc_map (k INTEGER PRIMARY KEY, v TEXT, at INTEGER, n INTEGER)');
  }

  /** Part of starting over. The caller makes it one transaction with the rest. */
  erase(): void {
    this.sql.all('DELETE FROM pc_map');
  }

  /** The whole map in place of the one before. The same map again writes nothing. */
  put(value: unknown, now = Date.now()): { state: 'full' } | { topics: number; links: number } | null {
    // The same look as at a card: no key, and no one's list of people.
    const map = readMap(value, (...names) => !names.some(aboutPeople) && !holdsKey(names));
    if (!map) return null;
    const v = JSON.stringify(map);
    return this.sql.atomic(() => {
      const held = this.sql.all('SELECT v, n FROM pc_map WHERE k = 1')[0];
      if (held?.v !== v) {
        // Taking the map away always goes through, however much was written today.
        if (!this.shared.spend(COST, now) && (map.topics.length || map.living.length)) return { state: 'full' as const };
        this.sql.all('INSERT INTO pc_map (k, v, at, n) VALUES (1, ?, ?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v, at = excluded.at, n = excluded.n', v, now, Number(held?.n ?? 0) + 1);
      }
      return { topics: map.topics.length, links: map.links.length };
    });
  }

  get(have: string): MapAnswer {
    const held = this.sql.all('SELECT v, at, n FROM pc_map WHERE k = 1')[0];
    const tag = `${this.shared.epoch}:${Number(held?.n ?? 0)}`;
    if (have === tag) return { tag, same: true };
    return { tag, at: Number(held?.at ?? 0), ...(held ? { living: [], ...(JSON.parse(String(held.v)) as Pick<PcMap, 'topics' | 'links'>) } : { topics: [], links: [], living: [] }) };
  }
}

/** `/api/map`, as the Durable Object answers it. */
export async function serveMap(request: Request, { scopeOf, maps }: { scopeOf: (session: string) => Scope | null; maps: PcMaps }): Promise<Response> {
  const session = request.headers.get(SESSION_HEADER) ?? '';
  try {
    if (request.method === 'GET') return scopeOf(session) ? answer(maps.get(new URL(request.url).searchParams.get('have') ?? '')) : refuse(401, 'Sign in first.');
    // Who asks and how much is known before any of it is read.
    const scope = scopeOf(session);
    if (!scope) return refuse(401, 'Sign in first.');
    if (scope === 'pocket') return refuse(403, 'Only a hub sends the map.');
    const length = request.headers.get('Content-Length');
    if (length === null || Number(length) > MAP_SIZE) return refuse(400, 'That map could not be read, or is too large.');
    const body = await request.arrayBuffer();
    if (!scopeOf(session)) return refuse(401, 'Sign in first.');
    let value: unknown = null;
    try {
      if (body.byteLength <= MAP_SIZE) value = JSON.parse(new TextDecoder().decode(body));
    } catch {
      // Refused below.
    }
    const done = maps.put(value);
    return done ? answer(done) : refuse(400, 'That map could not be read, or is too large.');
  } catch {
    // The error's own words may quote what was sent, so none of it is logged.
    console.error('The map failed.');
    return refuse(500, 'That did not work. Try again.');
  }
}

/* The line to the PC */

/** The PC says "ping" every 25 seconds. One not heard for this long is off, asleep or cut off. */
export const QUIET_MS = 70_000;
const ANSWER_MS = 25_000;
/** Questions out at once. The owner alone asks, so more is a fault. */
const MOST_OUT = 8;
const LONGEST = 2_000_000;

/** What is used of a WebSocket here, so that it can be tested without one. */
export interface Line { send(text: string): void; close(code?: number, reason?: string): void; serializeAttachment(value: unknown): void; deserializeAttachment(): unknown }

export class Reach<L extends Line> {
  private readonly out = new Map<string, { line: L; done: (answer: { ok: boolean; text: string } | null) => void }>();
  private last = 0;

  /** `lines`: the open ones of hubs that are still paired. `heard`: when one last said "ping", which is answered without waking this. */
  constructor(private readonly lines: () => L[], private readonly heard: (line: L) => number | null, private readonly now: () => number = Date.now, private readonly wait = ANSWER_MS) {}

  /** A line just opened by a PC. It counts as heard now. */
  opened(line: L): void {
    line.serializeAttachment({ at: this.now() });
  }

  private seen(line: L): number {
    return Math.max(this.heard(line) ?? 0, (line.deserializeAttachment() as { at?: number } | null)?.at ?? 0);
  }

  /** The PC that is on now: the one heard last. */
  private line(): L | null {
    const best = this.lines().map((line) => ({ line, at: this.seen(line) })).sort((a, b) => b.at - a.at)[0];
    return best && this.now() - best.at < QUIET_MS ? best.line : null;
  }

  get on(): boolean {
    return this.line() !== null;
  }

  async ask(value: unknown): Promise<Response> {
    const ask = readAsk(value);
    if (!ask) return refuse(400, 'That could not be read.');
    const line = this.line();
    if (!line) return refuse(503, 'Your PC is off.');
    if (this.out.size >= MOST_OUT) return refuse(429, 'Your PC is still busy with the last questions. Try again.');
    const id = `${this.now()}-${(this.last += 1)}`;
    let resolve!: (answer: { ok: boolean; text: string } | null) => void;
    const promise = new Promise<{ ok: boolean; text: string } | null>((done) => { resolve = done; });
    const timer = setTimeout(() => resolve(null), this.wait);
    this.out.set(id, { line, done: resolve });
    try {
      line.send(JSON.stringify({ n: id, ask }));
    } catch {
      resolve(null);
    }
    const got = await promise;
    clearTimeout(timer);
    this.out.delete(id);
    if (!got) return refuse(504, 'Your PC did not answer. It may have just gone off.');
    if (!got.ok) return got.text === 'gone' ? refuse(404, 'That note is no longer on your PC.') : refuse(502, 'Your PC could not read that now.');
    return new Response(got.text, { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
  }

  /** An answer: a line with the question's id and "ok" or "no", then the answer itself, passed on unread. */
  said(line: L, message: string | ArrayBuffer): void {
    if (typeof message !== 'string' || message.length > LONGEST) return;
    const end = message.indexOf('\n');
    const [id = '', how] = (end < 0 ? message : message.slice(0, end)).split(' ');
    const waiting = this.out.get(id);
    // Only the line that was asked may answer.
    if (waiting?.line === line) waiting.done({ ok: how === 'ok', text: end < 0 ? '' : message.slice(end + 1) });
  }

  /** A line that closed answers nothing more. */
  gone(line: L): void {
    for (const waiting of this.out.values()) if (waiting.line === line) waiting.done(null);
  }
}

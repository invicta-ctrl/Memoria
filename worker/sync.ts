// The shared copy: one table of rows with one order of changes. The server never merges and never reads a record.
// Kept apart from the Durable Object, over a tiny interface to SQLite, so it is tested without Cloudflare.
import { isLocal, MAX_DAY, MAX_PUSH_ROWS, MAX_ROW, STAGED_COST, type SyncAnswer, type SyncRequest, type WireRow } from '../src/core/shared';

export interface Sql {
  all(query: string, ...values: (string | number | null)[]): Record<string, unknown>[];
  /** All of `work` happens, or none of it. */
  atomic<T>(work: () => T): T;
}

export { MAX_DAY };
// shortcut: a first upload of more than about 12,000 records does not fit one day; then keep its parts over days.
const DIRECT = 2;
export const PAGE_ROWS = 500;
export const PAGE_SIZE = 512 * 1024;

const TABLES = [
  'CREATE TABLE IF NOT EXISTS shared (c TEXT, p REAL, v TEXT, at INTEGER, n INTEGER, PRIMARY KEY (c, p)) WITHOUT ROWID',
  'CREATE INDEX IF NOT EXISTS shared_n ON shared (n)',
  'CREATE TABLE IF NOT EXISTS shared_staged (device TEXT, id TEXT, part INTEGER, day TEXT, c TEXT, p REAL, v TEXT, at INTEGER)',
  'CREATE TABLE IF NOT EXISTS shared_devices (id TEXT PRIMARY KEY, seq INTEGER)',
  'CREATE TABLE IF NOT EXISTS shared_state (key TEXT PRIMARY KEY, value TEXT)',
];
/** A removed row stays, with no value. The time of the newest change to a row is kept, whoever sent it last. */
const CHANGE = 'ON CONFLICT (c, p) DO UPDATE SET v = excluded.v, at = MAX(at, excluded.at), n = excluded.n';

const dayOf = (now: number) => new Date(now).toISOString().slice(0, 10);

export class Shared {
  constructor(private readonly sql: Sql, epoch: string = crypto.randomUUID()) {
    for (const table of TABLES) sql.all(table);
    sql.all('INSERT OR IGNORE INTO shared_state (key, value) VALUES (?, ?)', 'epoch', epoch);
  }

  /** A PC has completed an exchange: it took the copy, or has all that was in it. */
  get pcReady(): boolean {
    return this.get('pc') === '1';
  }

  exchange(request: SyncRequest, now: number = Date.now()): SyncAnswer {
    return this.sql.atomic(() => {
      const result = this.answer(request, now);
      if (request.kind === 'pc' && result.state === 'ok' && (result.applied || (result.head > 0 && !result.more)) && !this.pcReady) this.set('pc', '1');
      return result;
    });
  }

  private answer({ device, epoch: known, since: seenUpTo, version, push }: SyncRequest, now: number): SyncAnswer {
    const epoch = this.get('epoch')!;
    let head = Number(this.sql.all('SELECT IFNULL(MAX(n), 0) AS n FROM shared')[0]!.n);
    // An older app neither reads nor writes a newer copy.
    if (head && version < Number(this.get('version') ?? 0)) return { state: 'newer' };
    const fresh = (known !== null && known !== epoch) || seenUpTo > head;
    const since = fresh ? 0 : seenUpTo;
    const ok = (applied: boolean, rows: (WireRow & { at: number })[], cursor: number, more: boolean): SyncAnswer => ({
      state: 'ok', epoch, head, version: Number(this.get('version') ?? 0), applied, fresh, rows, cursor, more,
      seen: Number(this.sql.all('SELECT seq FROM shared_devices WHERE id = ?', device)[0]?.seq ?? 0),
    });

    let applied = false;
    if (push) {
      const takes = !fresh && seenUpTo === head && (known === epoch || head === 0);
      const { part, rows, seq } = push;
      if (part && !part.last) {
        if (!this.spend(rows.length * STAGED_COST, now)) return { state: 'full' };
        this.stage(device, part.id, part.index, rows, now);
        return ok(false, [], since, false);
      }
      // A missing part would leave the copy half changed.
      const whole = !part || Number(this.sql.all('SELECT COUNT(DISTINCT part) AS n FROM shared_staged WHERE device = ? AND id = ? AND part < ?', device, part.id, part.index)[0]!.n) === part.index;
      if (takes && whole) {
        if (!this.spend(rows.length * (part ? STAGED_COST : DIRECT), now)) return { state: 'full' };
        if (part) {
          this.stage(device, part.id, part.index, rows, now);
          this.sql.all(`INSERT INTO shared (c, p, v, at, n) SELECT c, p, v, at, ? + ROW_NUMBER() OVER (ORDER BY part, rowid) FROM shared_staged WHERE device = ? AND id = ? ${CHANGE}`, head, device, part.id);
          head = Number(this.sql.all('SELECT MAX(n) AS n FROM shared')[0]!.n);
        } else {
          for (const { c, p, v, at } of rows) this.sql.all(`INSERT INTO shared (c, p, v, at, n) VALUES (?, ?, ?, ?, ?) ${CHANGE}`, c, p, v, Math.min(at ?? now, now), (head += 1));
        }
        this.sql.all('INSERT INTO shared_devices (id, seq) VALUES (?, ?) ON CONFLICT (id) DO UPDATE SET seq = MAX(seq, excluded.seq)', device, seq);
        this.set('version', String(version));
        applied = true;
      }
      if (part) this.sql.all('DELETE FROM shared_staged WHERE device = ?', device);
    }
    if (applied) return ok(true, [], head, false);

    // Sizes first, so that a page of large records is never all in memory at once.
    const next = this.sql.all('SELECT n, IFNULL(LENGTH(v), 0) AS size FROM shared WHERE n > ? ORDER BY n LIMIT ?', since, PAGE_ROWS + 1);
    let count = 0;
    for (let size = 0; count < Math.min(next.length, PAGE_ROWS); count += 1) {
      size += Number(next[count]!.size);
      if (count && size > PAGE_SIZE) break;
    }
    const cursor = count ? Number(next[count - 1]!.n) : head;
    const rows = count ? (this.sql.all('SELECT c, p, v, at FROM shared WHERE n > ? AND n <= ? ORDER BY n', since, cursor) as unknown as (WireRow & { at: number })[]) : [];
    return ok(false, rows, cursor, next.length > count);
  }

  /** Puts one part aside until the last one. Parts left over by an earlier try or an earlier day go. */
  private stage(device: string, id: string, part: number, rows: WireRow[], now: number): void {
    this.sql.all('DELETE FROM shared_staged WHERE (device = ? AND (id <> ? OR part = ?)) OR day < ?', device, id, part, dayOf(now));
    for (const { c, p, v, at } of rows) this.sql.all('INSERT INTO shared_staged (device, id, part, day, c, p, v, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', device, id, part, dayOf(now), c, p, v, Math.min(at ?? now, now));
  }

  /** Counts the writes before making them. False writes nothing. */
  private spend(cost: number, now: number): boolean {
    const day = dayOf(now);
    const used = this.get('day') === day ? Number(this.get('writes')) : 0;
    if (used + cost > MAX_DAY) return false;
    this.set('day', day);
    this.set('writes', String(used + cost));
    return true;
  }

  private get(key: string): string | undefined {
    return this.sql.all('SELECT value FROM shared_state WHERE key = ?', key)[0]?.value as string | undefined;
  }

  private set(key: string, value: string): void {
    this.sql.all('INSERT OR REPLACE INTO shared_state (key, value) VALUES (?, ?)', key, value);
  }
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const whole = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
const matches = (v: unknown, pattern: RegExp): v is string => typeof v === 'string' && pattern.test(v);
export const DEVICE = /^[A-Za-z0-9-]{8,64}$/;
const LIST = /^[a-z][A-Za-z.]{0,40}$/;
/** Only the values of these say whether they may be sent. */
const READ = ['mind.nodes', 'mind.edges', 'noteLinks'];

function readRow(value: unknown): WireRow | null {
  if (!isObject(value)) return null;
  const { c, p, v, at } = value;
  if (!matches(c, LIST) || typeof p !== 'number' || !Number.isFinite(p) || (at !== undefined && !whole(at))) return null;
  // Also in bytes: a database row holds only so many, and three characters in four may be three bytes each.
  if (v !== null && !(typeof v === 'string' && v.length <= MAX_ROW && (v.length * 3 <= MAX_ROW || new TextEncoder().encode(v).length <= MAX_ROW))) return null;
  if (c === 'people') return null;
  if (v !== null && READ.includes(c)) {
    try {
      if (isLocal(c, JSON.parse(v))) return null;
    } catch {
      return null;
    }
  }
  return { c, p, v, ...(at === undefined ? {} : { at }) };
}

/** A request's body as it may be trusted, or null. A row that must stay on its device refuses the whole request. */
export function readRequest(value: unknown): SyncRequest | null {
  if (!isObject(value)) return null;
  const { device, epoch, since, version, kind, push } = value;
  if (!matches(device, DEVICE) || !(epoch === null || matches(epoch, DEVICE)) || !whole(since) || !whole(version)) return null;
  if (!(kind === undefined || kind === 'pc' || kind === 'phone' || kind === 'tablet')) return null;
  const request: SyncRequest = { device, epoch, since, version, ...(kind ? { kind } : {}) };
  if (push === undefined) return request;
  if (!isObject(push) || !whole(push.seq) || !Array.isArray(push.rows) || push.rows.length > MAX_PUSH_ROWS) return null;
  const rows = push.rows.map(readRow);
  if (rows.includes(null)) return null;
  request.push = { seq: push.seq, rows: rows as WireRow[] };
  if (push.part === undefined) return request;
  if (!isObject(push.part)) return null;
  const { id, index, last } = push.part;
  if (!matches(id, DEVICE) || !whole(index) || typeof last !== 'boolean') return null;
  request.push.part = { id, index, last };
  return request;
}

/* Over HTTP, as the Durable Object answers it */

/** The signed-in session's hash. The Worker writes it over whatever the browser sent. */
export const SESSION_HEADER = 'X-Memoria-Session';
export const MAX_BODY = 4 * 1024 * 1024;

export const answer = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });

export interface Serving {
  signedIn: (session: string) => boolean;
  shared: Shared;
  /** After a push was taken: the new head, and the device that sent it. */
  taken: (head: number, device: string) => void;
}

/** `POST /api/sync`. The session is looked at once the body is here, in the same turn as the exchange. */
export async function serveExchange(request: Request, { signedIn, shared, taken }: Serving): Promise<Response> {
  const refuse = (status: number, message: string) => answer({ message }, status);
  const tooLarge = 'That is too much to sync at once.';
  try {
    if (Number(request.headers.get('Content-Length') ?? 0) > MAX_BODY) {
      // Read and dropped first: refusing with it unread can cut the connection before the answer arrives.
      await request.body?.pipeTo(new WritableStream()).catch(() => undefined);
      return refuse(400, tooLarge);
    }
    const sent = await request.arrayBuffer();
    if (sent.byteLength > MAX_BODY) return refuse(400, tooLarge);
    if (!signedIn(request.headers.get(SESSION_HEADER) ?? '')) return refuse(401, 'Sign in first.');
    let value: unknown = null;
    try {
      value = JSON.parse(new TextDecoder().decode(sent));
    } catch {
      // Refused below.
    }
    const read = readRequest(value);
    if (!read) return refuse(400, 'That could not be read. A record may be too large to sync.');
    const result = shared.exchange(read);
    if (result.state === 'ok' && result.applied) taken(result.head, read.device);
    return answer(result);
  } catch {
    // The error's own words may quote what was sent, so none of it is logged.
    console.error('Sync failed.');
    return refuse(500, 'Sync did not work. Try again.');
  }
}

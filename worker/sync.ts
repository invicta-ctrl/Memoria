// The shared copy: one table of rows with one order of changes. The server never merges, and reads a record only to refuse it.
// Kept apart from the Durable Object, over a tiny interface to SQLite, so it is tested without Cloudflare.
import { removeSecrets } from '../src/core/secrets';
import { hubIdOf } from './hub-id';
import { gate, isLocal, KNOWLEDGE_FIELDS, knowledgeOf, MAX_DAY, MAX_PUSH_ROWS, MAX_ROW, PRIVATE_MAX, STAGED_COST, travel, type Scope, type SyncAnswer, type SyncRequest, type WireRow } from '../src/core/shared';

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

/** The lists a hub may write while people do not travel. */
const HUB_LISTS = Object.keys(KNOWLEDGE_FIELDS).filter((c) => c !== 'people');

/** Whether every block that was there is there still, to the letter: blocks are only ever added. */
function kept(before: unknown, after: unknown): boolean {
  if (!Array.isArray(before)) return true;
  if (!Array.isArray(after)) return false;
  const written = new Map(after.filter(isObject).map((block) => [block.id, block]));
  return before.filter(isObject).every((block) => {
    const now = written.get(block.id);
    return !!now && Object.keys({ ...block, ...now }).every((field) => JSON.stringify(block[field]) === JSON.stringify(now[field]));
  });
}

/** A note that a hub sent and nobody has written in since: its own to take away again, when the PC no longer has it. */
const ofHub = (note: Record<string, unknown> | null): boolean =>
  !!note && String(note.id).startsWith('cortex-') && Array.isArray(note.blocks) && note.blocks.length > 0 && note.blocks.every((block) => isObject(block) && String(block.id).startsWith('eng_'));

/** A request as it was read: with the rows its own checks left out. */
type Read = SyncRequest & { refused?: number; refusedRows?: [string, number][] };

/** A hub asked to write what it may not. The whole push is refused. */
class Refused extends Error {}

function parsed(v: string): object | null {
  try {
    const value: unknown = JSON.parse(v);
    return isObject(value) ? value : null;
  } catch {
    return null;
  }
}

/** The fields of a record that a hub is shown, or those it is not, in the order they were written. */
const fields = (c: string, value: object, shown: boolean) => Object.fromEntries(Object.entries(value).filter(([name]) => KNOWLEDGE_FIELDS[c]!.includes(name) === shown));
/** A link with no reason is given an empty one, which is what an app expects to read. */
const noReason = (c: string) => (c === 'noteLinks' ? { why: '' } : {});

/**
 * A row as a hub is given it: none of a pocket list, and only that it is gone for one that is, or is no longer, knowledge,
 * and for another device's row.
 */
function forHub(row: WireRow & { at: number }, hubId: string): (WireRow & { at: number })[] {
  if (!Object.hasOwn(KNOWLEDGE_FIELDS, row.c)) return [];
  const value = row.v === null ? null : (parsed(row.v) as Record<string, unknown> | null);
  const shown = value && knowledgeOf(row.c, value) && (row.c !== 'core.devices' || value.id === hubId);
  return [{ ...row, v: shown ? JSON.stringify({ ...fields(row.c, value, true), ...noReason(row.c) }) : null }];
}

export class Shared {
  constructor(private readonly sql: Sql, epoch: string = crypto.randomUUID()) {
    for (const table of TABLES) sql.all(table);
    sql.all('INSERT OR IGNORE INTO shared_state (key, value) VALUES (?, ?)', 'epoch', epoch);
  }

  /** Which copy this is. */
  get epoch(): string {
    return this.get('epoch')!;
  }

  /** The copies that were erased on purpose. A device that had one must not send its rows here. */
  get erased(): string[] {
    return JSON.parse(this.get('erased') ?? '[]') as string[];
  }

  /** Empties the copy and starts another. The caller makes it one transaction with the rest. */
  erase(erased: string[]): void {
    for (const table of ['shared', 'shared_staged', 'shared_devices', 'shared_state']) this.sql.all(`DELETE FROM ${table}`);
    this.set('epoch', crypto.randomUUID());
    this.set('erased', JSON.stringify(erased));
  }

  /** A PC has completed an exchange (it took the copy, or has all that was in it), or its app has said it is on. */
  get pcReady(): boolean {
    return this.get('pc') === '1';
  }

  pcSeen(): void {
    if (!this.pcReady) this.set('pc', '1');
  }

  /** `scope` is what the server knows of the sender's session, never what the request says. */
  /** `hubId`: a hub's own name, from its token, for the one device row it may write. */
  exchange(request: Read, now: number = Date.now(), scope: Scope = 'pocket', hubId = ''): SyncAnswer {
    return this.sql.atomic(() => {
      const result = this.answer(request, now, scope, hubId);
      // A hub is not the PC app, whatever it calls itself.
      if (scope === 'pocket' && request.kind === 'pc' && result.state === 'ok' && (result.applied || (result.head > 0 && !result.more))) this.pcSeen();
      return result;
    });
  }

  private answer({ device, epoch: known, since: seenUpTo, version, push, refused = 0, refusedRows = [] }: Read, now: number, scope: Scope, hubId: string): SyncAnswer {
    const hub = scope !== 'pocket';
    const epoch = this.get('epoch')!;
    let head = Number(this.sql.all('SELECT IFNULL(MAX(n), 0) AS n FROM shared')[0]!.n);
    // Nothing of an erased account comes back by itself. An app from before this reads it as trouble, and sends nothing.
    if (known !== null && this.erased.includes(known)) return { state: 'erased' };
    // An older app neither reads nor writes a newer copy.
    if (head && version < Number(this.get('version') ?? 0)) return { state: 'newer' };
    const fresh = (known !== null && known !== epoch) || seenUpTo > head;
    const since = fresh ? 0 : seenUpTo;
    /** Rows left out of this push: by the request's own checks, and of a hub's rows by those of a hub. */
    let missed = refused;
    const left = [...refusedRows];
    const ok = (applied: boolean, rows: (WireRow & { at: number })[], cursor: number, more: boolean): SyncAnswer => ({
      state: 'ok', epoch, head, version: Number(this.get('version') ?? 0), applied, fresh, rows, cursor, more,
      seen: Number(this.sql.all('SELECT seq FROM shared_devices WHERE id = ?', device)[0]?.seq ?? 0),
      // Every one is named: a row left out and not named would be taken for sent. A push holds MAX_PUSH_ROWS at most.
      ...(missed ? { refused: missed, refusedRows: left } : {}),
      // A hub does not see every row, so it is told where each list ends and begins, to pick a free place.
      ...(hub ? { places: this.places() } : {}),
    });

    let applied = false;
    if (push) {
      const { part, seq } = push;
      // Parts are checked when they come and written later, over what may have changed, so a hub sends none.
      if (hub && part) throw new Refused();
      // A hub writes only into a copy that is there, in that copy's own version, so that it can lock no device out.
      const takes = !fresh && seenUpTo === head && (known === epoch || head === 0) && (!hub || version === Number(this.get('version')));
      // A hub's rows are judged only when they would be taken: one that is merely behind is not refused for it.
      let rows = push.rows;
      if (hub) {
        rows = takes ? this.fromHub(push.rows, hubId) : [];
        if (takes) {
          const kept = new Set(rows.map((row) => `${row.c} ${row.p}`));
          for (const { c, p } of push.rows) if (!kept.has(`${c} ${p}`)) left.push([c, p]);
          missed += push.rows.length - rows.length;
        }
      }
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
          this.sql.all(`INSERT INTO shared (c, p, v, at, n) SELECT c, p, v, at, ? + ROW_NUMBER() OVER (ORDER BY part, rowid) FROM shared_staged WHERE device = ? AND id = ? AND c IS NOT NULL ${CHANGE}`, head, device, part.id);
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
    return ok(false, hub ? rows.flatMap((row) => forHub(row, hubId)) : rows, cursor, next.length > count);
  }

  /**
   * A hub's rows as they may be stored: knowledge only, never over or instead of a row it cannot see, and what it was not
   * shown of a row stays as it was. No record is put in another's place or given a taken id, a note keeps every block it
   * had, and a hub removes no note but one of its own: any other is left out, to be counted.
   */
  private fromHub(rows: WireRow[], hubId: string): WireRow[] {
    // Looked up once a list, not once a row: the ids that are taken, and those this push takes.
    const taken = new Map<string, Set<unknown>>();
    const idsOf = (c: string) => {
      let ids = taken.get(c);
      if (!ids) taken.set(c, (ids = new Set(this.sql.all("SELECT CASE WHEN json_valid(v) THEN json_extract(v, '$.id') END AS id FROM shared WHERE c = ?", c).map((held) => held.id))));
      return ids;
    };
    return rows.flatMap((row) => {
      if (!Object.hasOwn(KNOWLEDGE_FIELDS, row.c)) throw new Refused();
      const held = this.sql.all('SELECT v FROM shared WHERE c = ? AND p = ?', row.c, row.p)[0]?.v as string | null | undefined;
      const old = (held ? parsed(held) : null) as Record<string, unknown> | null;
      // A row nobody can read is not a free place: it is left as it is, and the hub's row is named.
      if (held && !old) return [];
      if (held && !knowledgeOf(row.c, old)) throw new Refused();
      // A device row is its device's own.
      if (row.c === 'core.devices' && old && old.id !== hubId) throw new Refused();
      if (row.v === null) return row.c === 'notes' && !ofHub(old) ? [] : [row];
      const value = parsed(row.v) as Record<string, unknown> | null;
      if (!value || !knowledgeOf(row.c, value) || typeof value.id !== 'string') throw new Refused();
      if (row.c === 'core.devices' && value.id !== hubId) throw new Refused();
      // A hub is another program: whatever it sends is looked through for marks and for keys, whatever its fields.
      if (heldBack(row.c, value, row.v) || holdsKey(value)) return [];
      if (old) {
        if (old.id !== value.id || (row.c === 'notes' && !kept(old.blocks, value.blocks))) throw new Refused();
      } else {
        if (idsOf(row.c).has(value.id)) throw new Refused();
        idsOf(row.c).add(value.id);
      }
      // Only the person takes a mark off, on their own device: a hub that left it out has not.
      const merged = { ...noReason(row.c), ...(old ? fields(row.c, old, false) : {}), ...fields(row.c, value, true), ...(old?.private === true ? { private: true } : {}) };
      const v = JSON.stringify(merged);
      return row.c === 'notes' && merged.private === true && heldBack(row.c, merged, v) ? [] : [{ ...row, v }];
    });
  }

  private places(): Record<string, [number, number] | null> {
    return Object.fromEntries(HUB_LISTS.map((c) => {
      // Two lookups in the index, not a walk of the list: a hub asks twice a minute.
      const { low, high } = this.sql.all('SELECT (SELECT MIN(p) FROM shared WHERE c = ?) AS low, (SELECT MAX(p) FROM shared WHERE c = ?) AS high', c, c)[0] as { low: number | null; high: number | null };
      return [c, low === null || high === null ? null : [low, high]];
    }));
  }

  /** Puts one part aside until the last one. Parts left over by an earlier try or an earlier day go. */
  private stage(device: string, id: string, part: number, rows: WireRow[], now: number): void {
    this.sql.all('DELETE FROM shared_staged WHERE (device = ? AND (id <> ? OR part = ?)) OR day < ?', device, id, part, dayOf(now));
    // A part whose every row was left out has still come, or the push would never be whole.
    if (!rows.length) this.sql.all('INSERT INTO shared_staged (device, id, part, day) VALUES (?, ?, ?, ?)', device, id, part, dayOf(now));
    for (const { c, p, v, at } of rows) this.sql.all('INSERT INTO shared_staged (device, id, part, day, c, p, v, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', device, id, part, dayOf(now), c, p, v, Math.min(at ?? now, now));
  }

  /** Counts the writes before making them. False writes nothing. `most`: for a part that may not use the whole day. */
  spend(cost: number, now: number, most = MAX_DAY): boolean {
    const day = dayOf(now);
    const used = this.get('day') === day ? Number(this.get('writes')) : 0;
    if (used + cost > most) return false;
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
/** Only the values of these, and of a Cortex record, say whether they may be sent. */
const READ = ['mind.nodes', 'mind.edges', 'noteLinks'];

// A record from the PC's Cortex says whose words it is. What may not leave the PC is refused here too, by the same rule
// as its own (Cortex, src/sync/outbound.ts): only the owner's and AI records, private ones too, not redacted, not about
// a person and holding no key.
// Such a row is left out and counted by itself, so that the rest of the push goes through and no device keeps trying.
const HELD = 'held';
const PEOPLE = new Set('person persons people peoples contact contacts aboutpeople tao kontak'.split(' '));
export const aboutPeople = (text: string) => text.normalize('NFKD').replace(/[\p{M}\p{Cf}]/gu, '').toLowerCase().split(/[^\p{L}\p{N}]+/u).some((word) => PEOPLE.has(word));
/** A row the PC should have cleaned or kept: anything the key rule would change or doubts. */
const mayHoldKey = (text: string) => {
  const found = removeSecrets(text);
  return found.removed.length + found.unsure.length > 0;
};

/** Any text in it that the key rule would change or doubts. */
export const holdsKey = (value: unknown): boolean => (typeof value === 'string' ? mayHoldKey(value) : !!value && typeof value === 'object' && Object.values(value).some(holdsKey));

function staysOnPc(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(staysOnPc);
  if (!isObject(value)) return false;
  if ('author_role' in value || 'engram_id' in value) {
    const { author_role, redacted, tags, project_slug, content, title } = value;
    if ((author_role !== 'self' && author_role !== 'ai') || redacted !== false || typeof content !== 'string' || !Array.isArray(tags)) return true;
    const labels: unknown[] = [...tags, project_slug ?? ''];
    if (!labels.every((label) => typeof label === 'string')) return true;
    const frontMatter = /^\s*---[ \t]*\r?\n([\s\S]*?)(\r?\n---|$)/.exec(content)?.[1] ?? '';
    if (gate.privateStays && /^\s*private\s*:\s*true\s*$/im.test(frontMatter)) return true;
    if ([...(labels as string[]), frontMatter].some(aboutPeople)) return true;
    if ([typeof title === 'string' ? title : '', content, ...(labels as string[])].some(mayHoldKey)) return true;
  }
  return Object.values(value).some(staysOnPc);
}

/** A mark that keeps a record on the PC, wherever in it the mark stands and whatever else the record holds. */
function marked(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(marked);
  if (!isObject(value)) return false;
  const theirs = 'author_role' in value && value.author_role !== 'self' && value.author_role !== 'ai';
  return theirs || value.redacted === true || Boolean(value.private) || Object.values(value).some(marked);
}

/** The same, for a whole record: once the gate is open, a note's own private mark alone does not hold it, while it is short. */
function heldBack(c: string, value: unknown, v: string): boolean {
  if (c !== 'notes' || gate.privateStays || !isObject(value) || value.private !== true) return marked(value);
  return new TextEncoder().encode(v).length > PRIVATE_MAX || marked({ ...value, private: undefined });
}

/** A row's own checks. The record is parsed once, so that no spelling of a field name gets it past them. */
function readRow(value: unknown): WireRow | typeof HELD | null {
  if (!isObject(value)) return null;
  const { c, p, v, at } = value;
  if (!matches(c, LIST) || typeof p !== 'number' || !Number.isFinite(p) || (at !== undefined && !whole(at))) return null;
  // Also in bytes: a database row holds only so many, and three characters in four may be three bytes each.
  if (v !== null && !(typeof v === 'string' && v.length <= MAX_ROW && (v.length * 3 <= MAX_ROW || new TextEncoder().encode(v).length <= MAX_ROW))) return null;
  const row = { c, p, v, ...(at === undefined ? {} : { at }) };
  if (c === 'people' && !travel.people) return null;
  if (v === null) return row;
  let record: unknown;
  try {
    record = JSON.parse(v);
  } catch {
    // Nothing can read it, here or on a device. One that says it is Cortex's stays all the same.
    return c === 'people' || READ.includes(c) ? null : /author_role|engram_id/.test(v) ? HELD : row;
  }
  if (c === 'people') {
    if (!isObject(record) || isLocal(c, record)) return null;
    // The device takes keys out before it sends, and keeps what it cannot tell. Anything else is left out here.
    if (holdsKey(record)) return HELD;
  }
  if (staysOnPc(record)) return HELD;
  if (READ.includes(c) && isLocal(c, record)) return null;
  // A person the owner marked private is theirs to carry between their own devices.
  return c !== 'people' && heldBack(c, record, v) ? HELD : row;
}

/**
 * A request's body as it may be trusted, or null. A row that must stay on its device refuses the whole request; a Cortex
 * row that must stay on the PC is left out alone, and `refused` counts those.
 */
export function readRequest(value: unknown): Read | null {
  if (!isObject(value)) return null;
  const { device, epoch, since, version, kind, push } = value;
  if (!matches(device, DEVICE) || !(epoch === null || matches(epoch, DEVICE)) || !whole(since) || !whole(version)) return null;
  if (!(kind === undefined || kind === 'pc' || kind === 'phone' || kind === 'tablet')) return null;
  const request: Read = { device, epoch, since, version, ...(kind ? { kind } : {}) };
  if (push === undefined) return request;
  if (!isObject(push) || !whole(push.seq) || !Array.isArray(push.rows) || push.rows.length > MAX_PUSH_ROWS) return null;
  const rows = push.rows.map(readRow);
  if (rows.includes(null)) return null;
  const read = rows.filter((row) => row !== HELD) as WireRow[];
  if (read.length < rows.length) {
    request.refused = rows.length - read.length;
    request.refusedRows = (push.rows as WireRow[]).flatMap(({ c, p }, i): [string, number][] => (rows[i] === HELD ? [[c, p]] : []));
  }
  request.push = { seq: push.seq, rows: read };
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
  /** What the sender's session may sync, or null where it is not signed in. */
  scopeOf: (session: string) => Scope | null;
  shared: Shared;
  /** After a push was taken: the new head, and the device that sent it. */
  taken: (head: number, device: string) => void;
}

/** `POST /api/sync`. The session is looked at once the body is here, in the same turn as the exchange. */
export async function serveExchange(request: Request, { scopeOf, shared, taken }: Serving): Promise<Response> {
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
    const session = request.headers.get(SESSION_HEADER) ?? '';
    const scope = scopeOf(session);
    if (!scope) return refuse(401, 'Sign in first.');
    let value: unknown = null;
    try {
      value = JSON.parse(new TextDecoder().decode(sent));
    } catch {
      // Refused below.
    }
    const read = readRequest(value);
    if (!read) return refuse(400, 'That could not be read. A record may be too large to sync.');
    const result = shared.exchange(read, Date.now(), scope, hubIdOf(session));
    if (result.state === 'ok' && result.applied) taken(result.head, read.device);
    return answer(result);
  } catch (error) {
    if (error instanceof Refused) return refuse(403, 'A hub may write only knowledge.');
    // The error's own words may quote what was sent, so none of it is logged.
    console.error('Sync failed.');
    return refuse(500, 'Sync did not work. Try again.');
  }
}

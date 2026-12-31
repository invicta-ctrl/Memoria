// The light cards of what stays on the PC: kept beside the shared copy, never in it, so an app from before them never
// hears of them. Only a hub writes them; every signed-in device reads them (docs/sync/hub.md, section 6).
import { CARD_BATCH, CARD_ID, readCard, type Card, type CardGone, type CardsAnswer } from '../src/core/cards';
import { gate, MAX_DAY, type Scope } from '../src/core/shared';
import { aboutPeople, answer, holdsKey, SESSION_HEADER, type Shared, type Sql } from './sync';

const MAX_BODY = 1024 * 1024;
/** A row and its index entry, as `Shared` counts them. */
const COST = 2;
/** Cards stop at half of a day's writes, so that a long list of them never holds up the owner's own notes. */
const CARDS_DAY = MAX_DAY / 2;

interface Sent { cards: unknown[]; gone: string[] }
type Taken = { state: 'full' } | { epoch: string; cursor: number; taken: number; refused: string[] };

/** Why a well-formed card may still not be kept: the owner's mark, a person, or words that hold or may hold a key. */
const mayStay = (card: Card) => !(card.private && gate.privateStays) && ![card.space, ...card.tags].some(aboutPeople) && !holdsKey([card.id, card.title, card.space, card.snippet, card.tags, card.links]);

export class Cards {
  constructor(private readonly sql: Sql, private readonly shared: Shared) {
    // A removed card stays, with no value, so that a device that has it is told.
    sql.all('CREATE TABLE IF NOT EXISTS cards (id TEXT PRIMARY KEY, v TEXT, n INTEGER) WITHOUT ROWID');
    sql.all('CREATE INDEX IF NOT EXISTS cards_n ON cards (n)');
  }

  /** Part of starting over. The caller makes it one transaction with the rest. */
  erase(): void {
    this.sql.all('DELETE FROM cards');
  }

  private get head(): number {
    return Number(this.sql.all('SELECT IFNULL(MAX(n), 0) AS n FROM cards')[0]!.n);
  }

  /** All of it or, past the day's limit, none. A card that may not be kept also takes away the one that was there. */
  put({ cards, gone }: Sent, now = Date.now()): Taken {
    return this.sql.atomic(() => {
      const refused: string[] = [];
      const next = new Map<string, string | null>(gone.map((id) => [id, null]));
      for (const value of cards) {
        const card = readCard(value);
        const id = (value as { id: string }).id;
        const kept = card && mayStay(card) ? card : null;
        if (!kept) refused.push(id);
        next.set(id, kept && JSON.stringify(kept));
      }
      const changed = [...next].filter(([id, v]) => {
        const held = this.sql.all('SELECT v FROM cards WHERE id = ?', id)[0];
        return held ? held.v !== v : v !== null;
      });
      // What only takes cards away may use the rest of the day too.
      const most = changed.some(([, v]) => v !== null) ? CARDS_DAY : MAX_DAY;
      if (changed.length && !this.shared.spend(changed.length * COST, now, most)) return { state: 'full' };
      let head = this.head;
      for (const [id, v] of changed) this.sql.all('INSERT INTO cards (id, v, n) VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE SET v = excluded.v, n = excluded.n', id, v, (head += 1));
      return { epoch: this.shared.epoch, cursor: head, taken: cards.length - refused.length, refused };
    });
  }

  /** One page of what changed since. Another copy's number, or one from ahead, starts from the beginning. */
  page(since: number, epoch: string): CardsAnswer {
    const head = this.head;
    const from = epoch === this.shared.epoch && since <= head ? since : 0;
    const rows = this.sql.all('SELECT id, v, n FROM cards WHERE n > ? ORDER BY n LIMIT ?', from, CARD_BATCH + 1);
    const page = rows.slice(0, CARD_BATCH);
    const cards = page.map(({ id, v }): Card | CardGone => {
      const card = v === null ? null : (JSON.parse(String(v)) as Card);
      // Closing the gate again also hides what came while it was open.
      return card && !(card.private && gate.privateStays) ? card : { id: String(id), gone: true };
    });
    return { epoch: this.shared.epoch, cursor: page.length ? Number(page.at(-1)!.n) : head, more: rows.length > page.length, cards };
  }
}

/** What a hub sent, or null where any entry could not even be named in an answer. */
function readSent(value: unknown): Sent | null {
  if (typeof value !== 'object' || value === null) return null;
  const { cards, gone } = value as Record<string, unknown>;
  if (!Array.isArray(cards) || !Array.isArray(gone) || cards.length + gone.length > CARD_BATCH) return null;
  if (!cards.every((card) => typeof card?.id === 'string' && card.id.length <= 200) || !gone.every((id) => typeof id === 'string' && CARD_ID.test(id))) return null;
  return { cards, gone };
}

/** `/api/cards`, as the Durable Object answers it. The session is looked at once the body is here. */
export async function serveCards(request: Request, { scopeOf, cards }: { scopeOf: (session: string) => Scope | null; cards: Cards }): Promise<Response> {
  const refuse = (status: number, message: string) => answer({ message }, status);
  const session = request.headers.get(SESSION_HEADER) ?? '';
  try {
    if (request.method === 'GET') {
      if (!scopeOf(session)) return refuse(401, 'Sign in first.');
      const query = new URL(request.url).searchParams;
      const since = Number(query.get('since') ?? 0);
      return Number.isSafeInteger(since) && since >= 0 ? answer(cards.page(since, query.get('epoch') ?? '')) : refuse(400, 'That could not be read.');
    }
    const tooLarge = Number(request.headers.get('Content-Length') ?? 0) > MAX_BODY;
    // Read and dropped first: refusing with it unread can cut the connection before the answer arrives.
    if (tooLarge) await request.body?.pipeTo(new WritableStream()).catch(() => undefined);
    const body = tooLarge ? null : await request.arrayBuffer();
    const scope = scopeOf(session);
    if (!scope) return refuse(401, 'Sign in first.');
    if (scope === 'pocket') return refuse(403, 'Only a hub sends cards.');
    let sent: Sent | null = null;
    try {
      if (body && body.byteLength <= MAX_BODY) sent = readSent(JSON.parse(new TextDecoder().decode(body)));
    } catch {
      // Refused below.
    }
    return sent ? answer(cards.put(sent)) : refuse(400, 'Those cards could not be read, or are too many at once.');
  } catch {
    // The error's own words may quote what was sent, so none of it is logged.
    console.error('Cards failed.');
    return refuse(500, 'That did not work. Try again.');
  }
}

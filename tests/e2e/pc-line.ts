// A PC that Memoria's tests can hold: it pairs, sends a made-up map and answers the questions put to it over its own
// line, as Astral Brain does (docs/sync/hub.md, sections 7 and 8).
import type { Page } from '@playwright/test';

const day = (n: number) => `2026-12-${String((n % 28) + 1).padStart(2, '0')}`;
const AREAS = ['Orchard', 'Boat shed', 'Night school'];

/** `each` topics in each of three made-up areas, and the links between them. */
export function madeUpMap(each = 8) {
  const topics = AREAS.flatMap((area, a) => [
    { id: `area:${area}`, name: area, kind: 'area', notes: 40 + a, last: day(a) },
    ...Array.from({ length: each }, (_, i) => ({ id: `${i < 3 ? 'project' : 'subject'}:${area}/${i}`, name: `${area} ${i < 3 ? 'plan' : 'topic'} ${i + 1}`, kind: i < 3 ? 'project' : 'subject', in: `area:${area}`, notes: i + 1, last: day(i) })),
  ]);
  const inner = topics.filter((t) => t.kind !== 'area');
  const links = inner.flatMap((t, i) => [[t.id, inner[(i + 1) % inner.length]!.id, 2], ...(i % 3 ? [] : [[t.id, inner[(i * 7 + 5) % inner.length]!.id, 1]])]).filter(([a, b]) => a !== b);
  const now = Date.now();
  const living = [{ space: 'Orchard', project: 'Orchard plan 1', last: now - 3_600_000, files: [{ name: 'pruning.md', last: now - 3_600_000, edited: true }, { name: 'trees.csv', last: now - 7_200_000, edited: false }] }];
  return { topics: [...topics, { id: 'tag:harvest', name: 'harvest', kind: 'tag', notes: 2, last: day(3) }], links, living };
}

const note = (n: number) => ({ engram_id: `eng_${String(n).padStart(26, '0')}`, title: `Made-up note ${n}`, snippet: 'The first made-up words.', created_at: '2026-12-20T08:00:00.000Z', author_role: n % 2 ? 'self' : 'ai', space_name: 'Orchard', subproject: 'Orchard plan 1', private: n === 3, ...(n === 2 ? { memoria: `card:${CARD.id}` } : {}) });
/** One made-up chat, whose light card is sent and whose whole text is on the PC. */
export const CARD = { id: `card-${'a1'.repeat(12)}`, kind: 'chat', title: 'Made-up talk about ladders', date: '2026-12-21', space: 'Orchard', tags: ['Orchard plan 1', 'harvest'], links: [], snippet: 'The first made-up words.', author: 'self', bytes: 182_044 };
export const WORDS = 'These made-up words are only on the PC.';

/** What the PC says to a question. */
export function madeUpAnswer(ask: { do: string; from?: number | string; id?: string; part?: string }): string {
  if (ask.do === 'notes') return `ok\n${JSON.stringify({ notes: Array.from({ length: Math.min(50, 60 - Number(ask.from ?? 0)) }, (_, i) => note(i + 1 + Number(ask.from ?? 0))), total: 60 })}`;
  // The whole map in two pages, by name alone, as the PC's own window reads it.
  if (ask.do === 'map' && ask.part === 'notes') {
    const rows = Array.from({ length: 60 }, (_, i) => note(i + 1)).map(({ snippet: _, title, ...one }) => ({ ...one, display_title: title }));
    return `ok\n${JSON.stringify(ask.from ? { nodes: rows.slice(40), next_cursor: null } : { nodes: rows.slice(0, 40), next_cursor: '["made-up place"]' })}`;
  }
  if (ask.do === 'map') return `ok\n${JSON.stringify({ edges: Array.from({ length: 30 }, (_, i) => ({ from: note(i + 2).engram_id, to: note(1).engram_id, weight: 1, kind: 'x' })), next_cursor: null })}`;
  if (ask.do === 'active') return `ok\n${JSON.stringify({ projects: [{ space: 'Orchard', project: 'Orchard plan 1', last: Date.now(), files: [{ name: 'ladder.md', last: Date.now(), edited: true }] }], recent: [{ at: Date.now(), agent: 'An agent', action: 'edit', name: 'ladder.md', space: 'Orchard', project: 'Orchard plan 1' }] })}`;
  if (ask.do === 'search') return `ok\n${JSON.stringify({ hits: [note(7)] })}`;
  return `ok\n${JSON.stringify({ ...note(ask.id === CARD.id ? 2 : 1), text: WORDS, tags: ['harvest', 'layer:x'], links: [note(2)] })}`;
}

/** Node's own WebSocket takes headers and sends no Origin. */
const Socket = WebSocket as unknown as new (url: string, options: { headers: Record<string, string> }) => WebSocket;

export async function pair(page: Page, url: string) {
  const { code } = await page.evaluate(async () => (await fetch('/api/hubs', { method: 'POST' })).json() as Promise<{ code: string }>);
  const { token, id } = (await (await fetch(`${url}/api/session`, { method: 'POST', headers: { 'X-Memoria-Client': 'hub', 'Content-Type': 'application/json' }, body: JSON.stringify({ pair: code, name: 'Made-up Brain' }) })).json()) as { token: string; id: string };
  const headers = { Authorization: `Bearer ${token}`, 'X-Memoria-Client': 'hub' };
  const asked: { do: string }[] = [];
  return {
    id,
    headers,
    asked,
    sendCards: (cards: object[]) => fetch(`${url}/api/cards`, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ cards, gone: [] }) }),
    sendMap: (map: object) => fetch(`${url}/api/map`, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(map) }),
    /** The PC comes on. Resolves with its line, or null where Memoria refuses it. */
    on: (answer = madeUpAnswer) => new Promise<WebSocket | null>((resolve) => {
      const line = new Socket(`${url.replace('http', 'ws')}/api/hub/live`, { headers });
      line.onopen = () => resolve(line);
      line.onerror = () => resolve(null);
      line.onmessage = ({ data }) => {
        if (data === 'pong') return;
        const { n, ask } = JSON.parse(String(data)) as { n: string; ask: { do: string } };
        asked.push(ask);
        line.send(`${n} ${answer(ask)}`);
      };
    }),
  };
}

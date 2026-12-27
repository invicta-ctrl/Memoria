// The turns of one page's update, as plain functions: what it is about now, the next thing to send and what to do with
// the answer. The updater drives them; nothing here touches the network or storage.
import { once } from './apply';
import { checkAnswer } from './check';
import type { LivingCommand } from './commands';
import { passagesFor, unread } from './match';
import { buildRequest, type Built } from './request';
import { readAll, type Readable, type SourceStore } from './sources';
import type { LivingPage, LivingState, Passage } from './types';
import type { ReviseAnswer } from './wire';

/** Every passage that may be read now, and every quoted one that is gone: its source says so and it is not there. */
export async function readSources(stores: SourceStore[], living: LivingState) {
  const sources = await readAll(stores);
  const there = new Set(sources.flatMap((s) => s.passages.map((p) => p.id)));
  const quoted = [...living.lines.flatMap((l) => [...l.quotes, ...(l.disagrees?.quotes ?? [])]), ...living.pages.flatMap((p) => p.aside ?? [])];
  const gone = [...new Set(quoted.filter((q) => !there.has(q.id) && stores.some((s) => q.source.startsWith(s.prefix) && s.knows(q.source))).map((q) => q.id))];
  return { sources, gone };
}

/** The offline turn, which needs no model: what is gone goes, marked lines are copied and exact copies attach. */
export const refreshOf = (page: LivingPage, sources: Readable[], gone: string[]): LivingCommand => ({ type: 'living.refresh', pageId: page.id, passages: passagesFor(page, sources), gone });

/** How many of the page's passages are still to be read, counting exact copies once. */
export const waiting = (page: LivingPage, sources: Readable[]): Passage[] => once(unread(page, passagesFor(page, sources)));

export const nextRequest = (page: LivingPage, living: LivingState, sources: Readable[], isPrivate: (source: string) => boolean): Built | null =>
  buildRequest(page, living.lines, waiting(page, sources), isPrivate);

/** null when the answer changes nothing and the passage is still to be read. */
export function answerCommand(answer: ReviseAnswer, built: Built, page: LivingPage, living: LivingState, owner: string[]): LivingCommand | null {
  if (answer.state === 'aside') return { type: 'living.apply', pageId: page.id, steps: [], read: [], aside: built.news };
  if (answer.state !== 'done') return null;
  const checked = checkAnswer({ steps: answer.steps }, built, page, living.lines, owner, answer.careful);
  return checked && { type: 'living.apply', pageId: page.id, steps: checked.steps, read: built.news.map((p) => p.id) };
}

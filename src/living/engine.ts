// The turns of one page's update, as plain functions: what it is about now, the next thing to send and what to do with
// the answer. The updater drives them; nothing here touches the network or storage. At the end, what the updater and
// the screens say to each other.
import { useSyncExternalStore } from 'react';
import { foldName, notesIn, topicNames } from '../core/topics';
import type { AppData } from '../core/types';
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

type Subjects = Pick<AppData, 'notes' | 'topics' | 'noteLinks' | 'people' | 'focus'>;

/**
 * The page as its subject is now. A topic may have been renamed, given other names or merged into another since the
 * page was made: it goes by the topic's names, found again by its own title when the topic was merged away.
 */
export function live(page: LivingPage, data: Subjects): LivingPage {
  if (page.kind !== 'topic') return page;
  const title = foldName(page.title);
  const topic = data.topics.find((t) => t.id === page.ref) ?? data.topics.find((t) => topicNames(t).some((n) => foldName(n) === title));
  if (!topic) return page;
  return { ...page, ref: topic.id, title: topic.name, names: [...new Set([...topic.also, ...page.names])] };
}

/** What a page is about: the passages of the notes joined to its subject, and of the sources that name it. */
export function pagePassages(page: LivingPage, data: Subjects, sources: Readable[]): Passage[] {
  const now = live(page, data);
  const key = now.kind === 'tag' ? `tag:${now.title.toLowerCase()}` : now.ref && now.kind !== 'question' ? `${now.kind}:${now.ref}` : undefined;
  return passagesFor(now, sources, key ? new Set(notesIn(data as AppData, key).map((note) => `note:${note.id}`)) : undefined);
}

/** The offline turn, which needs no model: what is gone goes, marked lines are copied and exact copies attach. */
export const refreshOf = (page: LivingPage, data: Subjects, sources: Readable[], gone: string[]): LivingCommand => ({ type: 'living.refresh', pageId: page.id, passages: pagePassages(page, data, sources), gone });

/** How many of the page's passages are still to be read, counting exact copies once. */
export const waiting = (page: LivingPage, data: Subjects, sources: Readable[]): Passage[] => once(unread(page, pagePassages(page, data, sources)));

export const nextRequest = (page: LivingPage, data: Subjects & { living: LivingState }, sources: Readable[], isPrivate: (source: string) => boolean): Built | null =>
  buildRequest(live(page, data), data.living.lines, waiting(page, data, sources), isPrivate);

/** null when the answer changes nothing and the passage is still to be read. */
export function answerCommand(answer: ReviseAnswer, built: Built, page: LivingPage, living: LivingState, owner: string[]): LivingCommand | null {
  if (answer.state === 'aside') return { type: 'living.apply', pageId: page.id, steps: [], read: [], aside: built.news };
  if (answer.state !== 'done') return null;
  const checked = checkAnswer({ steps: answer.steps }, built, page, living.lines, owner, answer.careful);
  return checked && { type: 'living.apply', pageId: page.id, steps: checked.steps, read: built.news.map((p) => p.id) };
}

/** Why the last update stopped short. */
export type Problem = 'offline' | 'signed-out' | 'full' | 'busy' | 'off' | 'failed';

export interface Status {
  /** The page being updated now. */
  running?: string;
  problem?: Problem;
}

let status: Status = {};
const listeners = new Set<() => void>();
const asked = new Set<(pageId: string) => void>();

export function setStatus(next: Status): void {
  status = next;
  for (const listener of listeners) listener();
}

export const getStatus = () => status;

export const useStatus = (): Status =>
  useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, getStatus);

/** "Update now". */
export const askUpdate = (pageId: string) => {
  for (const listener of asked) listener(pageId);
};

export const onAsked = (listener: (pageId: string) => void) => {
  asked.add(listener);
  return () => void asked.delete(listener);
};

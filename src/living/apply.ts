// Changing a page's saved lines, with history. Pure: the commands call these, and every rule that protects a line is
// held here again, because a page may have changed while the model was writing.
import { extract, type Extracted } from './extract';
import { unsupported } from './facts';
import { hash, textKey } from './sources';
import { authorOf, MAX_CHANGES, MAX_COPIED, MAX_LINES, MAX_QUOTES, type Change, type Line, type LivingPage, type LivingState, type Passage, type Step } from './types';

export interface Ctx {
  at: string;
  newId: (prefix: string) => string;
  /** A source that may not be read: a private note. */
  isPrivate: (source: string) => boolean;
}

type Touched = Change['lines'];

/** Puts the new states in place of the old, records the change and keeps the last MAX_CHANGES of the page. */
function commit(living: LivingState, pageId: string, touched: Touched, ctx: Ctx, by: Change['by'], why: Passage[] = []): LivingState {
  if (!touched.length) return living;
  const after = new Map(touched.map((t) => [t.id, t.after]));
  const known = new Set(living.lines.map((l) => l.id));
  const lines = [
    ...living.lines.flatMap((line) => (after.has(line.id) ? (after.get(line.id) ?? []) : line)),
    ...touched.flatMap((t) => (t.after && !known.has(t.id) ? [t.after] : [])),
  ];
  const change: Change = { id: ctx.newId('change'), pageId, at: ctx.at, by, why, lines: touched };
  const mine = [...living.changes.filter((c) => c.pageId === pageId), change].slice(-MAX_CHANGES);
  const kept = new Set(mine);
  const changes = [...living.changes, change].filter((c) => c.pageId !== pageId || kept.has(c));
  const pages = living.pages.map((p) => (p.id === pageId ? { ...p, updatedAt: ctx.at } : p));
  return { pages, lines, changes };
}

const withRead = (living: LivingState, pageId: string, read: string[]): LivingState => ({
  ...living,
  pages: living.pages.map((p) => (p.id === pageId ? { ...p, read: [...new Set([...p.read, ...read])] } : p)),
});

/** Applies checked steps to one page, and remembers the passages they were checked against. */
export function applySteps(living: LivingState, pageId: string, steps: Step[], read: string[], ctx: Ctx): LivingState {
  if (!living.pages.some((p) => p.id === pageId)) return living;
  const own = new Map(living.lines.filter((l) => l.pageId === pageId && !l.removed).map((l) => [l.id, l]));
  const touched: Touched = [];
  const why = new Map<string, Passage>();
  let marked: LivingState = living;
  let count = own.size;
  for (const step of steps) {
    const quotes = step.quotes.filter((q) => !ctx.isPrivate(q.source));
    // A step that rested on a note made private meanwhile is not taken at all.
    if (!quotes.length || quotes.length !== step.quotes.length) continue;
    const line = step.do === 'add' ? undefined : own.get(step.lineId);
    if (step.do !== 'add' && (!line || touched.some((t) => t.id === line.id))) continue;
    if (step.do === 'disagree') {
      marked = { ...marked, lines: marked.lines.map((l) => (l.id === line!.id ? { ...l, disagrees: { text: step.text, quotes } } : l)) };
      continue;
    }
    // Only the model's own lines are rewritten, and the line may have become Earl's since it was sent.
    if (line && line.by !== 'ai') continue;
    if (step.do === 'add') {
      if (count >= MAX_LINES) continue;
      count += 1;
      const made: Line = { id: ctx.newId('line'), pageId, section: step.section, text: step.text, by: 'ai', changedAt: ctx.at, quotes };
      touched.push({ id: made.id, before: null, after: made });
    } else if (step.do === 'revise') {
      const { disagrees: _, ...rest } = line!;
      touched.push({ id: line!.id, before: line!, after: { ...rest, section: step.section, text: step.text, quotes, changedAt: ctx.at } });
    } else {
      count -= 1;
      touched.push({ id: line!.id, before: line!, after: null });
    }
    // What caused it: the new passages.
    for (const q of quotes) if (read.includes(q.id)) why.set(q.id, q);
  }
  return withRead(commit(marked, pageId, touched, ctx, 'ai', [...why.values()]), pageId, read);
}

/**
 * Takes passages that are gone, or that became private, out of every page. A line with none left is retired, as is one
 * whose facts the rest no longer hold, and what else it rested on is read again. A line of Earl's stays.
 */
export function sweep(living: LivingState, gone: (passage: Passage) => boolean, ctx: Ctx, names: (page: LivingPage) => string[] = (p) => [p.title, ...p.names]): LivingState {
  const lost = (p: Passage) => ctx.isPrivate(p.source) || gone(p);
  let next = living;
  for (const page of living.pages) {
    const touched: Touched = [];
    const quiet = new Map<string, Line>();
    const again = new Set<string>();
    for (const line of next.lines) {
      if (line.pageId !== page.id) continue;
      const secret = line.quotes.some((q) => ctx.isPrivate(q.source));
      let now = line;
      if (line.disagrees?.quotes.some(lost)) {
        const { disagrees: _, ...rest } = now;
        now = rest;
      }
      if (!line.quotes.some(lost)) {
        if (now !== line) quiet.set(line.id, now);
        continue;
      }
      const quotes = line.quotes.filter((q) => !lost(q));
      if (line.removed) {
        // Its ids are still what keeps it away; a private note's words are not kept with it.
        if (secret) quiet.set(line.id, { ...now, quotes: line.quotes.map((q) => (ctx.isPrivate(q.source) ? { ...q, text: '' } : q)).filter((q) => ctx.isPrivate(q.source) || !gone(q)) });
      } else if (line.by === 'rule' && quotes.length) {
        // Copied words still stand in the passages that are left.
        quiet.set(line.id, { ...now, quotes });
      } else if (line.by === 'me') {
        quiet.set(line.id, { ...now, quotes, ...(secret ? { held: true } : {}) });
      } else if (secret || !quotes.length || unsupported(line.text, quotes, names(page))) {
        touched.push({ id: line.id, before: line, after: null });
        for (const q of quotes) again.add(q.id);
      } else quiet.set(line.id, { ...now, quotes });
    }
    const forget = (id: string) => again.has(id) || next.lines.some((l) => l.pageId === page.id && l.quotes.some((q) => q.id === id && lost(q)));
    const read = page.read.filter((id) => !forget(id) && !ctx.isPrivate(id.slice(0, id.lastIndexOf(':'))));
    if (quiet.size) next = { ...next, lines: next.lines.map((l) => quiet.get(l.id) ?? l) };
    next = commit(next, page.id, touched, ctx, 'source');
    const aside = page.aside?.filter((a) => !lost(a));
    if (read.length !== page.read.length || aside?.length !== page.aside?.length) next = change(next, page.id, (p) => ({ ...p, read, ...(p.aside ? { aside } : {}) }));
  }
  return next;
}

/**
 * Brings a page's copied lines in step with what its passages mark. `passages` are all the page is about, oldest first.
 * A later mark wins, so a box ticked in a newer note moves its line. Earl's corrections and "Not this" hold.
 */
export function copyLines(living: LivingState, pageId: string, passages: Passage[], ctx: Ctx): LivingState {
  const marked = new Map<string, Extracted & { quotes: Passage[] }>();
  // Nothing from a passage that was left out, nor from a copy of it, until Earl says to use it.
  const out = new Set(living.pages.find((p) => p.id === pageId)?.aside?.map((a) => textKey(a.id)));
  for (const found of extract(passages.filter((p) => !ctx.isPrivate(p.source) && !out.has(textKey(p.id))))) {
    const quotes = [...(marked.get(found.key)?.quotes ?? []).filter((q) => q.id !== found.quote.id), found.quote].slice(-MAX_QUOTES);
    // Kept in the order last said, so the newest are the ones that fit.
    marked.delete(found.key);
    marked.set(found.key, { ...found, quotes });
  }
  const own = living.lines.filter((l) => l.pageId === pageId);
  const held = own.filter((l) => l.by !== 'rule' || l.removed);
  const free = [...marked.values()].filter(
    ({ key, quote }) => !held.some((l) => l.key === key && (l.removed ? l.quotes.some((q) => q.id === quote.id) : true)),
  );
  const room = Math.max(0, Math.min(MAX_COPIED, MAX_LINES - own.filter((l) => !l.removed && l.by !== 'rule').length));
  const wanted = new Map((room ? free.slice(-room) : []).map((found) => [found.key, found]));
  const touched: Touched = [];
  const why = new Map<string, Passage>();
  for (const line of own.filter((l) => l.by === 'rule' && !l.removed)) {
    const found = wanted.get(line.key!);
    wanted.delete(line.key!);
    if (!found) touched.push({ id: line.id, before: line, after: null });
    else if (found.text !== line.text || found.section !== line.section || found.done !== Boolean(line.done)) {
      const { done: _, ...rest } = line;
      touched.push({ id: line.id, before: line, after: { ...rest, section: found.section, text: found.text, ...(found.done ? { done: true } : {}), quotes: found.quotes, changedAt: ctx.at } });
      why.set(found.quote.id, found.quote);
    }
  }
  for (const { section, text, done, key, quote, quotes } of wanted.values()) {
    const made: Line = { id: ctx.newId('line'), pageId, section, text, by: 'rule', key, ...(done ? { done } : {}), changedAt: ctx.at, quotes };
    touched.push({ id: made.id, before: null, after: made });
    why.set(quote.id, quote);
  }
  return commit(living, pageId, touched, ctx, 'source', [...why.values()]);
}

/**
 * An exact copy of something already read is not sent again. A copy of what a line rests on is one more source for it.
 * `passages` are all the page is about.
 */
export function attachRepeats(living: LivingState, pageId: string, passages: Passage[]): LivingState {
  const page = living.pages.find((p) => p.id === pageId);
  if (!page) return living;
  const read = new Set(page.read);
  // The same words from another kind of writer are news.
  const said = (p: Passage) => `${p.by}:${textKey(p.id)}`;
  const known = new Set(passages.filter((p) => read.has(p.id)).map(said));
  const fresh = passages.filter((p) => !read.has(p.id));
  const more = new Map<string, Line>();
  const done: string[] = [];
  for (const passage of fresh) {
    const key = textKey(passage.id);
    let cited = false;
    for (const line of living.lines) {
      if (line.pageId !== pageId || line.removed) continue;
      const current = more.get(line.id) ?? line;
      // Only a copy of a passage already read: the one a line was just copied from is still to be read.
      if (authorOf(current) !== passage.by || !current.quotes.some((q) => q.id !== passage.id && read.has(q.id) && textKey(q.id) === key)) continue;
      cited = true;
      if (current.quotes.length < MAX_QUOTES && !current.quotes.some((q) => q.id === passage.id)) more.set(line.id, { ...current, quotes: [...current.quotes, passage] });
    }
    if (cited || known.has(said(passage))) done.push(passage.id);
  }
  if (!done.length) return living;
  return withRead(more.size ? { ...living, lines: living.lines.map((l) => more.get(l.id) ?? l) } : living, pageId, done);
}

/** Of passages that say exactly the same, the first. The others attach once it is read. */
export function once(passages: Passage[]): Passage[] {
  const seen = new Set<string>();
  return passages.filter((p) => !seen.has(`${p.by}:${textKey(p.id)}`) && seen.add(`${p.by}:${textKey(p.id)}`));
}

const change = (living: LivingState, pageId: string, to: (page: LivingPage) => LivingPage): LivingState => ({ ...living, pages: living.pages.map((p) => (p.id === pageId ? to(p) : p)) });

/** Keeps passages the server would not give to the writing model, so Earl can see them. They count as read. */
export const setAside = (living: LivingState, pageId: string, passages: Passage[], ctx: Pick<Ctx, 'isPrivate'>): LivingState => {
  const out = new Set(passages.map((p) => textKey(p.id)));
  // A line copied from it before the check ran goes with it.
  const lines = living.lines.filter((l) => !(l.pageId === pageId && l.by === 'rule' && !l.removed && l.quotes.every((q) => out.has(textKey(q.id)))));
  return change({ ...living, lines }, pageId, (page) => {
    const aside = passages.filter((p) => !ctx.isPrivate(p.source));
    return {
      ...page,
      aside: [...(page.aside ?? []).filter((a) => !aside.some((p) => p.id === a.id)), ...aside].slice(-20),
      read: [...new Set([...page.read, ...passages.map((p) => p.id)])],
    };
  });
};

/** "Use it": the passage is sent again, and may add lines. */
export const useAside = (living: LivingState, pageId: string, passageId: string): LivingState =>
  change(living, pageId, (page) => ({
    ...page,
    aside: page.aside?.filter((a) => a.id !== passageId),
    // The exact words he read, so an edited passage is asked about again.
    trusted: [...(page.trusted ?? []), ...(page.aside?.filter((a) => a.id === passageId).map((a) => hash(a.text)) ?? [])],
    read: page.read.filter((id) => id !== passageId),
  }));

const lineOf = (living: LivingState, lineId: string) => living.lines.find((l) => l.id === lineId && !l.removed);

/** Earl's correction: the line is his from now on. */
export function correct(living: LivingState, lineId: string, text: string, ctx: Ctx): LivingState {
  const line = lineOf(living, lineId);
  if (!line) return living;
  const { disagrees: _, ...rest } = line;
  return commit(living, line.pageId, [{ id: lineId, before: line, after: { ...rest, text, by: 'me', changedAt: ctx.at } }], ctx, 'me');
}

/** "Not this". The line stays as a marker, so it does not come back from the same passages. */
export function remove(living: LivingState, lineId: string, ctx: Ctx): LivingState {
  const line = lineOf(living, lineId);
  if (!line) return living;
  const { disagrees: _, ...rest } = line;
  return commit(living, line.pageId, [{ id: lineId, before: line, after: { ...rest, removed: true, changedAt: ctx.at } }], ctx, 'me');
}

/** Earl's answer where a newer passage disagrees with a line of his. */
export function choose(living: LivingState, lineId: string, use: 'mine' | 'newer', ctx: Ctx): LivingState {
  const line = lineOf(living, lineId);
  if (!line?.disagrees) return living;
  const { disagrees, ...rest } = line;
  if (use === 'mine') return { ...living, lines: living.lines.map((l) => (l.id === lineId ? rest : l)) };
  const after: Line | null = disagrees.text ? { ...rest, text: disagrees.text, quotes: disagrees.quotes, by: 'ai', changedAt: ctx.at } : null;
  return commit(living, line.pageId, [{ id: lineId, before: line, after }], ctx, 'me', disagrees.quotes);
}

/** The page as it was before a change: that change and every later one is taken back, as a change of its own. */
export function putBack(living: LivingState, changeId: string, ctx: Ctx): LivingState {
  const change = living.changes.find((c) => c.id === changeId);
  if (!change) return living;
  const history = living.changes.filter((c) => c.pageId === change.pageId);
  const was = new Map<string, Line | null>();
  for (const later of history.slice(history.indexOf(change)).reverse()) for (const { id, before } of later.lines) was.set(id, before);
  const now = new Map(living.lines.filter((l) => l.pageId === change.pageId).map((l) => [l.id, l]));
  const touched: Touched = [];
  for (const [id, then] of was) {
    let after = then;
    if (after) {
      // A note made private since is not quoted again.
      const quotes = after.quotes.filter((q) => !ctx.isPrivate(q.source));
      if (quotes.length !== after.quotes.length) after = after.by === 'me' ? { ...after, quotes, held: true } : null;
    }
    const before = now.get(id) ?? null;
    if (JSON.stringify(before) !== JSON.stringify(after)) touched.push({ id, before, after });
  }
  return commit(living, change.pageId, touched, ctx, 'me');
}

// The commands of living notes. They change `data.living` and nothing else: no note, task or person is touched.
import type { CommandContext, CommandErrorCode } from '../core/commands';
import type { AppData } from '../core/types';
import { applySteps, attachRepeats, choose, copyLines, correct, putBack, remove, setAside, sweep, useAside, type Ctx } from './apply';
import { tidy } from './check';
import type { LivingState, PageKind, Passage, Step } from './types';

export type LivingCommand =
  /** A page about one thing. Asked for again, the one there is opens. */
  | { type: 'living.create'; kind: PageKind; title: string; ref?: string; names?: string[] }
  | { type: 'living.rename'; pageId: string; title: string }
  | { type: 'living.pause'; pageId: string; paused: boolean }
  /** The page and its history go. Its sources stay. */
  | { type: 'living.delete'; pageId: string }
  /** Earl's correction: the line is his from now on. */
  | { type: 'living.correct'; lineId: string; text: string }
  /** "Not this". */
  | { type: 'living.remove'; lineId: string }
  /** Where a newer passage disagrees with a line of Earl's. */
  | { type: 'living.choose'; lineId: string; use: 'mine' | 'newer' }
  /** The page as it was before that change. */
  | { type: 'living.putBack'; changeId: string }
  | { type: 'living.seen'; pageId: string }
  /** "Use it", for a passage that was left out. */
  | { type: 'living.use'; pageId: string; passageId: string }
  /**
   * The updater's offline pass, with no model: `passages` are all the page is about now, `gone` the ids of passages it
   * quotes that are no longer there. A paused page is given no passages, so it only loses what is gone.
   */
  | { type: 'living.refresh'; pageId: string; passages?: Passage[]; gone: string[] }
  /** The updater's answer for one new passage: checked steps, or the passage set aside. */
  | { type: 'living.apply'; pageId: string; steps: Step[]; read: string[]; aside?: Passage[] };

type Outcome = { data: AppData; id?: string } | { code: CommandErrorCode; message: string };

const KINDS: PageKind[] = ['topic', 'project', 'person', 'tag', 'question'];
const TITLE_CHARS = 200;
const gonePage: Outcome = { code: 'not_found', message: 'That page no longer exists.' };
const goneLine: Outcome = { code: 'not_found', message: 'That line is no longer on the page.' };

/** A note that is private, or gone, may not be quoted. Other sources are their store's to guard. */
const unreadable = (data: AppData) => {
  const open = new Set(data.notes.filter((n) => !n.private).map((n) => `note:${n.id}`));
  return (source: string) => source.startsWith('note:') && !open.has(source);
};

/** Takes a note's words out of every page, at once. */
export function keepOut(data: AppData, noteId: string, ctx: CommandContext): AppData {
  const source = `note:${noteId}`;
  const living = sweep(data.living, () => false, { at: ctx.now.toISOString(), newId: ctx.newId, isPrivate: (s) => s === source });
  return { ...data, living };
}

export function changeLiving(data: AppData, command: LivingCommand, ctx: CommandContext): Outcome {
  const { living } = data;
  const how: Ctx = { at: ctx.now.toISOString(), newId: ctx.newId, isPrivate: unreadable(data) };
  const to = (next: LivingState, id?: string): Outcome => ({ data: next === living ? data : { ...data, living: next }, ...(id ? { id } : {}) });
  const page = 'pageId' in command ? living.pages.find((p) => p.id === command.pageId) : undefined;
  if ('pageId' in command && !page) return gonePage;
  const line = 'lineId' in command ? living.lines.find((l) => l.id === command.lineId && !l.removed) : undefined;
  if ('lineId' in command && !line) return goneLine;

  switch (command.type) {
    case 'living.create': {
      const title = command.title.trim().slice(0, TITLE_CHARS);
      if (!title || !KINDS.includes(command.kind)) return { code: 'invalid', message: 'Name what the page is about.' };
      const there = living.pages.find((p) => p.kind === command.kind && (command.ref ? p.ref === command.ref : p.title.toLowerCase() === title.toLowerCase()));
      if (there) return to(living, there.id);
      const id = ctx.newId('page');
      const names = (command.names ?? []).map((n) => n.trim()).filter(Boolean).slice(0, 12);
      return to({ ...living, pages: [...living.pages, { id, kind: command.kind, title, ...(command.ref ? { ref: command.ref } : {}), names, createdAt: how.at, read: [] }] }, id);
    }
    case 'living.rename': {
      const title = command.title.trim().slice(0, TITLE_CHARS);
      if (!title) return { code: 'invalid', message: 'Name what the page is about.' };
      return to({ ...living, pages: living.pages.map((p) => (p === page ? { ...p, title } : p)) }, page!.id);
    }
    case 'living.pause': {
      const { paused: _, ...rest } = page!;
      return to({ ...living, pages: living.pages.map((p) => (p === page ? (command.paused ? { ...rest, paused: true } : rest) : p)) }, page!.id);
    }
    case 'living.delete': {
      const other = <T extends { pageId: string }>(row: T) => row.pageId !== page!.id;
      return to({ pages: living.pages.filter((p) => p !== page), lines: living.lines.filter(other), changes: living.changes.filter(other) });
    }
    case 'living.correct': {
      const text = tidy(command.text);
      if (!text) return { code: 'invalid', message: 'Write the line first.' };
      return to(text === line!.text ? living : correct(living, line!.id, text, how), line!.id);
    }
    case 'living.remove':
      return to(remove(living, line!.id, how), line!.id);
    case 'living.choose':
      return to(choose(living, line!.id, command.use, how), line!.id);
    case 'living.putBack': {
      if (!living.changes.some((c) => c.id === command.changeId)) return { code: 'not_found', message: 'That version is no longer kept.' };
      return to(putBack(living, command.changeId, how));
    }
    case 'living.seen':
      return to({ ...living, pages: living.pages.map((p) => (p === page ? { ...p, seenAt: how.at } : p)) });
    case 'living.use':
      return to(useAside(living, page!.id, command.passageId));
    case 'living.refresh': {
      const gone = new Set(command.gone);
      let next = gone.size ? sweep(living, (p) => gone.has(p.id), how) : living;
      if (!command.passages) return to(next);
      next = copyLines(next, page!.id, command.passages, how);
      return to(attachRepeats(next, page!.id, command.passages.filter((p) => !how.isPrivate(p.source))));
    }
    case 'living.apply': {
      if (command.aside) return to(setAside(living, page!.id, command.aside, how));
      return to(applySteps(living, page!.id, command.steps, command.read, how));
    }
  }
}

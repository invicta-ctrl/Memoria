// What "Replaced copies" in Core shows: the copies this device kept of what was replaced or could not be read, as words
// a person can follow. It reads them and says what can be put back; nothing here saves. Loaded only when the list opens.
import { readBackup } from './backup';
import type { Command } from './commands';
import type { DispatchResult } from './data-adapter';
import type { KeptAside } from './device-store';
import { nameOf, type Lost } from './sync';
import type { AppData, TextBlock } from './types';

export type Dispatch = (command: Command) => Promise<DispatchResult>;

/** One change that did not last. */
export interface Change {
  name: string;
  text: string;
  /** Makes it again as a new change, through the ordinary commands. Left out where that cannot be done. */
  putBack?: () => Promise<DispatchResult>;
}

export interface Kept {
  key: number;
  at: string;
  title: string;
  /** A few words of what it holds. */
  name: string;
  /** To read, and to copy. */
  text: string;
  changes: Change[];
  /** A whole copy: what is in it, and the text that the restore takes. */
  data?: AppData;
  restore?: string;
  /** A restore of it leaves some of it out: the upgrade runs again. */
  loses?: boolean;
  /** Saved data that could not be read, as it was, to save as a file. */
  unreadable?: string;
}

const TITLES = {
  conflict: 'Changes replaced by another device',
  joined: 'This device before it first synced',
  replaced: 'Before a restore',
  upgraded: 'Before an update',
  unreadable: 'Saved data that could not be read',
} as const;

const NAMES: Partial<Record<Command['type'], string>> = {
  'note.capture': 'A note', 'note.addThought': 'A thought', 'note.addWords': 'The words of a voice note',
  'task.add': 'A new task', 'task.update': 'A change to a task', 'task.complete': 'A finished task', 'task.progress': 'A task’s count',
  'sleep.log': 'A night’s sleep', 'meal.log': 'A meal', 'meal.edit': 'A change to a meal',
  'priority.set': 'Today’s one thing', 'priority.toggle': 'Today’s one thing', 'settings.update': 'A setting',
  'habit.add': 'A habit', 'habit.set': 'A habit', 'habit.skip': 'A habit', 'habit.toggle': 'A habit', 'habit.save': 'A habit',
  'workout.complete': 'A workout', 'workout.edit': 'A change to a workout', 'routine.save': 'A saved workout', 'topic.rename': 'A topic’s name',
};

/** Ids, times and the like, which say nothing to a person. */
const HIDDEN = /^(type|kind|by|source|day|of|id|at)$|Id$|At$/;
const words = (value: unknown): string[] => {
  if (typeof value === 'string') return value ? [value] : [];
  if (typeof value === 'number') return [String(value)];
  if (Array.isArray(value)) return value.flatMap(words);
  return value && typeof value === 'object' ? Object.entries(value).flatMap(([field, held]) => (HIDDEN.test(field) ? [] : words(held))) : [];
};

/** What the command made or changed counted for a day, which it keeps when made again later. */
const DATED: Command['type'][] = ['sleep.log', 'meal.log', 'habit.add', 'habit.set', 'habit.skip', 'habit.toggle'];
const day = (at: string) => {
  const d = new Date(at);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** A change whose own value stayed: what was lost is the other device's, which `met` holds. */
const theirs = (lost: Lost) => lost.reason.startsWith('Replaced by a later change from this device');

function change(lost: Lost, data: AppData | null, dispatch: Dispatch): Change {
  const command = theirs(lost) ? undefined : lost.command;
  if (command) {
    const dated = DATED.includes(command.type) && !(command as { date?: string }).date ? ({ ...command, date: day(lost.at) } as Command) : command;
    return { name: NAMES[command.type] ?? 'A change', text: words(command).join('\n'), putBack: () => dispatch(dated) };
  }
  const met = (lost.met ?? {}) as { id?: string; title?: string; due?: string; projectId?: string; blocks?: TextBlock[] };
  const made: Change = { name: nameOf(lost.met) || (lost.command && NAMES[lost.command.type]) || 'A change', text: words(lost.met).join('\n') };
  const [first, ...more] = met.blocks?.filter((block) => block.by === 'me') ?? [];
  if (lost.list === 'notes' && first) {
    made.putBack = async () => {
      let result = await dispatch({ type: 'note.capture', text: first.text, source: 'text' });
      for (const block of more) if (result.ok && result.id) await dispatch({ type: 'note.addThought', noteId: result.id, text: block.text });
      return result;
    };
  } else if (lost.list === 'focus.tasks' && met.title && met.projectId) {
    const { id, title, due, projectId } = met;
    made.putBack = () => dispatch(data?.focus.tasks.some((t) => t.id === id) ? { type: 'task.update', taskId: id!, patch: { title } } : { type: 'task.add', projectId, title, ...(due ? { due } : {}) });
  }
  return made;
}

const parse = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

export function describe(aside: KeptAside, data: AppData | null, dispatch: Dispatch): Kept {
  const { key, at, reason, text } = aside;
  const held = parse(text);
  const kept = { key, at, title: TITLES[reason] ?? 'A kept copy', changes: [] as Change[] };
  if (Array.isArray(held)) {
    const changes = (held as Lost[]).map((lost) => change(lost, data, dispatch));
    return { ...kept, changes, name: changes.map((c) => c.name).join(', '), text: changes.map((c) => `${c.name}\n${c.text}`).join('\n\n') };
  }
  const read = readBackup(text);
  if (!read.ok) return { ...kept, name: 'As it was', text, ...(reason === 'unreadable' ? { unreadable: text } : {}) };
  // As it was kept: the upgrade that a restore runs takes the old sample out, and the person's words in it too.
  const raw = (held as { data: AppData }).data;
  const was = raw.notes.every((n) => Array.isArray(n.blocks)) ? raw : read.data;
  const { notes, focus } = was;
  const lines = [...notes.map((n) => n.blocks.map((b) => b.text).join('\n')), ...focus.tasks.map((t) => t.title)];
  return {
    ...kept,
    // A conflict kept as a whole copy: what no longer fitted after another tab saved.
    ...(reason === 'conflict' ? { title: 'Changes that no longer fitted' } : {}),
    name: 'Everything that was here',
    text: lines.join('\n\n'),
    data: was,
    restore: text,
    loses: read.loses,
    ...(reason === 'unreadable' ? { unreadable: text } : {}),
  };
}

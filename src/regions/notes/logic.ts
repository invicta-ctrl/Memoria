// The Notes rules that need no screen: filtering, the timeline, and why a microphone failed.
import type { Origin } from '../../core/recall';
import { href } from '../../core/router';
import type { IsoDateTime, Note, Person } from '../../core/types';

/** Every tag in use, the most used first. */
export function allTags(notes: Note[]): string[] {
  const count = new Map<string, number>();
  for (const note of notes) for (const tag of note.tags) count.set(tag, (count.get(tag) ?? 0) + 1);
  return [...count.keys()].sort((a, b) => (count.get(b) ?? 0) - (count.get(a) ?? 0) || a.localeCompare(b));
}

/** Said on a search result whose words are not in the note itself. */
export const FOUND_IN: Record<Origin, string | undefined> = { own: undefined, thought: 'Found in an added thought', other: 'Only in someone else’s words', ai: 'Only in an AI’s words', derived: 'Only in the derived version' };

/** A note's tags, people and links. Only a person has a screen of their own, so only they get an `href`. */
export function noteMarks(note: Note, people: Person[]): { label: string; href?: string }[] {
  const open = (person: Person | undefined) => (person ? href('network', 'person', person.id) : undefined);
  return [
    ...note.tags.map((tag) => ({ label: `#${tag}`, href: undefined })),
    ...note.handles.map((handle) => {
      const person = people.find((p) => p.handle?.toLowerCase() === handle);
      return { label: person ? `@${handle} (${person.name})` : `@${handle}`, href: open(person) };
    }),
    ...note.links.map((link) => ({ label: link, href: open(people.find((p) => p.name.toLowerCase() === link.toLowerCase())) })),
  ];
}

const WHEN = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
export const formatWhen = (at: IsoDateTime): string => WHEN.format(new Date(at));

/** What to tell the person when the microphone could not be opened. */
export function micFailure(error: unknown): { phase: 'denied' | 'failed'; message: string } {
  const name = (error as { name?: string } | null)?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return { phase: 'denied', message: 'Microphone access was denied. Nothing was recorded. Allow it in your browser settings, then try again.' };
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return { phase: 'failed', message: 'No microphone was found. Nothing was recorded.' };
  return { phase: 'failed', message: 'The recording could not start or finish. Nothing was saved.' };
}

// Which living notes a change touches: by link, tag, handle, name, or for a question by its words.
import { fold } from '../core/recall';
import { readQuery } from '../core/search';
import type { Readable } from './sources';
import type { LivingPage, Passage } from './types';

/** A text as whole words, with a space at each end. */
export const words = (text: string) => ` ${fold(text).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;

/** The words that say what a text is about. */
export const contentWords = (text: string): string[] => words(text).split(' ').filter((w) => w.length > 3 || /\d/.test(w));

const stems = (text: string) => contentWords(text).map((w) => w.slice(0, 5));

/** Whether two texts are about something in common: a word, a name or a number. */
export const related = (a: string, b: string): boolean => {
  const there = new Set(stems(b));
  return stems(a).some((w) => there.has(w));
};

/** Passages of the sources a page is about, oldest first. `joined` are the sources already linked to its subject. */
export function passagesFor(page: LivingPage, sources: Readable[], joined?: Set<string>): Passage[] {
  const names = [page.title, ...page.names].map((name) => name.trim()).filter(Boolean);
  const found: Passage[] = [];
  if (page.kind === 'question') {
    // Most of the question's words, so that "decide" alone does not bring everything that was ever decided.
    const asked = readQuery(page.title, new Date()).words.map((w) => w.slice(0, 5));
    const need = Math.max(1, Math.ceil(asked.length / 2));
    for (const { passages } of sources) {
      for (const passage of passages) {
        const text = words(passage.text);
        if (asked.filter((w) => text.includes(` ${w}`)).length >= need) found.push(passage);
      }
    }
  } else {
    const handles = new Set(names.filter((n) => n.startsWith('@')).map((n) => fold(n.slice(1))));
    const plain = names.filter((n) => !n.startsWith('@'));
    const marks = new Set(plain.flatMap((name) => [fold(name), fold(name).replace(/\s+/g, '-'), fold(name).replace(/\s+/g, '')]));
    const phrases = page.kind === 'tag' ? [] : plain.map(words).filter((phrase) => phrase.length > 3);
    for (const { item, passages } of sources) {
      const marked =
        joined?.has(item.id) ||
        item.tags.some((tag) => marks.has(fold(tag))) ||
        (page.kind !== 'tag' && (item.links.some((link) => marks.has(fold(link))) || item.handles.some((h) => handles.has(fold(h)))));
      for (const passage of passages) {
        if (marked) found.push(passage);
        else {
          const text = words(passage.text);
          if (phrases.some((phrase) => text.includes(phrase))) found.push(passage);
        }
      }
    }
  }
  return found.sort((a, b) => a.date.localeCompare(b.date));
}

export const unread = (page: LivingPage, passages: Passage[]): Passage[] => {
  const read = new Set(page.read);
  return passages.filter((p) => !read.has(p.id));
};

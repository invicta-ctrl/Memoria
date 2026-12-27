// Lines made by rules, offline and without a model: what a note marks as decided, open or done, in Earl's exact words.
// Read from headings, task boxes and a few leading words. Nothing here creates or ticks a task.
import { words } from './match';
import { MAX_LINE_CHARS, type Passage, type Section } from './types';

export interface Extracted {
  section: Section;
  text: string;
  /** A ticked box. */
  done: boolean;
  /** The same words give the same key, however they were marked. */
  key: string;
  quote: Passage;
}

/** Words that open a line and say where it belongs. Also used to compare a line with and without them. */
export const LEAD = /^(?:\*\*)?(decision|decided|desisyon|open|blocked|bukas pa)(?:\*\*)?\s*:\s*/i;
const leads: Record<string, Section> = { decision: 'decided', decided: 'decided', desisyon: 'decided', open: 'open', blocked: 'open', 'bukas pa': 'open' };

const HEADINGS: [RegExp, Section][] = [
  [/^(decisions?|decided|desisyon)\b/i, 'decided'],
  [/^(open|to ?dos?|blocked|blockers|bukas pa|gagawin)\b/i, 'open'],
  [/^(now|status|current|ngayon)\b/i, 'now'],
];

const BOX = /^[-*+] \[([ xX])\]\s+(.*)$/;
const BULLET = /^(?:[-*+]|\d{1,3}[.)])\s+(.*)$/;

export const keyOf = (text: string) => words(text.replace(LEAD, '')).trim();

/** Only from Earl's own words: a "Decision:" in pasted text is not his. */
export function extract(passages: Passage[]): Extracted[] {
  const found: Extracted[] = [];
  for (const quote of passages) {
    if (quote.by !== 'me') continue;
    let under: Section | undefined;
    for (const raw of quote.text.split('\n')) {
      const line = raw.trim();
      const heading = /^#{1,6}\s+(.*)$/.exec(line);
      if (heading) {
        under = HEADINGS.find(([pattern]) => pattern.test(heading[1]!))?.[1];
        continue;
      }
      const box = BOX.exec(line);
      const rest = box ? box[2]! : (BULLET.exec(line)?.[1] ?? line);
      const lead = LEAD.exec(rest);
      const section: Section | undefined = box ? (box[1] === ' ' ? 'open' : 'now') : lead ? leads[lead[1]!.toLowerCase()] : rest !== line ? under : undefined;
      const text = rest.trim();
      // A line too long for the page is left to the written lines, rather than cut out of his words.
      if (!section || !/\p{L}/u.test(text.replace(LEAD, '')) || text.length > MAX_LINE_CHARS) continue;
      found.push({ section, text, done: box !== null && box[1] !== ' ', key: keyOf(text), quote });
    }
  }
  return found;
}

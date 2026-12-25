// Deterministic #tag, [[link]] and @handle extraction. No model, no network.

export type TokenType = 'text' | 'tag' | 'link' | 'handle';

export interface Token {
  type: TokenType;
  /** The tag, link target or handle without its markers. */
  value: string;
  /** The exact source text, so joining every raw gives back the input. */
  raw: string;
  start: number;
  end: number;
}

export interface ParsedInput {
  /** Lower-cased and unique. */
  tags: string[];
  /** Link targets as typed, unique ignoring case. */
  links: string[];
  /** Lower-cased and unique. */
  handles: string[];
  /** Covers the whole input, for live highlighting. */
  tokens: Token[];
}

// A link is matched first, so markers inside it are left alone. A tag or handle must start the text or follow
// whitespace or an opening mark, which keeps emails, URL fragments and "C#" out.
const PATTERN = /\[\[([^[\]\n|]+)(?:\|[^[\]\n]*)?\]\]|(?<![^\s([{"'“‘,;.!?:])(?:#([\p{L}\p{N}_](?:[\p{L}\p{M}\p{N}_/-]*[\p{L}\p{M}\p{N}_])?)|@([\p{L}\p{N}_](?:[\p{L}\p{M}\p{N}_.-]*[\p{L}\p{M}\p{N}_])?))/gu;

export function parseInput(input: string): ParsedInput {
  const tokens: Token[] = [];
  const tags = new Set<string>();
  const handles = new Set<string>();
  const links = new Map<string, string>();
  let last = 0;

  const push = (type: TokenType, value: string, start: number, end: number) => tokens.push({ type, value, raw: input.slice(start, end), start, end });

  for (const match of input.matchAll(PATTERN)) {
    const [raw, link, tag, handle] = match;
    const start = match.index;
    let type: TokenType;
    let value: string;
    if (link !== undefined) {
      value = link.trim();
      if (!value) continue;
      type = 'link';
      if (!links.has(value.toLowerCase())) links.set(value.toLowerCase(), value);
    } else if (tag !== undefined) {
      // "#1" is a number, not a tag.
      if (!/\p{L}/u.test(tag)) continue;
      type = 'tag';
      value = tag;
      tags.add(tag.toLowerCase());
    } else {
      type = 'handle';
      value = handle ?? '';
      handles.add(value.toLowerCase());
    }
    if (start > last) push('text', input.slice(last, start), last, start);
    push(type, value, start, start + raw.length);
    last = start + raw.length;
  }
  if (last < input.length) push('text', input.slice(last), last, input.length);

  return { tags: [...tags], links: [...links.values()], handles: [...handles], tokens };
}

/** The target of a "[[Name]]" or "[[Name|alias]]" value, as used by person relations. */
export const linkTarget = (value: string): string => /^\[\[([^\]|]+)/.exec(value)?.[1]?.trim() ?? value.trim();

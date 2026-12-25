import { describe, expect, it } from 'vitest';
import { linkTarget, parseInput } from '../../src/core/parse-input';

describe('parseInput', () => {
  it('finds tags, links and handles', () => {
    expect(parseInput('Sa gym with @Ben-S #Run/easy see [[Price sheet]].')).toMatchObject({ tags: ['run/easy'], links: ['Price sheet'], handles: ['ben-s'] });
  });

  it('keeps letters beyond ASCII and drops trailing punctuation', () => {
    expect(parseInput('#piña. @niño, (#año)')).toMatchObject({ tags: ['piña', 'año'], handles: ['niño'] });
  });

  it('ignores emails, URL fragments, numbers and code-like text', () => {
    expect(parseInput('me@example.com https://example.com/a#part issue #12 C# a@@b # @')).toMatchObject({ tags: [], handles: [], links: [] });
  });

  it('does not read markers inside a link, and takes the target of an alias', () => {
    expect(parseInput('[[Notes #1 @x|alias]]')).toMatchObject({ links: ['Notes #1 @x'], tags: [], handles: [] });
  });

  it('is unique ignoring case', () => {
    expect(parseInput('#A #a @B @b [[C]] [[c]]')).toMatchObject({ tags: ['a'], handles: ['b'], links: ['C'] });
  });

  it('covers the whole input with tokens, even half-typed ones', () => {
    for (const input of ['', 'plain', 'a #b [[c]] @d e', 'half [[typed #', '[[ ]] x', 'line\n#two']) {
      const { tokens } = parseInput(input);
      expect(tokens.map((t) => t.raw).join('')).toBe(input);
      for (const token of tokens) expect(input.slice(token.start, token.end)).toBe(token.raw);
    }
  });

  it('reads person relation values', () => {
    expect(linkTarget('[[Ana Example|Ana]]')).toBe('Ana Example');
    expect(linkTarget('Ana')).toBe('Ana');
  });
});

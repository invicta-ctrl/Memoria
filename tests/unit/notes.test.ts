import { describe, expect, it } from 'vitest';
import { allTags, filterNotes, micFailure, timeline } from '../../src/regions/notes/logic';
import { apply, run, seed } from './helpers';

const captured = () => apply(seed(), { type: 'note.capture', text: 'Buy rice #errand', source: 'text' });

describe('notes filtering', () => {
  it('lists each tag once, the most used first', () => {
    const tags = allTags(seed().notes);
    expect(new Set(tags).size).toBe(tags.length);
    expect(tags[0]).toBe('cele');
  });

  it('matches words and tag together, ignoring case', () => {
    const { notes } = captured();
    expect(filterNotes(notes, 'BUY RICE', 'errand')).toHaveLength(1);
    expect(filterNotes(notes, 'buy rice', 'cele')).toHaveLength(0);
    expect(filterNotes(notes, '  ', '')).toEqual(notes);
  });

  it('searches derived versions and added thoughts', () => {
    const { notes } = seed();
    expect(filterNotes(notes, 'finally understood', '')).toHaveLength(1);
    expect(filterNotes(notes, 'pre-soak', '')).toHaveLength(1);
  });
});

describe('notes timeline', () => {
  it('appends thoughts and never rewrites earlier entries', () => {
    const data = captured();
    const id = data.notes[0]!.id;
    const once = apply(data, { type: 'note.addThought', noteId: id, text: 'first' });
    const twice = apply(once, { type: 'note.addThought', noteId: id, text: 'second @eli' });
    const entries = timeline(twice.notes.find((n) => n.id === id)!);
    expect(entries.map((e) => [e.kind, e.text])).toEqual([['captured', 'Buy rice #errand'], ['thought', 'first'], ['thought', 'second @eli']]);
    expect(entries.slice(0, 2)).toEqual(timeline(once.notes.find((n) => n.id === id)!));
  });

  it('keeps no derived version for a new voice note', () => {
    const result = run(seed(), { type: 'note.capture', text: 'spoken words', source: 'voice', durationSec: 4 });
    expect(result.ok && result.data.notes[0]).toMatchObject({ source: 'voice', durationSec: 4 });
    expect(result.ok && result.data.notes[0]?.derived).toBeUndefined();
  });
});

describe('microphone failures', () => {
  it('says denied only when access was refused', () => {
    expect(micFailure({ name: 'NotAllowedError' }).phase).toBe('denied');
    expect(micFailure({ name: 'NotFoundError' }).message).toMatch(/No microphone/);
    expect(micFailure(null).phase).toBe('failed');
  });
});

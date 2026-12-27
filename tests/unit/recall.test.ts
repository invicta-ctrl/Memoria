import { describe, expect, it } from 'vitest';
import { lead } from '../../src/core/notes';
import { COMMON_MARK, notesAbout, relatedNotes } from '../../src/core/recall';
import { searchMemories, searchNotes } from '../../src/core/search';
import type { AppData } from '../../src/core/types';
import { apply, NOW, seed } from './helpers';

const capture = (data: AppData, text: string) => apply(data, { type: 'note.capture', text, source: 'text' });
const words = (data: AppData, query: string) => searchNotes(data, query, NOW).map((h) => lead(h.note).text);

describe('note search', () => {
  it('finds words in any order, ignoring case and accents', () => {
    const data = capture(seed(), 'Señor Reyes explained the punching shear check');
    expect(words(data, 'shear PUNCHING senor')).toHaveLength(1);
    expect(words(data, 'shear zzzz')).toEqual([]);
  });

  it('puts own words before added thoughts, and those before a derived version', () => {
    let data = seed();
    const [first] = data.notes;
    // The seed's voice note has "understood" only in its derived version.
    data = apply(data, { type: 'note.addThought', noteId: first!.id, text: 'now understood' });
    data = capture(data, 'I understood nothing');
    expect(searchNotes(data, 'understood', NOW).map((h) => h.origin)).toEqual(['own', 'thought', 'derived']);
  });

  it('keeps every note in order when there is nothing to look for', () => {
    const data = seed();
    expect(searchNotes(data, '  ', NOW).map((h) => h.note)).toEqual(data.notes);
  });
});

describe('related notes', () => {
  it('names what is shared and never lists the note itself', () => {
    const { notes } = seed();
    const cele = notes.find((n) => n.tags.includes('steel'))!;
    const found = relatedNotes(notes, cele);
    expect(found.map((m) => m.shares)).toEqual([['#cele']]);
    expect(found.every((m) => m.note.id !== cele.id)).toBe(true);
  });

  it('suggests nothing when nothing is shared', () => {
    const data = capture(seed(), 'Water the plants');
    expect(relatedNotes(data.notes, data.notes[0]!)).toEqual([]);
  });

  it('puts a rare shared mark first and shows three at most', () => {
    let data = seed();
    for (let i = 0; i < 4; i += 1) data = capture(data, `Site visit ${i} #site`);
    data = capture(data, 'Rebar count #site #rebar');
    data = capture(data, 'Rebar spacing #site #rebar');
    const found = relatedNotes(data.notes, data.notes[0]!);
    expect(found).toHaveLength(3);
    expect(found[0]!.shares).toEqual(['#site', '#rebar']);
  });

  it('stays quiet about a mark that is on almost everything', () => {
    let data = seed();
    for (let i = 0; i <= COMMON_MARK; i += 1) data = capture(data, `Entry ${i} #daily`);
    expect(relatedNotes(data.notes, data.notes[0]!)).toEqual([]);
  });
});

describe('notes about a task', () => {
  it('matches a tag or link named in the text, as a whole word', () => {
    const { notes } = seed();
    expect(notesAbout(notes, 'Cure the next cylinder batch RCA Thesis')[0]!.shares).toEqual(['#thesis']);
    expect(notesAbout(notes, 'Beam design problem set STEELDES')[0]!.shares).toEqual(['STEELDES']);
    // "run" is a tag in the sample notes, and not a word in this text.
    expect(notesAbout(notes, 'Trim the brunch menu')).toEqual([]);
  });

  it('reads a joined tag as separate words', () => {
    const data = capture(seed(), 'Weir formula mix-up #open-channel');
    expect(notesAbout(data.notes, 'Open channel flow drill')[0]!.shares).toEqual(['#open-channel']);
  });
});

describe('searching Mind', () => {
  it('finds a note by words past its title', () => {
    const data = capture(seed(), `${'Long opening line that fills the title of the node. '.repeat(3)}And then epoxy.`);
    const [node] = searchMemories(data, 'epoxy', NOW);
    expect(node).toMatchObject({ kind: 'note', refId: data.notes[0]!.id });
  });

  it('lists a note once, not again for its added thought', () => {
    const found = searchMemories(seed(), 'pre-soak', NOW);
    expect(found.map((n) => n.kind)).toEqual(['note']);
  });

  it('still finds tags and other nodes, and nothing for no words', () => {
    expect(searchMemories(seed(), '#cele', NOW).some((n) => n.kind === 'tag')).toBe(true);
    expect(searchMemories(seed(), ' ', NOW)).toEqual([]);
  });
});

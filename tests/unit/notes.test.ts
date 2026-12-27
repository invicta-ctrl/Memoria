import { describe, expect, it } from 'vitest';
import { authorLabel, derivedVersion, noteTitle } from '../../src/core/notes';
import { unlinkedNotes } from '../../src/core/topics';
import { allTags, browse, micFailure, noteMarks } from '../../src/regions/notes/logic';
import { apply, run, seed } from './helpers';

const captured = () => apply(seed(), { type: 'note.capture', text: 'Buy rice #errand', source: 'text' });

describe('note tags', () => {
  it('lists each tag once, the most used first', () => {
    const tags = allTags(seed().notes);
    expect(new Set(tags).size).toBe(tags.length);
    expect(tags[0]).toBe('cele');
  });
});

describe('whose words a note holds', () => {
  it('appends thoughts and never rewrites earlier entries', () => {
    const data = captured();
    const id = data.notes[0]!.id;
    const once = apply(data, { type: 'note.addThought', noteId: id, text: 'first' });
    const twice = apply(once, { type: 'note.addThought', noteId: id, text: 'second @eli' });
    const { blocks } = twice.notes.find((n) => n.id === id)!;
    expect(blocks.map((b) => [b.by, b.kind, b.text])).toEqual([['me', 'original', 'Buy rice #errand'], ['me', 'thought', 'first'], ['me', 'thought', 'second @eli']]);
    expect(blocks.slice(0, 2)).toEqual(once.notes.find((n) => n.id === id)!.blocks);
  });

  it('marks a machine version as such, and names each speaker of a conversation', () => {
    const data = apply(seed(), { type: 'note.capture', text: 'raw words', source: 'voice', derived: 'Clean words.' });
    expect(data.notes[0]!.blocks.map((b) => b.by)).toEqual(['me', 'ai']);
    const chat = data.notes.find((n) => n.id === 'note-chat')!;
    expect(chat.blocks.map(authorLabel)).toEqual(['You', 'AI, Sample assistant', 'You']);
    expect(noteTitle(chat)).toContain('How long should I rest');
  });

  it('keeps no derived version for a new voice note', () => {
    const result = run(seed(), { type: 'note.capture', text: 'spoken words', source: 'voice', durationSec: 4 });
    expect(result.ok && result.data.notes[0]).toMatchObject({ source: 'voice', durationSec: 4 });
    expect(result.ok && derivedVersion(result.data.notes[0]!)).toBeUndefined();
  });
});

describe('note marks', () => {
  it('open each thing a note is joined to, and leave a stranger\u2019s handle plain', () => {
    const data = apply(seed(), { type: 'note.capture', text: 'Ask @ELI and @zed about [[ana example]] and [[Price sheet]] #bjj', source: 'text' });
    expect(noteMarks(data.notes[0]!, data)).toEqual([
      { label: '#bjj', href: '#/notes/topic/tag%3Abjj' },
      { label: '@eli (Eli Fixture)', href: '#/network/person/eli' },
      { label: 'Ana Example', href: '#/network/person/ana' },
      { label: 'Price sheet', href: '#/notes/topic/topic-price-sheet' },
      { label: '@zed' },
    ]);
  });

  it('browse by topic, project, tag and person, and find the notes with no link', () => {
    const data = apply(captured(), { type: 'note.capture', text: 'nothing here', source: 'text' });
    const found = browse(data);
    expect(found.topics.map((x) => [x.title, x.count])).toEqual([['Price sheet', 1], ['RCA Thesis Matrix', 1]]);
    expect(found.projects.map((x) => x.title)).toEqual(['STEELDES']);
    expect(found.tags[0]).toMatchObject({ title: '#cele', count: 2 });
    expect(found.people.map((x) => x.title)).toEqual(['Eli Fixture', 'Ana Example', 'Fran Mockup']);
    expect([...unlinkedNotes(data)].sort()).toEqual([data.notes[0]!.id, 'note-chat'].sort());
  });
});

describe('microphone failures', () => {
  it('says denied only when access was refused', () => {
    expect(micFailure({ name: 'NotAllowedError' }).phase).toBe('denied');
    expect(micFailure({ name: 'NotFoundError' }).message).toMatch(/No microphone/);
    expect(micFailure(null).phase).toBe('failed');
  });
});

import { describe, expect, it } from 'vitest';
import { readBackup } from '../../src/core/backup';
import { DeviceAdapter, isAppData, SCHEMA_VERSION } from '../../src/core/data-adapter';
import { noteFile, noteFiles } from '../../src/core/export';
import { CURRENT_VERSION, migrate } from '../../src/core/migrate';
import { rebuildMind } from '../../src/core/mind-map';
import { authorLabel, lead, noteTitle } from '../../src/core/notes';
import { searchNotes } from '../../src/core/recall';
import { apply, MemoryStorage, MemoryStore, NOW, run, seed } from './helpers';

const recorded = () => {
  const data = apply(seed(), { type: 'note.capture', text: '', source: 'voice', durationSec: 4 });
  return { data, id: data.notes[0]!.id };
};

describe('a voice note', () => {
  it('is a real note before it has words', () => {
    const { data } = recorded();
    const note = data.notes[0]!;
    expect(note).toMatchObject({ source: 'voice', durationSec: 4, tags: [] });
    expect(note.blocks).toMatchObject([{ kind: 'original', by: 'me', text: '' }]);
    expect(noteTitle(note)).toBe('Voice note');
    expect(isAppData(data)).toBe(true);
    expect(data.mind.nodes.find((n) => n.refId === note.id)!.label).toBe('Voice note');
  });

  it('is refused without words unless it is a recording', () => {
    expect(run(seed(), { type: 'note.capture', text: ' ', source: 'text', durationSec: 4 }).ok).toBe(false);
    expect(run(seed(), { type: 'note.capture', text: '', source: 'voice' }).ok).toBe(false);
  });

  it('gets the machine’s words once, labelled as made from the voice, their marks read by the same rules', () => {
    const { data, id } = recorded();
    const heard = apply(data, { type: 'note.addWords', noteId: id, text: 'Bili ng #semento sa [[Price sheet]]', by: 'ai' });
    const note = heard.notes[0]!;
    expect(note.blocks[1]).toMatchObject({ kind: 'derived', by: 'ai', text: 'Bili ng #semento sa [[Price sheet]]' });
    expect(authorLabel(note.blocks[1]!)).toBe('Made by AI from your voice');
    expect([note.tags, note.links, note.handles]).toEqual([['semento'], ['Price sheet'], []]);
    expect(heard.mind.edges.some((e) => e.source === `note:${id}` && e.target === 'tag:semento')).toBe(true);
    expect(heard.events).toEqual(data.events);
    expect(heard.rhythm).toEqual(data.rhythm);
    expect(noteTitle(note)).toBe('Bili ng #semento sa [[Price sheet]]');
    expect(heard.mind.nodes.find((n) => n.refId === id)!.label).toBe('Bili ng #semento sa [[Price sheet]]');
    expect(run(heard, { type: 'note.addWords', noteId: id, text: 'again', by: 'ai' }).ok).toBe(false);
    // What the command built is what a rebuild from the saved records builds.
    expect(rebuildMind(heard)).toEqual(heard.mind);
    expect(searchNotes(heard.notes, 'semento')[0]).toMatchObject({ note: { id }, origin: 'derived' });
  });

  it('takes a correction as the person’s own words, beside the machine’s', () => {
    const { data, id } = recorded();
    const heard = apply(data, { type: 'note.addWords', noteId: id, text: 'Bili ng semento', by: 'ai' });
    const fixed = apply(heard, { type: 'note.addWords', noteId: id, text: 'Bili ng semento bukas #site', by: 'me' });
    const again = apply(fixed, { type: 'note.addWords', noteId: id, text: 'Bili ng semento sa Lunes #site', by: 'me' });
    const note = again.notes[0]!;
    expect(note.blocks.map((b) => [b.kind, b.by, b.text])).toEqual([
      ['original', 'me', ''],
      ['derived', 'ai', 'Bili ng semento'],
      ['original', 'me', 'Bili ng semento bukas #site'],
      ['original', 'me', 'Bili ng semento sa Lunes #site'],
    ]);
    expect(lead(note).text).toBe('Bili ng semento sa Lunes #site');
    expect(note.tags).toEqual(['site']);
    expect(again.mind.nodes.some((n) => n.id === 'tag:site')).toBe(true);
    expect(run(again, { type: 'note.undoCapture', noteId: id }).ok).toBe(false);
  });

  it('can be taken back at once, also after its words arrived, with the tags they brought', () => {
    const { data, id } = recorded();
    const heard = apply(data, { type: 'note.addWords', noteId: id, text: 'oo nga #brandnewtag [[Brand new thing]]', by: 'ai' });
    expect(heard.topics.some((t) => t.name === 'Brand new thing')).toBe(true);
    const undone = apply(heard, { type: 'note.undoCapture', noteId: id });
    expect(undone.notes).toEqual(seed().notes);
    expect(undone.mind).toEqual(seed().mind);
    expect(undone.topics).toEqual(seed().topics);
  });

  it('refuses words for a note that is not a recording, or gone, or empty words', () => {
    const { data, id } = recorded();
    expect(run(data, { type: 'note.addWords', noteId: 'note-1', text: 'x', by: 'ai' }).ok).toBe(data.notes.find((n) => n.id === 'note-1')!.source === 'voice');
    expect(run(data, { type: 'note.addWords', noteId: 'nothing', text: 'x', by: 'ai' })).toMatchObject({ ok: false, error: { code: 'not_found' } });
    expect(run(data, { type: 'note.addWords', noteId: id, text: '  ', by: 'ai' }).ok).toBe(false);
  });

  it('takes no machine words once it is private, and can still be written by hand', () => {
    const { data, id } = recorded();
    const hidden = apply(data, { type: 'note.setPrivate', noteId: id, private: true });
    expect(run(hidden, { type: 'note.addWords', noteId: id, text: 'heard', by: 'ai' })).toMatchObject({ ok: false, error: { message: 'Kept private, no words made.' } });
    const typed = apply(hidden, { type: 'note.addWords', noteId: id, text: 'typed by me', by: 'me' });
    expect(lead(typed.notes[0]!).text).toBe('typed by me');
  });

  it('is exported with its words and who made them', () => {
    const { data, id } = recorded();
    expect(noteFiles([data.notes[0]!])[0]!.path).toMatch(/Voice note\.md$/);
    const heard = apply(data, { type: 'note.addWords', noteId: id, text: 'heard words', by: 'ai' });
    expect(noteFile(heard.notes[0]!)).toContain('authors: ["ai"]');
    expect(noteFile(heard.notes[0]!)).toMatch(/## Made by AI from your voice, .+\n\nheard words/);
    const fixed = apply(heard, { type: 'note.addWords', noteId: id, text: 'typed words', by: 'me' });
    expect(noteFile(fixed.notes[0]!)).toMatch(/## You, .+\n\ntyped words/);
  });
});

describe('saved data since version 7', () => {
  /** As version 7 kept a recording: with the words typed by hand under it, as the person's own. */
  const seven = () => apply(seed(), { type: 'note.capture', text: 'typed under the recording', source: 'voice', durationSec: 9 });

  it('reads version 7 and changes nothing in it', () => {
    expect([SCHEMA_VERSION, CURRENT_VERSION]).toEqual([9, 9]);
    const before = seven();
    expect(migrate(7, before)).toEqual(before);
    expect(readBackup(JSON.stringify({ version: 7, data: before }))).toMatchObject({ ok: true, data: before });
  });

  it('upgrades a version 7 database in place, with a copy of what it was', async () => {
    const store = new MemoryStore();
    const open = () => new DeviceAdapter({ store, seed, small: new MemoryStorage(), now: () => NOW });
    await open().dispatch({ type: 'note.capture', text: 'typed under the recording', source: 'voice', durationSec: 9 });
    const notes = (await open().load()).data.notes;
    store.now = { version: 7, rev: store.now!.rev };
    const { data, status } = await open().load();
    expect(status).toEqual({ state: 'ok' });
    expect(data.notes).toEqual(notes);
    expect(store.now).toMatchObject({ version: SCHEMA_VERSION });
    expect(store.asides).toMatchObject([{ reason: 'upgraded' }]);
  });

  it('carries a recording without words through a copy, under the new number', () => {
    const { data } = recorded();
    expect(readBackup(JSON.stringify({ version: 8, data }))).toMatchObject({ ok: true, data });
    expect(readBackup(JSON.stringify({ version: SCHEMA_VERSION + 1, data }))).toMatchObject({ ok: false, message: expect.stringContaining('newer version') });
  });
});

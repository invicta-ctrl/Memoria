import { describe, expect, it } from 'vitest';
import { readBackup } from '../../src/core/backup';
import { DeviceAdapter } from '../../src/core/data-adapter';
import { noteFile, noteFiles } from '../../src/core/export';
import type { Note } from '../../src/core/types';
import { zip } from '../../src/core/zip';
import { copyAge, copyHolds } from '../../src/regions/core-hub/logic';
import { MemoryStore, NOW, seed } from './helpers';

const note = (id: string, text: string, extra: Partial<Note> = {}): Note => ({
  id, createdAt: NOW.toISOString(), date: '2026-03-11', source: 'text', tags: [], links: [], handles: [],
  blocks: [{ id: `${id}-1`, kind: 'original', by: 'me', text, at: NOW.toISOString() }], ...extra,
});

describe('a copy of everything', () => {
  it('says what it holds and when it was made before anything is replaced', async () => {
    const adapter = new DeviceAdapter({ store: new MemoryStore(), seed, small: null, now: () => NOW });
    const read = readBackup(await adapter.backup());
    expect(read).toMatchObject({ ok: true, savedAt: NOW.toISOString() });
    if (read.ok) expect(copyHolds(read.data)).toMatch(/^\d+ notes, \d+ people, \d+ tasks and \d+ workouts$/);
    expect(readBackup('{"hello":1}')).toMatchObject({ ok: false });
  });

  it('remembers when, and asks the browser once to keep the data', async () => {
    const store = new MemoryStore();
    const adapter = new DeviceAdapter({ store, seed, small: null, now: () => NOW });
    await adapter.load();
    expect(store.protectedOnce).toBe(0);
    expect(await adapter.dispatch({ type: 'settings.update', patch: { copiedAt: 'soon' } })).toMatchObject({ ok: false });
    await adapter.dispatch({ type: 'settings.update', patch: { copiedAt: NOW.toISOString() } });
    await adapter.dispatch({ type: 'settings.update', patch: { theme: 'dark' } });
    expect((await adapter.load()).data.settings.copiedAt).toBe(NOW.toISOString());
    expect(store.protectedOnce).toBe(1);
    expect(copyAge(NOW.toISOString(), NOW)).toBe('Today');
    expect(copyAge(new Date(2026, 2, 8, 23).toISOString(), NOW)).toBe('3 days ago');
  });
});

describe('notes as Markdown', () => {
  it('keeps the words, the date, the tags and the links', () => {
    const text = noteFile(note('a', 'Pour "slab": #kawing [[Steel]]\nsecond line', { tags: ['kawing'], links: ['Steel'] }));
    expect(text).toContain('title: "Pour \\"slab\\": #kawing [[Steel]]"');
    expect(text).toContain('tags: ["kawing"]');
    expect(text).toContain('links: ["[[Steel]]"]');
    expect(text.endsWith('---\n\nPour "slab": #kawing [[Steel]]\nsecond line\n')).toBe(true);
  });

  it('puts each text of a conversation under whose words it is', () => {
    const chat = seed().notes.find((n) => n.blocks.some((b) => b.by === 'ai' && b.kind === 'original'))!;
    const text = noteFile(chat);
    for (const block of chat.blocks) expect(text).toContain(block.text);
    expect(text).toMatch(/## You, /);
    expect(text).toMatch(/## AI/);
  });

  it('gives every note its own safe file name', () => {
    const paths = noteFiles([note('a', 'Same: name?'), note('b', 'same  name'), note('c', '///'), note('d', 'x'.repeat(300))]).map((f) => f.path);
    expect(paths.slice(0, 3)).toEqual(['Memoria notes/2026-03-11 Same name.md', 'Memoria notes/2026-03-11 same name (2).md', 'Memoria notes/2026-03-11 Note.md']);
    expect(paths[3]!.length).toBeLessThan(100);
  });

  // Checked once by hand with another program's reader, checksums and names included.
  it('makes a zip whose index leads to each file', () => {
    const files = [{ path: 'Memoria notes/Señor ✓.md', text: 'héllo' }, { path: 'Memoria notes/empty.md', text: '' }];
    const bytes = zip(files, NOW);
    const view = new DataView(bytes.buffer);
    const read = (at: number, length: number) => new TextDecoder().decode(bytes.subarray(at, at + length));
    const end = bytes.length - 22;
    expect(view.getUint32(end, true)).toBe(0x06054b50);
    expect(view.getUint16(end + 10, true)).toBe(2);
    let at = view.getUint32(end + 16, true);
    for (const file of files) {
      expect(view.getUint32(at, true)).toBe(0x02014b50);
      const name = view.getUint16(at + 28, true);
      expect(read(at + 46, name)).toBe(file.path);
      const start = view.getUint32(at + 42, true);
      expect(view.getUint32(start, true)).toBe(0x04034b50);
      expect(read(start + 30 + name, view.getUint32(at + 24, true))).toBe(file.text);
      at += 46 + name;
    }
    // The published check value of CRC-32.
    expect(new DataView(zip([{ path: 'a', text: '123456789' }], NOW).buffer).getUint32(14, true)).toBe(0xcbf43926);
  });
});

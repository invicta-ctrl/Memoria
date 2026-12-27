import { describe, expect, it } from 'vitest';
import { live, pagePassages } from '../../src/living/engine';
import { readNotes } from '../../src/living/sources';
import type { AppData } from '../../src/core/types';
import { apply, seed } from './helpers';

// Made up. A page that hangs on a topic goes by the topic's names, as they are now.
const write = (data: AppData, text: string) => apply(data, { type: 'note.capture', text, source: 'text' });
const about = (data: AppData) => pagePassages(data.living.pages[0]!, data, readNotes(data.notes)).map((p) => p.text).sort();

describe('a living note on a topic', () => {
  let data = write(write(seed(), 'Planning the [[Zanzibar trip]] today'), 'Booked the zanzibar ferry');
  data = write(data, 'Pemba leg is separate, see [[Pemba hop]]');
  const topic = (name: string) => data.topics.find((t) => t.name.toLowerCase() === name.toLowerCase())!;
  data = apply(data, { type: 'living.create', kind: 'topic', title: 'Zanzibar trip', ref: topic('Zanzibar trip').id });

  it('reads the notes that link or name it, by its other names too', () => {
    expect(about(data)).toEqual(['Planning the [[Zanzibar trip]] today']);
    const named = apply(data, { type: 'topic.addName', topicId: topic('Zanzibar trip').id, name: 'zanzibar' });
    expect(about(named)).toEqual(['Booked the zanzibar ferry', 'Planning the [[Zanzibar trip]] today']);
  });

  it('follows a rename and a merge', () => {
    const renamed = apply(data, { type: 'topic.rename', topicId: topic('Zanzibar trip').id, name: 'Island week' });
    expect(live(renamed.living.pages[0]!, renamed).title).toBe('Island week');
    expect(about(renamed)).toContain('Planning the [[Zanzibar trip]] today');
    const merged = apply(data, { type: 'topic.merge', topicId: topic('Zanzibar trip').id, intoId: topic('Pemba hop').id });
    expect(live(merged.living.pages[0]!, merged).title).toBe('Pemba hop');
    expect(about(merged)).toEqual(['Pemba leg is separate, see [[Pemba hop]]', 'Planning the [[Zanzibar trip]] today']);
  });

  it('keeps a private note out, linked or not', () => {
    const hidden = apply(data, { type: 'note.setPrivate', noteId: data.notes.find((n) => n.blocks[0]!.text.startsWith('Planning'))!.id, private: true });
    expect(about(hidden)).toEqual([]);
  });
});

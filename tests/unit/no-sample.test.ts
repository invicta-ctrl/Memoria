// Nothing made up ships: no name, text or title of the tests' sample is anywhere the app is built from.
import { describe, expect, it } from 'vitest';
import { createSeed } from '../fixtures/sample';
import { NOW } from './helpers';

const sources = import.meta.glob<string>(['../../src/**/*.{ts,tsx,css}', '../../worker/**/*.ts', '../../index.html', '../../signin.html', '../../public/**/*.{json,webmanifest,txt,html,js}'], { query: '?raw', import: 'default', eager: true });

/** Words the app uses for its own things: the tracks, the reset timer, and habits that anyone would name so. */
const OWN = new Set(['Me', 'Astral', 'Kawing & Co.', 'Train', 'Read', 'Mental reset']);

function names(): string[] {
  const data = createSeed(NOW);
  return [
    ...data.people.flatMap((p) => [p.name, ...p.facts.map((f) => f.text)]),
    ...data.notes.flatMap((n) => n.blocks.map((b) => b.text)),
    ...data.focus.projects.flatMap((p) => [p.name, p.description]),
    ...data.focus.tasks.map((t) => t.title),
    ...data.focus.pointers.map((p) => p.note),
    ...data.rhythm.habits.flatMap((h) => [h.label, h.detail]),
    ...data.core.devices.map((d) => d.name),
    ...data.core.vault.map((v) => v.name),
    ...data.core.audit.map((a) => a.actor),
    data.priority!.title,
  ].filter((name) => !OWN.has(name));
}

describe('what ships', () => {
  it('names nothing of the sample', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(100);
    const list = names();
    expect(list.length).toBeGreaterThan(80);
    const escaped = (name: string) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const found = Object.entries(sources).flatMap(([file, text]) => list.filter((name) => new RegExp(`(?<![\\w-])${escaped(name)}(?![\\w-])`).test(text)).map((name) => `${file}: ${name}`));
    expect(found).toEqual([]);
  });
});

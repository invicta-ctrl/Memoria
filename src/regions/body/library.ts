// The exercise library: 766 exercises from two open databases (library/README.md). It loads the first time a screen
// asks for it, so that it weighs on nothing else, and it is saved with the app, so that it works offline.
import { useEffect, useState } from 'react';
import { EXERCISES } from '../../core/catalogue';
import type { Exercise } from '../../core/types';

export interface LibraryExercise extends Exercise {
  /** What it is done on: "barbell". */
  on: string;
  /** Everkinetic's number for its drawing. */
  pic?: string;
  /** Held for a time rather than counted. */
  hold?: true;
  /** Other names people type. */
  also?: string;
}

export interface Library {
  all: LibraryExercise[];
  byId: Map<string, LibraryExercise>;
  /** The address of each drawing: start and end side by side, black on white. */
  pictures: Record<string, string>;
}

let held: Library | undefined;

export async function loadLibrary(): Promise<Library> {
  if (held) return held;
  const { rows, pictures } = await import('./library/data');
  const own = new Map(EXERCISES.map((e) => [e.id, e]));
  // The exercises every Memoria starts with keep the muscles they have always been counted by.
  const all = rows.map((row) => ({ ...row, ...own.get(row.id) }));
  held = { all, byId: new Map(all.map((e) => [e.id, e])), pictures };
  return held;
}

/** undefined until it is there, and when it cannot be had: a screen then shows what is saved. */
export function useLibrary(): Library | undefined {
  const [library, setLibrary] = useState(held);
  useEffect(() => {
    if (!library) void loadLibrary().then(setLibrary, () => undefined);
  }, [library]);
  return library;
}

const plain = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '');

/**
 * What can be picked: the person's own list first, then everything of the library that is not on it. One of their own
 * with the same name as one of the library stands for it, so that nothing is there twice.
 */
export function choices(saved: Exercise[], library: Library | undefined): LibraryExercise[] {
  const ids = new Set(saved.map((e) => e.id));
  const names = new Set(saved.map((e) => plain(e.name)));
  return [
    ...saved.map((e) => ({ on: '', ...library?.byId.get(e.id), ...e })),
    ...(library?.all ?? []).filter((e) => !ids.has(e.id) && !names.has(plain(e.name))),
  ];
}

// Everything the library loads at once. Only ../library.ts imports it, with import().
import type { LibraryExercise } from '../library';
import library from './library.json';

export const rows = library as LibraryExercise[];

const files = import.meta.glob<string>('./pictures/*.webp', { eager: true, query: '?no-inline', import: 'default' });
export const pictures: Record<string, string> = Object.fromEntries(Object.entries(files).map(([path, url]) => [path.slice(-9, -5), url]));

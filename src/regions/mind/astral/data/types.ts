// The one interface the map reads from. It assumes nothing about where records come from: demo data
// today, a local service later. Map records are slim; a note's text is a separate call.
export type Author = 'me' | 'ai' | 'other';
/** A group is whatever the source says it is. Name falls back to the id, colour to the palette. */
export interface Group { id: string; name?: string; color?: string }
export interface NoteRecord { id: string; title: string; group_id?: string; author: Author; date: number; private?: boolean; /** not a note but someone the notes mention, on the map as a dot among them */ person?: boolean;
  /** the project inside its group */ sub?: string; /** the app a conversation was held in */ app?: string; talk?: boolean; /** the title is only the app and the day */ coded?: boolean }
export interface Link { source: string; target: string }
/** Someone the notes mention, and the ids of the notes that do. */
export interface Person { id: string; name: string; notes: string[] }
/** One page. Later pages may repeat a record to change it, and links may name notes that come later. */
export interface MapPage { groups?: Group[]; notes?: NoteRecord[]; links?: Link[]; people?: Person[]; /** notes the source left out */ hidden?: number }
export interface MapData { groups: Group[]; notes: NoteRecord[]; links: Link[]; people?: Person[]; hidden?: number }
export interface NoteSource {
  pages(): AsyncIterable<MapPage>;
  /** A note's text, asked for only when the note is opened. Rejects if it cannot be read. */
  text(id: string): Promise<string>;
  /** Ids of what matches, when the source searches itself: titles and text, with a few words around what was found.
   * Otherwise the app searches the titles it holds. */
  search?(query: string, limit?: number): Promise<{ ids: string[]; cut: boolean; words?: string[] }>;
}

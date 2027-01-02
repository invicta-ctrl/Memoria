// Where the diary lay open, so that Back from a note finds the same page. Kept while the app is open, and not saved.
import type { DayKey } from '../../core/types';

/** #/notes/diary, and #/notes/diary/2027-01-02 for one day. */
export const DIARY = 'diary';
/** #/notes/all: every note, wherever it is kept. */
export const ALL = 'all';

/** `asked` is the day in the address it was opened with. */
export interface Place { day: DayKey; page: number; asked?: string }
let place: Place | null = null;
/** True while the last list looked at is the diary, so a note leads back to it. */
let reading = false;

export const lastPlace = () => place;
export const keepPlace = (now: Place | null) => { place = now; };
export const fromDiary = () => reading;
export const setFromDiary = (now: boolean) => { reading = now; };

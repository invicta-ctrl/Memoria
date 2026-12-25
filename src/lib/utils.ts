import { clsx, type ClassValue } from 'clsx';

// shadcn's cn without tailwind-merge: the app's overrides are plain CSS, which already beats utilities,
// so there is nothing to merge and about 8 kB stays out of the first load.
export const cn = (...inputs: ClassValue[]) => clsx(inputs);

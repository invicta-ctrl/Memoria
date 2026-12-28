// Hands a file to the person: the share sheet on a phone or tablet, where it can go to Files, and a download elsewhere.
import { dayKey } from './dates';

/** The kept copy of data that could not be read, as it was, so that someone can look into it. */
export const saveDamaged = (text: string) => saveFile('memoria-unreadable-copy.json', text, 'application/json');

/** A kept whole copy, as it was, dated by when it was kept. */
export const saveKept = (text: string, at: string) => saveFile(`memoria-kept-copy-${dayKey(new Date(at))}.json`, text, 'application/json');

/** False when the person closed the share sheet. */
export async function saveFile(name: string, content: BlobPart, type: string): Promise<boolean> {
  const file = new File([content], name, { type });
  // On a computer a download is what people expect, even where sharing exists.
  if (window.matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return true;
    } catch (error) {
      if ((error as { name?: string }).name === 'AbortError') return false;
      // Refused, for example because preparing took too long after the tap. The download still works.
    }
  }
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  // Revoking at once stops the download in some browsers.
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}

// How much the Mind and the notes hold as one. Apart from the first load: it brings the light cards and the map of topics.
import { heldCards, loadCards, onCards } from './card-store';
import { joinMind } from './one-mind';
import { heldMap, loadMap, onMap } from './pc-store';
import { memoryNodes } from './rules';
import type { AppData } from './types';

export interface Totals { nodes: number; notes: number }
/** null where nothing is here but what is saved. */
export const totalsOf = (data: AppData): Totals | null => (!heldCards().length && !heldMap()?.topics.length ? null : { nodes: memoryNodes(joinMind(data.mind, heldMap(), heldCards())).length, notes: data.notes.length + heldCards().length });

/** Calls back whenever what is here beside the saved data changes, and brings the newest of it once. */
export function watchTotals(changed: () => void): () => void {
  const off = [onCards(changed), onMap(changed)];
  void loadCards();
  void loadMap();
  return () => off.forEach((stop) => stop());
}

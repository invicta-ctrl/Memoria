// A made-up map of everything on a PC, as a phone keeps it, for the tests and pictures of Mind. Every name is made up.
import type { Page } from '@playwright/test';

const SPACES = ['Orchard', 'Lighthouse', 'Workshop', 'Ferry', 'Observatory', 'Foundry', 'Allotment', 'Studio'];
const PROJECTS = ['Tide Tables', 'Seed Library', 'Night Market', 'Repair Club', 'Paper Maps', 'Bell Tower'];
const THINGS = ['roof beams', 'drainage plan', 'spring planting', 'lens cleaning', 'ticket office', 'harbour lights', 'bread oven', 'rain gauge', 'kite workshop', 'old letters', 'garden wall', 'boat repair'];
const SAYS = ['Notes on', 'Ideas for', 'Questions about', 'What we decided on', 'Costs of', 'A first look at', 'Photos of'];

export const wholeId = (n: number) => `eng_${String(n).padStart(26, '0')}`;
/** `count` notes over the last months of 2026, the first ones the most linked. */
export function madeUpWhole(count: number) {
  let seed = 7;
  const r = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const notes = Array.from({ length: count }, (_, i) => {
    const space = Math.floor(Math.pow(r(), 1.6) * (SPACES.length + 1));
    return {
      engram_id: wholeId(i), display_title: `${SAYS[Math.floor(r() * SAYS.length)]} the ${THINGS[Math.floor(r() * THINGS.length)]}`, author_role: r() < 0.6 ? 'ai' : 'self',
      created_at: new Date(Date.UTC(2025, 9, 1) + Math.floor(Math.pow(r(), 0.7) * 420) * 86_400_000 + i * 1000).toISOString(),
      ...(space < SPACES.length ? { space_name: SPACES[space], ...(r() < 0.7 ? { subproject: PROJECTS[Math.floor(r() * PROJECTS.length)] } : {}) } : {}),
      ...(i % 97 === 5 ? { private: true } : {}), ...(i % 3 === 0 ? { source_app: 'claude-code' } : {}),
    };
  });
  const links: [string, string][] = [];
  for (let i = 1; i < count; i++) {
    if (r() < 0.55) links.push([wholeId(i), wholeId(i - 1)]);
    if (r() < 0.25) links.push([wholeId(i), wholeId(Math.floor(r() * Math.min(i, 30)))]);
  }
  return { at: Date.UTC(2026, 11, 28, 12), notes, links };
}

/** Puts it where the app keeps it, before Mind is opened. */
export async function keepWhole(page: Page, count: number): Promise<void> {
  await page.evaluate((whole) => new Promise<void>((done, fail) => {
    const open = indexedDB.open('memoria-whole', 1);
    open.onupgradeneeded = () => void open.result.createObjectStore('whole');
    open.onerror = () => fail(open.error);
    open.onsuccess = () => {
      const work = open.result.transaction('whole', 'readwrite');
      work.objectStore('whole').put(whole, 'whole');
      work.oncomplete = () => { open.result.close(); done(); };
    };
  }), madeUpWhole(count));
}

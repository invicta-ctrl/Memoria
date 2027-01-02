// Empties this device: what is saved, the kept copies and recordings, and the settings. What is on the server is not
// touched. Used after starting over, and on a device whose account was erased, once the person says so. The claim
// stays, because only it can make the next account. So does the saved app, which holds nothing of the person's.
import { CLAIM } from './account';
import { setSync } from './sync-choice';

export async function eraseDevice(): Promise<void> {
  // First, so that an answer still on its way is not kept in a store made anew.
  setSync(false);
  // An open connection closes itself when asked to make way (device-store.ts).
  await Promise.all(['memoria', 'memoria-recordings', 'memoria-cards', 'memoria-pc', 'memoria-whole'].map((name) => new Promise<void>((done) => {
    const request = indexedDB.deleteDatabase(name);
    request.onsuccess = request.onerror = request.onblocked = () => done();
  })));
  for (const key of Object.keys(localStorage)) if (key.startsWith('memoria') && key !== CLAIM) localStorage.removeItem(key);
}

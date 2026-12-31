// Empties this device: what is saved, the kept copies and recordings, the settings and the saved app. What is on the
// server is not touched. Used after starting over, and on a device whose account was erased, once the person says so.
// The claim stays, because only it can make the next account.
import { CLAIM } from './account';

export async function eraseDevice(): Promise<void> {
  // An open connection closes itself when asked to make way (device-store.ts).
  await Promise.all(['memoria', 'memoria-recordings'].map((name) => new Promise<void>((done) => {
    const request = indexedDB.deleteDatabase(name);
    request.onsuccess = request.onerror = request.onblocked = () => done();
  })));
  for (const key of Object.keys(localStorage)) if (key.startsWith('memoria') && key !== CLAIM) localStorage.removeItem(key);
  if (typeof caches !== 'undefined') for (const name of await caches.keys()) if (name.startsWith('memoria')) await caches.delete(name);
}

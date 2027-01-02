// What the charts share: their size, and the dust, which on a chart is only a faint bloom round each note.
import type { Bend } from './curve';
import type { Particles } from './particles';

export const WIDTH = 380;
export const HEIGHT = 230;
/** Room above a cluster or an area for its name, in map units. */
export const NAME = 10;
export const STRAIGHT: Bend = { x: 0, y: 0, z: 0, pull: 0, wiggle: 0, curl: 0 };

export function bloom(notes: Float32Array, p: Particles, spread: number): Float32Array {
  const dust = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const n = p.note[i]!;
    dust[i * 3] = notes[n * 3]! + p.g[i * 3]! * spread;
    dust[i * 3 + 1] = notes[n * 3 + 1]! + p.g[i * 3 + 1]! * spread;
  }
  return dust;
}

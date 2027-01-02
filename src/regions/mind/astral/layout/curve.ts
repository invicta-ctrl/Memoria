// One link is a bent thread. The same maths runs in the line shader (scene/shaders.ts): change both.
export type Vec3 = [number, number, number];

export interface Bend { x: number; y: number; z: number; pull: number; wiggle: number; curl: number }

/** One field for all threads, so neighbours curl together: that is what bundles them and parts them. */
export const curlField = (x: number, y: number, z: number): Vec3 => [
  Math.sin(y * 0.11 + 2 * Math.sin(z * 0.07)) + 0.45 * Math.sin(z * 0.29 + x * 0.17),
  Math.sin(z * 0.13 + 2 * Math.sin(x * 0.061)) + 0.45 * Math.sin(x * 0.31 + y * 0.19),
  Math.sin(x * 0.09 + 2 * Math.sin(y * 0.083)) + 0.45 * Math.sin(y * 0.27 + z * 0.23),
];

export function curvePoint(a: ArrayLike<number>, ai: number, b: ArrayLike<number>, bi: number, seed: number, t: number, bend: Bend): Vec3 {
  const ax = a[ai]!, ay = a[ai + 1]!, az = a[ai + 2]!;
  const bx = b[bi]!, by = b[bi + 1]!, bz = b[bi + 2]!;
  const len = Math.hypot(bx - ax, by - ay, bz - az) * bend.wiggle;
  const mx = (ax + bx) / 2, my = (ay + by) / 2, mz = (az + bz) / 2;
  const cx = mx + (bend.x - mx) * bend.pull + Math.sin(seed * 91) * len;
  const cy = my + (bend.y - my) * bend.pull + Math.cos(seed * 47) * len;
  const cz = mz + (bend.z - mz) * bend.pull + Math.sin(seed * 29) * len;
  const s = 1 - t;
  // a finer second wave, still zero at both ends
  const w = Math.sin(t * 9.4248 + seed * 13) * Math.sin(t * Math.PI) * len * 0.22;
  const px = s * s * ax + 2 * s * t * cx + t * t * bx + w, py = s * s * ay + 2 * s * t * cy + t * t * by - w * 0.6, pz = s * s * az + 2 * s * t * cz + t * t * bz + w * 0.4;
  if (!bend.curl) return [px, py, pz];
  const [fx, fy, fz] = curlField(px, py, pz);
  // nothing at the ends, so a thread still starts and finishes on its notes
  const k = bend.curl * Math.sqrt(Math.max(0, Math.sin(t * Math.PI)));
  return [px + fx * k, py + fy * k, pz + fz * k];
}

export const linkSeed = (l: number) => (l * 0.6180339887) % 1;

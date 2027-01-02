// How a point travels between two shapes. The same maths runs in scene/shaders.ts: change both.
export function flowEase(progress: number, seed: number, stagger: number, easeOut: boolean): number {
  const t = Math.min(1, Math.max(0, progress * (1 + stagger) - seed * stagger));
  if (easeOut) return 1 - Math.pow(1 - t, 4);
  // away quickly, then a long settle, as timed from the recording (docs/LOOK.md)
  const rise = t * Math.sqrt(t), rest = (1 - t) * (1 - t) * (1 - t);
  return rise / (rise + rest);
}

/** Writes the position of point i into out (which may be `from` itself). */
export function flowAt(out: Float32Array, o: number, from: Float32Array, to: Float32Array, i: number, seed: number, progress: number, stagger: number, swirl: number, easeOut: boolean) {
  const e = flowEase(progress, seed, stagger, easeOut);
  const ax = from[i]!, ay = from[i + 1]!, az = from[i + 2]!;
  const dx = to[i]! - ax, dy = to[i + 1]! - ay, dz = to[i + 2]! - az;
  // a point that has not left or has arrived needs no swirl, and most points most of the time are one or the other
  if (e <= 0 || e >= 1) {
    const at = e <= 0 ? from : to;
    out[o] = at[i]!;
    out[o + 1] = at[i + 1]!;
    out[o + 2] = at[i + 2]!;
    return;
  }
  // not Math.hypot: it is many times slower, and this runs for every point
  const bump = Math.sin(Math.PI * e) * Math.sqrt(dx * dx + dy * dy + dz * dz) * swirl;
  out[o] = ax + dx * e + bump * Math.sin(seed * 37);
  out[o + 1] = ay + dy * e + bump * Math.cos(seed * 53);
  out[o + 2] = az + dz * e + bump * Math.sin(seed * 71);
}

// How a page turns, without a screen. The leaf is a row of strips from the fold outward, each at its own angle, so it
// bends as paper does. 0 is flat on the lower half, PI is flat on the upper half.

export interface Strip { y: number; z: number; angle: number }

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** Where each strip lies when the leaf as a whole is at `angle`. The edge goes first, and lags as the leaf comes down. */
export function curl(angle: number, heights: number[]): Strip[] {
  const whole = heights.reduce((sum, h) => sum + h, 0);
  const bend = 1.05 * Math.sin(2 * angle) + 0.3 * Math.sin(angle);
  let y = 0;
  let z = 0;
  let gone = 0;
  return heights.map((h) => {
    const strip = { y, z, angle: clamp(angle + bend * ((gone + h / 2) / whole - 0.35), 0, Math.PI) };
    y += h * Math.cos(strip.angle);
    z += h * Math.sin(strip.angle);
    gone += h;
    return strip;
  });
}

/** The angle at which the spot first touched, `reach` from the fold, has moved `moved` toward the other side. */
export const angleAt = (moved: number, reach: number): number => Math.acos(clamp(1 - moved / reach, -1, 1));
/** How far a spot has moved at an angle: what angleAt undoes. */
export const movedAt = (angle: number, reach: number): number => reach * (1 - Math.cos(angle));

/** A page with nothing after it gives a little, and no more. */
export const held = (angle: number): number => 0.42 * (1 - Math.exp(-angle / 0.9));

/** Where a leaf let go of comes to lie: a flick carries it, otherwise the nearer side. */
export const landsOver = (angle: number, speed: number): boolean => angle + speed * 0.16 > Math.PI / 2;

const PULL = 95;
const DRAG = 17;

/** One moment of a leaf coming to rest. Small steps, so a slow screen sees the same turn with fewer pictures. */
export function settle(angle: number, speed: number, to: number, seconds: number): { angle: number; speed: number; done: boolean } {
  let a = angle;
  let v = speed;
  for (let left = Math.min(seconds, 0.064); left > 0; left -= 0.004) {
    const dt = Math.min(left, 0.004);
    v += ((to - a) * PULL - v * DRAG) * dt;
    a += v * dt;
    // Paper does not go through the page it lands on.
    if (a <= 0 || a >= Math.PI) {
      a = clamp(a, 0, Math.PI);
      v = 0;
    }
  }
  const done = Math.abs(to - a) < 0.008 && Math.abs(v) < 0.4;
  return { angle: done ? to : a, speed: done ? 0 : v, done };
}

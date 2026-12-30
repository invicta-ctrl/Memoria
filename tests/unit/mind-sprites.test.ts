// The two small pictures the dots are shaded with, made in code and the same every time.
import { describe, expect, it } from 'vitest';
import { glowGrainPicture, lightPicture } from '../../src/regions/mind/sprites';

/** The channels of one point of a square picture. */
const at = (picture: Uint8Array, size: number, x: number, y: number) => [...picture.slice((y * size + x) * 4, (y * size + x) * 4 + 4)];

describe('the pictures', () => {
  it('light a ball from above and to the left, with one highlight', () => {
    const light = lightPicture(64);
    expect(light).toHaveLength(64 * 64 * 4);
    expect(lightPicture(64)).toEqual(light);
    // Rows run up: the upper left is at a high row.
    const [shade, shine] = at(light, 64, 20, 46);
    expect(shade).toBeGreaterThan(at(light, 64, 44, 16)[0]!);
    expect(shine).toBeGreaterThan(at(light, 64, 44, 16)[1]!);
  });

  it('hold a glow that falls off in one channel and a grain in another', () => {
    const packed = glowGrainPicture(128);
    expect(packed).toHaveLength(128 * 128 * 4);
    expect(glowGrainPicture(128)).toEqual(packed);
    expect([64, 90, 110, 127].map((x) => at(packed, 128, x, 64)[0])).toEqual([64, 90, 110, 127].map((x) => at(packed, 128, x, 64)[0]).sort((a, b) => b! - a!));
    expect(at(packed, 128, 127, 64)[0]).toBe(0);
    const grain = Array.from({ length: 128 * 128 }, (_, i) => packed[i * 4 + 1]!);
    const mean = grain.reduce((sum, v) => sum + v, 0) / grain.length;
    expect(Math.abs(mean - 128)).toBeLessThan(6);
    expect(new Set(grain).size).toBeGreaterThan(200);
  });
});

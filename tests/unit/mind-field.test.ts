import { expect, test } from 'vitest';
import { decodeId, encodeId, flightTo, nearestId, type Vec } from '../../src/regions/mind/logic';

test('a dot keeps its number as a colour, also past 65,535', () => {
  for (const index of [0, 1, 254, 255, 256, 65534, 65535, 65536, 70000, 16_000_000]) {
    const colour = encodeId(index);
    expect(colour.every((part) => Number.isInteger(part) && part >= 0 && part <= 255)).toBe(true);
    expect(decodeId(...colour)).toBe(index);
  }
  // Black is the empty background, so no dot may be black.
  expect(decodeId(0, 0, 0)).toBe(-1);
});

const SIZE = 9;
const patch = (dots: [x: number, y: number, index: number][]) => {
  const pixels = new Uint8Array(SIZE * SIZE * 4);
  for (const [x, y, index] of dots) pixels.set([...encodeId(index), 255], (y * SIZE + x) * 4);
  return pixels;
};

test('the dot picked is the one nearest the middle of the patch, within reach', () => {
  expect(nearestId(patch([]), 4)).toBe(-1);
  expect(nearestId(patch([[6, 4, 1], [3, 4, 70000]]), 4)).toBe(70000);
  // A corner of the square patch is farther away than the reach.
  expect(nearestId(patch([[0, 0, 5]]), 4)).toBe(-1);
});

/** Where a point is after the field turns around its upright axis, as three turns it. */
const turned = ([x, y, z]: Vec, angle: number): Vec => [x * Math.cos(angle) + z * Math.sin(angle), y, -x * Math.sin(angle) + z * Math.cos(angle)];

test('a flight turns the node to the front by the shorter way and looks at its height', () => {
  for (const [node, from] of [[[1.2, 0.5, 0.3], 0], [[-0.4, -0.7, -0.6], 3], [[0.1, 0, -1], -7]] as [Vec, number][]) {
    const flight = flightTo(node, from);
    expect(Math.abs(flight.turn)).toBeLessThanOrEqual(Math.PI);
    const [x, y, z] = turned(node, from + flight.turn);
    expect(x).toBeCloseTo(0);
    expect(y).toBe(flight.y);
    expect(z).toBeCloseTo(flight.near);
    expect(flight.near).toBeGreaterThan(0);
  }
});

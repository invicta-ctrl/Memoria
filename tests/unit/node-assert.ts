// The few asserts Cortex's finder tests use (node:assert), so that their cases stand here as they are written there.
import { expect } from 'vitest';

export default {
  ok: (value: unknown, message?: string) => void expect(value, message).toBeTruthy(),
  equal: (actual: unknown, wanted: unknown, message?: string) => void expect(actual, message).toBe(wanted),
  deepEqual: (actual: unknown, wanted: unknown, message?: string) => void expect(actual, message).toEqual(wanted),
  match: (text: string, shape: RegExp, message?: string) => void expect(text, message).toMatch(shape),
};

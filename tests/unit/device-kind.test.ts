import { describe, expect, it } from 'vitest';
import { deviceKind } from '../../src/core/device-kind';

const kind = (userAgent: string, maxTouchPoints = 0) => deviceKind({ userAgent, maxTouchPoints });

describe('the kind of a device', () => {
  it('tells an iPad that says it is a Mac by its touch points', () => {
    expect(kind('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari', 5)).toBe('tablet');
    expect(kind('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari')).toBe('pc');
    expect(kind('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome', 10)).toBe('pc');
    expect(kind('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile', 5)).toBe('phone');
    expect(kind('Mozilla/5.0 (Linux; Android 15) Chrome Mobile', 5)).toBe('phone');
    expect(kind('Mozilla/5.0 (Linux; Android 15) Chrome', 5)).toBe('tablet');
  });
});

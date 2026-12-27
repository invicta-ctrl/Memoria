import { describe, expect, it } from 'vitest';
import { deviceOf } from '../../src/setup/device';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';
const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36';
const ANDROID_TABLET = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';
const LINUX = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';

describe('what kind of device this is', () => {
  it('tells phones, tablets and PCs apart', () => {
    expect(deviceOf(IPHONE, 5, true)).toEqual({ kind: 'phone', name: 'iPhone' });
    // An iPad says it is a Mac.
    expect(deviceOf(MAC, 5, true)).toEqual({ kind: 'tablet', name: 'iPad' });
    expect(deviceOf(MAC, 0, false)).toEqual({ kind: 'pc', name: 'Mac' });
    expect(deviceOf(ANDROID, 5, true).kind).toBe('phone');
    expect(deviceOf(ANDROID_TABLET, 5, true).kind).toBe('tablet');
    // A touch screen does not make a laptop a tablet.
    expect(deviceOf(WINDOWS, 10, false).kind).toBe('pc');
    expect(deviceOf(WINDOWS, 10, true).kind).toBe('pc');
    expect(deviceOf(LINUX, 0, false).kind).toBe('pc');
    expect(deviceOf(LINUX, 5, true).kind).toBe('tablet');
  });
});

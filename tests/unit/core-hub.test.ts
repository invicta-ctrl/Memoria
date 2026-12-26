import { describe, expect, it } from 'vitest';
import { LocalMockAdapter } from '../../src/core/data-adapter';
import { ago, batteryLow, formatSize, newestFirst } from '../../src/regions/core-hub/logic';
import { MemoryStorage, NOW, seed } from './helpers';

const before = (ms: number) => new Date(NOW.getTime() - ms).toISOString();

describe('core-hub formatting', () => {
  it('says how long ago a heartbeat was', () => {
    expect(ago(before(20_000), NOW)).toBe('just now');
    expect(ago(before(4 * 60_000), NOW)).toBe('4 min ago');
    expect(ago(before(3 * 3_600_000), NOW)).toBe('3 h ago');
    expect(ago(before(24 * 3_600_000), NOW)).toBe('1 day ago');
    expect(ago(before(72 * 3_600_000), NOW)).toBe('3 days ago');
    // A clock that runs behind must not show a time in the future.
    expect(ago(before(-60_000), NOW)).toBe('just now');
  });

  it('calls a battery low at 20 % and under', () => {
    expect([0, 20, 21, 100].map(batteryLow)).toEqual([true, true, false, false]);
  });

  it('writes sizes in the largest unit that fits', () => {
    expect(formatSize(24)).toBe('24 KB');
    expect(formatSize(5120)).toBe('5 MB');
    expect(formatSize(1536)).toBe('1.5 MB');
    expect(formatSize(812_000)).toBe('793 MB');
    expect(formatSize(2 * 1024 * 1024)).toBe('2 GB');
  });

  it('lists the newest audit entries first without changing the log', () => {
    const log = [1, 2, 3];
    expect(newestFirst(log, 2)).toEqual([3, 2]);
    expect(log).toEqual([1, 2, 3]);
  });
});

describe('core-hub agent switches', () => {
  it('keeps both kill switches and their audit entries after a restart', async () => {
    const storage = new MemoryStorage();
    const open = () => new LocalMockAdapter({ seed, storage, now: () => NOW });
    const first = open();
    await first.dispatch({ type: 'agents.setAccess', read: false });
    await first.dispatch({ type: 'agents.setAccess', write: true });

    const { core } = (await open().load()).data;
    expect(core.access).toEqual({ read: false, write: true });
    expect(newestFirst(core.audit, 2).map((e) => e.target)).toEqual(['Agent write turned on', 'Agent read turned off']);
  });
});

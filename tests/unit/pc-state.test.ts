import { describe, expect, it } from 'vitest';
import { pcState } from '../../src/regions/core-hub/logic';

const AT = Date.parse('2027-01-01T08:00:00Z');
const view = (pc_online: boolean, age_ms: number) => ({ pc_online, age_ms, quiet_after_ms: 60_000 });

describe('whether the PC is on, from an answer this device holds', () => {
  it('says on only for as long as the last report of the PC does', () => {
    expect(pcState(view(true, 20_000), AT, AT + 40_000)).toBe('on');
    expect(pcState(view(true, 20_000), AT, AT + 40_001)).toBe('unknown');
  });

  it('says off only while the answer itself is new: the PC may be back since', () => {
    expect(pcState(view(false, 9 * 3_600_000), AT, AT + 60_000)).toBe('off');
    expect(pcState(view(false, 9 * 3_600_000), AT, AT + 60_001)).toBe('unknown');
  });

  it('says nothing when the clock of this device was turned back', () => {
    expect(pcState(view(true, 0), AT, AT - 1)).toBe('unknown');
  });
});

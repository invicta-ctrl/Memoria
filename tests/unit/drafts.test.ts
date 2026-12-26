import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearDrafts, DRAFTS_KEY, readDraft, reloadDrafts, writeDraft } from '../../src/core/drafts';
import { MemoryStorage } from './helpers';

let storage: MemoryStorage;

beforeEach(() => {
  storage = new MemoryStorage();
  vi.stubGlobal('localStorage', storage);
  reloadDrafts();
});
afterEach(() => vi.unstubAllGlobals());

describe('unsent words', () => {
  it('survive a reload, each box apart', () => {
    writeDraft('note', 'half a thought');
    writeDraft('voice', 'said this');
    reloadDrafts();
    expect([readDraft('note'), readDraft('voice'), readDraft('other')]).toEqual(['half a thought', 'said this', '']);
  });

  it('leave nothing behind once sent or cleared', () => {
    writeDraft('note', 'x');
    writeDraft('note', '');
    expect(storage.getItem(DRAFTS_KEY)).toBeNull();
    writeDraft('note', 'y');
    clearDrafts();
    expect(storage.getItem(DRAFTS_KEY)).toBeNull();
    expect(readDraft('note')).toBe('');
  });

  it('stay in memory when the device refuses to store them', () => {
    storage.quota = true;
    writeDraft('note', 'kept');
    expect(readDraft('note')).toBe('kept');
  });

  it('ignore a damaged value', () => {
    for (const bad of ['{broken', 'null', '[1]', '{"note":5}']) {
      storage.setItem(DRAFTS_KEY, bad);
      reloadDrafts();
      expect(readDraft('note')).toBe('');
    }
  });
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decide, run } from './prune-branches.mjs';

const pull = (o = {}) => ({ number: 1, merged_at: '2026-01-01', merge_commit_sha: 'merge', base: { ref: 'main' }, head: { ref: 'feat/a', sha: 'tip' }, ...o });
const on = (branch, pulls, openPulls = []) => decide({ name: 'feat/a', sha: 'tip', ...branch }, { defaultBranch: 'main', openPulls, pulls }).prune;

test('prunes the branch of a merged pull request', () => assert.equal(on({}, [pull()]), true));
test('prunes it after a fast-forward merge too', () => assert.equal(on({}, [pull({ merge_commit_sha: 'tip' })]), true));
test('prunes an additional branch whose work was merged', () => assert.equal(on({ name: 'feat/extra' }, [pull()]), true));
test('keeps main and protected branches', () => {
  assert.equal(on({ name: 'main' }, [pull()]), false);
  assert.equal(on({ protected: true }, [pull()]), false);
});
test('keeps a branch with commits added after the merge', () => assert.equal(on({ sha: 'newer' }, []), false));
test('keeps a new branch that starts at a merge commit on main', () => assert.equal(on({ name: 'feat/new', sha: 'merge' }, [pull()]), false));
test('keeps a branch whose pull request was closed without merging', () => assert.equal(on({}, [pull({ merged_at: null })]), false));
test('keeps a branch merged only into another branch', () => assert.equal(on({}, [pull({ base: { ref: 'feat/b' } })]), false));
test('keeps a branch that an open pull request uses', () => {
  assert.equal(on({}, [pull()], [pull({ number: 2, merged_at: null })]), false);
  assert.equal(on({}, [pull()], [pull({ number: 2, merged_at: null, base: { ref: 'feat/a' }, head: { ref: 'x', sha: 'y' } })]), false);
});

function fake({ refNow = 'tip' } = {}) {
  const deleted = [];
  const api = async (method, path) => {
    if (method === 'DELETE') return void deleted.push(path);
    if (path.startsWith('/branches')) return [{ name: 'main', commit: { sha: 'merge' } }, { name: 'feat/a#1', commit: { sha: 'tip' } }];
    if (path.startsWith('/pulls')) return [];
    if (path.startsWith('/commits/tip/pulls')) return [pull({ head: { ref: 'feat/a#1', sha: 'tip' } })];
    if (path.startsWith('/git/ref/')) return refNow && { object: { sha: refNow } };
    throw new Error(`unexpected ${method} ${path}`);
  };
  return { api, deleted };
}
const go = (f, dryRun = false) => run({ api: f.api, defaultBranch: 'main', dryRun, log() {} });

test('deletes only the merged branch, with its name escaped', async () => { const f = fake(); await go(f); assert.deepEqual(f.deleted, ['/git/refs/heads/feat/a%231']); });
test('a dry run deletes nothing', async () => { const f = fake(); await go(f, true); assert.deepEqual(f.deleted, []); });
test('skips a branch that changed or vanished during the run', async () => {
  for (const refNow of ['newer', null]) { const f = fake({ refNow }); await go(f); assert.deepEqual(f.deleted, []); }
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { problems } from './check-repo.mjs';

const CI = '.github/workflows/ci.yml';
const good = () => new Map([
  ...['README.md', 'AGENTS.md', 'CLAUDE.md', 'CHANGELOG.md', 'docs/CURRENT.md', 'docs/ROADMAP.md', '.github/pull_request_template.md'].map((p) => [p, 'text\n']),
  ...[CI, '.github/workflows/prune-branches.yml'].map((p) => [p, `permissions:\n  contents: read\n    - uses: a/b@${'a'.repeat(40)} # v1\n`]),
]);
const withFile = (path, body) => problems(good().set(path, body)).join('\n');

test('a clean repository passes', () => assert.deepEqual(problems(good()), []));
test('a required file is missing', () => { const f = good(); f.delete('AGENTS.md'); assert.match(problems(f).join(), /AGENTS\.md: required/); });
test('secret files and contents', () => {
  assert.match(withFile('launcher/.env', 'A=1'), /secrets/);
  assert.match(withFile('.env.local', 'A=1'), /secrets/);
  assert.equal(withFile('.env.example', 'A='), '');
  assert.match(withFile('a.txt', `ghp_${'a'.repeat(36)}`), /GitHub token/);
  assert.match(withFile('a.txt', `-----BEGIN ${'RSA'} PRIVATE KEY-----`), /private key/);
});
test('merge conflicts and big files', () => {
  assert.match(withFile('a.txt', `${'<'.repeat(7)} HEAD\n`), /conflict/);
  assert.match(withFile('a.bin', { bytes: 6 * 1024 * 1024 }), /5 MB/);
});
test('Markdown links', () => {
  assert.match(withFile('docs/a.md', '[x](missing.md)'), /broken link/);
  assert.equal(withFile('docs/a.md', '[x](../README.md#top) [y](https://example.com) [z](/docs/) `[c](no.md)`'), '');
});
test('workflow hardening', () => {
  assert.match(withFile('.github/workflows/x.yml', 'permissions: {}\n  - uses: a/b@v4\n'), /pin a\/b@v4/);
  assert.match(withFile('.github/workflows/x.yml', 'name: x\n'), /permissions/);
});
test('app code needs an app job', () => {
  assert.match(withFile('launcher/package.json', '{}'), /"app" job/);
  const f = good().set('launcher/package.json', '{}'); f.set(CI, `${f.get(CI)}jobs:\n  app:\n`);
  assert.deepEqual(problems(f), []);
});
test('changelog', () => {
  assert.match(problems(good(), ['scripts/a.mjs']).join(), /CHANGELOG/);
  assert.deepEqual(problems(good(), ['scripts/a.mjs', 'CHANGELOG.md']), []);
  assert.deepEqual(problems(good(), ['README.md']), []);
});

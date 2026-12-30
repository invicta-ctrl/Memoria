import assert from 'node:assert/strict';
import { test } from 'node:test';
import { problems } from './check-repo.mjs';

const CI = '.github/workflows/ci.yml';
const good = () => new Map([
  ...['README.md', 'AGENTS.md', 'CLAUDE.md', 'CHANGELOG.md', 'docs/CURRENT.md', 'docs/PLAN.md', '.github/pull_request_template.md'].map((p) => [p, 'text\n']),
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
  // The file and the line only: the target could be someone's name.
  const broken = withFile('docs/a.md', 'one\n```\ncode\n```\n[x](zed-made-up.md)');
  assert.match(broken, /^docs\/a\.md:5: broken link/m);
  assert.doesNotMatch(broken, /zed/);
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

test('tunnel settings and the project’s own secrets are caught, by file and line', () => {
  assert.match(withFile('x/cloudflared.yml', 'tunnel: a'), /secrets/);
  assert.match(withFile('cloudflared-home.yaml', 'tunnel: a'), /secrets/);
  assert.match(withFile('a.txt', `one\nre_${'a'.repeat(8)}_${'b'.repeat(22)}`), /a\.txt:2: .*Resend/);
  assert.match(withFile('a.txt', `cfut_${'a'.repeat(40)}`), /Cloudflare/);
  assert.match(withFile('a.txt', `untrusted comment: rsign encrypted ${'secret'} key`), /signing/);
  assert.match(withFile('a.txt', `ASTRAL_TELEMETRY_TOKEN=${'a1'.repeat(16)}`), /named secret/);
  assert.equal(withFile('a.yml', 'RESEND_API_KEY: ${{ secrets.RESEND_API_KEY }}\nTAURI_SIGNING_PRIVATE_KEY=$KEY\nCLOUDFLARE_API_TOKEN=<your token>\nASTRAL_TELEMETRY_TOKEN:made-up-token-for-the-tests\n'), '');
});

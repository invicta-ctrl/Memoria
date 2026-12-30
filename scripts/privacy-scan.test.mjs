import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { commitProblems, exceptions, problems } from './privacy-scan.mjs';

const check = (path, text) => problems(new Map([[path, text]])).join('\n');
// Built from parts so that this file does not match its own patterns.
const at = '@';

test('personal data is caught', () => {
  assert.match(check('a.md', `mail someone${at}somewhere.ph today`), /email/);
  assert.match(check('a.ts', `call ${'09'}17 123 4567`), /mobile/);
  assert.match(check('a.ts', `call ${'+63'} 917-123-4567`), /mobile/);
  assert.match(check('a.md', `C:${'\\'}Users${'\\'}someone${'\\'}notes`), /user name/);
  assert.match(check('a.md', `/${'home'}/someone/notes`), /user name/);
  assert.match(check('people/a.md', `---\ntype: ${'person'}\nname: X\n---\n`), /person note/);
  assert.match(check('Plan/a.md', 'x'), /private/);
  assert.match(check('02-Areas/People/a.md', 'x'), /private/);
});

test('a binary file of an unreviewed type is refused', () => {
  assert.match(check('docs/a.pdf', null), /binary/);
  assert.match(check('a.xlsx', null), /binary/);
  assert.equal(check('src/regions/body/rig.glb', null), '');
});

test('sample data and tooling text pass', () => {
  assert.equal(check('src/a.ts', `a${at}example.com @handle vite${at}7.3.8 "@scope/pkg" 1234567890`), '');
  assert.equal(check('docs/a.md', 'Plan/ is private. Never commit a note with type: person.'), '');
  assert.equal(check('package-lock.json', `x${at}somewhere.io`), '');
  assert.equal(check('a.md', `Co-Authored-By: A Tool <noreply${at}somewhere.io>`), '');
  assert.match(check('a.md', `mail a.noreply${at}somewhere.io`), /email/);
  assert.equal(check('public/a.png', null), '');
});

// Every leak below is made up, and built from parts.
const back = '\\';

test('each hit says the file and the line, and never the thing itself', () => {
  const found = check('docs/a.md', `one\ntwo\nmail someone${at}somewhere.ph now\n`);
  assert.match(found, /^docs\/a\.md:3: /);
  assert.doesNotMatch(found, /someone|somewhere/);
});

test('user folders are caught however they are written', () => {
  for (const path of [`C:${back}Users${back}${back}zedmadeup`, `C:/${'Users'}/zedmadeup/notes`, `cd /c/${'Users'}/zedmadeup/x`, `${'/home'}/zedmadeup`]) assert.match(check('a.md', `see ${path}`), /user name/, path);
  for (const path of [`C:/${'Users'}/<name>/x`, `C:${back}Users${back}you${back}x`, 'the /users/ route']) assert.equal(check('a.md', path), '', path);
});

test('a path into a private vault, a database, a saved copy and a government number are caught', () => {
  assert.match(check('a.md', `D:${back}Notes${back}Made Up Knowledge ${'Vault'}${back}a.md`), /vault/);
  assert.match(check('a.ts', `E:/x/02-${'Areas'}/y`), /vault/);
  for (const path of ['data/cortex.sqlite', 'a.db', 'a.db-wal', 'x/memoria-copy-2026-01-02.json', 'memoria-set-aside-2026-01-02.json', 'me.memoria-locked']) assert.match(check(path, 'x'), /database|saved copy/, path);
  assert.match(check('a.json', `{"version":10,"savedAt":"2026-01-02T00:00:00Z","data":{}}`), /saved copy/);
  assert.match(check('a.json', `MEMORIA-LOCKED-${'COPY'}\n{"v":1}\n`), /saved copy/);
  for (const number of [`1234-5678-9012-${'3456'}`, `12-3456789-${'0'}`, `123-456-789-${'000'}`]) assert.match(check('a.md', `no ${number}.`), /government/, number);
  assert.equal(check('a.ts', "const id = '550e8400-e29b-41d4-a716-446655440000'; // 2026-01-02 10-20-30"), '');
});

test('words from an ignored local list are caught, without being printed', () => {
  const found = problems(new Map([['a.md', 'first\nZed Made-Up was here']]), ['zed made-up']).join('\n');
  assert.match(found, /^a\.md:2: .*listed/);
  assert.doesNotMatch(found, /Zed/i);
});

test('the web address is one named exception, in the files that must hold it and nowhere else', () => {
  // Read from the file that must hold it, so that this one does not.
  const address = /https:\/\/[\w.-]+\.workers\.dev/.exec(readFileSync('src-tauri/src/net.rs', 'utf8'))[0];
  const owner = address.split('.')[1];
  const line = `const SERVER: &str = "${address}";`;
  assert.equal(check('src-tauri/src/net.rs', line), '');
  assert.deepEqual(exceptions(new Map([['src-tauri/src/net.rs', `\n${line}`]])), ['src-tauri/src/net.rs:2']);
  // A listed name is excused only inside that address.
  assert.equal(problems(new Map([['src-tauri/src/net.rs', line]]), [owner]).length, 0);
  assert.equal(problems(new Map([['src-tauri/src/net.rs', `${line} // ${owner}`]]), [owner]).length, 1);
  assert.match(check('docs/a.md', address), /web address/);
  // Only that host: any other is caught, in the same file too, and is not counted as the exception.
  for (const other of [`https://memoria.zedmadeup.${'workers.dev'}`, `https://other.${owner}.${'workers.dev'}`]) {
    assert.match(check('src-tauri/src/net.rs', other), /web address/, 'another host');
    assert.deepEqual(exceptions(new Map([['src-tauri/src/net.rs', other]])), []);
  }
});

test('the commits of a branch are read: added lines, messages and addresses', () => {
  const commit = (hash, author, message, diff) => `\u0001${hash}\u001f${author}\u001f1+a${at}users.noreply.github.com\u001f${message}\u0002${diff}`;
  const diff = `\ndiff --git a/a.md b/a.md\n--- a/a.md\n+++ b/a.md\n@@ -0,0 +7,2 @@\n+fine\n+key ghp_${'a'.repeat(36)}\n`;
  const log = commit('abc1234', `2+b${at}users.noreply.github.com`, `note for someone${at}somewhere.ph`, diff)
    + commit('def5678', `zed${at}somewhere.ph`, 'plain', '\ndiff --git a/x.sqlite b/x.sqlite\nnew file mode 100644\nBinary files /dev/null and b/x.sqlite differ\n');
  const found = commitProblems(log).join('\n');
  assert.match(found, /abc1234: a\.md:8: .*GitHub token/);
  assert.match(found, /abc1234: its message.*email/);
  assert.match(found, /def5678: its author or committer address/);
  assert.match(found, /def5678: x\.sqlite: .*database/);
  assert.doesNotMatch(found, /zed|somewhere|ghp_/);
});

/** What `git log` prints for one commit that adds `text` to a new file. */
const adds = (path, text) => {
  const lines = text.split('\n');
  return `\u0001abc1234\u001f2+b${at}users.noreply.github.com\u001f1+a${at}users.noreply.github.com\u001fplain\u0002\ndiff --git a/${path} b/${path}\nnew file mode 100644\n--- /dev/null\n+++ b/${path}\n@@ -0,0 +1,${lines.length} @@\n${lines.map((line) => `+${line}`).join('\n')}\n`;
};

test('what spans lines is caught in files and in commits alike', () => {
  const planted = {
    'person note': `---\nname: Zed Made-Up\ntype: ${'person'}\n---`,
    'saved copy': `{\n  "version": 10,\n  "savedAt": "2026-01-02T00:00:00Z",\n  "data": {}\n}`,
    'locked copy': `MEMORIA-LOCKED-${'COPY'}\n{"v":1}`,
  };
  for (const [what, text] of Object.entries(planted)) {
    const kind = new RegExp(what === 'person note' ? 'person note' : 'saved copy of data');
    assert.match(check('a.md', text), kind, what);
    const found = commitProblems(adds('docs/a.md', text)).join('\n');
    assert.match(found, kind, what);
    assert.match(found, /abc1234: docs\/a\.md:1: /, what);
    assert.doesNotMatch(found, /Zed/);
  }
});

test('an added line that starts "++ " is read, and only a file header is skipped', () => {
  const found = commitProblems(adds('a.md', `fine\n++ ghp_${'a'.repeat(36)}`)).join('\n');
  assert.match(found, /abc1234: a\.md:2: .*GitHub token/);
});

test('a new file with a token, or a file that can hold secrets, fails the scan before it is committed', () => {
  assert.match(check('notes.txt', `key ghp_${'a'.repeat(36)}`), /^notes\.txt:1: .*GitHub token/);
  assert.match(check('cloudflared-tunnel.yml', 'x'), /can hold secrets/);
  assert.match(check('a/key.pem', 'x'), /can hold secrets/);
});

test('a record that starts on a later line is caught, in a file and among added lines', () => {
  const planted = {
    'saved copy': [`{"version":10,"savedAt":"2026-01-02T00:00:00Z","data":{}}`, /saved copy of data/],
    'locked copy': [`MEMORIA-LOCKED-${'COPY'}\n{"v":1}`, /saved copy of data/],
    'person note': [`---\nname: Zed Made-Up\ntype: ${'person'}\n---`, /person note/],
  };
  for (const [what, [text, kind]] of Object.entries(planted)) {
    const inFile = check('a.md', `one\ntwo\n${text}`);
    assert.match(inFile, kind, what);
    assert.match(inFile, /^a\.md:3: /m, what);
    const inCommit = commitProblems(adds('a.md', `fine\n${text}`)).join('\n');
    assert.match(inCommit, kind, what);
    assert.match(inCommit, /abc1234: a\.md:2: /, what);
  }
});

test('separate hunks are not read as one text, and each keeps its line numbers', () => {
  const commit = (hunks) => `\u0001abc1234\u001f2+b${at}users.noreply.github.com\u001f1+a${at}users.noreply.github.com\u001fplain\u0002\ndiff --git a/a.md b/a.md\n--- a/a.md\n+++ b/a.md\n${hunks}`;
  // Halves of a match, far apart in the file.
  assert.deepEqual(commitProblems(commit(`@@ -0,0 +3 @@\n+---\n@@ -0,0 +40 @@\n+type: ${'person'}\n`)), []);
  assert.deepEqual(commitProblems(commit(`@@ -0,0 +3 @@\n+MEMORIA-LOCKED-${'COPY'}\n@@ -0,0 +40 @@\n+{"v":1}\n`)), []);
  const found = commitProblems(commit(`@@ -0,0 +3 @@\n+fine\n@@ -0,0 +40,2 @@\n+fine\n+key ghp_${'a'.repeat(36)}\n`));
  assert.equal(found.length, 1);
  assert.match(found[0], /a\.md:41: .*GitHub token/);
});

test('a rule in prose is not a person note, and a hit names the front matter\u2019s own rule', () => {
  assert.equal(check('a.md', `text\n\n---\n\nmore\n\n---\n\nNever commit a note with type: ${'person'}.`), '');
  // The second rule opens the note; the first is prose and must not reach past it.
  assert.match(check('a.md', `text\n---\nmore\n---\nname: X\ntype: ${'person'}\n---`), /^a\.md:4: .*person note/m);
});

test('a path git writes in quotes is read back', () => {
  const header = (quoted) => `\u0001abc1234\u001f2+b${at}users.noreply.github.com\u001f1+a${at}users.noreply.github.com\u001fplain\u0002\ndiff --git "a/${quoted}" "b/${quoted}"\nnew file mode 100644\nBinary files /dev/null and "b/${quoted}" differ\n`;
  assert.match(commitProblems(header('a\\"b/x.sqlite')).join('\n'), /abc1234: a"b\/x\.sqlite: a database/);
  assert.match(commitProblems(header('\\303\\251\\ttab/x.db')).join('\n'), /abc1234: \u00e9\ttab\/x\.db: a database/);
});

test('a path that is not plain ASCII is named as it is in a real repository\u2019s commits', () => {
  const dir = mkdtempSync(join(tmpdir(), 'memoria-scan-'));
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Made Up', '-c', `user.email=1+made-up${at}users.noreply.github.com`, '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=', ...args], { cwd: dir });
  try {
    git('init', '-q');
    mkdirSync(join(dir, 'caf\u00e9'));
    writeFileSync(join(dir, 'caf\u00e9', 'me.db'), 'x');
    git('add', '.');
    git('commit', '-qm', 'made up');
    const run = spawnSync(process.execPath, [resolve('scripts/privacy-scan.mjs'), '--commits', 'HEAD'], { cwd: dir, encoding: 'utf8' });
    assert.equal(run.status, 1);
    assert.match(run.stderr, /: caf\u00e9\/me\.db: a database/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a long line of repeated drive letters is read in good time', () => {
  const started = Date.now();
  assert.equal(check('a.md', 'C:/'.repeat(60_000)), '');
  assert.ok(Date.now() - started < 5000, `took ${Date.now() - started} ms`);
});

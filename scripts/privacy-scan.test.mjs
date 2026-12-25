import assert from 'node:assert/strict';
import { test } from 'node:test';
import { problems } from './privacy-scan.mjs';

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
  assert.equal(check('public/a.png', null), '');
});

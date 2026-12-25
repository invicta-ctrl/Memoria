import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { violations } from './check-tokens.mjs';

const script = fileURLToPath(new URL('./check-tokens.mjs', import.meta.url));
const check = (path, text) => violations(new Map([[path, text]]));

test('raw colors are caught in every form', () => {
  for (const [path, text] of [
    ['src/regions/a/a.css', 'a { color: #fff; }'],
    ['src/regions/a/a.css', 'a { background: #1a2B3c80; }'],
    ['src/components/A.tsx', "const c = '#ff0000';"],
    ['src/components/A.tsx', "<div style={{ border: '1px solid rgb(0 0 0)' }} />"],
    ['src/core/a.ts', "const c = 'oklch(0.5 0.1 250)';"],
    ['src/core/a.ts', 'const c = hsl(${h});'],
    ['src/regions/a/scene.ts', 'new MeshBasicMaterial({ color: 0xff00aa })'],
    ['src/regions/a/a.css', 'a { border: 1px solid white; }'],
    ['src/regions/a/A.tsx', '<path fill="black" />'],
    ['src/components/ui/a.tsx', '<b className="bg-red-500" />'],
    ['src/components/ui/a.tsx', "cn('hover:text-white')"],
    ['src/components/ui/a.tsx', "cn('border-t-slate-200/50')"],
  ]) assert.equal(check(path, text).length, 1, `${path} ${text}`);
});

test('tokens and look-alikes pass', () => {
  const clean = 'a { color: var(--text); white-space: nowrap; background: color-mix(in oklab, currentColor 16%, transparent); border-color: var(--ring-white); }';
  assert.deepEqual(check('src/regions/a/a.css', clean), []);
  assert.deepEqual(check('src/components/ui/a.ts', "'bg-primary text-muted-foreground border-input bg-(--fill) text-base whitespace-nowrap'"), []);
  assert.deepEqual(check('src/core/a.ts', "const to = '#/pulse'; const tag = '#cele'; color.setRGB(r, g, b); tokenRgb('--heat-1'); new Color();"), []);
  assert.deepEqual(check('src/styles/theme.css', ':root { --a: oklch(0.5 0 0); --b: #fff; }'), []);
});

test('the command fails on a violation and passes without one', () => {
  const root = mkdtempSync(join(tmpdir(), 'tokens-'));
  try {
    mkdirSync(join(root, 'src', 'regions'), { recursive: true });
    writeFileSync(join(root, 'src', 'regions', 'a.css'), 'a { color: var(--text); }');
    execFileSync(process.execPath, [script, root], { stdio: 'pipe' });
    writeFileSync(join(root, 'src', 'regions', 'b.css'), 'b { color: #abcdef; }');
    assert.throws(() => execFileSync(process.execPath, [script, root], { stdio: 'pipe' }), (error) => error.status === 1 && String(error.stderr).includes('src/regions/b.css:1'));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

// The release workflow signs what installed apps will run, so what guards the signing key is checked here.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const workflow = readFileSync('.github/workflows/release-desktop.yml', 'utf8').replaceAll('\r\n', '\n');
const at = (text) => {
  const found = workflow.indexOf(text);
  assert.notEqual(found, -1, text);
  return found;
};

test('a commit that is not on main is refused, tags too, before any secret or registry code', () => {
  at('fetch-depth: 0');
  const refuse = at('git merge-base --is-ancestor $env:GITHUB_SHA origin/main');
  assert.ok(refuse < at('npm ci'));
  assert.ok(refuse < at('secrets.'));
  // The step has no condition that would skip it for a tag or a manual run.
  assert.doesNotMatch(workflow.slice(workflow.lastIndexOf('- name:', refuse), refuse), /\bif:/);
});

test('the job that signs waits in a named environment, and signs with the CLI that npm ci installed', () => {
  at('environment: desktop-release');
  const signing = at('TAURI_SIGNING_PRIVATE_KEY: ${{');
  const step = workflow.slice(workflow.lastIndexOf('- name:', signing), workflow.indexOf('- name:', signing));
  assert.match(step, /node node_modules\/@tauri-apps\/cli\/tauri\.js signer sign/);
  assert.doesNotMatch(step, /npx|npm /);
});

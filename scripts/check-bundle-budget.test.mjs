import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { budget } from './check-bundle-budget.mjs';

const html = '<script type="module" src="/assets/index.js"></script><link rel="stylesheet" href="/assets/index.css">';
const site = (files) => (name) => ({ 'index.html': html, 'assets/index.css': 'a{}', ...files })[name];

test('a small first load passes and a lazy 3D chunk is allowed', () => {
  const { found, files } = budget(site({ 'assets/index.js': 'const a=()=>import("./scene.js");', 'assets/scene.js': 'THREE.WebGLRenderer' }));
  assert.deepEqual(found, []);
  assert.ok(!files.includes('assets/scene.js'));
});

test('a 3D library reached by a static import fails', () => {
  const { found } = budget(site({ 'assets/index.js': 'import{a}from"./vendor.js";a();', 'assets/vendor.js': 'console.warn("THREE.Color")' }));
  assert.match(found.join(), /assets\/vendor\.js: a 3D library/);
});

test('an oversized first load fails', () => {
  const { found } = budget(site({ 'assets/index.js': randomBytes(200 * 1024).toString('base64') }));
  assert.match(found.join(), /first-load JavaScript/);
});

test('the WebGPU renderer is found in a file loaded later', () => {
  const { found } = budget(site({ 'assets/index.js': '', 'assets/graph.js': 'GPUShaderStage.VERTEX' }), ['assets/graph.js']);
  assert.match(found.join(), /graph\.js: holds the WebGPU renderer/);
});

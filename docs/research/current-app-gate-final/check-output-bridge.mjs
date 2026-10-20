/** Tiny authored controls only; preserves every fixture and imports no PostCSS/scientific code. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { captureBridge, verifyBridge, measureNext } from './output-bridge-guards.mjs';

const [out, installedRoot] = process.argv.slice(2);
assert(out && installedRoot);
assert(!fs.existsSync(out));
fs.mkdirSync(out, { mode: 0o700 });
const actualRequire = createRequire(path.join(installedRoot, 'package.json'));
const cleanup = actualRequire('next/dist/lib/recursive-delete.js').recursiveDeleteSyncWithAsyncRetries;
assert.equal(typeof cleanup, 'function');
const results = [];

function fixture(name, realInstalled = false, bridge = true) {
  const base = path.join(out, name);
  const sourceRoot = realInstalled ? installedRoot : path.join(base, 'source');
  const namespace = path.join(base, 'namespace');
  const next = path.join(namespace, 'next');
  fs.mkdirSync(path.join(next, 'build', 'chunks'), { recursive: true });
  if (!realInstalled) {
    const pkg = path.join(sourceRoot, 'node_modules', 'fixture-bridge-proof');
    fs.mkdirSync(pkg, { recursive: true });
    fs.writeFileSync(path.join(pkg, 'package.json'), '{"main":"index.js"}');
    fs.writeFileSync(path.join(pkg, 'index.js'), 'module.exports = 17;\n');
  }
  const logicalLink = path.join(base, 'logical.next');
  fs.symlinkSync(next, logicalLink, 'dir');
  if (bridge) fs.symlinkSync(path.join(sourceRoot, 'node_modules'), path.join(namespace, 'node_modules'), 'dir');
  const anchor = path.join(next, 'build', 'chunks', 'resolver.cjs');
  fs.writeFileSync(anchor, '// fixture anchor only\n');
  return { sourceRoot, namespace, logicalLink, next, anchor };
}

async function control(name, fn) {
  await fn();
  results.push({ name, passed: true });
  console.log(JSON.stringify({ control: name, passed: true }));
}

await control('old external layout cannot naturally resolve actual PostCSS', () => {
  const f = fixture('old-red', true, false);
  assert.throws(() => createRequire(f.anchor).resolve('@tailwindcss/postcss'), { code: 'MODULE_NOT_FOUND' });
});

await control('new sibling bridge naturally resolves actual installed PostCSS without importing it', () => {
  const f = fixture('bridge-green', true);
  const expected = captureBridge(f);
  assert.equal(verifyBridge(expected), true);
  const resolved = createRequire(f.anchor).resolve('@tailwindcss/postcss');
  assert.equal(resolved, actualRequire.resolve('@tailwindcss/postcss'));
  assert(resolved.startsWith(path.join(installedRoot, 'node_modules') + path.sep));
});

await control('changed bridge target is refused', () => {
  const f = fixture('retarget');
  const expected = captureBridge(f);
  fs.unlinkSync(expected.bridgePath);
  fs.symlinkSync(f.sourceRoot, expected.bridgePath, 'dir');
  assert.throws(() => verifyBridge(expected));
});

await control('same-text replaced bridge inode is refused', () => {
  const f = fixture('replace-inode');
  const expected = captureBridge(f);
  fs.renameSync(expected.bridgePath, path.join(path.dirname(f.namespace), 'original-bridge-retained'));
  fs.symlinkSync(expected.installedPath, expected.bridgePath, 'dir');
  assert.throws(() => verifyBridge(expected));
});

await control('escaped output child is refused', () => {
  const f = fixture('escaped-child');
  const expected = captureBridge(f);
  fs.renameSync(f.next, path.join(path.dirname(f.namespace), 'original-next-retained'));
  fs.symlinkSync(f.sourceRoot, f.next, 'dir');
  assert.throws(() => verifyBridge(expected));
});

await control('replaced logical output link is refused', () => {
  const f = fixture('replace-logical');
  const expected = captureBridge(f);
  fs.renameSync(f.logicalLink, f.logicalLink + '.retained');
  fs.symlinkSync(f.next, f.logicalLink, 'dir');
  assert.throws(() => verifyBridge(expected));
});

await control('unexpected namespace child is refused', () => {
  const f = fixture('unexpected-child');
  const expected = captureBridge(f);
  fs.writeFileSync(path.join(f.namespace, 'unowned'), 'unexpected');
  assert.throws(() => verifyBridge(expected));
});

await control('output accounting excludes sibling and nested symlink bodies', () => {
  const f = fixture('count-no-follow');
  const large = path.join(f.sourceRoot, 'node_modules', 'preserve.bin');
  fs.writeFileSync(large, Buffer.alloc(8192, 5));
  fs.symlinkSync(large, path.join(f.next, 'nested-output-link'));
  const measured = measureNext(f.next);
  assert.equal(measured.regularFiles, 1);
  assert.equal(measured.regularBytes, fs.statSync(f.anchor).size);
  assert.equal(measured.symlinksNotFollowed, 1);
  assert.equal(fs.statSync(large).size, 8192);
});

await control('actual installed Next cleanup affects child contents and preserves sibling bridge and source', async () => {
  const f = fixture('actual-next-cleanup');
  const expected = captureBridge(f);
  const original = path.join(f.sourceRoot, 'node_modules', 'fixture-bridge-proof', 'index.js');
  const before = fs.readFileSync(original);
  fs.symlinkSync(original, path.join(f.next, 'leaf-link-to-protected-body'));
  await cleanup(f.logicalLink, /^(cache|dev|lock)/);
  assert.equal(verifyBridge(expected), true);
  assert.deepEqual(fs.readdirSync(f.next), []);
  assert.deepEqual(fs.readFileSync(original), before);
  assert.equal(createRequire(f.anchor).resolve('fixture-bridge-proof'), original);
});

const receipt = {
  schema: 'walkthu-owned-output-bridge-controls/v1', passed: true, controls: results,
  imports: ['Node builtins', 'exact installed Next recursive-delete helper and its small local helpers'],
  limits: ['Authored fixtures only, except read-only resolve of the existing package entry.',
    'No real PostCSS/scientific library import, production output mutation, configuration change or build.',
    'Natural resolution and cleanup controls do not qualify actual Next/native production compatibility.'],
};
fs.writeFileSync(path.join(out, 'controls-receipt.json'), JSON.stringify(receipt, null, 2) + '\n');

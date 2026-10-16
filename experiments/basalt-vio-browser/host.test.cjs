const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm');
const context = vm.createContext({ TextEncoder, TextDecoder, WebAssembly, ArrayBuffer, Uint8Array, performance });
vm.runInContext(fs.readFileSync('/workspace/scratch/basalt-vio-browser-external/host.js', 'utf8'), context);
const host = context.WalkthuBasaltHost;

test('sparse seeks and allocations cannot bypass file reservation', () => {
  const file = new host.BoundedFile([]), fd = file.path_open(0, 0n, 0).fd_obj;
  assert.throws(() => fd.fd_allocate(0n, 16777217n), /file-size-cap/);
  assert.throws(() => fd.fd_filestat_set_size(16777217n), /file-size-cap/);
  assert.throws(() => fd.fd_pwrite(new Uint8Array([1]), 16777216n), /file-size-cap/);
  fd.fd_seek(16777216n, 0);
  assert.throws(() => fd.fd_write(new Uint8Array([1])), /file-size-cap/);
  assert.equal(file.data.length, 0);
});
test('input readonly and reference/traversal isolation survive actual shim opens', () => {
  const input = new host.BoundedFile(new Uint8Array([1]), { readonly: true });
  assert.notEqual(input.path_open(8, 64n, 0).ret, 0);
  const dir = new host.FixedDirectory('/run', new Map([['events.jsonl', input]]));
  for (const name of ['../truth.csv', 'truth.csv', 'nested/events.jsonl', '/events.jsonl', 'output2.jsonl'])
    assert.throws(() => dir.path_open(0, name, 1, 0n, 0n, 0), /forbidden-candidate-path/);
});
test('sizes reject unsafe numbers before allocation', () => {
  for (const value of [-1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, 16777217n])
    assert.throws(() => host.checkedSize(value));
  host.checkedSize(16777216n);
});
test('unknown imports cannot silently become host stubs; known exception is hard failure', () => {
  function moduleFor(moduleName, name) {
    const bytes = value => [...Buffer.from(value)];
    const importBytes = [1, moduleName.length, ...bytes(moduleName), name.length, ...bytes(name), 0, 0];
    return new WebAssembly.Module(Uint8Array.from([0,97,115,109,1,0,0,0,1,4,1,96,0,0,2,importBytes.length,...importBytes]));
  }
  assert.throws(() => host.checkImports(moduleFor('env', 'pretend_math'), {}), /unsupported-import/);
  const imported = host.checkImports(moduleFor('env', '__cxa_throw'), {});
  assert.throws(() => imported.__cxa_throw(), /unsupported-cxx-exception-path/);
});

// Original MIT. Authored ABI/lifecycle fixtures only: no numerical estimator is mocked or qualified.
'use strict';
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), vm = require('node:vm');
const { prepare } = require('./prepare.cjs');
const parent = process.env.WALKTHU_REACTOR_HOST_TEST_OUTPUT || fs.mkdtempSync(path.join(os.tmpdir(), 'walkthu-reactor-host-'));
if (process.env.WALKTHU_REACTOR_HOST_TEST_OUTPUT) fs.mkdirSync(parent);
const prepared = prepare(path.join(parent, 'bundle'));
const bundle = fs.readFileSync(prepared.bundle_path, 'utf8');
after(() => { if (!process.env.WALKTHU_REACTOR_HOST_TEST_OUTPUT) fs.rmSync(parent, { recursive: true, force: true }); });
const payload = () => ({ module: 'AGFzbQEAAAA=', files: { 'calibration.json': '{"authored":true}', 'config.json': '{"value":1}' } });
const scope = { source_clock: 'authored-exact-ns', clock_epoch: 'source-one', frame_epoch: 'world-one' };
const createCommand = () => ({ action: 'create', mode: 'mono', qualification: 'authored-simulation-only', ...scope });
function imported(module, name) {
  const a = [...Buffer.from(module)], b = [...Buffer.from(name)];
  const imports = [1, a.length, ...a, b.length, ...b, 0, 0];
  return Buffer.from([0,97,115,109,1,0,0,0,1,4,1,96,0,0,2,imports.length,...imports]).toString('base64');
}
function fixture(options = {}) {
  let initialization = 0, calls = 0, frees = 0, instantiated = 0, imports, lastCommand, size = 0, lastSource = null;
  const memory = new WebAssembly.Memory({ initial: options.initialPages ?? 1024, maximum: 8192 });
  const exports = { memory, _initialize() { initialization++; options.initialize?.(imports, memory); },
    walkthu_alloc: () => 1024, walkthu_free() { frees++; return 0; }, walkthu_result_ptr: () => 65536, walkthu_result_len: () => size,
    walkthu_call(pointer, length) {
      calls++; lastCommand = JSON.parse(new TextDecoder().decode(new Uint8Array(memory.buffer, pointer, length)));
      const input = lastCommand; options.beforeCall?.(input, imports, memory);
      let status = ({ create: 'created', imu: 'accepted-imu', camera: 'accepted-camera', pump: 'waiting-imu', finish: 'finished', destroy: 'destroyed' })[input.action];
      if (input.action === 'imu') lastSource = input.source_ns;
      let value = { request_id: input.request_id, status, handle: 1, ...scope,
        native_qualified_position: false, metric_pose: null, walking_heading: null, physical_floor: null,
        ingested_imu_ns: lastSource, consumed_imu_ns: null };
      if (options.changeResponse) value = options.changeResponse(value, input);
      const bytes = new TextEncoder().encode(JSON.stringify(value)); size = bytes.length;
      new Uint8Array(memory.buffer, 65536, size).set(bytes);
      return value.status === 'waiting-imu' ? 1 : value.status === 'failed-reset-required' ? -1 : 0;
    } };
  if (options.commandStart) exports._start = () => { throw Error('command-start-must-never-run'); };
  const wasm = { Memory: WebAssembly.Memory, Module: WebAssembly.Module,
    compile: async bytes => { if (options.compileGate) await options.compileGate; return WebAssembly.compile(bytes); },
    instantiate: async (_module, values) => { instantiated++; imports = values; return { exports }; } };
  // Only WebAssembly.instantiate is an authored ABI stand-in. WASI, file IO, import validation and client are real sources.
  const context = vm.createContext({ WebAssembly: wasm, TextEncoder, TextDecoder, ArrayBuffer, Uint8Array, DataView, performance, atob });
  vm.runInContext(bundle, context);
  return { host: context.WalkthuBasaltReactor, memory, exports, imports: () => imports,
    counts: () => ({ initialization, calls, frees, instantiated }), lastCommand: () => lastCommand };
}
function pathOpen(f, name, rights = 2n, flags = 0) {
  const bytes = new TextEncoder().encode(name); new Uint8Array(f.memory.buffer, 2048, bytes.length).set(bytes);
  return f.imports().wasi_snapshot_preview1.path_open(3, 0, 2048, bytes.length, flags, rights, 0n, 0, 4096);
}
function readFd(f, fd, size = 64) {
  const view = new DataView(f.memory.buffer); view.setUint32(5000, 6000, true); view.setUint32(5004, size, true);
  assert.equal(f.imports().wasi_snapshot_preview1.fd_read(fd, 5000, 1, 5010), 0);
  return new TextDecoder().decode(new Uint8Array(f.memory.buffer, 6000, view.getUint32(5010, true)));
}
test('one WASI reactor initialization, actual client exact-clock calls, owned immutable responses and healthy destroy', async () => {
  const f = fixture(), session = await f.host.create(payload());
  assert.deepEqual(f.counts(), { initialization: 1, calls: 0, frees: 0, instantiated: 1 });
  const created = session.call(createCommand()); assert.equal(created.status, 'created'); assert.ok(Object.isFrozen(created));
  const input = { action: 'imu', handle: 1, ...scope, source_ns: '1600000000000000001', accel: [0, 0, 9.81], gyro: [0, 0, 0] };
  const accepted = session.call(input); input.source_ns = '3';
  assert.equal(accepted.ingested_imu_ns, '1600000000000000001'); assert.equal(accepted.consumed_imu_ns, null);
  new Uint8Array(f.memory.buffer, 65536, 512).fill(0); assert.equal(accepted.status, 'accepted-imu');
  const result = session.dispose(); assert.equal(result.response.status, 'destroyed'); assert.equal(result.state, 'disposed');
  assert.equal(f.lastCommand().clock_epoch, scope.clock_epoch); assert.equal(f.counts().initialization, 1); assert.equal(f.counts().calls, 3);
  assert.equal(session.dispose().response, null); assert.equal(f.counts().calls, 3); assert.throws(() => session.call(createCommand()), /retired-reactor/);
});
test('calibration/config only, copied before async initialization, readonly through actual WASI opens/writes', async () => {
  const f = fixture(), input = payload(), ready = f.host.create(input); input.files['config.json'] = 'replaced-after-create';
  const session = await ready;
  assert.equal(pathOpen(f, 'config.json'), 0); const fd = new DataView(f.memory.buffer).getUint32(4096, true);
  assert.equal(readFd(f, fd), '{"value":1}'); assert.notEqual(pathOpen(f, 'config.json', 64n), 0); assert.notEqual(pathOpen(f, 'config.json', 0n, 8), 0);
  const view = new DataView(f.memory.buffer); view.setUint32(5000, 6100, true); view.setUint32(5004, 1, true);
  assert.notEqual(f.imports().wasi_snapshot_preview1.fd_write(fd, 5000, 1, 5010), 0);
  for (const name of ['events.jsonl', 'output.jsonl', 'truth.csv', '../config.json', '/config.json', 'nested/config.json']) assert.throws(() => pathOpen(f, name), /forbidden-reactor-path/);
  assert.throws(() => f.imports().wasi_snapshot_preview1.clock_time_get(2, 0n, 8192), /unsupported-host-clock/);
  session.dispose();
});
test('invalid file sets/sizes, module encoding and command modules fail without ABI work', async () => {
  const f = fixture();
  for (const files of [{}, { 'calibration.json': '' }, { ...payload().files, 'events.jsonl': '' },
    { ...payload().files, 'config.json': new Uint8Array() }, { ...payload().files, 'config.json': 'x'.repeat(16777217) }]) await assert.rejects(() => f.host.create({ ...payload(), files }));
  for (const module of ['', 'invalid!', 5]) await assert.rejects(() => f.host.create({ ...payload(), module }));
  assert.equal(f.counts().calls, 0); assert.equal(f.counts().initialization, 0);
  const command = fixture({ commandStart: true }); await assert.rejects(() => command.host.create(payload()), /reactor-initialization-exports-required/);
  assert.equal(command.counts().initialization, 0);
});
test('unknown imports are rejected before instantiate, exception imports hard-fail initialization', async () => {
  for (const [module, name] of [['env', 'invented_math'], ['wasi_snapshot_preview1', 'random_get']]) {
    const f = fixture(); await assert.rejects(() => f.host.create({ ...payload(), module: imported(module, name) }), /unsupported-import/); assert.equal(f.counts().instantiated, 0);
  }
  const f = fixture({ initialize: imports => imports.env.__cxa_throw() });
  await assert.rejects(() => f.host.create({ ...payload(), module: imported('env', '__cxa_throw') }), /unsupported-cxx-exception-path/);
  assert.equal(f.counts().calls, 0); assert.equal(f.counts().initialization, 1);
});
test('WASM call exception hard-retires without free/destroy; subsequent calls never re-enter', async () => {
  const f = fixture({ beforeCall: input => { if (input.action === 'pump') throw Error('authored-ABI-exception'); } });
  const session = await f.host.create(payload()); session.call(createCommand());
  assert.throws(() => session.call({ action: 'pump', handle: 1, ...scope }), /authored-ABI-exception/);
  assert.equal(f.counts().calls, 2); assert.equal(f.counts().frees, 1); assert.equal(session.snapshot().state, 'poisoned');
  session.dispose(); assert.equal(f.counts().calls, 2); assert.equal(f.counts().frees, 1);
  assert.throws(() => session.call(createCommand()), /retired-reactor/); assert.equal(f.counts().calls, 2);
});
test('client contract failures and explicit negative ABI status retire the host', async () => {
  const bad = fixture({ changeResponse: value => ({ ...value, request_id: '99' }) }); const a = await bad.host.create(payload());
  assert.throws(() => a.call(createCommand()), /stale-or-unknown/); assert.equal(a.snapshot().state, 'poisoned'); assert.equal(bad.counts().frees, 0); a.dispose();
  const failed = fixture({ changeResponse: (value, input) => input.action === 'pump' ? { ...value, status: 'failed-reset-required', reason: 'authored-source-failure' } : value });
  const b = await failed.host.create(payload()); b.call(createCommand()); assert.equal(b.call({ action: 'pump', handle: 1, ...scope }).status, 'failed-reset-required');
  assert.equal(b.snapshot().state, 'poisoned'); b.dispose(); assert.equal(failed.counts().calls, 2); assert.equal(failed.counts().frees, 1);
});
test('concurrent initialization is rejected without queuing and disposed reservation can start a fresh instance', async () => {
  let release; const gate = new Promise(resolve => { release = resolve; }); const f = fixture({ compileGate: gate });
  const starting = f.host.create(payload()); await assert.rejects(() => f.host.create(payload()), /already-active-or-starting/); release();
  const session = await starting; await assert.rejects(() => f.host.create(payload()), /already-active-or-starting/); session.dispose();
  const next = await f.host.create(payload()); assert.equal(f.counts().initialization, 2); next.dispose();
});
test('wrong initial memory is rejected before constructors and prepare cannot reuse old evidence', async () => {
  const f = fixture({ initialPages: 1023 }); await assert.rejects(() => f.host.create(payload()), /initial-memory-contract/); assert.equal(f.counts().initialization, 0);
  assert.throws(() => prepare(path.join(parent, 'bundle')), /EEXIST/);
  assert.equal(prepared.status, 'completed'); assert.equal(prepared.numerical_estimator_executed, false); assert.ok(prepared.sources_sha256['experiments/basalt-vio-reactor/client.mjs']);
});

test('forbidden WASI path inside an ABI call poisons without any subsequent free/destruction', async () => {
  const f = fixture({ beforeCall: (input, imports, memory) => {
    if (input.action !== 'pump') return;
    const name = new TextEncoder().encode('events.jsonl'); new Uint8Array(memory.buffer, 2048, name.length).set(name);
    imports.wasi_snapshot_preview1.path_open(3, 0, 2048, name.length, 0, 2n, 0n, 0, 4096);
  } });
  const session = await f.host.create(payload()); session.call(createCommand());
  assert.throws(() => session.call({ action: 'pump', handle: 1, ...scope }), /forbidden-reactor-path/);
  assert.equal(session.snapshot().state, 'poisoned'); session.dispose(); assert.equal(f.counts().calls, 2); assert.equal(f.counts().frees, 1);
});

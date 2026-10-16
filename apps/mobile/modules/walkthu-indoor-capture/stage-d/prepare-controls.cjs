// Authored module-boundary controls only: no native module, camera or numerical runtime executes.
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const ts = require('/workspace/scratch/indoor-runtime/node_modules/typescript');
const source = fs.readFileSync(require('node:path').join(__dirname, '../index.ts'), 'utf8');
const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
let checks = 0;
function eq(actual, expected) { assert.equal(actual, expected); checks++; }
function load(platform, capture, broker) {
  const exports = {};
  let marks = 0;
  const state = { exports, module: { exports }, require(name) {
    if (name === 'react-native') return { Platform: { OS: platform } };
    if (name === 'expo-modules-core') return {
      requireOptionalNativeModule: (name) => name === 'WalkthuIndoorCapture' ? capture : broker,
      requireNativeViewManager: () => { throw new Error('must not mount'); },
    };
    throw new Error('unexpected import');
  } };
  vm.runInNewContext(js, state);
  return exports;
}
const exact = () => 'native-checked-arcore-reservation-v1';
let marks = 0;
const broker = { protocol: exact, markUnbrokeredCameraUse() { marks++; } };
let api = load('android', { cameraHandoffProtocol: () => 'native-camerax-handoff-v1' }, broker);
eq(api.getIndoorCaptureHandoffProtocol(), 'native-camerax-handoff-v1');
eq(api.prepareIndoorCaptureHandoff(), 'native-participant'); eq(marks, 0);
api = load('android', {}, broker);
eq(api.getIndoorCaptureHandoffProtocol(), null);
eq(api.prepareIndoorCaptureHandoff(), 'unbrokered-history-recorded'); eq(marks, 1);
eq(api.prepareIndoorCaptureHandoff(), 'unbrokered-history-recorded'); eq(marks, 2); // Before every mount.
eq(load('android', null, null).prepareIndoorCaptureHandoff(), 'unavailable');
eq(load('ios', null, broker).prepareIndoorCaptureHandoff(), 'unavailable'); eq(marks, 2);
eq(load('android', {}, { protocol: () => 'wrong', markUnbrokeredCameraUse() { throw Error('must not call'); } }).prepareIndoorCaptureHandoff(), 'unavailable');
assert.throws(() => load('android', {}, { protocol: exact }).prepareIndoorCaptureHandoff(), /history-method-missing/); checks++;
assert.throws(() => load('android', {}, { protocol: exact, markUnbrokeredCameraUse() { throw Error('mark-failed'); } }).prepareIndoorCaptureHandoff(), /mark-failed/); checks++;
assert.throws(() => load('android', {}, { protocol() { throw Error('protocol-failed'); } }).prepareIndoorCaptureHandoff(), /protocol-failed/); checks++;
eq(load('android', { cameraHandoffProtocol() { throw Error('old-bridge'); } }, broker).prepareIndoorCaptureHandoff(), 'unbrokered-history-recorded'); eq(marks, 3);
console.log(JSON.stringify({ checks, failed: 0, nativeExecuted: false, hardwareQualified: false }));

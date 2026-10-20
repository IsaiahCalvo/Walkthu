// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import { migrateProcessing, candidateReplay } from './replay.mjs';
const from = 'a'.repeat(64), to = 'b'.repeat(64);
test('migration changes only the explicitly declared processing identity and preserves original graph', () => {
  const message = { op: 'frame', processingImplementationSha256: from,
    frame: { receiptClock: { value: 42 }, callbackSequence: 7 }, observations: { observations: [{ featureId: 'f1', x: 4, y: 9 }] } };
  const before = structuredClone(message), next = migrateProcessing(message, from, to);
  assert.equal(next.processingImplementationSha256, to); assert.deepEqual(message, before);
  assert.deepEqual(next.frame, message.frame); assert.deepEqual(next.observations, message.observations);
  next.frame.receiptClock.value = 999; assert.deepEqual(message, before);
  const level = { op: 'level', level: 'authored' }; assert.deepEqual(migrateProcessing(level, from, to), level);
});
test('foreign/missing identity and no-op migration refuse rather than normalize provenance', () => {
  assert.throws(() => migrateProcessing({ op: 'init', processingImplementationSha256: to }, from, to));
  assert.throws(() => migrateProcessing({ op: 'frame' }, from, to));
  assert.throws(() => migrateProcessing({ op: 'init', processingImplementationSha256: from }, from, from));
});
test('candidate input set follows baseline prefix even when candidate outputs are all unavailable', () => {
  const messages = [{ op: 'init', id: 'a', processingImplementationSha256: from }, { op: 'frame', id: 'b', processingImplementationSha256: from },
    { op: 'frame', id: 'excluded-missing', processingImplementationSha256: from }, { op: 'confirm', id: 'excluded-confirm' }];
  const ledger = { entries: messages.map((message, i) => ({ sequence: i + 1, worker: 0, callArguments: [message] })) };
  const baselineRaw = messages.slice(0, 2).map((message, i) => ({ worker: 0, inputSequence: i + 1, result: { id: message.id } }));
  const seen = [];
  const createRuntime = () => ({ accept(message) { seen.push(message); return { id: message.id, canConfirmCurrent: false,
    conditionalPlan: null, metricScale: null, positionM: null, physicalUp: null, walkingHeadingRad: null,
    calibrationQualified: false, hardwareQualified: false }; } });
  const raw = candidateReplay({ ledger, baselineRaw, decodeMessage: value => value, createRuntime, from, to });
  assert.equal(raw.length, 2); assert.deepEqual(seen.map(message => message.id), ['a', 'b']);
  assert.throws(() => candidateReplay({ ledger, baselineRaw: [...baselineRaw, { worker: 0, inputSequence: 4, result: { id: 'excluded-confirm' } }],
    decodeMessage: value => value, createRuntime, from, to }), /confirmation time/);
});

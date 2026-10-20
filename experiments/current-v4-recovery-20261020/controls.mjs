// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
const bundle = path.resolve(process.argv[2]), m = JSON.parse(fs.readFileSync(path.join(bundle, 'closure.json')));
const hash = body => crypto.createHash('sha256').update(body).digest('hex');
let controls = 0;
for (const e of m.derivation) {
  const original = fs.readFileSync(path.join(m.sourceRoot, e.path));
  let derived = fs.readFileSync(path.join(bundle, e.role, e.path)); assert.equal(hash(derived), e.derivedSha256);
  if (e.appendBytes) derived = derived.subarray(0, derived.length - e.appendBytes);
  let inverse = derived.toString(); for (const [before, after] of [...e.edits].reverse()) inverse = inverse.replace(after, before);
  assert.deepEqual(Buffer.from(inverse), original); assert.equal(hash(original), e.originalSha256);
}
controls++;
const originalMatcher = await import(pathToFileURL(path.join(bundle, 'original/experiments/visual-descriptor-recovery/matcher.mjs')));
const derivedMatcher = await import(pathToFileURL(path.join(bundle, 'diagnostic/experiments/visual-descriptor-recovery/matcher.mjs')));
const records = (n, offset = 0) => Array.from({ length: n }, (_, i) => ({ id: i + offset, bytes: Array.from({ length: 32 }, (_, j) => ((i + 1) * 73 + j * 29 + i * j * 13) & 255) }));
derivedMatcher.setDescriptorIntervention('none');
for (const n of [0, 1, 2, 24, 38, 80]) assert.deepEqual(derivedMatcher.matchBinaryDescriptors(records(n), records(n, 1000)), originalMatcher.matchBinaryDescriptors(records(n), records(n, 1000)));
controls++;
assert.throws(() => derivedMatcher.setDescriptorIntervention('relax-distance'));
const input = records(38), before = structuredClone(input);
derivedMatcher.setDescriptorIntervention('shuffle'); derivedMatcher.matchBinaryDescriptors(records(38, 100), input); assert.deepEqual(input, before);
derivedMatcher.setDescriptorIntervention('none'); controls++;
const { createPublicOrdinalInput } = await import(pathToFileURL(path.join(bundle, 'original', m.adapter)));
const { createStreamingCameraRecoveryOwner } = await import(pathToFileURL(path.join(bundle, 'diagnostic', m.entry)));
const binding = createPublicOrdinalInput(JSON.parse(fs.readFileSync(m.frontendPlan.path)), 'nominal');
const first = JSON.parse(fs.readFileSync(m.journals.nominal.path, 'utf8').split('\n')[0]);
const owner = createStreamingCameraRecoveryOwner(binding.options);
const rejected = owner.accept({ ...first.input, processingImplementationSha256: 'f'.repeat(64) }, null);
assert.equal(rejected.phase, 'closed'); assert.equal(rejected.pose, null); assert.equal(rejected.archiveKeyframes, 0); owner.close(); binding.close(); controls++;
for (const patch of [{ protocol: 'foreign-provided-model' }, { intrinsicsProvenance: 'explicit-developer-intrinsics-not-measured' },
  { distortion: 'declared-zero-unmeasured' }, { extraCalibrationClaim: true }, { K: [0, 0, 0, 0, 1, 0, 0, 0, 1] }]) {
  assert.throws(() => createStreamingCameraRecoveryOwner({ ...binding.options, model: { ...binding.options.model, ...patch } }));
}
controls++;
assert.equal(hash(fs.readFileSync(path.join(bundle, 'diagnostic/experiments/ordinal-monocular-tracking-v2/pnp.mjs'))), '134e0016431dc6585bb05b417aff851f857ac379d54c6c9300d8f2a27249a22a'); controls++;
console.log(JSON.stringify({ controlsPassed: controls, exactInverseFiles: m.derivation.length,
  notices: m.notices.length, currentV4NumericalBody: true,
  providedModelResearchAdaptation: true, physicalAccuracyQualified: false }));

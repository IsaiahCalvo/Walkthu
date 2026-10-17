/** Original MIT. New authored packet seal only; never imports either solver. */
import { readFileSync, writeFileSync, openSync, fsyncSync, closeSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
const [planFile, expected, output] = process.argv.slice(2);
const sha = value => createHash('sha256').update(value).digest('hex');
const planBytes = readFileSync(planFile); if (sha(planBytes) !== expected) throw Error('exact-plan');
const plan = JSON.parse(planBytes); if (plan.released !== false) throw Error('external-root-lease-required');
for (const p of plan.ordinalSources) if (sha(readFileSync(p.path)) !== p.sha256) throw Error('fixture-source-drift');
const { CONFIG, scene } = await import(pathToFileURL(`${plan.ordinalRoot}/fixtures.mjs`).href);
const cases = [], truth = [];
const clone = value => JSON.parse(JSON.stringify(value));
function add(id, options, transform, portableSeed, family, requiredPortable = null) {
  const s = scene(options), pairs = clone(s.pairs);
  transform?.(pairs, s);
  cases.push({ id, model: clone(CONFIG.model), pairs, portableSeed });
  truth.push({ id, R: s.R, t: s.t, family, requiredPortable });
}
add('nonplanar-clean', {}, null, 1, 'nonplanar-positive', true);
add('nonplanar-exact12-mismatches', {}, (p, s) => p.forEach((v, i) => { if (i < 12) v.b = [...s.current[(i+5)%12].point]; }), 5, 'nonplanar-outliers-positive', true);
add('planar-clean', { planar: true }, null, 1, 'planar-abstention', false);
add('planar-exact12-outliers', { planar: true }, p => p.forEach((v, i) => { if (i < 12) v.b = [40+(i*137%560), 30+(i*199%410)]; }), 5, 'planar-outliers-abstention', false);
add('static-clean', { staticScene: true }, null, 1, 'static-abstention', false);
add('rotation-only-clean', { rotationOnly: true }, null, 1, 'pure-rotation-abstention', false);
add('small-baseline-clean', { smallBaseline: true }, null, 1, 'insufficient-parallax-abstention', false);
add('unrelated-all60', {}, p => p.forEach((v, i) => { v.b = [40+(i*137%560), 30+(i*199%410)]; }), 1, 'all-outliers-abstention', false);
// Separately authored fixed perturbations, NOT claimed as existing37-control fixtures.
const noise = p => p.forEach((v, i) => { v.b = [v.b[0]+.15*((i*37%7)-3)/3, v.b[1]+.15*((i*19%7)-3)/3]; });
add('nonplanar-fixed015px-noise', {}, noise, 1, 'noisy-diagnostic');
add('rotation-fixed015px-noise', { rotationOnly: true }, noise, 1, 'noisy-rotation-diagnostic');
function write(name, value) {
  const body = Buffer.from(JSON.stringify(value)+'\n');
  writeFileSync(`${output}/${name}`, body, { flag: 'wx' });
  const fd = openSync(`${output}/${name}`, 'r'); fsyncSync(fd); closeSync(fd);
  return { bytes: body.length, sha256: sha(body) };
}
const input = write('inputs.json', { schema: 'walkthu-sealed-ordinal-pairs/v1', cases });
const reference = write('authored-truth.json', { schema: 'walkthu-analytic-relative-camera-truth/v1', convention: 'X_current=R*X_anchor+t', cases: truth });
write('input-seal.json', { schema: 'walkthu-ordinal-input-seal/v1', inputs: input, authoredTruth: reference,
  comparisonPlanSha256: expected, portableAlgorithmExpected: plan.expectedPortablePolicy, cases: 10, pairs: 600, solverImported: false, opencvImported: false, existingFixtureSourceUnchanged: true,
  newNoisyVariantAmplitudePx: .15, outliersExcludedBeforeEstimation: 0 });
console.log(JSON.stringify({ status: 'sealed-authored-inputs', cases: 10, pairs: 600, input_sha256: input.sha256 }));

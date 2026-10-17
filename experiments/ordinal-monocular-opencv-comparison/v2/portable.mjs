/** Original MIT. Execute unchanged portable solver on exact sealed pairs; no truth file. */
import { readFileSync, writeFileSync, openSync, closeSync, fsyncSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
const [planFile, expected, output] = process.argv.slice(2);
const sha = b => createHash('sha256').update(b).digest('hex');
const planBytes = readFileSync(planFile); if (sha(planBytes) !== expected) throw Error('exact-plan');
const plan = JSON.parse(planBytes);
for (const p of plan.ordinalSources) if (sha(readFileSync(p.path)) !== p.sha256) throw Error('portable-source-drift');
const seal = JSON.parse(readFileSync(`${output}/input-seal.json`));
const inputBytes = readFileSync(`${output}/inputs.json`);
if (sha(inputBytes) !== seal.inputs.sha256 || inputBytes.length !== seal.inputs.bytes) throw Error('sealed-input-bytes');
const input = JSON.parse(inputBytes);
if (input.cases.length !== 10 || input.cases.some(c => c.pairs.length !== 60)) throw Error('full-input-denominator');
const { solveTwoView, POLICY } = await import(pathToFileURL(`${plan.solverRoot}/initializer.mjs`).href);
if (POLICY.protocol !== plan.expectedPortablePolicy) throw Error('actual-v2-portable-algorithm-identity');
const freeze = v => { if (v && typeof v === 'object') { for (const x of Object.values(v)) freeze(x); Object.freeze(v); } return v; };
freeze(input);
const cases = input.cases.map(c => ({ id: c.id, inputPairs: c.pairs.length, result: solveTwoView(c.pairs, c.model, c.portableSeed) }));
if (sha(readFileSync(`${output}/inputs.json`)) !== seal.inputs.sha256) throw Error('input-file-drift');
const body = Buffer.from(JSON.stringify({ schema: 'walkthu-portable-eight-point-results/v1',
  input_sha256: seal.inputs.sha256, algorithm: POLICY.protocol, truthFileOpened: false, cases },
  (_key, value) => typeof value === 'number' && !Number.isFinite(value) ? { nonfinite: String(value) } : value)+'\n');
writeFileSync(`${output}/portable-results.json`, body, { flag: 'wx' });
const fd = openSync(`${output}/portable-results.json`, 'r'); fsyncSync(fd); closeSync(fd);
writeFileSync(`${output}/portable-seal.json`, JSON.stringify({ sha256: sha(body), bytes: body.length,
  input_sha256: seal.inputs.sha256, truthFileOpened: false })+'\n', { flag: 'wx' });
console.log(JSON.stringify({ status: 'portable-decisions-sealed', cases: 10, input_sha256: seal.inputs.sha256 }));

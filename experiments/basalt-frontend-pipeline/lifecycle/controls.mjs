// MIT. Actual unchanged strict leaf, authored metadata only; no real module or rows.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {stripTypeScriptTypes} from 'node:module';
import {fileURLToPath} from 'node:url';
const here=fileURLToPath(new URL('.',import.meta.url));
const leaf='/workspace/scratch/indoor-basalt-provider-eligibility/packages/shared/src/indoor/basalt-provider-state.ts';
const raw=fs.readFileSync(leaf,'utf8'),pin='a'.repeat(64),contract='strict-leaf-eligible-sticky-v1';
const a='      flag(d, "finite", true); flag(d, "source_valid", true); flag(d, "support_lost", false);';
const derived=raw.replace('922423750adee6b97331ce0b2d20914435a33ccd12cd0d63d0a36c34b001755f',pin).replace(a,'      if (own(d, "support_lifecycle_contract") !== "'+contract+'") throw Error("support-lifecycle-contract");\n'+a);
const module=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(derived)).toString('base64'));
const fixtureSource=fs.readFileSync(leaf.replace('.ts','.test.ts'),'utf8');
const prelude=fixtureSource.slice(fixtureSource.indexOf('const owner ='),fixtureSource.indexOf('const create ='));
const fixture=new Function('BASALT_OBSERVED_MODULE_SHA256',stripTypeScriptTypes(prelude)+'\nreturn {fixture,owner,declaration};')(pin);
const state=()=>module.createBasaltProviderState(fixture.owner,fixture.declaration);
const input=i=>{const value=fixture.fixture(i);value.diagnosticOutput.support_lifecycle_contract=contract;return value;};
const low=i=>{const v=input(i);v.diagnosticOutput.persistent_ids=29;return v;};
test('raw support dip before strict eligibility waits, resets chain then recovers only with full lineage',()=>{const s=state();s.accept(input(0));s.accept(input(1));assert.equal(s.accept(low(2)).state,'waiting');for(let i=3;i<6;i++)assert.equal(s.accept(input(i)).state,'waiting');assert.equal(s.accept(input(6)).state,'conditional');});
test('dip after first candidate loses persistently, fresh world required',()=>{const s=state();for(let i=0;i<4;i++)s.accept(input(i));assert.equal(s.snapshot().state,'conditional');assert.equal(s.accept(low(4)).state,'lost');assert.equal(s.accept(input(5)).state,'lost');});
test('invalid source before candidate is fatal',()=>{const s=state(),v=input(0);v.diagnosticOutput.source_valid=false;assert.equal(s.accept(v).state,'lost');assert.equal(s.accept(input(1)).state,'lost');});
test('source clock mismatch before candidate is fatal',()=>{const s=state(),v=input(0);v.diagnosticOutput.source_clock+='bad';assert.equal(s.accept(v).state,'lost');});
test('diagnostic fatal flag before candidate remains fatal',()=>{const s=state(),v=input(0);v.diagnosticOutput.support_lost=true;assert.equal(s.accept(v).state,'lost');});
test('semantic contract required, old or fabricated flags cannot silently migrate',()=>{const s=state(),v=input(0);delete v.diagnosticOutput.support_lifecycle_contract;assert.equal(s.accept(v).state,'lost');});
test('zero graph with high current counts cannot become candidate',()=>{const s=state();for(let i=0;i<10;i++){const v=input(i);for(const g of ['graph_before','graph_after']){const x=v.diagnosticOutput.source_support_observer[g];x.observation_keys=[];for(const k of ['associated_observation_keys','source_retained_keys','retained_keys','unique_associated_ids','active_landmarks','active_observations'])x[k]=0;}assert.equal(s.accept(v).state,'waiting');}});
const host=fs.readFileSync(here+'host-binary.js','utf8');
function context(compile){const sandbox={console,performance,TextEncoder,TextDecoder,Uint8Array,ArrayBuffer,DataView,WebAssembly:{...WebAssembly,compile},self:null};sandbox.self=sandbox;vm.createContext(sandbox);vm.runInContext(host,sandbox);return sandbox;}
test('binary host rejects base64; compile failure phases remain bounded and reservation released',async()=>{const phases=[],c=context(async()=>{throw Error('authored-compile-failure');});await assert.rejects(c.WalkthuBasaltReactor.create({module:'AAAA',files:{'config.json':'{}','calibration.json':'{}'}},v=>phases.push(v)),/module-must-be-owned-binary/);for(let i=0;i<2;i++)await assert.rejects(c.WalkthuBasaltReactor.create({module:new Uint8Array([0,97,115,109]),files:{'config.json':'{}','calibration.json':'{}'}},v=>phases.push(v)),/authored-compile-failure/);assert.equal(phases.filter(x=>x==='compile-begin').length,2);assert.equal(phases.includes('compile-end'),false);});

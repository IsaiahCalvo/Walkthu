import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createStreamingCameraRecoveryOwner as publicOwner} from './backend/ordinal-monocular-streaming-tracking/tracker.mjs';
import {createStreamingCameraRecoveryOwner as canonicalOwner} from '../../ordinal-monocular-streaming-tracking/tracker.mjs';
import {STREAM_CONFIG,packet} from '../../ordinal-monocular-streaming-bootstrap/fixtures.mjs';
const hash=b=>createHash('sha256').update(b).digest('hex');
const dir=new URL('./',import.meta.url),sourceRoot=new URL('../../../',dir);
const derivation=JSON.parse(readFileSync(new URL('derivation.json',dir),'utf8'));
const options={...STREAM_CONFIG,model:{...STREAM_CONFIG.model,protocol:'walkthu-provided-virtual-pinhole-model/v1',
 intrinsicsProvenance:'provided-ds-derived-virtual-camera-not-phone',distortion:'rectified-projection-model-zero'}};
test('all20 runtime bodies exactly reverse to genuinely executed21-control source',()=>{
 const actual=JSON.parse(readFileSync(new URL('../evidence/attempt1/proof.json',dir),'utf8'));
 assert.equal(actual.status,'pass');assert.equal(derivation.runtime_files,20);
 for(const entry of derivation.entries){
  const original=readFileSync(new URL(entry.original_path,sourceRoot));
  const body=readFileSync(new URL(entry.path,dir));assert.equal(hash(body),entry.derived_sha256);
  let reverse=body.toString();for(const e of [...entry.edits].reverse())reverse=reverse.replaceAll(e.after,e.before);
  assert.equal(hash(Buffer.from(reverse)),entry.original_sha256);assert.deepEqual(Buffer.from(reverse),original);
  if(entry.path.endsWith('.mjs')||entry.path.endsWith('.cjs'))assert.equal(actual.inputs[entry.original_path].sha256,entry.original_sha256);
 }
});
test('only four provenance literals change and numerical/import bodies remain exact',()=>{
 const changed=derivation.entries.filter(e=>e.edits.length);
 assert.equal(changed.length,1);assert.equal(changed[0].edits.length,4);
 assert.equal(changed[0].original_path,'experiments/ordinal-monocular-streaming-bootstrap/frame-owner.mjs');
 assert.ok(changed[0].edits.every(e=>e.count===1));
});
test('provided virtual model is admitted without pretending developer or phone calibration',()=>{
 const owner=publicOwner(options),row=owner.accept(packet(owner.modelKey,[],1));
 assert.equal(row.originalTrackerPhase,'waiting');assert.equal(row.pose,null);
 assert.equal(row.calibrationQualified,false);assert.equal(row.hardwareQualified,false);
 owner.close();
});
test('public model cannot enter canonical owner and developer model cannot enter public owner',()=>{
 assert.throws(()=>canonicalOwner(options),/unsupported-declared-model/);
 assert.throws(()=>publicOwner(STREAM_CONFIG),/unsupported-provided-virtual-model/);
});
test('public owner still enforces source/model identity and retires unknown input',()=>{
 const owner=publicOwner(options),raw=packet(owner.modelKey,[],1);raw.processingImplementationSha256='b'.repeat(64);
 const row=owner.accept(raw);assert.equal(row.phase,'closed');assert.equal(row.pose,null);
 assert.equal(owner.snapshot().sourceCurrent,null);assert.equal(owner.snapshot().lastConsumedSource,null);
});
test('descriptor extractor source/profile and raw source labels are not rewritten',()=>{
 for(const p of ['visual-descriptor-recovery/extractor.mjs','visual-descriptor-recovery/extractor-profile.mjs','ordinal-monocular-map-recovery/owner.mjs']) {
  const entry=derivation.entries.find(e=>e.original_path==='experiments/'+p);
  assert.deepEqual(entry.edits,[]);assert.equal(entry.original_sha256,entry.derived_sha256);
 }
});

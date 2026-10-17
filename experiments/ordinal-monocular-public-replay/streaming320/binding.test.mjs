/** MIT. Current source/admission/empty lifecycle controls only; no images or geometry solve. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createStreamingFrameOwner} from './backend/ordinal-monocular-streaming-bootstrap/frame-owner.mjs';
import {createStreamingCameraTracker} from './backend/ordinal-monocular-streaming-tracking/tracker.mjs';
import {emptyFixture} from './fixtures.mjs';
import {normalizeCausalSourceJSON} from './normalize.mjs';
const sha=body=>createHash('sha256').update(body).digest('hex');
test('all26 genuine backend bodies and4 public/evidence bindings reverse to exact frozen originals',()=>{
 const h=new URL('./',import.meta.url),proof=JSON.parse(readFileSync(new URL('derivation.json',h)));
 assert.equal(proof.backend_files,26);assert.equal(proof.runtime_code_files,14);assert.equal(proof.files.length,30);
 const actual28=JSON.parse(readFileSync(new URL('prerequisites/streaming28/plan.json',h)));
 const sourcePins=new Map(Object.entries(actual28.pins).filter(([path])=>path.includes('/experiments/')).map(([path,pin])=>[path.slice(path.indexOf('/experiments/')+1),pin]));
 let backendEdits=0;
 for(const file of proof.files){
  let body=readFileSync(new URL(file.path,h));assert.equal(sha(body),file.derived_sha256);let text=body.toString();
  for(const edit of [...file.edits].reverse()){assert.equal(text.split(edit.after).length-1,edit.count);text=text.split(edit.after).join(edit.before);if(file.path.startsWith('backend/'))backendEdits+=edit.count;}
  assert.equal(sha(Buffer.from(text)),file.original_sha256);assert.equal(file.reverse_exact,true);
  if(file.path.startsWith('backend/')&&/\.(mjs|cjs)$/.test(file.path)){assert.equal(file.actual28_source_pin_match,true);assert.equal(sourcePins.get(file.original_git_path).sha256,file.original_sha256);}
 }
 assert.equal(backendEdits,4);
 const refPort=JSON.parse(readFileSync(new URL('reference-port.json',h)));
 const originalReference=readFileSync(new URL(refPort.original_source,h));assert.equal(sha(originalReference),refPort.original_source_sha256);
 const originalText=originalReference.toString(),start=originalText.indexOf(refPort.original_start_marker),end=originalText.indexOf(refPort.original_end_marker);
 assert.ok(start>=0&&end>start);const block=originalText.slice(start,end);assert.equal(sha(Buffer.from(block)),refPort.exact_extracted_predicate_block_sha256);
 const changed=block.replace(refPort.only_extracted_block_edit.before,refPort.only_extracted_block_edit.after);
 assert.ok(readFileSync(new URL('reference.py',h),'utf8').includes(changed));
});
test('new public frame owner requires explicit monotonic mint and permanently rejects disappeared ID0',()=>{
 const f=emptyFixture();assert.equal(f.binding.options.featureLineageContract,'monotonic-mint/v1');
 const {featureLineageContract,...missing}=f.binding.options;assert.throws(()=>createStreamingFrameOwner(missing));
 assert.throws(()=>createStreamingFrameOwner({...f.binding.options,featureLineageContract:'arbitrary-ids'}));
 const owner=createStreamingFrameOwner(f.binding.options);
 const first=f.binding.accept(...f.frame(0,[{id:0,point:[10,20]}]));assert.equal(owner.accept(first).features[0].id,0);
 const empty=f.binding.accept(...f.frame(1));assert.equal(owner.accept(empty).features.length,0);
 assert.throws(()=>f.binding.accept(...f.frame(2,[{id:0,point:[10,20]}])));
 f.binding.close();owner.close();assert.equal(owner.snapshot().retired,true);
});
test('real new tracker empty1 and frozen2 worlds consume current inputs without seed pose or PnP',()=>{
 for(const [kind,count]of[['empty',1],['frozen',2]]){
  const f=emptyFixture(kind,count),tracker=createStreamingCameraTracker(f.binding.options);
  for(let i=0;i<count;i++){
   const output=tracker.accept(f.binding.accept(...f.frame(i)));
   assert.equal(output.phase,'waiting');assert.equal(output.reason,'waiting-for-current-features');assert.equal(output.pose,null);assert.equal(output.seed,null);assert.equal(output.actualPnPCalls,0);assert.equal(output.landmarks,0);assert.equal(output.acceptedRequests,i+1);
   assert.equal(output.lastConsumedSource.readOrdinal,i);assert.equal(output.rawCaptureTimestampNs,null);assert.equal(output.metricScale,null);
  }
  tracker.close();f.binding.close();assert.equal(tracker.accept({}).phase,'retired');assert.equal(tracker.snapshot().pose,null);
 }
});
test('real streaming empty121 and fresh61 prefix preserve every normalized current output without autoreseed',()=>{
 const runs=[];
 for(const [kind,count]of[['nominal',121],['prefix',61]]){
  const f=emptyFixture(kind,count),tracker=createStreamingCameraTracker(f.binding.options),outputs=[];
  for(let i=0;i<count;i++)outputs.push(tracker.accept(f.binding.accept(...f.frame(i))));
  runs.push(outputs.map(output=>normalizeCausalSourceJSON(output,f.binding)));
  assert.throws(()=>normalizeCausalSourceJSON({scopeKey:'foreign-owner'},f.binding));
  assert.equal(tracker.snapshot().acceptedRequests,count);assert.equal(tracker.snapshot().phase,'waiting');assert.equal(tracker.snapshot().actualPnPCalls,0);tracker.close();f.binding.close();
 }
 assert.deepEqual(runs[0].slice(0,61),runs[1]);
});

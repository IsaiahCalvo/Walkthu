// MIT. Pure ingress/translation checks, no process, image, public data or WASM.
import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeAffines,nativeRequest } from './native-peer.mjs';
const scope={source_clock:'raw-author-ns',clock_epoch:'epoch-1',frame_epoch:'frame-1'};
const header={source_ns:'1500000000000000001',source_camera_index:0};
const request=nativeRequest(header,0,scope);
const reply=()=>({status:'processed',source_ns:header.source_ns,ordinal:0,capture_id:'room1-cam0-0',scope:{clock_epoch:'epoch-1',frame_epoch:'frame-1',source_clock:'raw-author-ns'},affines:[[0,[1,.1,-.1,1,3,4]],[2147483647,[1,0,0,1,5,6]]],full_affine_state_retained:true,native_acquisition_qualified:false});
test('raw ID0/max int32 and full affines survive exact translation-only adapter',()=>{
 const source=reply(),copy=structuredClone(source),actual=decodeAffines(source,request);
 assert.deepEqual(actual.features,[[0,3,4],[2147483647,5,6]]);assert.deepEqual(actual.affines,source.affines);assert.deepEqual(source,copy);
});
test('fractional/negative/repeated/reordered IDs and invalid affines fail without truncation',()=>{
 for(const edit of [r=>r.affines[0][0]=.5,r=>r.affines[0][0]=-1,r=>r.affines[1][0]=2147483648,r=>r.affines[1][0]=0,r=>r.affines.reverse(),r=>r.affines[0][1][0]=NaN,r=>r.affines[0][1][4]=320,r=>r.affines[0][1].pop(),r=>r.affines=Array(513).fill([0,[1,0,0,1,3,4]])]){
  const r=reply();edit(r);assert.throws(()=>decodeAffines(r,request));
 }
});
test('raw ns/scope/capture/ordinal mismatches cannot be relabelled into current evidence',()=>{
 for(const edit of [r=>r.source_ns='1500000000000000002',r=>r.scope.clock_epoch='other',r=>r.capture_id='other',r=>r.ordinal=1,r=>r.native_acquisition_qualified=true]){const r=reply();edit(r);assert.throws(()=>decodeAffines(r,request));}
 for(const source_ns of ['01','-1','9223372036854775808'])assert.throws(()=>nativeRequest({...header,source_ns},0,scope));
 assert.throws(()=>nativeRequest(header,.5,scope));
});

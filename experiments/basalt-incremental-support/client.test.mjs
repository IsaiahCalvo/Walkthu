// Authored representation/lifecycle contract tests, never numerical replay.
import test from 'node:test';
import assert from 'node:assert/strict';
import {validatePacket} from './client.mjs';
const T='1700000000000000001';
function fixture({attempted=true,converged=true,keys=0}={}) {
  const observations=keys?[{camera:0,internal_lmdb_id:42,host_source_ns:T,host_camera:0}]:[];
  const graph=phase=>({phase,source_observation_keys:keys,associated_observation_keys:keys,invalid_keys:0,dropped_associated_keys:0,source_retained_keys:keys,retained_keys:keys,collector_rejected_keys:0,unique_associated_ids:keys,active_landmarks:keys,active_observations:keys,observation_keys:structuredClone(observations),geometric_inlier_verification:null});
  const row={target_ns:T,consumed_imu_ns:'1700000000002500001',maximum_consumed_imu_gap_ns:'5000000',emission_steady_ns:'10',receipt_steady_ns:'20',source_clock:'authored',clock_epoch:'clock1',frame_epoch:'world1'};
  const packet={abi_version:1,available:true,metadata_complete:true,local_instance_epoch:'1',reactor_handle:1,
    ...Object.fromEntries(['source_clock','clock_epoch','frame_epoch'].map(key=>[key,row[key]])),
    target_ns:T,consumed_raw_imu_ns:row.consumed_imu_ns,maximum_consumed_raw_gap_ns:row.maximum_consumed_imu_gap_ns,emission_steady_ns:'11',
    source_emission_revision:0,unavailable_clock_fields:[],duplicate_events:0,dropped_events:0,linearization_order_failures:0,callback_faults_before_emit:0,invalid_raw_clock_events:0,dropped_frames:0,invalid_event:false,
    graph_before:graph('existing-before-triangulation-and-optimization'),graph_after:graph('after-optimize-and-marginalize'),
    optimizer_begin:{attempted,active_states:5},linearizations:attempted?[{iteration:0,numerically_valid:true,linearization_error:1}]:[],
    optimizer_finish:attempted?{converged,terminated:true,iterations:1,rejected_iterations:converged?0:1,source_reason:'',reason_bytes:0,reason_truncated:false}:null,
    geometric_inlier_verification:null,visual_observability:null,same_world_recovery_qualification:null,native_qualified_position:false,qualification:'diagnostic-only'};
  return {packet,row};
}
test('empty graph convergence and known solver failure remain complete diagnostics only',()=>{
  for(const options of [{keys:0},{converged:false},{attempted:false}]) {
    const {packet,row}=fixture(options);const before=structuredClone(packet);
    assert.equal(validatePacket(packet,row,1),'1');assert.deepEqual(packet,before);
    assert.equal(packet.native_qualified_position,false);assert.equal(packet.visual_observability,null);
  }
});
test('source and graph host nanoseconds above2^53 keep exact digits',()=>{
  const {packet,row}=fixture({keys:1});assert.equal(validatePacket(packet,row,1),'1');
  packet.graph_before.observation_keys[0].host_source_ns='1700000000000000002';
  assert.throws(()=>validatePacket(packet,row,1),/exact-host-source/);
});
test('owner/scope/physical promotion/rounded clock failures reject',()=>{
  const edits=[p=>p.reactor_handle=2,p=>p.frame_epoch='old',p=>p.native_qualified_position=true,p=>p.visual_observability=true,
    p=>p.consumed_raw_imu_ns=Number(p.consumed_raw_imu_ns),p=>p.source_emission_revision=false,p=>p.local_instance_epoch='0'];
  for(const edit of edits){const {packet,row}=fixture();edit(packet);assert.throws(()=>validatePacket(packet,row,1));}
});
test('missing packet is explicitly unknown and cannot be marked complete',()=>{
  const {row}=fixture();const packet={available:false,metadata_complete:false,local_instance_epoch:null,reactor_handle:1,
    ...Object.fromEntries(['source_clock','clock_epoch','frame_epoch'].map(key=>[key,row[key]])),unavailable_clock_fields:[],
    geometric_inlier_verification:null,visual_observability:null,same_world_recovery_qualification:null,native_qualified_position:false,qualification:'diagnostic-only'};
  assert.equal(validatePacket(packet,row,1),null);packet.metadata_complete=true;assert.throws(()=>validatePacket(packet,row,1));
});
test('duplicate keys, wrong map counts and future/current-clock contradictions reject',()=>{
  for(const edit of [p=>p.graph_before.unique_associated_ids=0,p=>p.graph_before.observation_keys.push(p.graph_before.observation_keys[0]),
      p=>p.emission_steady_ns='21',p=>p.consumed_raw_imu_ns=null,p=>p.emission_steady_ns=null,p=>p.maximum_consumed_raw_gap_ns=null,p=>p.callback_faults_before_emit=1]) {
    const {packet,row}=fixture({keys:1});edit(packet);assert.throws(()=>validatePacket(packet,row,1));
  }
});
test('metadata completeness validates iteration order without requiring convergence',()=>{
  for(const edit of [p=>p.linearizations[0].iteration=1,p=>p.optimizer_finish.iterations=0,
      p=>p.optimizer_finish.terminated=false,p=>p.optimizer_finish.rejected_iterations=1]) {
    const {packet,row}=fixture();edit(packet);assert.throws(()=>validatePacket(packet,row,1));
  }
});

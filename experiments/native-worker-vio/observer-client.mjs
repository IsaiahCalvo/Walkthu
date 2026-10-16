// Original MIT. Validate real observer metadata without deriving tracking health.
import { IncrementalClient as BaseClient } from '../basalt-vio-reactor/client.mjs';
const ns=value=>typeof value==='string'&&/^(0|[1-9][0-9]{0,18})$/.test(value)&&BigInt(value)<=9223372036854775807n;
const epoch=value=>typeof value==='string'&&/^[1-9][0-9]{0,19}$/.test(value)&&BigInt(value)<=18446744073709551615n;
const count=value=>Number.isSafeInteger(value)&&value>=0;
const require=(condition,reason)=>{if(!condition)throw Error('observer-contract:'+reason);};

export function validatePacket(packet,row,handle) {
  require(packet&&typeof packet==='object'&&!Array.isArray(packet),'packet-object');
  require(typeof packet.available==='boolean'&&typeof packet.metadata_complete==='boolean','explicit-availability');
  require(packet.reactor_handle===handle,'owner-handle');
  for(const key of ['source_clock','clock_epoch','frame_epoch'])require(packet[key]===row[key],'source-scope');
  for(const key of ['geometric_inlier_verification','visual_observability','same_world_recovery_qualification'])require(packet[key]===null,'no-physical-qualification');
  require(packet.native_qualified_position===false&&packet.qualification==='diagnostic-only','diagnostic-only');
  require(Array.isArray(packet.unavailable_clock_fields)&&packet.unavailable_clock_fields.length<=8192&&
    packet.unavailable_clock_fields.every(value=>typeof value==='string'&&value.length<=128),'explicit-missing-clocks');
  if(!packet.available) {
    require(packet.metadata_complete===false&&packet.local_instance_epoch===null,'unavailable-is-not-complete');
    return null;
  }
  require(packet.abi_version===1&&epoch(packet.local_instance_epoch),'actual-instance-epoch');
  require(packet.target_ns===row.target_ns&&ns(packet.target_ns),'actual-target');
  for(const key of ['consumed_raw_imu_ns','maximum_consumed_raw_gap_ns','emission_steady_ns'])
    require(packet[key]===null||ns(packet[key]),'exact-clock');
  if(packet.consumed_raw_imu_ns!==null)require(packet.consumed_raw_imu_ns===row.consumed_imu_ns,'actual-consumed-watermark');
  if(packet.maximum_consumed_raw_gap_ns!==null)require(packet.maximum_consumed_raw_gap_ns===row.maximum_consumed_imu_gap_ns,'actual-raw-gap');
  if(packet.emission_steady_ns!==null)require(BigInt(packet.emission_steady_ns)>=BigInt(row.emission_steady_ns)&&
    BigInt(packet.emission_steady_ns)<=BigInt(row.receipt_steady_ns),'actual-host-emission-order');
  require(packet.source_emission_revision===null||count(packet.source_emission_revision),'explicit-revision');
  for(const key of ['duplicate_events','dropped_events','linearization_order_failures','callback_faults_before_emit','invalid_raw_clock_events','dropped_frames'])require(count(packet[key]),'exact-counters');
  require(typeof packet.invalid_event==='boolean','explicit-invalid-state');
  for(const [key,phase]of [['graph_before','existing-before-triangulation-and-optimization'],['graph_after','after-optimize-and-marginalize']]) {
    const graph=packet[key];
    if(graph===null) { require(!packet.metadata_complete,'missing-graph');continue; }
    require(graph&&graph.phase===phase&&graph.geometric_inlier_verification===null,'actual-graph-phase');
    for(const field of ['source_observation_keys','associated_observation_keys','invalid_keys','dropped_associated_keys','source_retained_keys','retained_keys','collector_rejected_keys','unique_associated_ids','active_landmarks','active_observations'])require(count(graph[field]),'graph-counters');
    require(Array.isArray(graph.observation_keys)&&graph.observation_keys.length<=4096&&graph.retained_keys===graph.observation_keys.length,'bounded-owned-keys');
    require(graph.associated_observation_keys+graph.invalid_keys<=graph.source_observation_keys&&
      graph.associated_observation_keys-graph.dropped_associated_keys===graph.source_retained_keys&&
      graph.source_retained_keys-graph.retained_keys===graph.collector_rejected_keys,'graph-accounting');
    const keys=new Set(),ids=new Set();
    for(const observation of graph.observation_keys) {
      require([0,1].includes(observation.camera)&&[0,1].includes(observation.host_camera)&&count(observation.internal_lmdb_id)&&observation.internal_lmdb_id<=2147483647,'actual-software-id');
      require(ns(observation.host_source_ns)&&BigInt(observation.host_source_ns)<=BigInt(packet.target_ns),'exact-host-source');
      const key=observation.camera+':'+observation.internal_lmdb_id;require(!keys.has(key),'duplicate-graph-key');keys.add(key);ids.add(observation.internal_lmdb_id);
    }
    require(ids.size===graph.unique_associated_ids,'unique-id-accounting');
  }
  require(Array.isArray(packet.linearizations)&&packet.linearizations.length<=128,'bounded-linearizations');
  const begin=packet.optimizer_begin,finish=packet.optimizer_finish;
  if(begin!==null)require(begin&&typeof begin.attempted==='boolean'&&count(begin.active_states),'explicit-attempt');
  if(finish!==null)require(finish&&typeof finish.converged==='boolean'&&typeof finish.terminated==='boolean'&&
    count(finish.iterations)&&count(finish.rejected_iterations)&&finish.rejected_iterations<=finish.iterations&&
    typeof finish.source_reason==='string'&&count(finish.reason_bytes)&&typeof finish.reason_truncated==='boolean','explicit-solver-outcome');
  for(const item of packet.linearizations)require(count(item.iteration)&&typeof item.numerically_valid==='boolean'&&
    (item.linearization_error===null||Number.isFinite(item.linearization_error)),'actual-linearization');
  if(packet.metadata_complete) {
    require(packet.source_emission_revision===0&&packet.unavailable_clock_fields.length===0&&!packet.invalid_event,'complete-packet-state');
    require(['target_ns','consumed_raw_imu_ns','maximum_consumed_raw_gap_ns','emission_steady_ns'].every(key=>ns(packet[key])),'complete-known-clocks');
    require(['duplicate_events','dropped_events','linearization_order_failures','callback_faults_before_emit','invalid_raw_clock_events','dropped_frames'].every(key=>packet[key]===0),'complete-packet-counters');
    require(['graph_before','graph_after'].every(key=>['invalid_keys','dropped_associated_keys','collector_rejected_keys'].every(field=>packet[key][field]===0)),'complete-graph-accounting');
    require(begin!==null&&BigInt(packet.consumed_raw_imu_ns)>=BigInt(packet.target_ns),'complete-source-contract');
    require(begin.attempted ? finish!==null&&packet.linearizations.length>0 : finish===null&&packet.linearizations.length===0,'known-warmup-or-solver-result');
    for(let index=0;index<packet.linearizations.length;index++)require(index===0?packet.linearizations[index].iteration===0:
      packet.linearizations[index].iteration>packet.linearizations[index-1].iteration,'complete-iteration-order');
    if(finish)require(finish.iterations>packet.linearizations.at(-1).iteration&&
      (!finish.converged||(finish.terminated&&finish.iterations>finish.rejected_iterations)),'complete-solver-consistency');
  }
  // A known nonconverged solver and an empty visual graph can both be complete.
  // Nothing here turns map ID counts, packet completeness or convergence into a pose.
  return packet.local_instance_epoch;
}

export class IncrementalClient extends BaseClient {
  #observerFailure=null;#epoch=null;#lastEpoch=null;
  get failed(){return this.#observerFailure??super.failed;}
  call(input) {
    if(this.#observerFailure)throw Error('poisoned-observer-client:'+this.#observerFailure);
    try {
      const value=super.call(input);
      if(value.diagnostic_output) {
        const actual=validatePacket(value.diagnostic_output.source_support_observer,value.diagnostic_output,this.handle);
        if(actual!==null) {
          if(this.#epoch===null)require(this.#lastEpoch===null||BigInt(actual)>BigInt(this.#lastEpoch),'fresh-owner-epoch');
          else require(actual===this.#epoch,'owner-epoch-changed');
          this.#epoch=actual;this.#lastEpoch=actual;
        }
      }
      if(value.status==='destroyed')this.#epoch=null;
      return value;
    }catch(error){this.#observerFailure=String(error.message||error);throw error;}
  }
}

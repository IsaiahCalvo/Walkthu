// SPDX-License-Identifier: MIT
// Authored metadata fixtures from pinned existing MIT geometric controls; no real data.
const statuses = ['unassociated','stored-current-absent','missing-state','invalid-key','invalid-calibration','invalid-projection','nonfinite-residual','finite-residual','invalid-host','nonfinite-state'];
export function moments(keys: any[]) {
  const norms = keys.filter(k => k.status === 'finite-residual').map(k => k.norm_px), bins = Array(10).fill(0); let sum = 0, complete = true, overflow = 0;
  for (const n of norms) { let bin = [.5,1,2,4,8,16,32,64,128].findIndex(v => n <= v); if (bin < 0) bin = 9; bins[bin]++; const square = n*n; if (!Number.isFinite(square) || square > Number.MAX_VALUE-sum) { complete = false; overflow++; } else if (complete) sum += square; }
  return { finite_count: norms.length, sse_px2: complete ? sum : null, rmse_px: complete && norms.length ? Math.sqrt(sum/norms.length) : null,
    maximum_norm_px: norms.length ? Math.max(...norms) : null, at_or_below_existing_huber_transition: norms.filter(n => n <= 1).length, squared_error_overflows: overflow, sse_complete: complete, norm_bin_counts: bins };
}
export function phase(keys: any[]) {
  const all = moments(keys), stored = keys.filter(k => k.stored_current).length;
  return { metadata_complete: all.sse_complete, contract_valid:true, helper_flags:0, source_key_count_known:true, source_keys:keys.length,retained_keys:keys.length,dropped_keys:0,
    associated_among_retained:keys.filter(k => k.associated).length, stored_current_among_retained:stored,statuses:Object.fromEntries(statuses.map(s => [s,keys.filter(k => k.status===s).length])),
    all,host_self:moments(keys.filter(k => k.host_kind===1)),older_host:moments(keys.filter(k => k.host_kind===2)),other_camera_same_time:moments(keys.filter(k => k.host_kind===3)),
    residual_available_for_every_stored_current:stored>0&&stored===all.finite_count,finite_residual_fraction_of_stored_current:stored ? all.finite_count/stored : null,huber_transition_px:1,observation_stddev_px:.5,keys };
}
export function fixture(index=0, options: {pre?:number;post?:number;count?:number;stereo?:boolean;host?:string}={}) {
  const target = (BigInt('9007199254740993')+BigInt(index)*BigInt(100)).toString(), consumed=(BigInt(target)+BigInt(1)).toString();
  const keys = Array.from({length:options.stereo?2:1},(_,camera)=>Array.from({length:options.count??8},(_,id)=>({ camera,id,status:'finite-residual',associated:true,stored_current:true,host_source_ns:options.host??'0',host_camera:0,host_kind:2,calibrated_width:100,calibrated_height:100,norm_px:options.pre??.5,squared_error_px2:(options.pre??.5)**2 }))).flat();
  const post = structuredClone(keys); for(const key of post) { key.norm_px=options.post??.5;key.squared_error_px2=key.norm_px**2; }
  const context = { owner_token:'owned-engine',artifact_sha256:'c'.repeat(64),calibration_sha256:'a'.repeat(64),config_sha256:'b'.repeat(64),image_processing_identity:'authored-100x100-identity',source_clock:'authored-ns',clock_epoch:'epoch',frame_epoch:'frame',local_instance_epoch:'1',diagnostic_owner_epoch:'1',reactor_handle:1,restart_key:'restart',camera_resolutions:Array.from({length:options.stereo?2:1},()=>[100,100] as const) };
  const packet:any = { schema:'walkthu-current-observation-reprojection-v1',available:true,diagnostic_target_ns:target,binding_complete:true,metadata_complete:true,
    binding:{target_ns:target,consumed_raw_imu_ns:consumed,local_instance_epoch:'1',source_emission_revision:0,reactor_handle:1,source_clock:'authored-ns',clock_epoch:'epoch',frame_epoch:'frame'},
    diagnostic_owner_epoch:'1',calibration_sha256:context.calibration_sha256,config_sha256:context.config_sha256,restart_key:'restart',image_processing_identity:context.image_processing_identity,image_processing_scope_known:true,
    binding_authority:'caller must verify actual files/scope; no physical calibration claim',phase_scope:['PRE: stored existing current observations before triangulation/optimization','POST: stored current observations after optimize_and_marg'],
    pre:phase(keys),post:phase(post),callback_faults_before_seal:0,dropped_frames:0,norm_bin_upper_edges_px:[.5,1,2,4,8,16,32,64,128],norm_bin_rule:'first inclusive upper edge; final bin greater than128px',units:'raw calibrated-image pixels and squared pixels; no robust weighting',geometric_inlier_verification:null,visual_observability:null,same_world_recovery_qualification:null,physical_pose_covariance:null,native_qualified_position:false,qualification:'diagnostic-only' };
  const currentInput={owner_token:context.owner_token,target_ns:target,capture_id:'capture-'+index,capture_sequence:index,consumed_raw_imu_ns:consumed,source_clock:context.source_clock,clock_epoch:context.clock_epoch,frame_epoch:context.frame_epoch,camera_keys:context.camera_resolutions.map(()=>Array.from({length:options.count??8},(_,i)=>i))};
  const diagnosticOutput={position:[0,0,0],quaternion_wxyz:[1,0,0,0],target_ns:target,capture_id:currentInput.capture_id,consumed_imu_ns:consumed,source_clock:context.source_clock,clock_epoch:context.clock_epoch,frame_epoch:context.frame_epoch,finite:true,native_qualified_position:false};
  const candidate = {worldEpoch:'owned-world',profileId:'authored-model',profileRestartKey:'authored-restart',coordinateBasis:'Basalt-world-XY-and-positive-Z-from-configured-gravity-model',lineagePolicy:'rolling-four-mature-sets-v1', targetNs:target,captureId:currentInput.capture_id,consumedImuNs:consumed,sourceClock:context.source_clock,clockEpoch:context.clock_epoch,frameEpoch:context.frame_epoch,artifactSha256:context.artifact_sha256,reactorHandle:1,observerInstanceEpoch:'1',nativeQualified:false,physicalUp:null,reportedErrorM:null,walkingHeading:null,physicalFloor:null,geometricInlierVerification:null,visualObservability:null,sameWorldRecoveryQualified:null,qualification:'conditional',qualificationBasis:'explicit-unmeasured-Basalt-model-and-current-graph-lineage',xM:0,yM:0,upM:0,quaternionWxyz:[1,0,0,0] };
  return {context,packet,currentInput,diagnosticOutput,providerResult:{state:'conditional',candidate}};
}

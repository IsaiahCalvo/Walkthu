// SPDX-License-Identifier: MIT
import { describe, expect, it, vi } from 'vitest';
import { BASALT_GEOMETRIC_QUALITY_POLICIES as policies, createBasaltGeometricQuality } from './basalt-geometric-quality';
import { decodeGeometricPacket, geometricUtf8Length } from './basalt-geometric-quality-packet';
const statuses = ['unassociated','stored-current-absent','missing-state','invalid-key','invalid-calibration','invalid-projection','nonfinite-residual','finite-residual','invalid-host','nonfinite-state'];
function moments(keys: any[]) {
  const norms = keys.filter(k => k.status === 'finite-residual').map(k => k.norm_px), bins = Array(10).fill(0); let sum = 0, complete = true, overflow = 0;
  for (const n of norms) { let bin = [.5,1,2,4,8,16,32,64,128].findIndex(v => n <= v); if (bin < 0) bin = 9; bins[bin]++; const square = n*n; if (!Number.isFinite(square) || square > Number.MAX_VALUE-sum) { complete = false; overflow++; } else if (complete) sum += square; }
  return { finite_count: norms.length, sse_px2: complete ? sum : null, rmse_px: complete && norms.length ? Math.sqrt(sum/norms.length) : null,
    maximum_norm_px: norms.length ? Math.max(...norms) : null, at_or_below_existing_huber_transition: norms.filter(n => n <= 1).length, squared_error_overflows: overflow, sse_complete: complete, norm_bin_counts: bins };
}
function phase(keys: any[]) {
  const all = moments(keys), stored = keys.filter(k => k.stored_current).length;
  return { metadata_complete: all.sse_complete, contract_valid:true, helper_flags:0, source_key_count_known:true, source_keys:keys.length,retained_keys:keys.length,dropped_keys:0,
    associated_among_retained:keys.filter(k => k.associated).length, stored_current_among_retained:stored,statuses:Object.fromEntries(statuses.map(s => [s,keys.filter(k => k.status===s).length])),
    all,host_self:moments(keys.filter(k => k.host_kind===1)),older_host:moments(keys.filter(k => k.host_kind===2)),other_camera_same_time:moments(keys.filter(k => k.host_kind===3)),
    residual_available_for_every_stored_current:stored>0&&stored===all.finite_count,finite_residual_fraction_of_stored_current:stored ? all.finite_count/stored : null,huber_transition_px:1,observation_stddev_px:.5,keys };
}
function fixture(index=0, options: {pre?:number;post?:number;count?:number;stereo?:boolean;host?:string}={}) {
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
// Fixture context is a separately owned constructor argument, not an input field.
// Descriptor extraction preserves all tested accessors without invoking them.
const create=(f=fixture(),policy: string=policies.support)=>{
  const q=createBasaltGeometricQuality(f.context,{enabled:true,policy:policy as typeof policies.support,providerOwner:{worldEpoch:'owned-world',profileId:'authored-model',profileRestartKey:'authored-restart',coordinateBasis:'Basalt-world-XY-and-positive-Z-from-configured-gravity-model',lineagePolicy:'rolling-four-mature-sets-v1'}});
  return { ...q, accept(value:any){ const descriptors=Object.getOwnPropertyDescriptors(value); delete descriptors.context; return q.accept(Object.defineProperties({},descriptors)); } };
};
function ready(options: Parameters<typeof fixture>[1]={}) { const q=create(fixture(0,options)); for(let n=0;n<4;n++) q.accept(fixture(n,options));return q; }
describe('opt-in causal geometric compatibility port',()=>{
  it('disabled accepts no reads, including input/context accessors',()=>{ const bad:any={get packet(){throw Error('must not read');}};expect(createBasaltGeometricQuality(bad).accept(bad).status).toBe('disabled'); });
  it('unknown current artifact/model stays unknown',()=>expect(createBasaltGeometricQuality(null,{enabled:true}).accept(fixture()).status).toBe('unknown'));
  it('missing old659 extension remains unknown',()=>{ const f=fixture();f.packet=null;expect(create(f).accept(f).status).toBe('unknown'); });
  it('missing current input remains unknown',()=>{const f=fixture();expect(create(f).accept({...f,currentInput:null}).status).toBe('unknown');});
  it('three transitions require four actual emissions',()=>{const q=create();expect([0,1,2,3].map(n=>q.accept(fixture(n)).status)).toEqual(['unknown','unknown','unknown','compatible']);});
  it('corrected large PRE is usable with finite POST',()=>expect(ready({pre:5}).accept(fixture(4,{pre:5})).eligible).toBe(true));
  it('strict <=1px boundary includes ID0 and exact large source ns',()=>{const f=fixture(0,{pre:1,post:1});const out=create(f,policies.strict).accept(f);expect(out.status).toBe('compatible');expect(out.targetNs).toBe('9007199254740993');});
  it('strict loss stays sticky for the actual owner',()=>{const q=create(fixture(),policies.strict);q.accept(fixture());expect(q.accept(fixture(1,{post:1.0001})).modelLostForOwner).toBe(true);expect(q.accept(fixture(2)).eligible).toBe(false);});
  it('startup incompatibility does not invent earlier eligibility',()=>{const q=create(fixture(),policies.strict);expect(q.accept(fixture(0,{post:5})).modelLostForOwner).toBe(false);expect(q.accept(fixture(1)).eligible).toBe(true);});
  it('empty set is unknown, not zero-error success',()=>{const f=fixture(0,{count:0});expect(create(f).accept(f).status).toBe('unknown');});
  it('host-self perfect fit is not temporal support',()=>{const f=fixture();for(const name of ['pre','post']){for(const key of f.packet[name].keys){key.host_source_ns=f.currentInput.target_ns;key.host_kind=1;}f.packet[name]=phase(f.packet[name].keys);}expect(create(f).accept(f).status).toBe('unknown');});
  it('stereo four does not double count as eight',()=>expect(ready({count:4,stereo:true}).accept(fixture(4,{count:4,stereo:true})).eligible).toBe(false));
  it('stereo eight can mature',()=>expect(ready({stereo:true}).accept(fixture(4,{stereo:true})).eligible).toBe(true));
  it('an excluded ninth observation does not discard eight compatible hosts',()=>{const q=create(fixture(0,{count:9}));let out;for(let i=0;i<4;i++){const f=fixture(i,{count:9});const keys=f.packet.post.keys;keys[8].norm_px=5;keys[8].squared_error_px2=25;f.packet.post=phase(keys);out=q.accept(f);}expect(out?.eligible).toBe(true);});
  it('recycled host origins cannot mature numeric IDs',()=>{const q=create();let out;for(let i=0;i<4;i++)out=q.accept(fixture(i,{host:String(i)}));expect(out?.eligible).toBe(false);});
  it('identical duplicates cannot warm the window',()=>{const q=create();const f=fixture();for(let i=0;i<10;i++)expect(q.accept(f).status).toBe('unknown');expect(q.accept(fixture(1)).status).toBe('unknown');});
  it('changed duplicate fails and cannot mutate earlier result',()=>{const q=create(fixture(),policies.strict);const out=q.accept(fixture());expect(q.accept(fixture(0,{post:.6})).status).toBe('failed');expect(out.status).toBe('compatible');});
  it('missing packet clears temporal window',()=>{const q=ready();const f=fixture(4);f.packet=null;expect(q.accept(f).status).toBe('unknown');expect(q.accept(fixture(5)).status).toBe('unknown');});
  it('retired owner cannot publish',()=>{const q=ready();q.close();expect(q.accept(fixture(5)).status).toBe('failed');});
  it('stale external owner does not poison current ownership',()=>{const q=create(fixture(),policies.strict),f=fixture();f.currentInput.owner_token='old';expect(q.accept(f).status).toBe('failed');expect(q.accept(fixture()).status).toBe('compatible');});
  const failures:[string,(f:ReturnType<typeof fixture>)=>void][]=[
    ['wrong source clock',f=>{f.packet.binding.clock_epoch='old';}],['wrong capture',f=>{f.diagnosticOutput.capture_id='old';}],
    ['wrong consumed callback',f=>{f.packet.binding.consumed_raw_imu_ns=f.currentInput.target_ns;}],['bool sequence',f=>{(f.currentInput as any).capture_sequence=false;}],
    ['phase count corruption',f=>{f.packet.post.stored_current_among_retained++;}],['current raw IDs differ',f=>{f.currentInput.camera_keys[0][0]=99;}],
    ['wrong dimensions',f=>{f.context.camera_resolutions[0]=[200,100];}],['unsupported model',f=>{f.packet.pre.huber_transition_px=2;}],
    ['wrong config bytes',f=>{f.packet.config_sha256='d'.repeat(64);}],['physical promotion',f=>{f.packet.native_qualified_position=true;}],
    ['bin corruption',f=>{f.packet.post.all.norm_bin_counts[0]--;}],['stale reused target',f=>{f.packet.diagnostic_target_ns='1';}],
  ];
  for(const [name,mutate]of failures)it(name+' fails closed',()=>{const f=fixture();mutate(f);expect(create(f).accept(f).status).toBe('failed');});
  it('serialized duplicate fields cannot smuggle valid last value',()=>{const f=fixture();f.packet='{"schema":"wrong",'+JSON.stringify(f.packet).slice(1);expect(create(f).accept(f).status).toBe('failed');});
  it('packet accessors are refused without invocation',()=>{const f=fixture();let reads=0;Object.defineProperty(f.packet,'available',{get(){reads++;return true;},enumerable:true});expect(create(f).accept(f).status).toBe('failed');expect(reads).toBe(0);});
  it('envelope accessors are refused without invocation',()=>{const f=fixture();let reads=0;Object.defineProperty(f,'packet',{get(){reads++;return null;}});expect(create(f).accept(f).status).toBe('failed');expect(reads).toBe(0);});
  it('missing provider never authorizes a compatible geometry result',()=>{const f=fixture();expect(create(f,policies.strict).accept({...f,providerResult:null})).toMatchObject({status:'compatible',eligible:false,candidate:null});});
  it('old provider loss cannot revive on a late same-target candidate',()=>{const q=ready();const f=fixture(4);expect(q.accept({...f,providerResult:{state:'lost',candidate:null}}).candidate).toBeNull();expect(q.accept(f)).toMatchObject({providerLostForOwner:true,eligible:false,candidate:null});});
  it('stale provider target is refused even if geometry is compatible',()=>{const q=ready(),f=fixture(4);f.providerResult.candidate.targetNs='1';expect(q.accept(f).status).toBe('failed');});
  it('returns an owned candidate and null physical authorities',()=>{const q=ready(),f=fixture(4),out=q.accept(f);expect(out.eligible).toBe(true);f.providerResult.candidate.xM=999;expect(out.candidate?.xM).toBe(0);expect(out).toMatchObject({nativeQualified:false,physicalAccuracy:null,physicalPoseCovariance:null,statisticalInlierVerification:null,defaultsChanged:false});});

  for (const key of ['worldEpoch','profileId','profileRestartKey','coordinateBasis','lineagePolicy'] as const) it('foreign provider '+key+' cannot bind current geometry',()=>{const q=ready(),f=fixture(4);f.providerResult.candidate[key]='foreign';expect(q.accept(f).status).toBe('failed');});
  it('candidate position must equal this actual emission',()=>{const q=ready(),f=fixture(4);f.providerResult.candidate.xM=1;expect(q.accept(f).status).toBe('failed');});
  it('candidate quaternion must equal this actual emission',()=>{const q=ready(),f=fixture(4);f.providerResult.candidate.quaternionWxyz=[0,1,0,0];expect(q.accept(f).status).toBe('failed');});
  it('missing independent provider declaration never authorizes geometry',()=>{const f=fixture(),q=createBasaltGeometricQuality(f.context,{enabled:true,policy:policies.strict});const {context,...input}=f;expect(q.accept(input)).toMatchObject({status:'compatible',eligible:false,candidate:null,combinedReason:'owned-provider-declaration-unavailable'});});

  it('works without a DOM TextEncoder global on native JS runtimes',()=>{vi.stubGlobal('TextEncoder',undefined);try{const f=fixture();expect(create(f,policies.strict).accept(f).eligible).toBe(true);}finally{vi.unstubAllGlobals();}});
  it('byte bounds retain UTF8 supplementary and unpaired-surrogate semantics',()=>{for(const value of ['ASCII','é','😀','\ud800','aé😀\udc00'])expect(geometricUtf8Length(value)).toBe(new TextEncoder().encode(value).length);});

  it('stale-owner camera getters are not inspected or allowed to poison current owner',()=>{const q=create(fixture(),policies.strict),old=fixture();old.currentInput.owner_token='old';let reads=0;Object.defineProperty(old.currentInput,'camera_keys',{get(){reads++;throw Error('obsolete');},enumerable:true});expect(q.accept(old).reason).toBe('stale-external-owner-ignored');expect(reads).toBe(0);expect(q.accept(fixture()).eligible).toBe(true);});
  it('stale-owner emission getters are ignored before current state changes',()=>{const q=create(fixture(),policies.strict),old=fixture();old.currentInput.owner_token='old';let reads=0;Object.defineProperty(old.diagnosticOutput,'finite',{get(){reads++;throw Error('obsolete');},enumerable:true});expect(q.accept(old).reason).toBe('stale-external-owner-ignored');expect(reads).toBe(0);expect(q.accept(fixture()).eligible).toBe(true);});
  it('numeric overflow is unavailable, never perfect fit',()=>{const f=fixture();for(const name of ['pre','post']){for(const k of f.packet[name].keys){k.norm_px=1e308;k.squared_error_px2=null;}f.packet[name]=phase(f.packet[name].keys);}f.packet.metadata_complete=false;expect(decodeGeometricPacket(f.packet)?.pre.all.sse_px2).toBeNull();expect(create(f).accept(f).status).toBe('unknown');});
});

// SPDX-License-Identifier: MIT
// Worker-owned initial strict-provider AND only. No estimator, recovery or hardware authority.
import {copyOwned,clock,digest,integer,need,object,text,type JsonRecord} from '../../packages/shared/src/indoor/basalt-geometric-quality-packet';
import {createSurvivingHostModelQuality,type BasaltGeometricQualityResult,type BasaltGeometricQualityContext,type BasaltGeometricCurrentInput} from './model-quality';
export const NATIVE_INITIAL_QUALITY_PROTOCOL='walkthu-native-initial-surviving-host-quality/v1' as const;
export const EXPECTED_SOFTWARE=Object.freeze({id:'basalt-generic-context-software321a/v1',moduleSha256:'321a2dda7d3accfa06e06e4c02e5b400b9edf57ef6d264cb9db70f2ba5e54516',moduleBytes:5295052,hostSha256:'dc47a7674c5568e907a3eac73933000a588c2afdf8c52434e7a1b1f80e3102b8',qualificationReceiptSha256:'594bfb099ab3881fbc09fbf5300bd3fcb70e39cbe050c04d17ea07e61e9fe3c3',qualificationScope:'compiled-public-two-model-context-parity-and-lifecycle',modelAuthority:'explicit-current-native-unmeasured-prior-only',nativeQualified:false,physicalAccuracy:null,hardwareCalibration:null});
export type NativeInitialQualityTicket=Readonly<{protocol:'native-initial-quality-ticket/v1'}>;
export type NativeInitialQualityResult=Readonly<{protocol:typeof NATIVE_INITIAL_QUALITY_PROTOCOL;status:string;reason:string|null;eligible:boolean;candidate:BasaltGeometricQualityResult['candidate'];retireRequired:boolean;modelQuality:BasaltGeometricQualityResult|null;nativeQualified:false;physicalAccuracy:null;physicalSameWorldRecoveryQualification:null;geometricVerification:null}>;
export type NativeInitialQualityOptions=Readonly<{enabled?:boolean;profile:unknown;admission:unknown;providerOwner:unknown;softwareArtifact:unknown;processing:unknown;isCurrent:()=>boolean;crypto?:Crypto}>;
const canonical=(v:any):string=>JSON.stringify(v&&typeof v==='object'?(Array.isArray(v)?v.map(x=>JSON.parse(canonical(x))):Object.fromEntries(Object.keys(v).sort().map(k=>[k,JSON.parse(canonical(v[k]))]))):v);
const same=(a:unknown,b:unknown,reason:string)=>need(canonical(a)===canonical(b),reason);
function freeze<T>(v:T):T{if(v&&typeof v==='object'){for(const c of Object.values(v))freeze(c);Object.freeze(v);}return v;}
function utf8(value:unknown,cap:number):Uint8Array<ArrayBuffer>{need(typeof value==='string','owned-file-string');const b=new TextEncoder().encode(value);need(b.length>0&&b.length<=cap&&new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(b)===value,'bounded-canonical-UTF8');return b;}
const generation=(v:unknown)=>{need(clock(v)>0n,'positive-owned-generation');return v as string;};
/** Call only in the verified Worker's actual native factory. Inputs are copied before
 * awaits; the loader's existing immutable WASI/file witness is required, not recreated.
 * This filter owns no Worker/ABI resources; caller still awaits its real dispose. */
export async function createNativeInitialQuality(options:NativeInitialQualityOptions){
 need(typeof options.isCurrent==='function','live-owner-check-required');const checkOwner=options.isCurrent;let closed=false,failed=false,ever=false;
 const live=()=>{try{return !closed&&checkOwner()===true;}catch{return false;}};
 const makeResult=(status:string,reason:string|null,quality:BasaltGeometricQualityResult|null=null,retire=false):NativeInitialQualityResult=>freeze({protocol:NATIVE_INITIAL_QUALITY_PROTOCOL,status,reason,eligible:quality?.eligible===true&&!retire,candidate:retire?null:quality?.candidate??null,retireRequired:retire,modelQuality:quality,nativeQualified:false,physicalAccuracy:null,physicalSameWorldRecoveryQualification:null,geometricVerification:null});
 const unavailable=(reason:string)=>Object.freeze({prepareCamera(_input:unknown){return null;},complete(_input:unknown){return makeResult(closed?'retired':'unknown',closed?'source-owner-closed':reason,null,closed);},close(){closed=true;}});
 if(options.enabled!==true)return unavailable('explicit-quality-opt-in-required');
 if(!live())return unavailable('source-owner-not-current');
 if(options.admission===null||options.profile===null)return unavailable('current-owned-model-or-registration-unavailable');
 const a=object(copyOwned(options.admission)),p=object(copyOwned(options.profile)),owner=object(copyOwned(options.providerOwner),'worldEpoch profileId profileRestartKey coordinateBasis lineagePolicy'),software=copyOwned(options.softwareArtifact),processing=object(copyOwned(options.processing),'id implementationSha256');
 same(software,EXPECTED_SOFTWARE,'current-exact-software-witness-required');text(processing.id);digest(processing.implementationSha256);
 need(p.protocol==='native-worker-vio-profile/v1'&&p.qualification==='unqualified-source'&&p.nativeQualified===false&&p.metricPose===null,'explicit-unmeasured-native-profile');
 const scope=object(p.scope,'source_clock clock_epoch frame_epoch');for(const v of Object.values(scope))text(v);
 need(scope.source_clock==='android-api-common-timebase-explicit-prior'&&scope.clock_epoch===p.sessionEpoch&&scope.frame_epoch===p.worldEpoch,'current-native-clock-and-world');
 need(Array.isArray(p.resolution)&&p.resolution.length===2&&integer(p.resolution[0],320)>=64&&integer(p.resolution[1],240)>=64,'current-native-resolution');
 need(p.declaration?.providerPolicy?.allowUnmeasuredExperimentalModel===true&&p.declaration?.providerPolicy?.allowConfiguredGravityZUpAssumption===true,'explicit-native-model-declaration');
 need(owner.worldEpoch===p.worldEpoch&&owner.profileId===p.declarationId&&owner.profileRestartKey===p.cameraRestartKey&&owner.coordinateBasis==='Basalt-world-XY-and-positive-Z-from-configured-gravity-model'&&owner.lineagePolicy==='rolling-four-mature-sets-v1','owned-current-provider-declaration');
 const files=object(p.files,'calibration.json config.json'),calibration=utf8(files['calibration.json'],65536),config=utf8(files['config.json'],65536);
 need(typeof p.cameraRestartKey==='string'&&p.cameraRestartKey.length<=16384,'native-restart-key-cap');const restart=utf8(p.cameraRestartKey,65536);
 const parsed=object(copyOwned(JSON.parse(files['calibration.json'])));same(parsed.value0?.resolution,[p.resolution],'actual-calibration-resolution');
 const c=object(a.context),r=object(a.registration);
 need(a.status==='actual-created-before-first-frame'&&a.artifactId===software.id&&a.qualificationReceiptSha256===software.qualificationReceiptSha256,'actual-current-loader-admission');
 need(c.schema==='basalt-owned-model-context-v1'&&c.trust_boundary==='owned-worker-verified-immutable-wasi-files'&&c.module_sha256===software.moduleSha256&&c.host_sha256===software.hostSha256&&c.image_processing_identity===processing.id&&c.processing_implementation_sha256===processing.implementationSha256&&c.physical_accuracy===null&&c.native_qualified===false,'owned-software-model-context');
 for(const k of ['source_clock','clock_epoch','frame_epoch'])need(c[k]===scope[k]&&r[k]===scope[k],'loader-registration-current-scope');
 for(const k of ['module_instance_token','owner_binding'])text(c[k]);generation(c.loader_generation);
 need(r.contract==='basalt-trial-continuity-registration-v1'&&r.complete===true&&r.frame_sequence_at_registration===0&&r.initialization_count===1&&r.world_establishment_count===0&&r.physical_same_world===null,'fresh-actual-registration');
 for(const k of ['engine_generation','source_owned_engine_generation','world_generation','observer_local_instance_epoch','diagnostic_owner_epoch'])generation(r[k]);
 need(integer(r.handle,2147483647)>0&&r.restart_key===scope.frame_epoch+':'+r.handle,'source-defined-observer-restart');text(r.restart_key);
 same(r.context,{calibration_sha256:c.calibration_sha256,config_sha256:c.config_sha256,image_processing_identity:c.image_processing_identity},'actual-registration-model-binding');
 const web=options.crypto??globalThis.crypto;need(typeof web?.subtle?.digest==='function','real-WebCrypto-required');
 const hash=async(bytes:Uint8Array<ArrayBuffer>)=>{const d=await web.subtle.digest('SHA-256',bytes);need(live(),'source-retired-during-model-hash');return [...new Uint8Array(d)].map(v=>v.toString(16).padStart(2,'0')).join('');};
 need(await hash(calibration)===digest(c.calibration_sha256),'current-calibration-file-hash');need(await hash(config)===digest(c.config_sha256),'current-config-file-hash');need('native-restart-sha256:'+await hash(restart)===c.profile_restart_key,'exact-full-native-restart-hash');
 const context:BasaltGeometricQualityContext=freeze({owner_token:c.module_instance_token,artifact_sha256:c.module_sha256,calibration_sha256:c.calibration_sha256,config_sha256:c.config_sha256,image_processing_identity:c.image_processing_identity,source_clock:scope.source_clock,clock_epoch:scope.clock_epoch,frame_epoch:scope.frame_epoch,local_instance_epoch:r.observer_local_instance_epoch,diagnostic_owner_epoch:r.diagnostic_owner_epoch,reactor_handle:r.handle,restart_key:r.restart_key,camera_resolutions:[[p.resolution[0],p.resolution[1]] as const]});
 const quality=createSurvivingHostModelQuality(context,{enabled:true,providerOwner:owner as any});let pending:{ticket:NativeInitialQualityTicket;current:Omit<BasaltGeometricCurrentInput,'consumed_raw_imu_ns'>}|null=null,lastTarget:bigint|null=null,lastSequence=-1;
 const retire=()=>{closed=true;pending=null;quality.close();};
 return Object.freeze({
  /** Use the returned frozen camera packet in the real ABI call; never a later
   * mutable feature array. One outstanding owned transaction; no queue. */
  prepareCamera(input:unknown){
   try {need(live()&&!failed,'native-quality-owner-retired');need(pending===null,'native-quality-one-flight');const v=object(copyOwned(input),'sequence sourceNs captureId observations');
   const target=clock(v.sourceNs),sequence=integer(v.sequence);text(v.captureId);need(lastTarget===null||target>lastTarget,'native-quality-source-rollback');need(sequence>lastSequence,'native-quality-sequence-replay');
   need(Array.isArray(v.observations)&&v.observations.length===1&&Array.isArray(v.observations[0])&&v.observations[0].length<=512,'native-quality-mono-feature-cap');
   const ids=new Set<number>();for(const tuple of v.observations[0]){need(Array.isArray(tuple)&&tuple.length===3&&Number.isFinite(tuple[1])&&Number.isFinite(tuple[2]),'native-quality-feature-tuple');const id=integer(tuple[0],2147483647);need(!ids.has(id),'native-quality-duplicate-ID');ids.add(id);}
   const ticket=Object.freeze({protocol:'native-initial-quality-ticket/v1' as const});pending={ticket,current:freeze({owner_token:c.module_instance_token,target_ns:v.sourceNs,capture_id:v.captureId,capture_sequence:sequence,source_clock:scope.source_clock,clock_epoch:scope.clock_epoch,frame_epoch:scope.frame_epoch,camera_keys:[[...ids]]})};lastTarget=target;lastSequence=sequence;
   return Object.freeze({ticket,camera:freeze({action:'camera' as const,source_ns:v.sourceNs,capture_id:v.captureId,observations:v.observations,source_valid:true as const})});
   } catch(error){failed=true;retire();throw error;}
  },
  /** Call only AFTER actual pump integrity + native interpolation mirror commit.
   * actualConsumedNs is the fulfilled ABI consumed grid time, NOT available future IMU. */
  complete(input:unknown):NativeInitialQualityResult{
   if(!live()){retire();return makeResult('retired','source-owner-not-current',null,true);}if(failed)return makeResult('failed','prior-native-quality-failure',null,true);
   let raw:JsonRecord;try{raw=object(input);}catch{return makeResult('failed','malformed-foreign-completion-ignored');}const t=Object.getOwnPropertyDescriptor(raw,'ticket');if(!t||!('value'in t)||pending===null||t.value!==pending.ticket)return makeResult('failed','stale-or-foreign-ticket-ignored');
   const current=pending.current;pending=null;
   try{
    const descriptors=Object.getOwnPropertyDescriptors(raw);need(Object.keys(descriptors).sort().join()==='actualConsumedNs,diagnosticOutput,providerResult,ticket'&&Object.values(descriptors).every(d=>'value'in d),'native-quality-owned-completion');
    const consumed=descriptors.actualConsumedNs.value;need(clock(consumed)>=clock(current.target_ns)&&clock(consumed)<=clock(current.target_ns)+10000000n,'native-quality-actual-consumed-lookahead');
    const d=object(copyOwned(descriptors.diagnosticOutput.value)),provider=copyOwned(descriptors.providerResult.value);same(d.generic_context,c,'actual-emission-current-loader-context');
    same(d.solver_continuity?.registration,r,'actual-emission-current-registration');need(d.solver_continuity?.complete===true,'actual-emission-registration-complete');
    const q=quality.accept({packet:d.current_observation_reprojection??null,diagnosticOutput:d,currentInput:{...current,consumed_raw_imu_ns:consumed},providerResult:provider});
    const mustRetire=q.status==='failed'||q.status==='incompatible'||provider?.state==='lost'||(ever&&!q.eligible);if(q.eligible)ever=true;
    if(mustRetire){failed=true;retire();return makeResult(q.status,q.reason??q.combinedReason,q,true);}return makeResult(q.status,q.reason??q.combinedReason,q);
   }catch(error){failed=true;retire();return makeResult('failed','native-quality-contract:'+ (error instanceof Error?error.message:'invalid'),null,true);}
  },
  close:retire,
 });
}

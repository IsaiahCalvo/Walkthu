// SPDX-License-Identifier: MIT
// Owned loader/config evidence, not a device or solver conditioning certificate.
import {copyOwned,object,need,text,digest,integer,clock,type JsonRecord} from '../../packages/shared/src/indoor/basalt-geometric-quality-packet';
export const POLICY='walkthu-all-accepted-exact-budget-and-surviving-hosts/v1' as const;
export const BASIS='explicit-unmeasured-Basalt-all-accepted-exact-budget-and-current-graph-lineage/v1' as const;
export const SOFTWARE=Object.freeze({id:'basalt-generic-context-software321a/v1',moduleSha256:'321a2dda7d3accfa06e06e4c02e5b400b9edf57ef6d264cb9db70f2ba5e54516',hostSha256:'dc47a7674c5568e907a3eac73933000a588c2afdf8c52434e7a1b1f80e3102b8',qualificationReceiptSha256:'594bfb099ab3881fbc09fbf5300bd3fcb70e39cbe050c04d17ea07e61e9fe3c3'});
export type OptimizerEvidence=Readonly<{policy:typeof POLICY;solverClass:'source-tolerance-converged'|'all-accepted-exact-budget';rawConverged:boolean;rawTerminated:boolean;configuredMaximumIndex:7|15;maximumAttempts:8|16;configSha256:string;attempts:number;acceptedAttempts:number;rejectedAttempts:number;allLinearizationsNumericallyValid:true;conditioning:null;fullRank:null;allTrialCostsFinite:null;finalRetainedCost:null;physicalAccuracy:null}>;
export type OwnedOptimizerProof=Readonly<{context:JsonRecord;registration:JsonRecord;resolutions:readonly(readonly[number,number])[];configuredMaximumIndex:7|15;checkCurrent:(d:JsonRecord,target:string,capture:string)=>void;optimizer:(d:JsonRecord,iterations:number,rejected:number,converged:boolean,terminated:boolean,sourceReason:string,linearizations:unknown[])=>OptimizerEvidence}>;
export const canonical=(v:any):string=>JSON.stringify(v&&typeof v==='object'?(Array.isArray(v)?v.map(x=>JSON.parse(canonical(x))):Object.fromEntries(Object.keys(v).sort().map(k=>[k,JSON.parse(canonical(v[k]))]))):v);
export const same=(a:unknown,b:unknown,reason:string)=>need(canonical(a)===canonical(b),reason);
export function freeze<T>(v:T):T{if(v&&typeof v==='object'){for(const x of Object.values(v))freeze(x);Object.freeze(v);}return v;}
const generation=(v:unknown)=>{need(clock(v)>BigInt("0"),'positive-actual-generation');return v;};
export async function createOwnedOptimizerProof(input:Readonly<{admission:unknown;files:unknown;processing:unknown;software:unknown;expectedMaximumIndex:7|15;scope:unknown;isCurrent:()=>boolean;crypto?:Crypto}>):Promise<OwnedOptimizerProof>{
 need(typeof input.isCurrent==='function','live-owner-check-required');const live=input.isCurrent;need(live()===true,'current-source-owner-required');
 const a=object(copyOwned(input.admission)),files=object(copyOwned(input.files),'calibration.json config.json'),p=object(copyOwned(input.processing),'id implementationSha256'),scope=object(copyOwned(input.scope),'source_clock clock_epoch frame_epoch');same(copyOwned(input.software),SOFTWARE,'exact-current-compiled-software');
 const expected=input.expectedMaximumIndex;need(expected===7||expected===15,'independently-declared-configured-budget');for(const s of Object.values(scope))text(s);text(p.id);digest(p.implementationSha256);
 const c=object(a.context),r=object(a.registration);need(a.status==='actual-created-before-first-frame'&&a.artifactId===SOFTWARE.id&&a.qualificationReceiptSha256===SOFTWARE.qualificationReceiptSha256,'actual-create-not-diagnostic-derived');
 need(c.schema==='basalt-owned-model-context-v1'&&c.trust_boundary==='owned-worker-verified-immutable-wasi-files'&&c.module_sha256===SOFTWARE.moduleSha256&&c.host_sha256===SOFTWARE.hostSha256&&c.image_processing_identity===p.id&&c.processing_implementation_sha256===p.implementationSha256&&c.native_qualified===false&&c.physical_accuracy===null,'actual-owned-model-software-processing');
 for(const k of ['module_instance_token','owner_binding','profile_restart_key'])text(c[k]);generation(c.loader_generation);
 need(r.contract==='basalt-trial-continuity-registration-v1'&&r.complete===true&&r.frame_sequence_at_registration===0&&r.initialization_count===1&&r.world_establishment_count===0&&r.physical_same_world===null,'fresh-current-registration');
 need(integer(r.handle,2147483647)>0&&r.restart_key===scope.frame_epoch+':'+r.handle,'actual-handle-and-restart');for(const k of ['engine_generation','source_owned_engine_generation','world_generation','observer_local_instance_epoch','diagnostic_owner_epoch'])generation(r[k]);need(r.world_generation===r.source_owned_engine_generation,'registered-world-is-source-owned-engine');
 for(const k of ['source_clock','clock_epoch','frame_epoch'])need(c[k]===scope[k]&&r[k]===scope[k],'actual-loader-registration-scope');same(r.context,{calibration_sha256:c.calibration_sha256,config_sha256:c.config_sha256,image_processing_identity:c.image_processing_identity},'registered-model-binding');
 const web=input.crypto??globalThis.crypto;need(typeof web?.subtle?.digest==='function','WebCrypto-required');
 const hash=async(s:unknown)=>{need(typeof s==='string','actual-file-text');const b=new TextEncoder().encode(s);need(b.length>0&&b.length<=65536&&new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(b)===s,'bounded-UTF8-file');const h=await web.subtle.digest('SHA-256',b);need(live()===true,'owner-retired-during-hash');return[...new Uint8Array(h)].map(v=>v.toString(16).padStart(2,'0')).join('');};
 need(await hash(files['calibration.json'])===digest(c.calibration_sha256),'actual-calibration-file-hash');need(await hash(files['config.json'])===digest(c.config_sha256),'actual-config-file-hash');
 const cfg=object(JSON.parse(files['config.json']));need(cfg.value0?.['config.vio_max_iterations']===expected,'actual-independent-configured-maximum-index');
 const cal=object(JSON.parse(files['calibration.json']));const resolutions=copyOwned(cal.value0?.resolution);need(Array.isArray(resolutions)&&resolutions.length===1,'current-mono-model-resolution');for(const dims of resolutions)need(Array.isArray(dims)&&dims.length===2&&integer(dims[0],65536)>0&&integer(dims[1],65536)>0,'bounded-actual-model-resolution');
 const checkCurrent=(d:JsonRecord,target:string,capture:string)=>{
  need(live()===true,'current-source-owner-required');same(d.generic_context,c,'actual-emission-owned-context');const q=object(d.solver_continuity);same(q.registration,r,'actual-emission-owned-registration');
  need(q.contract==='basalt-trial-continuity-v1'&&q.complete===true&&q.phase==='sealed-post-optimize-and-marginalize-emission'&&q.source_emission_revision===0&&q.target_ns===target&&d.target_ns===target&&d.capture_id===capture,'complete-current-continuity-target');
  need(q.initialization_count===1&&q.world_establishment_count===1&&q.handle===r.handle&&q.observer_local_instance_epoch===r.observer_local_instance_epoch&&q.diagnostic_owner_epoch===r.diagnostic_owner_epoch,'actual-initialized-registered-world');
  for(const k of ['engine_generation','source_owned_engine_generation'])need(q[k]===r[k],'actual-engine-and-world-generation');
  if(Object.prototype.hasOwnProperty.call(q,'world_generation'))need(q.world_generation===r.world_generation,'optional-emitted-world-generation-must-match');
  for(const k of ['source_clock','clock_epoch','frame_epoch'])need(q[k]===scope[k]&&d[k]===scope[k],'actual-source-scope');need(q.consumed_raw_imu_ns===d.consumed_imu_ns,'actual-certificate-consumed-watermark');
 };
 const optimizer=(d:JsonRecord,iterations:number,rejected:number,converged:boolean,terminated:boolean,sourceReason:string,linearizations:unknown[]):OptimizerEvidence=>{
  const q=object(d.solver_continuity),max=expected+1;need(iterations>0&&iterations<=max,'owned-config-budget-counter');
  need(q.backup_trials===iterations&&q.accepted_trials===iterations-rejected&&q.restore_returned_trials===rejected&&q.exact_public_state_equal_restores===rejected,'actual-trial-and-public-restore-accounting');
  let solverClass:OptimizerEvidence['solverClass'];
  if(converged){need(terminated&&rejected<iterations&&sourceReason==='','actual-source-tolerance-convergence');solverClass='source-tolerance-converged';}
  else{need(!terminated&&sourceReason===''&&iterations===max&&rejected===0,'all-accepted-exact-budget-only');need(linearizations.length===max&&linearizations.every((v,i)=>{const x=object(v);return x.iteration===i&&x.numerically_valid===true&&typeof x.linearization_error==='number'&&Number.isFinite(x.linearization_error);}), 'complete-contiguous-all-valid-budget-linearizations');solverClass='all-accepted-exact-budget';}
  return freeze({policy:POLICY,solverClass,rawConverged:converged,rawTerminated:terminated,configuredMaximumIndex:expected,maximumAttempts:max as 8|16,configSha256:c.config_sha256,attempts:iterations,acceptedAttempts:iterations-rejected,rejectedAttempts:rejected,allLinearizationsNumericallyValid:true,conditioning:null,fullRank:null,allTrialCostsFinite:null,finalRetainedCost:null,physicalAccuracy:null});
 };
 return freeze({context:c,registration:r,resolutions:resolutions as[number,number][],configuredMaximumIndex:expected,checkCurrent,optimizer});
}

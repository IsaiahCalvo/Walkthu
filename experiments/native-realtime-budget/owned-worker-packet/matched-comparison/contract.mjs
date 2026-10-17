// SPDX-License-Identifier: MIT
// Harness-only comparison rules. No runtime fallback, capacity or policy change.
import {createHash} from 'node:crypto';
export const OLD_PROCESSING='9d793e349e2d38d95d3e84a2857e54d97e4d119db99650a9a2872c6cf6d2d59e';
export const NEW_PROCESSING='9da62b1b4069b2bbf16d877bea6d0807556cd08ce1299b2d54e95d11cfa719c7';
export const METHODS=Object.freeze(['oldcopy','receiveowned','receiveowned','oldcopy']);
export const sha=value=>createHash('sha256').update(value).digest('hex');
const canon=v=>v&&typeof v==='object'?(Array.isArray(v)?v.map(canon):Object.fromEntries(Object.keys(v).sort().map(k=>[k,canon(v[k])]))):v;
export const canonical=value=>JSON.stringify(canon(value));
const same=(a,b)=>canonical(a)===canonical(b);
export const sameOwner=(a,b)=>same(a,b);
const require=(yes,reason)=>{if(!yes)throw Error(reason);};
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(v);
export function validateContext(value,profile,processing){
 require([OLD_PROCESSING,NEW_PROCESSING].includes(processing),'undeclared-processing');
 const c=value?.creationContext;
 require(value&&Object.keys(value).sort().join()===['protocol','source','softwareQualificationScope','moduleSha256','hostSha256','qualificationReceiptSha256','creationContext'].sort().join(),'comparison-software-context-shape');
 require(value.protocol==='walkthu-generic-native-software-context/v1'&&value.source==='actual-owned-worker-create-before-frame'&&value.softwareQualificationScope==='compiled-public-two-model-context-parity-and-lifecycle','comparison-software-context-scope');
 require(value.moduleSha256==='321a2dda7d3accfa06e06e4c02e5b400b9edf57ef6d264cb9db70f2ba5e54516'&&value.hostSha256==='dc47a7674c5568e907a3eac73933000a588c2afdf8c52434e7a1b1f80e3102b8'&&value.qualificationReceiptSha256==='594bfb099ab3881fbc09fbf5300bd3fcb70e39cbe050c04d17ea07e61e9fe3c3','comparison-numerical-artifact');
 const keys=['schema','trust_boundary','calibration_sha256','config_sha256','image_processing_identity','processing_implementation_sha256','profile_restart_key','module_instance_token','owner_binding','loader_generation','module_sha256','host_sha256','source_clock','clock_epoch','frame_epoch','physical_accuracy','native_qualified'];
 require(c&&Object.keys(c).sort().join()===keys.sort().join(),'comparison-creation-shape');
 require(c.schema==='basalt-owned-model-context-v1'&&c.trust_boundary==='owned-worker-verified-immutable-wasi-files'&&c.image_processing_identity==='android-capture-gray8-floor-nearest-originalflow-v1'&&c.processing_implementation_sha256===processing,'comparison-processing-context');
 require(c.calibration_sha256===sha(profile.files['calibration.json'])&&c.config_sha256===sha(profile.files['config.json'])&&c.profile_restart_key==='native-restart-sha256:'+sha(profile.cameraRestartKey),'comparison-exact-model-files');
 require(c.module_sha256===value.moduleSha256&&c.host_sha256===value.hostSha256&&uuid(c.module_instance_token)&&uuid(c.owner_binding)&&c.module_instance_token!==c.owner_binding&&/^[1-9][0-9]{0,14}$/.test(c.loader_generation),'comparison-owned-instance');
 require(['source_clock','clock_epoch','frame_epoch'].every(k=>c[k]===profile.scope[k])&&c.physical_accuracy===null&&c.native_qualified===false,'comparison-current-scope');
 return value;
}
export function sourceIdentity(packet){const copy=structuredClone(packet);delete copy.imuStartupOwner;return sha(canonical(copy));}
export function bindPacket(original,profile,owner,processing){
 validateContext(original?.imuStartupOwner,profile,OLD_PROCESSING);
 validateContext(owner,profile,processing);
 require(original.imuStartupWitness?.profileBinding===JSON.stringify(profile),'comparison-exact-captured-profile');
 const before=canonical(original),packet=structuredClone(original);packet.imuStartupOwner=structuredClone(owner);
 require(canonical(original)===before&&sourceIdentity(original)===sourceIdentity(packet),'comparison-input-mutation');
 return packet;
}
export function normalizeResponse(response,profile,owner,processing){
 validateContext(response?.backend?.genericSoftwareContext,profile,processing);
 require(same(response.backend.genericSoftwareContext,owner),'comparison-response-owner-changed');
 require(response.nativeQualified===false&&response.metricPose===null,'comparison-physical-claim');
 const copy=structuredClone(response),c=copy.backend.genericSoftwareContext.creationContext;
 for(const k of ['module_instance_token','owner_binding','loader_generation','processing_implementation_sha256'])delete c[k];
 const binding=copy.backend.imuLossAdmission?.runtimeBinding;
 if(binding){
  const actual=owner.creationContext,keys=['module_instance_token','owner_binding','loader_generation','calibration_sha256','config_sha256','profile_restart_key','processing_implementation_sha256'];
  require(Object.keys(binding).sort().join()===keys.sort().join()&&keys.every(k=>binding[k]===actual[k]),'comparison-loss-binding');
  for(const k of ['module_instance_token','owner_binding','loader_generation','processing_implementation_sha256'])delete binding[k];
 }
 return copy;
}
export function bridgeSourceForProcessing(source,processing){
 require([OLD_PROCESSING,NEW_PROCESSING].includes(processing),'undeclared-processing');
 const pattern=/PROCESSING_IMPLEMENTATION_SHA256='[a-f0-9]{64}'/g;
 require([...source.matchAll(pattern)].length===1,'comparison-single-validator-constant');
 // Only the RN-side validator is built for each actual package identity. The
 // packaged Window/Worker/kernel bodies are served unchanged from their assets.
 return source.replace(pattern,"PROCESSING_IMPLEMENTATION_SHA256='"+processing+"'");
}
export function phaseSummary(records){
 const worker=records.filter(r=>r.realm==='generic-original-flow-native-worker');
 if(!worker.length)return {status:'unknown-no-worker-progress'};
 require(worker.every(r=>Number.isFinite(r.monotonicMs)&&r.timeOrigin===worker[0].timeOrigin),'comparison-progress-clock');
 const first=stage=>worker.find(r=>r.stage===stage)?.monotonicMs;
 const begin=first('worker-process-begin'),end=first('worker-process-complete'),front=first('original-flow-begin'),back=first('original-flow-end');
 const diff=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)&&b>=a?b-a:null;
 return {status:'within-worker-clock-only',workerMs:diff(begin,end),preFrontendMs:diff(begin,front),frontendMs:diff(front,back),afterFrontendMs:diff(back,end)};
}

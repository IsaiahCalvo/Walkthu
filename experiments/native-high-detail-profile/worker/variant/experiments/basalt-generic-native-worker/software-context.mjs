// MIT. Software provenance from the owned fulfilled Worker creation, never hardware authority.
import {copyData,freeze} from '../native-worker-vio/data.mjs';
import {SOFTWARE_ARTIFACT,PROCESSING_ID,PROCESSING_IMPLEMENTATION_SHA256} from './software-artifact.mjs';
const hash=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
const label=v=>typeof v==='string'&&/^[!-~]{1,256}$/.test(v);
const canonical=v=>v&&typeof v==='object'?(Array.isArray(v)?v.map(canonical):Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])]))):v;
export const sameSoftwareContext=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
export function softwareContextFromAdmission(admission,profile){
 return ownSoftwareContext({protocol:'walkthu-generic-native-software-context/v1',source:'actual-owned-worker-create-before-frame',softwareQualificationScope:SOFTWARE_ARTIFACT.qualificationScope,moduleSha256:SOFTWARE_ARTIFACT.moduleSha256,hostSha256:SOFTWARE_ARTIFACT.hostSha256,qualificationReceiptSha256:SOFTWARE_ARTIFACT.qualificationReceiptSha256,creationContext:admission.context},profile);
}
export function ownSoftwareContext(value,profile,expected=null){
 const v=copyData(value,32768),c=v.creationContext;
 if(Object.keys(v).sort().join()!==['protocol','source','softwareQualificationScope','moduleSha256','hostSha256','qualificationReceiptSha256','creationContext'].sort().join()||v.protocol!=='walkthu-generic-native-software-context/v1'||v.source!=='actual-owned-worker-create-before-frame'||v.softwareQualificationScope!==SOFTWARE_ARTIFACT.qualificationScope||v.moduleSha256!==SOFTWARE_ARTIFACT.moduleSha256||v.hostSha256!==SOFTWARE_ARTIFACT.hostSha256||v.qualificationReceiptSha256!==SOFTWARE_ARTIFACT.qualificationReceiptSha256)throw Error('generic-software-context-role');
 const keys=['schema','trust_boundary','calibration_sha256','config_sha256','image_processing_identity','processing_implementation_sha256','profile_restart_key','module_instance_token','owner_binding','loader_generation','module_sha256','host_sha256','source_clock','clock_epoch','frame_epoch','physical_accuracy','native_qualified'];
 if(!c||Object.keys(c).sort().join()!==keys.sort().join()||c.schema!=='basalt-owned-model-context-v1'||c.trust_boundary!=='owned-worker-verified-immutable-wasi-files'||c.module_sha256!==v.moduleSha256||c.host_sha256!==v.hostSha256||!hash(c.calibration_sha256)||!hash(c.config_sha256)||c.image_processing_identity!==PROCESSING_ID||c.processing_implementation_sha256!==PROCESSING_IMPLEMENTATION_SHA256||!/^native-restart-sha256:[0-9a-f]{64}$/.test(c.profile_restart_key)||![c.module_instance_token,c.owner_binding].every(label)||!/^[1-9][0-9]{0,14}$/.test(c.loader_generation)||c.physical_accuracy!==null||c.native_qualified!==false)throw Error('generic-software-context-creation');
 for(const k of ['source_clock','clock_epoch','frame_epoch'])if(c[k]!==profile.scope[k])throw Error('generic-software-context-current-scope');
 if(expected&&!sameSoftwareContext(v,expected))throw Error('generic-software-context-owner-changed');
 return freeze(v);
}

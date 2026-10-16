// MIT. Actual generic loader with separately frozen provided-rig model authority.
import{createOwnedGenericLoader}from'../worker/variant/experiments/basalt-generic-context/loader.mjs';
import{instantiatePinnedGenericHost}from'../worker/variant/experiments/basalt-generic-native-worker/host-static.mjs';
import{ARTIFACTS,AUTHORITY,SOURCE,RATES}from'./contract.mjs';
const canonical=x=>x&&typeof x==='object'?(Array.isArray(x)?x.map(canonical):Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])]))):x;
const sha=async b=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',b))].map(x=>x.toString(16).padStart(2,'0')).join('');
export async function createProvidedBackend({profile,backendModule,backendHostBytes,processing,filesSha256}){
 if(profile.authority!==AUTHORITY||!RATES[profile.rate]||profile.processingIdentity!==processing.id||profile.processingSha256!==processing.sha256||Object.keys(profile.files??{}).sort().join()!=='calibration.json,config.json')throw Error('exact-provided-backend-authority');
 for(const key of ['calibration.json','config.json'])if(await sha(new TextEncoder().encode(profile.files[key]))!==filesSha256[key])throw Error('exact-provided-model-bytes');
 const cal=JSON.parse(profile.files['calibration.json']);if(cal.value0.resolution?.[0]?.join()!=='480,480'||cal.value0.intrinsics?.[0]?.camera_type!=='ds')throw Error('provided-DS480-no-fallback');
 if(await sha(backendModule)!==ARTIFACTS.backend.sha256||backendModule.byteLength!==ARTIFACTS.backend.bytes||await sha(backendHostBytes)!==ARTIFACTS.backendHost.sha256||backendHostBytes.byteLength!==ARTIFACTS.backendHost.bytes)throw Error('actual-generic-artifact');
 const owner=Object.freeze({}),id='basalt-generic-context-software321a/v1',scope={...SOURCE,frame_epoch:RATES[profile.rate].frame_epoch};let actual=null,created=null;
 const loader=createOwnedGenericLoader({registry:Object.freeze({[id]:Object.freeze({contextProtocol:'basalt-owned-model-context-v1',qualified:true,qualificationReceiptSha256:'594bfb099ab3881fbc09fbf5300bd3fcb70e39cbe050c04d17ea07e61e9fe3c3',moduleSha256:ARTIFACTS.backend.sha256,hostSha256:ARTIFACTS.backendHost.sha256,processing:Object.freeze({[processing.id]:processing.sha256})})}),readArtifact:async(artifact,kind)=>{if(artifact!==id||!['module','host'].includes(kind))throw Error('owned-public-artifact-key');return(kind==='module'?backendModule:backendHostBytes).slice();},instantiateVerified:async payload=>{actual=await instantiatePinnedGenericHost(payload);return{call(input){const r=actual.call(input);if(input.action==='create')created=r;return r;},dispose:()=>actual.dispose()};}});
 const restart='provided-restart-sha256:'+await sha(new TextEncoder().encode(JSON.stringify({filesSha256,processing,rate:profile.rate})));
 let port;
 try{port=await loader.open({artifactId:id,owner,scope,profile:{files:profile.files,imageProcessingIdentity:processing.id,restartKey:restart}});if(!created||JSON.stringify(canonical(created.generic_context))!==JSON.stringify(canonical(port.admission.context)))throw Error('actual-created-context');return Object.freeze({scope,creation:created,admission:port.admission,call:input=>port.call(owner,input),snapshot:()=>actual.snapshot(),dispose:()=>port.close(owner)??actual.dispose()});}catch(error){loader.cancel(owner);throw error;}
}

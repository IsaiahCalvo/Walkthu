// Original MIT. Owned Worker bootstrap only: caller packets cannot select code or add registry entries.
import {createOwnedGenericLoader} from '../basalt-generic-context/loader.mjs';
import {instantiatePinnedGenericHost} from './host-static.mjs';
import {createNativeProfile} from '../native-worker-vio/profile.mjs';
import {copyData,freeze} from '../native-worker-vio/data.mjs';
import {SOFTWARE_ARTIFACT,PROCESSING_ID,PROCESSING_IMPLEMENTATION_SHA256} from './software-artifact.mjs';
const canonical=x=>x&&typeof x==='object'?(Array.isArray(x)?x.map(canonical):Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])]))):x;
const same=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
export function ownCurrentProfile(value){
 const p=copyData(value,262144),reconstructed=createNativeProfile(p.cameraPrior,p.declaration,p.files?.['config.json']);
 if(!same(p,reconstructed)||p.nativeQualified!==false||p.metricPose!==null||p.qualification!=='unqualified-source'||
   p.scope.clock_epoch!==p.sessionEpoch||p.scope.frame_epoch!==p.worldEpoch||p.scope.source_clock!=='android-api-common-timebase-explicit-prior'||
   p.declaration.providerPolicy?.allowUnmeasuredExperimentalModel!==true||p.declaration.providerPolicy?.allowConfiguredGravityZUpAssumption!==true)throw Error('explicit-current-native-profile-required');
 if(p.resolution[0]>480||p.resolution[1]>480)throw Error('current-native-resolution-cap');
 return freeze(p);
}
/** Construct inside the trusted Worker bootstrap, not the RN message dispatcher.
 * readArtifact must return bytes from the verified local asset owner, never a
 * caller URL/digest/registry. The loader independently hashes the returned bytes.
 * Software qualification covers compilation, two public contexts and lifecycle;
 * it supplies no camera calibration, synchronization or physical accuracy. */
export function createGenericNativeBackendFactory({readArtifact,crypto=globalThis.crypto}={}){
 if(typeof readArtifact!=='function')throw Error('owned-local-asset-reader-required');
 let used=false,retired=false,currentOwner=null,actualSession=null,actualCreated=null;
 const registry=Object.freeze({[SOFTWARE_ARTIFACT.id]:Object.freeze({
  contextProtocol:'basalt-owned-model-context-v1',qualified:true,
  qualificationReceiptSha256:SOFTWARE_ARTIFACT.qualificationReceiptSha256,
  moduleSha256:SOFTWARE_ARTIFACT.moduleSha256,hostSha256:SOFTWARE_ARTIFACT.hostSha256,
  processing:Object.freeze({[PROCESSING_ID]:PROCESSING_IMPLEMENTATION_SHA256}),
 })});
 const loader=createOwnedGenericLoader({registry,crypto,readArtifact,
  async instantiateVerified(payload){
   const source=await instantiatePinnedGenericHost(payload);actualSession=source;
   // Keep the actual fulfilled C++ create response for the pipeline. This does
   // not synthesize a second create, overwrite fields or relabel a 659 response.
   return Object.freeze({call(input){const response=source.call(input);if(input.action==='create')actualCreated=freeze(copyData(response,32768));return response;},dispose:()=>source.dispose()});
  }});
 return Object.freeze({softwareArtifact:SOFTWARE_ARTIFACT,
  async create(value){
   if(used||retired)throw Error('fresh-generic-native-factory-required');
   // Synchronous independent reconstruction and immutable copies precede any await.
   const profile=ownCurrentProfile(value),owner=Object.freeze({});used=true;currentOwner=owner;
   try{
    // Native Camera2 restart keys include the full declared model/processing JSON
    // (up to16KiB). Bind its exact UTF8 bytes without truncating the C++256B label.
    const rawRestart=profile.cameraRestartKey,restartBytes=new TextEncoder().encode(rawRestart);
    if(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(restartBytes)!==rawRestart)throw Error('native-restart-key-noncanonical-UTF8');
    const restartHash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',restartBytes))].map(v=>v.toString(16).padStart(2,'0')).join('');
    if(retired||currentOwner!==owner)throw Error('generic-native-retired-during-restart-hash');
    const boundedRestart='native-restart-sha256:'+restartHash;
    const port=await loader.open({artifactId:SOFTWARE_ARTIFACT.id,owner,scope:profile.scope,
     profile:{files:profile.files,imageProcessingIdentity:PROCESSING_ID,restartKey:boundedRestart}});
    if(currentOwner!==owner){port.close(owner);throw Error('generic-native-retired-during-create');}
    if(!actualSession||!actualCreated||!same(actualCreated.generic_context,port.admission.context)||
      !same(actualCreated.continuity_registration,port.admission.registration))throw Error('actual-generic-creation-witness-required');
    const session=actualSession,creation=actualCreated;let closed=false;
    return Object.freeze({profile,creation,admission:port.admission,
     call(input){if(closed||currentOwner!==owner)throw Error('retired-generic-native-owner');try{return port.call(owner,input);}catch(error){loader.cancel(owner);throw error;}},
     snapshot:()=>session.snapshot(),
     dispose(){if(closed)return session.dispose();closed=true;if(currentOwner===owner)currentOwner=null;return port.close(owner)??session.dispose();},
    });
   }catch(error){loader.cancel(owner);if(currentOwner===owner)currentOwner=null;throw error;}
  },
  cancel(){retired=true;if(currentOwner===null)return false;const owner=currentOwner;currentOwner=null;loader.cancel(owner);return true;},
 });
}

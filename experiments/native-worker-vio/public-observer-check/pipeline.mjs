// Original MIT. SOURCE ONLY wrapper; actual existing algorithms and observer validator are unchanged.
import * as actualHost from '../host-observed-binary.ts';
import * as publicPipeline from '../../public-worker-vio/pipeline.mjs';
import {createBasaltProviderState} from 'walkthu-basalt-provider-state';
const MODULE_SHA='922423750adee6b97331ce0b2d20914435a33ccd12cd0d63d0a36c34b001755f';
export async function createObservedPublicPipeline(payload,trace){
 if(payload.authority!=='provided-TUMVI-room1-calibration-no-phone-authority'||payload.moduleSha256!==MODULE_SHA)throw Error('provided-public-observed-authority');
 const bytes=new TextEncoder().encode(payload.files['calibration.json']);if(!bytes.length||bytes.length>131072)throw Error('provided-calibration-byte-cap');
 const digest=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(v=>v.toString(16).padStart(2,'0')).join('');
 let gate=null,created=false;
 const ownedHost=Object.freeze({async create(...args){
  const actual=await actualHost.create(...args);
  return Object.freeze({snapshot:actual.snapshot,dispose:actual.dispose,call(command){
   const out=actual.call(command);
   if(command.action==='create'){
    if(created||out.status!=='created'||command.mode!=='mono'||command.qualification!=='unqualified-source')throw Error('independent-public-owner-create');created=true;
    gate=createBasaltProviderState({sourceClock:command.source_clock,clockEpoch:command.clock_epoch,frameEpoch:command.frame_epoch,worldEpoch:'public-room1-first-origin-provided-model-v1',reactorHandle:out.handle,artifactSha256:MODULE_SHA},{profileId:'provided-TUMVI-offline-DS-q2BOX-calibration-v1',profileRestartKey:'provided-room1-q2box-sha256:'+digest,allowUnmeasuredExperimentalModel:true,allowConfiguredGravityZUpAssumption:true});
   }
   return out;
  }});
 }});
 globalThis.WalkthuBasaltReactor=ownedHost;
 const original=await publicPipeline.create(payload,trace);
 return Object.freeze({process(frame,records){
  const out=original.process(frame,records),raw=out.externalOnly;let state;
  if(!gate)throw Error('actual-public-owner-required');
  if(!raw.output||out.diagnostic.integrityValid!==true||raw.source_valid!==true)state=gate.lose(raw.source_valid?'public-clock-or-emission-integrity':'public-source-rejected');
  else state=gate.accept({diagnosticOutput:raw.output,expectedCaptureId:frame.readbackId,expectedTargetNs:frame.sourceClock.value});
  // These research rows stay external. Never journal/upload them from an app or call them qualified positions.
  out.externalOnly={...raw,provider:state};
  out.diagnostic={...out.diagnostic,providerState:state.state,providerReason:state.reason,conditionalCandidatePresent:state.candidate!==null};
  return out;
 },dispose(){gate?.lose('public-case-retired');return original.dispose();}});
}

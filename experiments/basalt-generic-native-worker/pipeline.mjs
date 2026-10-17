// Original MIT. Real canonical frontend/actual reactor, explicit native-source experimental model.
import bridge from '../go-webview-vio-bridge/bridge.cjs';
import { retireOriginalFlowOwners } from '../original-flow-native-runtime/retirement.mjs';
import {SOFTWARE_ARTIFACT,PROCESSING_ID,PROCESSING_IMPLEMENTATION_SHA256} from './software-artifact.mjs';
import {softwareContextFromAdmission} from './software-context.mjs';
import {createNativeInitialQuality} from '../basalt-native-quality/native.ts';
import { createImuSynchronizer } from './imu.mjs';
import {imuLossEvidenceForViewer} from './imu-loss-admission.mjs';
import { createNativeProfile } from '../native-worker-vio/profile.mjs';
import { ns, freeze } from '../native-worker-vio/data.mjs';
import { assertNativeFrame } from '../native-worker-vio/frame.mjs';
export async function createOriginalFlowNativeRuntime({profile,genericBackendFactory,backendModule:module,frontendHost,frontendModule,variant,trace=()=>{},providerFactory=null}) {
 const reconstructed=createNativeProfile(profile.cameraPrior,profile.declaration,profile.files['config.json']);
 if(JSON.stringify(reconstructed)!==JSON.stringify(profile))throw Error('explicit-reconstructed-native-profile');
 const digest=async bytes=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(v=>v.toString(16).padStart(2,'0')).join('');
 if(variant?.protocol!=='walkthu-generic-original-flow-native-runtime/v1'||variant?.authority!=='native-current-scoped-experimental-profile/v1'||variant?.experimentalAcknowledged!==true||variant?.numericalParity!=='failed'||variant?.lineagePolicy!=='rolling-four-mature-sets-v1'||!(module instanceof Uint8Array)||!(frontendModule instanceof Uint8Array)||module.byteLength!==5295052||frontendModule.byteLength!==3271389||await digest(module)!=='321a2dda7d3accfa06e06e4c02e5b400b9edf57ef6d264cb9db70f2ba5e54516'||await digest(frontendModule)!=='fd7751a110df17204dc2b1e346b93679c679a2f0770aa9417bf12df2d1f74bd9')throw Error('explicit-current-artifact-native-flow-variant');
 // No TUM constants: both modules receive only the independently created native profile.
 const frontend=await frontendHost.create({module:frontendModule,files:profile.files},stage=>trace('frontend-'+stage));
 try{if(frontend.call({action:'create'}).status!=='ready')throw Error('actual-original-flow-ready');}catch(error){try{await frontend.dispose();}catch{}throw error;}
 let backendSession;
 try{backendSession=await genericBackendFactory.create(profile);}catch(error){try{await frontend.dispose();}catch{}throw error;}

 const genericSoftwareContext=softwareContextFromAdmission(backendSession.admission,profile);
 const session=backendSession;let frontendFrames=0,closed=false,busy=false,callId=0,sourceRejected=false,receiptOrigin=null,previousPixels=null,sequence=0,previousEmission=null,lastSource=null;
 const scope=profile.scope;let handle=null,provider=null,nativeQuality=null;
 const call=details=>{trace('kernel-call-begin',{rpc:callId,action:details.action});const r=session.call(details);trace('kernel-call-end',{rpc:callId++,action:details.action,status:r.status});return r;};
 try{const created=session.creation;if(created.generic_context?.module_sha256!==SOFTWARE_ARTIFACT.moduleSha256)throw Error('generic-current-software-context-required');if(created.status!=='created')throw Error('native-unqualified-create');handle=created.handle;if(providerFactory)provider=providerFactory({sourceClock:scope.source_clock,clockEpoch:scope.clock_epoch,frameEpoch:scope.frame_epoch,worldEpoch:profile.worldEpoch,reactorHandle:handle,artifactSha256:'321a2dda7d3accfa06e06e4c02e5b400b9edf57ef6d264cb9db70f2ba5e54516'},{profileId:profile.declarationId,profileRestartKey:profile.cameraRestartKey,allowUnmeasuredExperimentalModel:profile.declaration.providerPolicy?.allowUnmeasuredExperimentalModel===true,allowConfiguredGravityZUpAssumption:profile.declaration.providerPolicy?.allowConfiguredGravityZUpAssumption===true,lineagePolicy:variant.lineagePolicy});}catch(e){try{await frontend.dispose();}catch{}try{await session.dispose();}catch(cleanup){e.cleanupReason=String(cleanup?.message||cleanup).slice(0,256);}throw e;}
 try{nativeQuality=await createNativeInitialQuality({enabled:true,profile,admission:session.admission,providerOwner:{worldEpoch:profile.worldEpoch,profileId:profile.declarationId,profileRestartKey:profile.cameraRestartKey,coordinateBasis:'Basalt-world-XY-and-positive-Z-from-configured-gravity-model',lineagePolicy:variant.lineagePolicy},softwareArtifact:SOFTWARE_ARTIFACT,processing:{id:PROCESSING_ID,implementationSha256:PROCESSING_IMPLEMENTATION_SHA256},isCurrent:()=>!closed&&session.snapshot().state==='active'});}catch(error){try{await frontend.dispose();}catch{}try{await session.dispose();}catch{}throw error;}
 const imu=createImuSynchronizer(profile);imu.bindRuntimeOwner(genericSoftwareContext);
 function process(input) {
  if(closed||busy)throw Error('native-pipeline-closed-or-busy');busy=true;
  try {
   if(input.kind!=='native-worker-frame/v1'||input.sequence!==sequence||input.profileId!==profile.declarationId||input.worldEpoch!==profile.worldEpoch)throw Error('native-packet-scope');sequence++;
   const f=input.frame;assertNativeFrame(profile,f);const clock=f.sourceClock,target=ns(clock.value);if(clock.id!=='android-camera-imageinfo'||clock.epoch!==profile.sessionEpoch||clock.unit!=='ns'||clock.semantics!=='api-image-timestamp'||clock.timestampSource!=='api-reported-realtime'||f.cameraRestartKey!==profile.cameraRestartKey||f.frameEpoch!==profile.cameraScope.opticalEpoch||f.width!==profile.resolution[0]||f.height!==profile.resolution[1]||lastSource!==null&&target<=lastSource)throw Error('native-worker-frame-source');lastSource=target;
   if(input.imuStartupWitness!=null&&JSON.stringify(input.imuStartupOwner)!==JSON.stringify(genericSoftwareContext))throw Error('native-imu-startup-runtime-owner');
   if(input.sequence===0)imu.importStartupWitness(input.imuStartupWitness??null);else if(JSON.stringify(input.imuStartupWitness??null)!==JSON.stringify(imu.imuLossAdmission()?.startupWitness??null))throw Error('native-imu-startup-witness-replacement');
   for(const batch of input.rawImuBatches)imu.ingest(batch);
   const prepared=imu.prepare(clock.value);
   if(!prepared)return freeze({sequence:input.sequence,nativeQualified:false,metricPose:null,diagnostic:{state:'unknown',reason:'waiting-source-brackets-and-first-later-IMU',observations:0,frontendProcessed:false},backend:{consumedGridTimes:[],contributingNativeOrdinals:[],consumption:'unknown',graphHealth:null,continuityQualified:null,conditionalEligible:false}});
   for(const sample of prepared.grid)if(call({action:'imu',source_ns:sample.sourceNs,accel:sample.accel,gyro:sample.gyro}).status!=='accepted-imu')throw Error('native-derived-imu-rejected');
   // Decoder sees only unknown capture/calibration fields. Raw Android evidence is separately preserved above.
   const pixels=bridge.v2.decodeGray8({ordinal:input.sequence,readbackId:'native-local-codec-only',sourceFrameId:null,frameEpoch:f.frameEpoch,width:f.width,height:f.height,format:'gray8',base64:f.base64,sourceClock:{id:clock.id,epoch:clock.epoch,value:clock.value,unit:'ns',semantics:'unknown',mappedSessionMs:null,mappingErrorMs:null},receiptClock:{id:'worker-decode-only',epoch:profile.sessionEpoch,value:null,unit:'ms',semantics:'receipt-only',mappedSessionMs:null,mappingErrorMs:null},pixelTransform:null,calibration:null,captureQualification:'unknown'});
   const empty=pixels.every(v=>v===0),repeat=previousPixels!==null&&pixels.every((v,i)=>v===previousPixels[i]);previousPixels=pixels.slice();
   const receipt=ns(f.receiptClock.value);receiptOrigin??=receipt;const relative=receipt-receiptOrigin;if(relative<0n||relative>3600000000000n)throw Error('native-receipt-relative-range');
   trace('original-flow-begin',{transaction:input.sequence});
   const flow=frontend.call({action:'frame',source_ns:clock.value,ordinal:frontendFrames,width:f.width,height:f.height,bytes:pixels.byteLength,capture_id:f.token,...scope},pixels);frontendFrames++;
   if(flow.status!=='processed')throw Error('actual-current-original-flow-result');
   const features=flow.features;if(!Array.isArray(features)||features.length>512)throw Error('original-flow-feature-cap');const result={state:'observed',reason:'actual-original-flow-current-translations'},observations={state:result.state,reason:result.reason,provenance:{currentPacketEchoVerified:true}};
   trace('original-flow-end',{transaction:input.sequence,status:result.state,currentObservations:features.length});
   const sourceValid=observations.provenance!==null&&!empty&&!repeat,preparedCamera=sourceValid?nativeQuality.prepareCamera({sequence:input.sequence,sourceNs:clock.value,captureId:f.token,observations:[features]}):null;
   const camera=call(preparedCamera?.camera??{action:'camera',source_ns:clock.value,capture_id:f.token,observations:[features],source_valid:sourceValid});
   if(!sourceValid){if(camera.status!=='invalid'||camera.reason!=='source-failure-reset-required')throw Error('native-negative-source-contract');sourceRejected=true;provider?.lose('source-failure-reset-required');closed=true;return freeze({sequence:input.sequence,nativeQualified:false,metricPose:null,diagnostic:{state:'unknown',reason:repeat?'repeated-pixels-capture-freshness-unknown':result.reason,observations:0,frontendProcessed:true},backend:{consumption:'unknown',graphHealth:null,continuityQualified:null,conditionalEligible:false,resetRequired:true}});}
   if(camera.status!=='accepted-camera')throw Error('native-camera-rejected');const output=call({action:'pump'}),d=output.diagnostic_output;
   if(output.status!=='emitted'||output.native_qualified_position!==false||output.metric_pose!==null||!d||d.native_qualified_position!==false||d.synthetic_support_eligible!==false||d.finite!==true||d.revision!==0||d.target_ns!==clock.value||d.capture_id!==f.token||d.consumed_imu_ns!==output.consumed_imu_ns||ns(output.consumed_imu_ns)<target||ns(output.consumed_imu_ns)>target+10000000n||ns(output.consumed_imu_ns)>ns(prepared.availableSourceNs)||['source_clock','clock_epoch','frame_epoch'].some(k=>d[k]!==scope[k])||ns(d.maximum_consumed_imu_gap_ns)>20000000n||ns(d.receipt_steady_ns)<ns(d.emission_steady_ns)||previousEmission!==null&&ns(d.emission_steady_ns)<previousEmission)throw Error('native-kernel-integrity');previousEmission=ns(d.emission_steady_ns);
   const contribution=imu.commit(output.consumed_imu_ns);
   const evidence=provider?.accept({diagnosticOutput:d,expectedCaptureId:f.token,expectedTargetNs:clock.value})??null;
   const qualityDecision=nativeQuality.complete({ticket:preparedCamera?.ticket??null,actualConsumedNs:output.consumed_imu_ns,diagnosticOutput:d,providerResult:evidence});
   return {sequence:input.sequence,nativeQualified:false,metricPose:null,diagnostic:{state:observations.state,reason:observations.reason,observations:features.length,frontendProcessed:true},backend:{imuLossAdmission:imuLossEvidenceForViewer(imu.imuLossAdmission(),profile),genericSoftwareContext,actualConsumedNs:output.consumed_imu_ns,...contribution,graphHealth:null,continuityQualified:null,conditionalEligible:qualityDecision.eligible,providerState:qualityDecision.eligible?'conditional':qualityDecision.retireRequired?'lost':'waiting',providerReason:qualityDecision.reason??evidence?.reason??'provider-state-unavailable',rawStrictProviderState:evidence?.state??'waiting',nativeInitialQualityStatus:{protocol:qualityDecision.protocol,status:qualityDecision.status,reason:qualityDecision.reason,eligible:qualityDecision.eligible,nativeQualified:false,physicalAccuracy:null},conditionalCandidate:qualityDecision.candidate,resetRequired:qualityDecision.retireRequired||evidence?.resetRequired===true},localOnly:{rawSourceClock:clock,rawReceiptClock:f.receiptClock,availableSourceNs:prepared.availableSourceNs,interpolationDependencies:prepared.grid.map(g=>({sourceNs:g.sourceNs,...g.dependencies})),diagnosticOutput:d,features,frontendAffines:flow.affines,numericalParity:'failed',geometricVerification:null}};
  }catch(e){provider?.lose('source-or-runtime-failure');closed=true;throw e;}finally{busy=false;}
 }
 let retirement=null;
 function dispose(){
  if(retirement)return retirement;
  closed=true;
  retirement=(async()=>{
   let observerFailed=false;try{nativeQuality.close();provider?.lose('source-retired');}catch{observerFailed=true;}
   try{const result=await retireOriginalFlowOwners({frontend,backend:session,expectedSourceRejection:sourceRejected,finish:()=>call({action:'finish'})});if(observerFailed)throw Error('provider-retirement-failed');return result;}
   finally{imu.close();previousPixels=null;}
  })();return retirement;
 }

 return Object.freeze({process,dispose,softwareContext:genericSoftwareContext});
}

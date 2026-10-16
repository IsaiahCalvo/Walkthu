// Original MIT. Real canonical frontend/actual reactor, explicit native-source experimental model.
import { VisualFeatureTracker } from '../visual-features/tracker.js';
import { FeatureObservationAdapter } from '../visual-features/feature-observations.js';
import bridge from '../go-webview-vio-bridge/bridge.cjs';
import { retireReactor } from '../public-worker-vio/retirement.mjs';
import { createImuSynchronizer } from './imu.mjs';
import { ns, freeze } from './data.mjs';
import { assertNativeFrame } from './frame.mjs';
export async function createNativePipeline(profile,host,module,trace=()=>{},providerFactory=null) {
 const session=await host.create({module,files:profile.files},stage=>trace(stage));let closed=false,busy=false,callId=0,sourceRejected=false,receiptOrigin=null,previousPixels=null,sequence=0,previousEmission=null,lastSource=null;
 const scope=profile.scope;let handle=null,provider=null;
 const call=details=>{trace('kernel-call-begin',{rpc:callId,action:details.action});const r=session.call({...details,...scope,...(handle===null?{}:{handle})});trace('kernel-call-end',{rpc:callId++,action:details.action,status:r.status});return r;};
 try{const created=call({action:'create',mode:'mono',qualification:'unqualified-source'});if(created.status!=='created')throw Error('native-unqualified-create');handle=created.handle;if(providerFactory)provider=providerFactory({sourceClock:scope.source_clock,clockEpoch:scope.clock_epoch,frameEpoch:scope.frame_epoch,worldEpoch:profile.worldEpoch,reactorHandle:handle,artifactSha256:'922423750adee6b97331ce0b2d20914435a33ccd12cd0d63d0a36c34b001755f'},{profileId:profile.declarationId,profileRestartKey:profile.cameraRestartKey,allowUnmeasuredExperimentalModel:profile.declaration.providerPolicy?.allowUnmeasuredExperimentalModel===true,allowConfiguredGravityZUpAssumption:profile.declaration.providerPolicy?.allowConfiguredGravityZUpAssumption===true});}catch(e){try{session.dispose();}catch(cleanup){e.cleanupReason=String(cleanup?.message||cleanup).slice(0,256);}throw e;}
 const imu=createImuSynchronizer(profile),tracker=new VisualFeatureTracker(),adapter=new FeatureObservationAdapter({streamId:'native-worker:'+profile.worldEpoch});
 function process(input) {
  if(closed||busy)throw Error('native-pipeline-closed-or-busy');busy=true;
  try {
   if(input.kind!=='native-worker-frame/v1'||input.sequence!==sequence||input.profileId!==profile.declarationId||input.worldEpoch!==profile.worldEpoch)throw Error('native-packet-scope');sequence++;
   const f=input.frame;assertNativeFrame(profile,f);const clock=f.sourceClock,target=ns(clock.value);if(clock.id!=='android-camera-imageinfo'||clock.epoch!==profile.sessionEpoch||clock.unit!=='ns'||clock.semantics!=='api-image-timestamp'||clock.timestampSource!=='api-reported-realtime'||f.cameraRestartKey!==profile.cameraRestartKey||f.frameEpoch!==profile.cameraScope.opticalEpoch||f.width!==profile.resolution[0]||f.height!==profile.resolution[1]||lastSource!==null&&target<=lastSource)throw Error('native-worker-frame-source');lastSource=target;
   for(const batch of input.rawImuBatches)imu.ingest(batch);
   const prepared=imu.prepare(clock.value);
   if(!prepared)return freeze({sequence:input.sequence,nativeQualified:false,metricPose:null,diagnostic:{state:'unknown',reason:'waiting-source-brackets-and-first-later-IMU',observations:0,frontendProcessed:false},backend:{consumedGridTimes:[],contributingNativeOrdinals:[],consumption:'unknown',graphHealth:null,continuityQualified:null,conditionalEligible:false}});
   for(const sample of prepared.grid)if(call({action:'imu',source_ns:sample.sourceNs,accel:sample.accel,gyro:sample.gyro}).status!=='accepted-imu')throw Error('native-derived-imu-rejected');
   // Decoder sees only unknown capture/calibration fields. Raw Android evidence is separately preserved above.
   const pixels=bridge.v2.decodeGray8({ordinal:input.sequence,readbackId:'native-local-codec-only',sourceFrameId:null,frameEpoch:f.frameEpoch,width:f.width,height:f.height,format:'gray8',base64:f.base64,sourceClock:{id:clock.id,epoch:clock.epoch,value:clock.value,unit:'ns',semantics:'unknown',mappedSessionMs:null,mappingErrorMs:null},receiptClock:{id:'worker-decode-only',epoch:profile.sessionEpoch,value:null,unit:'ms',semantics:'receipt-only',mappedSessionMs:null,mappingErrorMs:null},pixelTransform:null,calibration:null,captureQualification:'unknown'});
   const empty=pixels.every(v=>v===0),repeat=previousPixels!==null&&pixels.every((v,i)=>v===previousPixels[i]);previousPixels=pixels.slice();
   const receipt=ns(f.receiptClock.value);receiptOrigin??=receipt;const relative=receipt-receiptOrigin;if(relative<0n||relative>3600000000000n)throw Error('native-receipt-relative-range');
   trace('jsfeat-begin',{transaction:input.sequence});
   const result=tracker.accept({frameId:f.frameId,epoch:profile.worldEpoch,imageTransformId:'native-floor-nearest-no-rotation:'+profile.worldEpoch,width:f.width,height:f.height,stride:f.rowStride,format:'gray8',data:pixels,nativeFrameId:null,callbackFrameId:f.token,receiptClock:{id:f.receiptClock.id,epoch:profile.sessionEpoch,value:Number(relative)/1e6,unit:'ms',rawNanoseconds:f.receiptClock.value,originNanoseconds:receiptOrigin.toString(),derivation:'exact-native-receipt-ns-difference-divided-by-1e6',acquisitionMapping:null},captureClock:null});
   const observations=adapter.accept(result),features=observations.observations.map(v=>[v.featureId,v.x,v.y]);trace('jsfeat-end',{transaction:input.sequence,status:result.state});
   const sourceValid=observations.provenance!==null&&!empty&&!repeat,camera=call({action:'camera',source_ns:clock.value,capture_id:f.token,observations:[features],source_valid:sourceValid});
   if(!sourceValid){if(camera.status!=='invalid'||camera.reason!=='source-failure-reset-required')throw Error('native-negative-source-contract');sourceRejected=true;provider?.lose('source-failure-reset-required');closed=true;return freeze({sequence:input.sequence,nativeQualified:false,metricPose:null,diagnostic:{state:'unknown',reason:repeat?'repeated-pixels-capture-freshness-unknown':result.reason,observations:0,frontendProcessed:true},backend:{consumption:'unknown',graphHealth:null,continuityQualified:null,conditionalEligible:false,resetRequired:true}});}
   if(camera.status!=='accepted-camera')throw Error('native-camera-rejected');const output=call({action:'pump'}),d=output.diagnostic_output;
   if(output.status!=='emitted'||output.native_qualified_position!==false||output.metric_pose!==null||!d||d.native_qualified_position!==false||d.synthetic_support_eligible!==false||d.finite!==true||d.revision!==0||d.target_ns!==clock.value||['source_clock','clock_epoch','frame_epoch'].some(k=>d[k]!==scope[k])||ns(d.maximum_consumed_imu_gap_ns)>20000000n||ns(d.receipt_steady_ns)<ns(d.emission_steady_ns)||previousEmission!==null&&ns(d.emission_steady_ns)<previousEmission)throw Error('native-kernel-integrity');previousEmission=ns(d.emission_steady_ns);
   const contribution=imu.commit(output.consumed_imu_ns);
   const evidence=provider?.accept({diagnosticOutput:d,expectedCaptureId:f.token,expectedTargetNs:clock.value})??null;
   return {sequence:input.sequence,nativeQualified:false,metricPose:null,diagnostic:{state:observations.state,reason:observations.reason,observations:features.length,frontendProcessed:true},backend:{actualConsumedNs:output.consumed_imu_ns,...contribution,graphHealth:null,continuityQualified:null,conditionalEligible:evidence?.state==='conditional',providerState:evidence?.state??'waiting',providerReason:evidence?.reason??'provider-state-unavailable',conditionalCandidate:evidence?.candidate??null,resetRequired:evidence?.resetRequired??false},localOnly:{rawSourceClock:clock,rawReceiptClock:f.receiptClock,availableSourceNs:prepared.availableSourceNs,interpolationDependencies:prepared.grid.map(g=>({sourceNs:g.sourceNs,...g.dependencies})),diagnosticOutput:d,features}};
  }catch(e){provider?.lose('source-or-runtime-failure');closed=true;throw e;}finally{busy=false;}
 }
 function dispose(){provider?.lose('source-retired');if(busy)throw Error('native-dispose-busy');try{return {disposed:true,hostRetirement:retireReactor(session,{expectedSourceRejection:sourceRejected,finish:()=>call({action:'finish'})})};}finally{closed=true;imu.close();}}
 return Object.freeze({process,dispose});
}

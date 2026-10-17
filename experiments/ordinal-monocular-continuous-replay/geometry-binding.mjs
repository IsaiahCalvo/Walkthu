/** MIT. Independently held public profile -> exact ordinal core input. No pose solver. */
import {createStreamingFrameOwner,freeze} from '../ordinal-monocular-public-replay/streaming320/backend/ordinal-monocular-streaming-bootstrap/frame-owner.mjs';
export function createContinuousOrdinalInput(plan,caseName){
 const schedule=plan.cases.find(c=>c.name===caseName);if(!schedule)throw Error('fixed-case');
 const epoch='public-room1-continuous320-first201-'+caseName,imageFrameId=epoch+':virtual-pinhole-320x240';
 const options=freeze({epoch,ownerEpoch:epoch+':owner',imageFrameId,pixelTransformId:plan.pixel_transform_id,processingImplementationSha256:plan.processing_sha256,
  featureLineageContract:'monotonic-mint/v1',model:{protocol:'walkthu-provided-virtual-pinhole-model/v1',id:plan.calibration.sha256+':virtual320x240',width:320,height:240,K:[...plan.virtual_K],axes:'software-image-x-right-y-down-z-forward',intrinsicsProvenance:'provided-ds-derived-virtual-camera-not-phone',distortion:'rectified-projection-model-zero',physicalCameraAxes:'unknown'}});
 const owner=createStreamingFrameOwner(options);let ordinal=0,closed=false;
 return Object.freeze({options,epoch,imageFrameId,modelKey:owner.modelKey,
  accept(h,dto){
   if(closed)throw Error('public-adapter-retired');
   try{
    const source=plan.frames[ordinal],pixels=caseName==='frozen'?plan.frames[0]:source;
    if(ordinal>=schedule.count||h.protocol!=='walkthu-provided-ordinal-pixels/v1'||h.case!==caseName||h.readOrdinal!==ordinal||h.sourceIndex!==source.sourceIndex||h.sourceNs!==source.sourceNs||h.sourceImageSha256!==pixels.sha256||h.controlImageIndex!==pixels.sourceIndex||h.width!==320||h.height!==240||h.pixelTransformId!==plan.pixel_transform_id||h.processingSha256!==plan.processing_sha256||h.providedCalibrationSha256!==plan.calibration.sha256||h.virtualModelOnly!==true||JSON.stringify(h.K)!==JSON.stringify(plan.virtual_K)||h.receiptAuthority!=='authored-deterministic-receipt-only-not-source-capture-clock'||h.receiptBeforeMs!==ordinal*50||h.receiptAfterMs!==ordinal*50+1)throw Error('independent-public-source-current-join');
    const r=dto.receiptClock;
    if(dto.protocol!=='walkthu-provided-public-local-feature-read/320x240-v1'||dto.epoch!==epoch||dto.readOrdinal!==ordinal||dto.imageFrameId!==imageFrameId||dto.pixelTransformId!==plan.pixel_transform_id||dto.width!==320||dto.height!==240||dto.captureTimestamp!==null||dto.nativeFrameId!==null||r.id!=='expo-js-performance'||r.epoch!==epoch||r.unit!=='ms'||r.semantics!=='receipt-only'||r.beforeMs!==h.receiptBeforeMs||r.afterMs!==h.receiptAfterMs||r.acquisitionQualified!==false||!['observed','seeded','unknown'].includes(dto.state)||dto.state!=='observed'&&dto.features.length)throw Error('actual-port-scope-receipt-join');
    const input=owner.accept({protocol:'walkthu-go-monocular-ordinal/v1',epoch,ownerEpoch:options.ownerEpoch,requestId:`${options.ownerEpoch}:request:${ordinal+1}`,requestSequence:ordinal+1,readOrdinal:ordinal,skippedReadAttempts:0,imageFrameId,processingImplementationSha256:plan.processing_sha256,pixelTransformId:plan.pixel_transform_id,modelKey:owner.modelKey,width:320,height:240,axes:'software-image-x-right-y-down-z-forward',receipt:{id:'expo-js-performance',epoch,unit:'ms',semantics:'receipt-only',beforeMs:r.beforeMs,afterMs:r.afterMs},captureClock:null,rawCaptureTimestampNs:null,nativeFrameId:null,sourceCameraOrdinal:null,features:dto.features});
    ordinal++;return input;
   }catch(e){closed=true;owner.close('public-source-conflict');throw e;}
  },close(){closed=true;owner.close('explicit-close');},snapshot(){return freeze({transactions:ordinal,closed,owner:owner.snapshot(),providedCaptureClock:'external-source-ns-not-ordinal-capture-authority'});}});
}

// SPDX-License-Identifier: MIT
import {createStreamingFrameOwner,freeze} from '/workspace/scratch/continuous-public-replay/experiments/ordinal-monocular-public-replay/streaming320/backend/ordinal-monocular-streaming-bootstrap/frame-owner.mjs';
import {FRONTEND_POLICY} from './frontend-owner.mjs';
export function createBasaltOrdinalBinding(plan,kind){
 const epoch='public-room1-basalt-SE2-virtual320-'+kind,imageFrameId=epoch+':virtual-pinhole-320x240';
 const options=freeze({epoch,ownerEpoch:epoch+':owner',imageFrameId,pixelTransformId:plan.pixel_transform_id,processingImplementationSha256:plan.processing_sha256,featureLineageContract:'monotonic-mint/v1',model:{protocol:'walkthu-provided-virtual-pinhole-model/v1',id:plan.calibration.sha256+':virtual320x240',width:320,height:240,K:[...plan.virtual_K],axes:'software-image-x-right-y-down-z-forward',intrinsicsProvenance:'provided-ds-derived-virtual-camera-not-phone',distortion:'rectified-projection-model-zero',physicalCameraAxes:'unknown'}});
 const owner=createStreamingFrameOwner(options);let ordinal=0;
 return Object.freeze({epoch,imageFrameId,options,modelKey:owner.modelKey,
  accept(h,features){
   const source=plan.frames[ordinal],pixelSource=kind==='frozen'?plan.frames[0]:source;
   if(!source||h.case!==kind||h.readOrdinal!==ordinal||h.sourceIndex!==ordinal||h.sourceNs!==source.sourceNs||h.sourceImageSha256!==pixelSource.sha256||h.processingSha256!==plan.processing_sha256||h.pixelTransformId!==plan.pixel_transform_id||h.width!==320||h.height!==240||h.providedCalibrationSha256!==plan.calibration.sha256||JSON.stringify(h.K)!==JSON.stringify(plan.virtual_K)||h.receiptAuthority!=='authored-deterministic-receipt-only-not-source-capture-clock'||h.receiptBeforeMs!==ordinal*50||h.receiptAfterMs!==ordinal*50+1||features.protocol!==FRONTEND_POLICY.protocol||features.readOrdinal!==ordinal||features.sourceNs!==source.sourceNs)throw Error('independent-Basalt-current-source-join');
   const input=owner.accept({protocol:'walkthu-go-monocular-ordinal/v1',epoch,ownerEpoch:options.ownerEpoch,requestId:`${options.ownerEpoch}:request:${ordinal+1}`,requestSequence:ordinal+1,readOrdinal:ordinal,skippedReadAttempts:0,imageFrameId,pixelTransformId:plan.pixel_transform_id,processingImplementationSha256:plan.processing_sha256,modelKey:owner.modelKey,width:320,height:240,axes:options.model.axes,receipt:{id:'expo-js-performance',epoch,unit:'ms',semantics:'receipt-only',beforeMs:h.receiptBeforeMs,afterMs:h.receiptAfterMs},captureClock:null,rawCaptureTimestampNs:null,nativeFrameId:null,sourceCameraOrdinal:null,features:features.features});ordinal++;return input;
  },close(){owner.close('explicit-close');},snapshot:()=>owner.snapshot()});
}

/** MIT. Authored empty input fixtures only; no image, pose or geometry truth. */
import {createPublicOrdinalInput} from './adapter.mjs';
export function emptyFixture(kind='nominal',count=121){
 const plan={calibration:{sha256:'a'.repeat(64)},pixel_transform_id:'authored-public320',processing_sha256:'b'.repeat(64),virtual_K:[160,0,159.5,0,160,119.5,0,0,1],cases:[{name:kind,count}],frames:Array.from({length:count},(_,i)=>({sourceIndex:i,sourceNs:String(1000000000000000000n+BigInt(i)*50000000n),sha256:'c'.repeat(64)}))};
 const binding=createPublicOrdinalInput(plan,kind);
 function frame(i,features=[]){
  return [{protocol:'walkthu-provided-ordinal-pixels/v1',case:kind,readOrdinal:i,sourceIndex:i,sourceNs:plan.frames[i].sourceNs,sourceImageSha256:plan.frames[i].sha256,controlImageIndex:kind==='frozen'?0:i,width:320,height:240,pixelTransformId:plan.pixel_transform_id,processingSha256:plan.processing_sha256,providedCalibrationSha256:plan.calibration.sha256,virtualModelOnly:true,K:plan.virtual_K,receiptAuthority:'authored-deterministic-receipt-only-not-source-capture-clock',receiptBeforeMs:i*50,receiptAfterMs:i*50+1},{protocol:'walkthu-provided-public-local-feature-read/320x240-v1',epoch:binding.epoch,readOrdinal:i,imageFrameId:binding.imageFrameId,pixelTransformId:plan.pixel_transform_id,width:320,height:240,captureTimestamp:null,nativeFrameId:null,state:features.length?'observed':'unknown',features,receiptClock:{id:'expo-js-performance',epoch:binding.epoch,unit:'ms',semantics:'receipt-only',beforeMs:i*50,afterMs:i*50+1,acquisitionQualified:false}}];
 }
 return {plan,binding,frame};
}

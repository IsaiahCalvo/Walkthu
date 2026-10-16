// Original MIT. Wire validation preserves native API timestamps/semantics; it supplies no acquisition mapping.
import { own, integer, ns, tuple, text } from './data.mjs';
export const PIXEL_TRANSFORM='sourceX=left+floor((2*x+1)*cropWidth/(2*outputWidth));sourceY=top+floor((2*y+1)*cropHeight/(2*outputHeight));no-rotation';
export function assertNativeFrame(profile,f) {
 const clock=own(f,'sourceClock'),receipt=own(f,'receiptClock');
 if(clock.id!=='android-camera-imageinfo'||clock.epoch!==profile.sessionEpoch||clock.unit!=='ns'||clock.semantics!=='api-image-timestamp'||clock.timestampSource!=='api-reported-realtime'||receipt.id!=='android-elapsed-realtime'||receipt.epoch!==profile.sessionEpoch||receipt.unit!=='ns'||receipt.semantics!=='receipt-only'||ns(clock.value)<1n||ns(receipt.value)<ns(clock.value))throw Error('native-wire-raw-clock');
 if(own(f,'cameraRestartKey')!==profile.cameraRestartKey||own(f,'frameEpoch')!==profile.cameraScope.opticalEpoch||own(f,'width')!==profile.resolution[0]||own(f,'height')!==profile.resolution[1]||own(f,'rowStride')!==profile.resolution[0]||own(f,'pixelTransform')!==PIXEL_TRANSFORM)throw Error('native-wire-image-profile');
 text(own(f,'token'),256);text(own(f,'frameId'),256);const dimensions=tuple(own(f,'sourceDimensions'),2),crop=tuple(own(f,'cropRect'),4);
 dimensions.forEach(v=>integer(v,1,8192));crop.forEach(v=>integer(v,0,8192));if(crop[0]>=crop[2]||crop[1]>=crop[3]||crop[2]>dimensions[0]||crop[3]>dimensions[1])throw Error('native-wire-crop');
 integer(own(f,'sourceRowStride'),1,1048576);integer(own(f,'sourcePixelStride'),1,16);if(![0,90,180,270].includes(own(f,'rotationDegreesToUpright')))throw Error('native-wire-rotation');
 const metadata=own(f,'metadata'),scope=own(metadata,'scope');if(own(metadata,'status')==='failed'||own(metadata,'raw')===null)throw Error('native-wire-metadata');
 for(const k of ['sessionEpoch','cameraBindingEpoch','opticalFrameId','opticalEpoch'])if(own(scope,k)!==profile.cameraScope[k])throw Error('native-wire-metadata-scope');
 if(own(scope,'frameId')!==f.frameId||own(scope,'frameEpoch')!==f.frameEpoch||own(own(scope,'sourceClock'),'value')!==clock.value)throw Error('native-wire-current-frame');
 return true;
}

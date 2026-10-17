/** MIT. Explicit public320 wire only; independent of any numerical backend. */
export const PUBLIC320_PORT_PROTOCOL='walkthu-provided-public-local-feature-read/320x240-v1';
export function packetLayout(resolution){
 if(!resolution||resolution.width!==320||resolution.height!==240||resolution.channels!==4)throw Error('public320-resolution-required');
 const pixelBytes=resolution.width*resolution.height*resolution.channels;
 if(!Number.isSafeInteger(pixelBytes)||pixelBytes>307200)throw Error('pixel-byte-cap');
 return Object.freeze({width:resolution.width,height:resolution.height,stride:resolution.width*4,pixelBytes,headerBytes:4096,packetBytes:4+4096+pixelBytes});
}
export function admitHeader(plan,kind,ordinal,h,pixelSha256){
 const l=packetLayout(plan.resolution),source=plan.frames[ordinal],pixels=kind==='frozen'?plan.frames[0]:source;
 if(!source||h.protocol!=='walkthu-provided-ordinal-pixels/v1'||h.case!==kind||h.readOrdinal!==ordinal||h.sourceIndex!==source.sourceIndex||h.sourceNs!==source.sourceNs||h.sourceImageSha256!==pixels.sha256||h.controlImageIndex!==pixels.sourceIndex||h.width!==l.width||h.height!==l.height||h.pixelTransformId!==plan.pixel_transform_id||h.processingSha256!==plan.processing_sha256||pixelSha256!==h.pixelsSha256||h.providedCalibrationSha256!==plan.calibration.sha256||h.virtualModelOnly!==true||JSON.stringify(h.K)!==JSON.stringify(plan.virtual_K)||h.receiptAuthority!=='authored-deterministic-receipt-only-not-source-capture-clock'||h.receiptBeforeMs!==ordinal*50||h.receiptAfterMs!==ordinal*50+1)throw Error('independent-public320-source-current-join');
 return l;
}

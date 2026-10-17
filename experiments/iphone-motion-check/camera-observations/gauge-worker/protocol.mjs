// SPDX-License-Identifier: MIT
export const PROTOCOL='walkthu-isolated-camera-gauge/v1';
export const LIMITS=Object.freeze({messageChars:32768,queueReads:32,ackMs:8000,freshMs:1000});
export function data(value,keys) {
  if(!value||typeof value!=='object'||Array.isArray(value)||![Object.prototype,null].includes(Object.getPrototypeOf(value))||Object.getOwnPropertySymbols(value).length)throw Error('worker-data-object');
  const fields=Object.getOwnPropertyDescriptors(value);
  if(Object.keys(fields).length!==keys.length||keys.some(k=>!fields[k]||!('value'in fields[k])))throw Error('worker-exact-fields');
  return Object.fromEntries(keys.map(k=>[k,fields[k].value]));
}
export function text(value,max=256){if(typeof value!=='string'||!value.trim()||value.length>max)throw Error('worker-bounded-text');return value;}
export function integer(value,min=0,max=1000000){if(!Number.isSafeInteger(value)||value<min||value>max)throw Error('worker-integer');return value;}
export function freeze(value){if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;}
export function sourceScope(pipeline){
 const field=Object.getOwnPropertyDescriptor(pipeline,'localFeatureSource');
 if(!field||!('value'in field)||field.writable||field.configurable||!Object.isFrozen(field.value))throw Error('worker-producer-scope');
 const scope=data(field.value,['protocol','epoch','imageFrameId','pixelTransformId','width','height','captureClock','nativeFrameId','sourceQualified','availability','processingDeclaration']);
 text(scope.epoch);if(scope.protocol!=='walkthu-go-local-feature-source/v1'||scope.imageFrameId!==`${scope.epoch}:gl-output-pixel-frame`||![[160,120],[320,240]].some(([w,h])=>scope.width===w&&scope.height===h)||scope.pixelTransformId!==`normalized-texture-uv:${scope.width}x${scope.height}:readPixels-bottom-up-to-top-down`||scope.captureClock!==null||scope.nativeFrameId!==null||scope.sourceQualified!==false||scope.availability!=='construction-scope-not-camera-readiness')throw Error('worker-unsupported-source');
 const declaration=data(scope.processingDeclaration,['protocol','processingImplementationSha256','authority']);
 if(declaration.protocol!=='walkthu-go-declared-processing-source/v1'||!(/^[a-f0-9]{64}$/).test(declaration.processingImplementationSha256)||declaration.authority!=='caller-declared-source-not-runtime-attestation')throw Error('worker-processing-unknown');
 return freeze({...scope,processingDeclaration:declaration});
}
export function copyRead(value,scope){
 const r=data(value,['protocol','epoch','readOrdinal','imageFrameId','pixelTransformId','width','height','state','receiptClock','captureTimestamp','nativeFrameId','features']);
 integer(r.readOrdinal);if(r.protocol!=='walkthu-go-local-feature-read/v1'||r.epoch!==scope.epoch||r.imageFrameId!==scope.imageFrameId||r.pixelTransformId!==scope.pixelTransformId||r.width!==scope.width||r.height!==scope.height||r.captureTimestamp!==null||r.nativeFrameId!==null||!['observed','seeded','unknown'].includes(r.state))throw Error('worker-read-scope');
 const c=data(r.receiptClock,['id','epoch','unit','semantics','beforeMs','afterMs','acquisitionQualified']);
 if(c.id!=='expo-js-performance'||c.epoch!==scope.epoch||c.unit!=='ms'||c.semantics!=='receipt-only'||c.acquisitionQualified!==false||!Number.isFinite(c.beforeMs)||!Number.isFinite(c.afterMs)||c.beforeMs<0||c.afterMs<c.beforeMs)throw Error('worker-receipt');
 if(!Array.isArray(r.features)||r.features.length>80||r.state!=='observed'&&r.features.length)throw Error('worker-feature-count');
 const ids=new Set(),features=[];
 for(let i=0;i<r.features.length;i++){
  const entry=Object.getOwnPropertyDescriptor(r.features,String(i));if(!entry||!('value'in entry))throw Error('worker-feature-accessor');
  const f=data(entry.value,['id','point']);integer(f.id,0,Number.MAX_SAFE_INTEGER);
  if(ids.has(f.id)||!Array.isArray(f.point)||f.point.length!==2)throw Error('worker-feature-identity');
  const point=[0,1].map(k=>{const x=Object.getOwnPropertyDescriptor(f.point,String(k));if(!x||!('value'in x)||!Number.isFinite(x.value)||x.value<0||x.value>=[scope.width,scope.height][k])throw Error('worker-feature-point');return x.value;});
  ids.add(f.id);features.push({id:f.id,point});
 }
 return freeze({...r,receiptClock:c,features});
}
export function header(read){const{features,...scope}=read;return scope;}
export function parse(message){if(typeof message!=='string'||message.length>LIMITS.messageChars)throw Error('worker-message-size');return JSON.parse(message);}
export function validGauge(value,ordinal,requestId){
 if(value===null)return null;
 const g=data(value,['protocol','frame','scale','effectiveReadOrdinal','effectiveRequestId','currentFromAnchor','worldFromCurrentCamera','conditionalGeometryOnly','captureClock','nativeFrameId','physicalUp','walkingHeadingRad','metricScale']);
 if(g.protocol!=='walkthu-conditional-streaming-camera-pose/v1'||g.frame!=='owned-bootstrap-anchor-software-camera'||g.scale!=='unit-baseline-gauge-not-metres'||g.effectiveReadOrdinal!==ordinal||g.effectiveRequestId!==requestId||g.conditionalGeometryOnly!==true||['captureClock','nativeFrameId','physicalUp','walkingHeadingRad','metricScale'].some(k=>g[k]!==null))throw Error('worker-gauge-authority');
 const pose=data(g.currentFromAnchor,['R','t']);
 for(const [v,n]of[[pose.R,9],[pose.t,3],[g.worldFromCurrentCamera,16]])if(!Array.isArray(v)||v.length!==n||!v.every(Number.isFinite))throw Error('worker-finite-transform');
 const R=pose.R,m=g.worldFromCurrentCamera,t=pose.t;
 const determinant=R[0]*(R[4]*R[8]-R[5]*R[7])-R[1]*(R[3]*R[8]-R[5]*R[6])+R[2]*(R[3]*R[7]-R[4]*R[6]);
 if(Math.abs(determinant-1)>1e-5)throw Error('worker-reflected-transform');
 for(let i=0;i<3;i++)for(let j=0;j<3;j++){
  const dot=[0,1,2].reduce((s,k)=>s+R[k*3+i]*R[k*3+j],0);
  if(Math.abs(dot-(i===j?1:0))>1e-5||Math.abs(m[i*4+j]-R[j*3+i])>1e-7)throw Error('worker-inconsistent-transform');
 }
 for(let i=0;i<3;i++)if(Math.abs(m[i*4+3]+[0,1,2].reduce((s,k)=>s+R[k*3+i]*t[k],0))>1e-7)throw Error('worker-inconsistent-translation');
 if(m[12]!==0||m[13]!==0||m[14]!==0||m[15]!==1)throw Error('worker-homogeneous-transform');
 return freeze(g);
}
export function copyModel(value){
 const m=data(value,['protocol','id','width','height','K','axes','intrinsicsProvenance','distortion','physicalCameraAxes']);
 text(m.id);if(m.protocol!=='walkthu-declared-ordinal-camera-model/v1'||![[160,120],[320,240]].some(([w,h])=>m.width===w&&m.height===h)||m.axes!=='software-image-x-right-y-down-z-forward'||m.intrinsicsProvenance!=='explicit-developer-intrinsics-not-measured'||m.distortion!=='declared-zero-unmeasured'||m.physicalCameraAxes!=='unknown'||!Array.isArray(m.K)||m.K.length!==9)throw Error('worker-declared-model');
 const K=Array.from({length:9},(_,i)=>{const field=Object.getOwnPropertyDescriptor(m.K,String(i));if(!field||!('value'in field)||!Number.isFinite(field.value))throw Error('worker-model-K');return field.value;});
 if(K[0]<=0||K[4]<=0||K[0]>100000||K[4]>100000||K[1]!==0||K[3]!==0||K[6]!==0||K[7]!==0||K[8]!==1||K[2]<0||K[2]>=m.width||K[5]<0||K[5]>=m.height)throw Error('worker-intrinsics');
 return freeze({...m,K});
}
export function validateFrameSource(value,read,owner,scope,model){
 if(value===null)return null;
 const s=data(value,['epoch','ownerEpoch','requestId','requestSequence','readOrdinal','skippedReadAttempts','imageFrameId','pixelTransformId','modelKey','processingImplementationSha256','receipt','captureClock','rawCaptureTimestampNs','nativeFrameId','sourceCameraOrdinal']);
 if(s.epoch!==scope.epoch||s.ownerEpoch!==owner.ownerEpoch||s.requestId!==`${owner.ownerEpoch}:request:${read.readOrdinal+1}`||s.requestSequence!==read.readOrdinal+1||s.readOrdinal!==read.readOrdinal||s.skippedReadAttempts!==0||s.imageFrameId!==scope.imageFrameId||s.pixelTransformId!==scope.pixelTransformId||s.modelKey!==JSON.stringify(model)||s.processingImplementationSha256!==scope.processingDeclaration.processingImplementationSha256||['captureClock','rawCaptureTimestampNs','nativeFrameId','sourceCameraOrdinal'].some(k=>s[k]!==null))throw Error('worker-estimator-source');
 const receipt=data(s.receipt,['id','epoch','unit','semantics','beforeMs','afterMs']);
 const{acquisitionQualified,...original}=read.receiptClock;
 if(acquisitionQualified!==false||JSON.stringify(receipt)!==JSON.stringify(original))throw Error('worker-estimator-receipt');
 return freeze(s);
}

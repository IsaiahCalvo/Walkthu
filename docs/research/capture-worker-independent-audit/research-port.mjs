// SPDX-License-Identifier: MIT
// Explicit research-only wire adapter. It preserves every canonical feature
// coordinate/ID/state and original receipt numeric value. It never reads pixels,
// claims native acquisition, or promotes partial-observed to observed.
export const CHANNEL='walkthu-research-actual-program305';
export const PROTOCOL='walkthu-isolated-camera-gauge/v1';
export const ALTERED_FIELDS=Object.freeze(['localPort.protocol','localPort.epoch','localPort.imageFrameId',
 'localPort.pixelTransformId','localPort.receiptClock.epoch','model.protocol/declaration/source-authority labels',
 'new research owner/channel/generation/source-scope envelope']);
export function model(K){return{protocol:'walkthu-declared-ordinal-camera-model/v1',id:'research-provided-K-not-phone-calibration',width:320,height:240,K,
 axes:'software-image-x-right-y-down-z-forward',intrinsicsProvenance:'explicit-developer-intrinsics-not-measured',distortion:'declared-zero-unmeasured',physicalCameraAxes:'unknown'};}
export function envelope(name,generation,processing,K){
 const epoch='research-canonical305:'+name,ownerEpoch='research-canonical305-owner:'+name;
 const scope={protocol:'walkthu-go-local-feature-source/v1',epoch,imageFrameId:epoch+':gl-output-pixel-frame',
  pixelTransformId:'normalized-texture-uv:320x240:readPixels-bottom-up-to-top-down',width:320,height:240,
  captureClock:null,nativeFrameId:null,sourceQualified:false,availability:'construction-scope-not-camera-readiness',
  processingDeclaration:{protocol:'walkthu-go-declared-processing-source/v1',processingImplementationSha256:processing,authority:'caller-declared-source-not-runtime-attestation'}};
 const owner={ownerId:'research-only',walkthroughId:'public-data-not-a-building-session',navigationNonce:ownerEpoch,requestId:ownerEpoch,webSessionId:'cloud-qualification',ownerEpoch};
 return{protocol:PROTOCOL,channel:CHANNEL,kind:'init',generation,owner,scope,model:model(K)};
}
export function translate(row,init){
 const r=row.localPort;if(!['observed','seeded','unknown'].includes(r.state)||r.width!==320||r.height!==240||r.protocol!=='walkthu-provided-public-local-feature-read/320x240-v1')throw Error('canonical-no-partial-promotion');
 const read={...r,protocol:'walkthu-go-local-feature-read/v1',epoch:init.scope.epoch,imageFrameId:init.scope.imageFrameId,
  pixelTransformId:init.scope.pixelTransformId,receiptClock:{...r.receiptClock,epoch:init.scope.epoch}};
 for(const key of ['features','state','readOrdinal','width','height','captureTimestamp','nativeFrameId'])if(JSON.stringify(read[key])!==JSON.stringify(r[key]))throw Error('research-numerical-payload-change');
 for(const key of ['id','unit','semantics','beforeMs','afterMs','acquisitionQualified'])if(read.receiptClock[key]!==r.receiptClock[key])throw Error('research-receipt-value-change');
 return{protocol:PROTOCOL,channel:CHANNEL,kind:'read',generation:init.generation,read};
}
export function normalized(row,init){
 const clone=JSON.parse(JSON.stringify(row));delete clone.timing;clone.generation=0;
 function visit(v){
  if(typeof v==='string')return v.replaceAll(init.scope.epoch,'HELD_RESEARCH_SOURCE').replaceAll(init.owner.ownerEpoch,'HELD_RESEARCH_OWNER');
  if(Array.isArray(v))return v.map(visit);
  if(v&&typeof v==='object')return Object.fromEntries(Object.entries(v).map(([k,x])=>[k,visit(x)]));
  return v;
 }
 return JSON.stringify(visit(clone));
}
export function authoredReads(init){
 const angle=.035,R=[Math.cos(angle),0,Math.sin(angle),0,1,0,-Math.sin(angle),0,Math.cos(angle)],I=[1,0,0,0,1,0,0,0,1];
 function points(rotation,t){const out=[];for(let r=0;r<6;r++)for(let c=0;c<10;c++){
  const X=[(c-4.5)*.4,(r-2.5)*.45,4+((c*7+r*3)%11)*.32],q=[0,1,2].map(i=>rotation.slice(i*3,i*3+3).reduce((s,x,k)=>s+x*X[k],t[i]));
  out.push({id:r*10+c,point:[240*q[0]/q[2]+160,240*q[1]/q[2]+120]});}return out;}
 return[[],points(I,[0,0,0]),points(R,[.7,.04,.03]),points(R,[.4,.04,.03])].map((features,n)=>({protocol:PROTOCOL,channel:CHANNEL,kind:'read',generation:init.generation,
  read:{protocol:'walkthu-go-local-feature-read/v1',epoch:init.scope.epoch,readOrdinal:n,imageFrameId:init.scope.imageFrameId,pixelTransformId:init.scope.pixelTransformId,width:320,height:240,
   state:features.length?'observed':'seeded',receiptClock:{id:'expo-js-performance',epoch:init.scope.epoch,unit:'ms',semantics:'receipt-only',beforeMs:n*125,afterMs:n*125+.01,acquisitionQualified:false},captureTimestamp:null,nativeFrameId:null,features}}));
}

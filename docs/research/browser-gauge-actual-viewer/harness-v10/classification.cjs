/* Evidence classification only; no numerical solver or application imports. */
'use strict';
const knownIdentity=value=>(typeof value==='string'&&value.length>0)||(Number.isSafeInteger(value)&&value>=0);
function sameRequest(a,b){return knownIdentity(a?.worker)&&knownIdentity(a?.id)&&a.worker===b?.worker&&a.id===b?.id;}
function attemptConfirmation(rows,rowStart){
 let requestIndex=-1;
 for(let i=rowStart;i<rows.length;i++)if(rows[i].direction==='request'&&rows[i].op==='confirm')requestIndex=i;
 const request=requestIndex<0?null:rows[requestIndex];
 const reply=request?rows.slice(requestIndex+1).find(row=>row.direction==='response'&&sameRequest(request,row))??null:null;
 return{request,reply};
}
function classifyStageWindow(requestedStage,dispatch){
 const actualDispatchStage=typeof dispatch?.authoredUserFix?.authoredPhase==='string'?dispatch.authoredUserFix.authoredPhase:null;
 const dispatchStageMatchesRequest=dispatch?.dispatched===true&&actualDispatchStage!==null?actualDispatchStage===requestedStage:null;
 return{requestedStage,actualDispatchStage,dispatchStageMatchesRequest,
  stageWindowOutcome:dispatch?.dispatched===false?'no-dispatch':dispatch?.dispatched!==true||actualDispatchStage===null?'UNKNOWN':dispatchStageMatchesRequest?'requested-stage':'crossed-stage'};
}
function mapIdentity(map){
 return Number.isSafeInteger(map?.generation)&&map.generation>=0&&typeof map.ownerEpoch==='string'&&map.ownerEpoch.length>0&&map.identityBasis==='software-map-owner-not-camera-capture'?JSON.stringify([map.generation,map.ownerEpoch,map.identityBasis]):null;
}
function sameNumericalMap(a,b){const key=mapIdentity(a);return key!==null&&key===mapIdentity(b);}
function qualifiedMapReply(row){return mapIdentity(row?.numericalMap)!==null&&row.numericalMap.restartPending===false&&sameNumericalMap(row.numericalMap,row.currentSource?.numericalMap)&&row.currentSource.numericalMap.restartPending===false;}
function qualifiedConfirmation(fix){
 const request=fix?.actualRequest,reply=fix?.actualReply,source=request?.sourceRef,map=reply?.numericalMap,fixed=reply?.planState?.fixedSource,receipt=fixed?.receipt;
 const text=value=>typeof value==='string'&&value.length>0;
 return sameRequest(request,reply)&&request.op==='confirm'&&reply.kind==='status'&&reply.reason==='browser-fix-command'&&
  mapIdentity(map)!==null&&map.restartPending===false&&sameNumericalMap(source?.numericalMap,map)&&source.numericalMap.restartPending===false&&
  reply.requestSequenceDomains?.currentSource==='browser-worker-ingress-reads/v1'&&reply.requestSequenceDomains?.planFixedSource==='browser-numerical-plan-deliveries/v1'&&
  text(source.epoch)&&text(source.imageFrameId)&&Number.isSafeInteger(source.sourceReadOrdinal)&&source.sourceReadOrdinal>=0&&Number.isFinite(source.receiptPerformanceMs)&&
  fixed?.ownerEpoch===map.ownerEpoch&&fixed?.epoch===source.epoch&&fixed?.imageFrameId===source.imageFrameId&&fixed?.readOrdinal===source.sourceReadOrdinal&&
  receipt?.id==='browser-performance-receipt'&&receipt.epoch===source.epoch&&receipt.unit==='ms'&&receipt.semantics==='receipt-only'&&receipt.beforeMs===source.receiptPerformanceMs&&receipt.afterMs===source.receiptPerformanceMs;
 // Numerical fixedSource.requestSequence and ingress source.requestSequence are
 // intentionally separate domains; equality between them is never required.
}
function classifyFixMaps(fixes){
 const joined=fixes.map(fix=>qualifiedConfirmation(fix)?mapIdentity(fix.actualReply.numericalMap):null);
 return{mapIdentityKnown:joined.length===3&&joined.every(key=>key!==null),sameSoftwareMap:joined.length===3&&joined.every(key=>key!==null)&&new Set(joined).size===1};
}
function classifyRegistration(fixes){
 const threeFixesCaptured=fixes.length===3&&fixes.every((fix,i)=>fix.index===i+1&&fix.dispatch?.dispatched===true&&sameRequest(fix.actualRequest,fix.actualReply)&&fix.actualReply?.planState?.anchorCount===i+1);
 const thirdReply=fixes.length===3?fixes[2].actualReply:null,thirdPlan=thirdReply?.planState;
 const raw=thirdPlan?.registrationStatus,registrationStatus=['conditional-registration','unknown'].includes(raw)?raw:null;
 const registrationReason=typeof thirdPlan?.reason==='string'?thirdPlan.reason:typeof thirdReply?.reason==='string'?thirdReply.reason:null;
 const mapQualification=classifyFixMaps(fixes);
 const registrationAccepted=threeFixesCaptured&&mapQualification.sameSoftwareMap&&registrationStatus==='conditional-registration';
 return{threeFixesCaptured,...mapQualification,registrationAttempted:threeFixesCaptured,registrationAccepted,
  // No explicit hard-rejection status exists; reasons cannot manufacture one.
  registrationRejected:registrationAccepted?false:null,
  registrationNotAccepted:threeFixesCaptured?(registrationAccepted?false:!mapQualification.mapIdentityKnown?null:!mapQualification.sameSoftwareMap?true:registrationStatus==='unknown'?true:null):null,
  registrationStatus,registrationReason,
  registrationOutcome:!threeFixesCaptured?'not-enough-current-fixes':!mapQualification.mapIdentityKnown?'UNKNOWN-map-identity':!mapQualification.sameSoftwareMap?'different-software-maps':registrationAccepted?'accepted':registrationStatus==='unknown'?'not-accepted':'UNKNOWN',
  registrationExercised:registrationAccepted};
}
function sourceContextKey(row){
 const frame=row.frame??{},clock=frame.receiptClock??{};
 const fields=[frame.epoch,frame.frameId,frame.imageTransformId,clock.id,clock.epoch,clock.domain,clock.unit];
 if(!knownIdentity(row.worker)||fields.some(value=>typeof value!=='string'||value.length===0))return null;
 return JSON.stringify([row.worker,...fields]);
}
module.exports={sameRequest,attemptConfirmation,classifyStageWindow,classifyRegistration,sourceContextKey,mapIdentity,sameNumericalMap,qualifiedMapReply,qualifiedConfirmation,classifyFixMaps};

/* Aggregate only safe diagnostic scalars. Never export raw clock origins,
 * feature IDs, pixels, poses, page coordinates or authored positions. */
'use strict';
const {sourceContextKey,sameRequest,mapIdentity,sameNumericalMap}=require('./classification.cjs');
const finite=value=>typeof value==='number'&&Number.isFinite(value);
function range(){return{known:0,unknown:0,min:null,max:null,sum:0};}
function addRange(out,value){if(!finite(value)){out.unknown++;return;}out.known++;out.min=out.min===null?value:Math.min(out.min,value);out.max=out.max===null?value:Math.max(out.max,value);out.sum+=value;}
function count(out,value){const key=typeof value==='string'?value.slice(0,160):value===true?'true':value===false?'false':'UNKNOWN';if(Object.keys(out).length>=128&&!Object.hasOwn(out,key)){out.OVERFLOW=(out.OVERFLOW??0)+1;return;}out[key]=(out[key]??0)+1;}
function phase(){return{requests:0,replies:0,diagnosticsMissing:0,featureState:{},featureCount:range(),heldResponseReason:{},frontendInputReason:{},frontendReason:{},frontendInputState:{},retireReason:{},retiredFeatureCount:range(),responseCurrentSourceDomain:{},responseFixedSourceDomain:{},ingressValidated:{},ingressDomain:{},ingressSkippedReadAttempts:range(),numericalDelivered:{},numericalDomain:{},numericalSkippedReadAttempts:range(),heldNumericalPhase:{},currentInputConsumed:{},pnpCallsThisInput:range(),mappedSupport:{currentFeatures:range(),mappedMatches:range(),unmappedFeatures:range(),prePoseLandmarkDenominator:range()},quality:{seeded:range(),previous:range(),forwardAccepted:range(),retained:range(),retainedRatio:range()},sourceOrdinalDelta:range(),sourceReceiptGapMs:range(),sourceReceiptGapOver250ms:0,replyReceiptAgeMs:range(),confirmableReplies:0,mapIdentityKnown:{},mapGeneration:{},mapRestartPending:{},mapCopiesAgree:{},softwareMapTransitions:0};}
function aggregate(trace){
 const phases={},requests=new Map(),previous=new Map(),counters={},previousMap=new Map();
 const get=name=>{const key=typeof name==='string'?name.slice(0,80):'UNKNOWN';return phases[key]??(phases[key]=phase());};
 for(const row of trace.rows){
  if(row.direction==='request'&&row.op==='frame'){
   const out=get(row.authoredPhase);out.requests++;count(out.featureState,row.featureState);addRange(out.featureCount,row.featureCount);
   requests.set(String(row.worker)+':'+row.id,row);
   const f=row.frame??{},clock=f.receiptClock??{},context=sourceContextKey(row);
   const before=context===null?null:previous.get(context);
   if(before){addRange(out.sourceOrdinalDelta,Number.isSafeInteger(f.callbackSequence)&&Number.isSafeInteger(before.ordinal)?f.callbackSequence-before.ordinal:null);
    const gap=finite(clock.value)&&finite(before.receipt)?clock.value-before.receipt:null;addRange(out.sourceReceiptGapMs,gap);if(gap!==null&&gap>250)out.sourceReceiptGapOver250ms++;}
   if(context!==null)previous.set(context,{ordinal:f.callbackSequence,receipt:clock.value});
   for(const key of ['callbacks','deliveredFrames','droppedBackpressure','duplicateFrames','invalidFrames','sourceRollbacks','epochChanges','sourceLosses','consumerFailures'])addRange(counters[key]??(counters[key]=range()),f.stats?.[key]);
  }else if(row.direction==='response'){
   const request=requests.get(String(row.worker)+':'+row.id);if(!request||!sameRequest(request,row))continue;
   const out=get(request.authoredPhase);out.replies++;
   const map=row.numericalMap,key=mapIdentity(map),priorMap=previousMap.get(row.worker);count(out.mapIdentityKnown,key!==null);count(out.mapGeneration,key===null?null:String(map.generation));count(out.mapRestartPending,key===null?null:map.restartPending);count(out.mapCopiesAgree,key===null?null:sameNumericalMap(map,row.currentSource?.numericalMap));if(key!==null){if(priorMap!==undefined&&priorMap!==key)out.softwareMapTransitions++;previousMap.set(row.worker,key);}count(out.heldResponseReason,row.reason);if(row.canConfirmCurrent===true)out.confirmableReplies++;
   addRange(out.replyReceiptAgeMs,finite(row.at)&&finite(row.currentSource?.receiptPerformanceMs)?row.at-row.currentSource.receiptPerformanceMs:null);
   count(out.responseCurrentSourceDomain,row.requestSequenceDomains?.currentSource);count(out.responseFixedSourceDomain,row.requestSequenceDomains?.planFixedSource);
   const d=row.diagnostics;
   if(d?.protocol!=='walkthu-browser-gauge-safe-diagnostics/v1'){out.diagnosticsMissing++;continue;}
   const frontend=d.frontend??{},numerical=d.numerical??{},ingress=d.ingress??{};
   count(out.ingressValidated,ingress.validated);count(out.ingressDomain,ingress.requestDomain);addRange(out.ingressSkippedReadAttempts,ingress.skippedReadAttempts);
   count(out.numericalDelivered,numerical.delivered);count(out.numericalDomain,numerical.requestDomain);addRange(out.numericalSkippedReadAttempts,numerical.skippedReadAttempts);count(out.heldNumericalPhase,numerical.heldPhase);
   count(out.frontendInputReason,frontend.inputReason);count(out.frontendReason,frontend.reason);count(out.frontendInputState,frontend.inputState);
   addRange(out.retiredFeatureCount,frontend.retiredFeatureCount);
   if(Array.isArray(frontend.continuityResetReasons))for(const reason of frontend.continuityResetReasons)count(out.retireReason,reason);else count(out.retireReason,null);
   for(const key of Object.keys(out.quality))addRange(out.quality[key],frontend.quality?.[key]);
   count(out.currentInputConsumed,numerical.currentInputConsumed);addRange(out.pnpCallsThisInput,numerical.pnpCallsThisInput);
   for(const key of Object.keys(out.mappedSupport))addRange(out.mappedSupport[key],numerical.mappedSupport?.[key]);
  }
 }
 const authoredRendering={},armWindowCounts={};let priorRender=null;
 for(const frame of trace.motionFrames??[]){const key=typeof frame.phase==='string'?frame.phase.slice(0,80):'UNKNOWN';const out=authoredRendering[key]??(authoredRendering[key]={renders:0,commandMovingTrueCount:0,commandMovingFalseCount:0,drawGapMs:range()});out.renders++;if(frame.continuouslyCommanded===true)out.commandMovingTrueCount++;else out.commandMovingFalseCount++;if(priorRender)addRange(out.drawGapMs,finite(frame.at)&&finite(priorRender.at)?frame.at-priorRender.at:null);priorRender=frame;}
 for(const row of trace.rows)if(['authored-fix-arm','authored-fix-timeout','authored-fix-DOM-dispatch'].includes(row.direction)){const key=typeof row.authoredPhase==='string'?row.authoredPhase.slice(0,80):'UNKNOWN';const out=armWindowCounts[key]??(armWindowCounts[key]={});count(out,row.direction);}
 return{schema:'walkthu-authored-phase-safe-diagnostic-aggregate/v1',phases,reportedFrameCounterRanges:counters,authoredRendering,armWindowCounts,
  authority:'Phase is authored state at parent request receipt, not an acquisition clock. Gaps compare original source callback/receipt records only within identical worker/epoch/frame/transform/clock context. PnP deltas count invocations, not valid poses; held response reason is separate from current frontend inputReason. Null/missing diagnostics remain UNKNOWN.',
  diagnosticSourceContract:'Final recovery runtime safe-diagnostics/v1 plus explicit software-map identity distinguishes validated ingress reads from numerical deliveries. Sequence/ordinal values stay external and are never subtracted across domains. Final passing source hashes still required before freeze.'};
}
module.exports={aggregate};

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
function classifyRegistration(fixes){
 const threeFixesCaptured=fixes.length===3&&fixes.every((fix,i)=>fix.index===i+1&&fix.dispatch?.dispatched===true&&sameRequest(fix.actualRequest,fix.actualReply)&&fix.actualReply?.planState?.anchorCount===i+1);
 const thirdReply=fixes.length===3?fixes[2].actualReply:null,thirdPlan=thirdReply?.planState;
 const raw=thirdPlan?.registrationStatus,registrationStatus=['conditional-registration','unknown'].includes(raw)?raw:null;
 const registrationReason=typeof thirdPlan?.reason==='string'?thirdPlan.reason:typeof thirdReply?.reason==='string'?thirdReply.reason:null;
 const registrationAccepted=threeFixesCaptured&&registrationStatus==='conditional-registration';
 return{threeFixesCaptured,registrationAttempted:threeFixesCaptured,registrationAccepted,
  // No explicit hard-rejection status exists; reasons cannot manufacture one.
  registrationRejected:registrationAccepted?false:null,
  registrationNotAccepted:threeFixesCaptured?(registrationStatus==='unknown'?true:registrationStatus==='conditional-registration'?false:null):null,
  registrationStatus,registrationReason,
  registrationOutcome:!threeFixesCaptured?'not-enough-current-fixes':registrationAccepted?'accepted':registrationStatus==='unknown'?'not-accepted':'UNKNOWN',
  registrationExercised:registrationAccepted};
}
function sourceContextKey(row){
 const frame=row.frame??{},clock=frame.receiptClock??{};
 const fields=[frame.epoch,frame.frameId,frame.imageTransformId,clock.id,clock.epoch,clock.domain,clock.unit];
 if(!knownIdentity(row.worker)||fields.some(value=>typeof value!=='string'||value.length===0))return null;
 return JSON.stringify([row.worker,...fields]);
}
module.exports={sameRequest,attemptConfirmation,classifyStageWindow,classifyRegistration,sourceContextKey};

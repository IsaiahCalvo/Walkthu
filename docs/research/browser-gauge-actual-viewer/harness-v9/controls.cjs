/* Bounded authored regression evidence, never a substitute for real browser availability. */
'use strict';
const assert=require('node:assert/strict');
const {attemptConfirmation,classifyStageWindow,classifyRegistration,sourceContextKey}=require('./classification.cjs');
const {aggregate}=require('./safe-aggregate.cjs');
const results=[];
function control(name,run){run();results.push({name,passed:true});}
const map={generation:0,ownerEpoch:'authored-map-owner',identityBasis:'software-map-owner-not-camera-capture',restartPending:false};
const fixes=status=>[1,2,3].map(index=>({index,dispatch:{dispatched:true},actualRequest:{op:'confirm',worker:1,id:index,sourceRef:{epoch:'authored-camera-epoch',imageFrameId:'authored-image',sourceReadOrdinal:index,requestSequence:index+10,receiptPerformanceMs:index*20,numericalMap:{...map}}},actualReply:{worker:1,id:index,kind:'status',currentSource:null,canConfirmCurrent:false,numericalMap:{...map},reason:'browser-fix-command',requestSequenceDomains:{currentSource:'browser-worker-ingress-reads/v1',planFixedSource:'browser-numerical-plan-deliveries/v1'},planState:{anchorCount:index,registrationStatus:status,reason:'authored-degenerate-geometry',fixedSource:{ownerEpoch:map.ownerEpoch,epoch:'authored-camera-epoch',imageFrameId:'authored-image',readOrdinal:index,requestSequence:index+100,receipt:{id:'browser-performance-receipt',epoch:'authored-camera-epoch',unit:'ms',semantics:'receipt-only',beforeMs:index*20,afterMs:index*20}}}}}));
control('captured anchors require explicit accepted registration; unknown reason is not rejection',()=>{
 const degenerate=classifyRegistration(fixes('unknown'));
 assert.equal(degenerate.threeFixesCaptured,true);assert.equal(degenerate.registrationOutcome,'not-accepted');assert.equal(degenerate.registrationAccepted,false);assert.equal(degenerate.registrationRejected,null);assert.equal(degenerate.registrationReason,'authored-degenerate-geometry');
 const accepted=classifyRegistration(fixes('conditional-registration'));assert.equal(accepted.registrationAccepted,true);assert.equal(accepted.registrationOutcome,'accepted');
 for(const status of [undefined,null,'invented-rejection']){const unknown=fixes(status);delete unknown[2].actualReply.planState.reason;const classified=classifyRegistration(unknown);assert.equal(classified.registrationReason,'browser-fix-command');assert.equal(classified.registrationOutcome,'UNKNOWN');assert.equal(classified.registrationRejected,null);assert.equal(classified.registrationNotAccepted,null);assert.equal(classified.registrationAccepted,false);}
 const wrongWorker=fixes('conditional-registration');wrongWorker[2].actualReply.worker=2;assert.equal(classifyRegistration(wrongWorker).threeFixesCaptured,false);
});
control('requested stage stays distinct from late dispatch and missing phase',()=>{
 assert.equal(classifyStageWindow('fix-A',{dispatched:true,authoredUserFix:{authoredPhase:'fix-B'}}).stageWindowOutcome,'crossed-stage');
 assert.equal(classifyStageWindow('fix-A',{dispatched:true,authoredUserFix:{authoredPhase:'fix-A'}}).dispatchStageMatchesRequest,true);
 assert.equal(classifyStageWindow('fix-A',{dispatched:true}).stageWindowOutcome,'UNKNOWN');
 assert.equal(classifyStageWindow('fix-A',{dispatched:false}).stageWindowOutcome,'no-dispatch');
});
control('confirmation belongs to this attempt and worker; source contexts never bridge epochs',()=>{
 const rows=[{direction:'request',op:'confirm',worker:1,id:7},{direction:'response',worker:1,id:7},{direction:'request',op:'confirm',worker:2,id:7},{direction:'response',worker:1,id:7},{direction:'response',worker:2,id:7}];
 assert.equal(attemptConfirmation(rows,2).reply,rows[4]);assert.deepEqual(attemptConfirmation(rows,5),{request:null,reply:null});assert.equal(attemptConfirmation(rows.slice(0,4),2).reply,null);
 const row={worker:1,frame:{epoch:'epoch-a',frameId:'frame-a',imageTransformId:'transform-a',receiptClock:{id:'receipt',epoch:'clock-a',domain:'dom-performance',unit:'ms'}}};
 assert.notEqual(sourceContextKey(row),sourceContextKey({...row,worker:2}));assert.notEqual(sourceContextKey(row),sourceContextKey({...row,frame:{...row.frame,epoch:'epoch-b'}}));assert.equal(sourceContextKey({worker:1,frame:{}}),null);
});
control('safe aggregate separates missing and sticky zero from consumed one; no raw payload escapes',()=>{
 const rows=[],request=(id,epoch,ordinal,at)=>({direction:'request',op:'frame',worker:1,id,authoredPhase:'control',featureCount:10,featureState:'observed',frame:{epoch,frameId:'frame',imageTransformId:'transform',callbackSequence:ordinal,receiptClock:{id:'receipt',epoch:'clock',domain:'dom-performance',unit:'ms',value:at}},rawCoordinates:['RAW_SENTINEL'],pose:'RAW_SENTINEL'});
 const response=(id,diagnostics)=>({direction:'response',worker:1,id,reason:'sticky-loss',at:id*10+1,currentSource:{receiptPerformanceMs:id*10},diagnostics,positionM:'RAW_SENTINEL'});
 const diagnostic=(consumed,pnp)=>({protocol:'walkthu-browser-gauge-safe-diagnostics/v1',frontend:{inputReason:'authored-input-reason',quality:null},numerical:{currentInputConsumed:consumed,pnpCallsThisInput:pnp}});
 rows.push(request(1,'epoch-a',1,10),response(1,null),request(2,'epoch-a',2,20),response(2,diagnostic(false,0)),request(3,'epoch-b',900,5000),response(3,diagnostic(true,1)),{...response(3,diagnostic(true,99)),worker:2});
 const result=aggregate({rows}),phase=result.phases.control;
 assert.equal(phase.replies,3);assert.equal(phase.diagnosticsMissing,1);assert.equal(phase.pnpCallsThisInput.known,2);assert.equal(phase.pnpCallsThisInput.sum,1);assert.equal(phase.pnpCallsThisInput.min,0);assert.equal(phase.pnpCallsThisInput.max,1);assert.equal(phase.currentInputConsumed.false,1);assert.equal(phase.currentInputConsumed.true,1);assert.equal(phase.quality.seeded.unknown,2);assert.equal(phase.quality.seeded.known,0);
 assert.equal(phase.sourceOrdinalDelta.known,1);assert.equal(phase.sourceOrdinalDelta.max,1);assert.equal(phase.sourceReceiptGapMs.max,10);assert.equal(phase.heldResponseReason['sticky-loss'],3);assert.equal(phase.frontendInputReason['authored-input-reason'],2);
 const serialized=JSON.stringify(result);for(const raw of ['RAW_SENTINEL','rawCoordinates','positionM','callbackSequence','receiptPerformanceMs'])assert.equal(serialized.includes(raw),false);
});
console.log(JSON.stringify({schema:'walkthu-browser-gauge-h7-authored-controls/v1',passed:true,controls:results,authority:'Authored evidence classification/aggregation only; no browser, Worker, numerical or device availability claim'}));

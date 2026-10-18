/* UNRUN until explicit small-control admission. Never numerical qualification. */
'use strict';
const assert=require('node:assert/strict');
const {classifyRegistration,qualifiedMapReply,mapIdentity}=require('./classification.cjs');
const {aggregate}=require('./safe-aggregate.cjs');
const baseMap={generation:0,ownerEpoch:'authored-map-owner',identityBasis:'software-map-owner-not-camera-capture',restartPending:false};
const fixes=(status='conditional-registration')=>[1,2,3].map(index=>({index,dispatch:{dispatched:true},actualRequest:{op:'confirm',worker:1,id:index,sourceRef:{epoch:'authored-camera-epoch',imageFrameId:'authored-image',sourceReadOrdinal:index,requestSequence:index+10,receiptPerformanceMs:index*20,numericalMap:{...baseMap}}},actualReply:{worker:1,id:index,kind:'status',currentSource:null,canConfirmCurrent:false,numericalMap:{...baseMap},reason:'browser-fix-command',requestSequenceDomains:{currentSource:'browser-worker-ingress-reads/v1',planFixedSource:'browser-numerical-plan-deliveries/v1'},planState:{anchorCount:index,registrationStatus:status,reason:'authored-degenerate-geometry',fixedSource:{ownerEpoch:baseMap.ownerEpoch,epoch:'authored-camera-epoch',imageFrameId:'authored-image',readOrdinal:index,requestSequence:index+100,receipt:{id:'browser-performance-receipt',epoch:'authored-camera-epoch',unit:'ms',semantics:'receipt-only',beforeMs:index*20,afterMs:index*20}}}}}));
const map=(generation=0,ownerEpoch='authored-map-owner')=>({...baseMap,generation,ownerEpoch});
// Three individually accepted fixes cannot be combined across software maps,
// even when the physical camera epoch and final accepted engine status match.
{
 const same=fixes();assert.equal(classifyRegistration(same).registrationAccepted,true);
 const crossed=fixes();for(const field of[crossed[2].actualRequest.sourceRef,crossed[2].actualReply])field.numericalMap=map(1,'authored-next-owner');crossed[2].actualReply.planState.fixedSource.ownerEpoch='authored-next-owner';
 const r=classifyRegistration(crossed);assert.equal(r.threeFixesCaptured,true);assert.equal(r.sameSoftwareMap,false);assert.equal(r.registrationAccepted,false);assert.equal(r.registrationOutcome,'different-software-maps');
 const wrongOwner=fixes();wrongOwner[2].actualReply.planState.fixedSource.ownerEpoch='other-owner';assert.equal(classifyRegistration(wrongOwner).registrationAccepted,false);
}
// Missing identities and a pending restart cannot manufacture map continuity.
{
 for(const mutation of[reply=>{delete reply.planState.fixedSource;},reply=>{reply.planState.fixedSource.readOrdinal+=1;},reply=>{reply.planState.fixedSource.receipt.afterMs+=1;},reply=>{reply.planState.fixedSource.imageFrameId='wrong-image';},reply=>{delete reply.requestSequenceDomains;},reply=>{delete reply.numericalMap;},reply=>{reply.numericalMap={...map(),generation:-1};},reply=>{reply.numericalMap={...map(),restartPending:true};}]){const f=fixes();mutation(f[2].actualReply);const r=classifyRegistration(f);assert.equal(r.registrationAccepted,false);assert.equal(r.registrationOutcome,'UNKNOWN-map-identity');assert.equal(r.registrationNotAccepted,null);}
 assert.equal(qualifiedMapReply({numericalMap:map(),currentSource:{numericalMap:map()}}),true);assert.equal(mapIdentity({generation:1,ownerEpoch:'map',identityBasis:'raw-camera-epoch'}),null);
}
// Aggregate software transitions without exporting internal owners or raw data;
// source-clock gaps retain their own camera-context definition.
{
 const rows=[];for(let id=1;id<=3;id++){rows.push({direction:'request',op:'frame',worker:1,id,authoredPhase:'authored-control',frame:{epoch:'raw-camera-epoch',frameId:'frame',imageTransformId:'image',callbackSequence:id,receiptClock:{id:'clock',epoch:'clock-epoch',domain:'dom-performance',unit:'ms',value:id*10}}});const m=id===1?map():map(1,'PRIVATE_INTERNAL_OWNER');rows.push({direction:'response',worker:1,id,numericalMap:m,currentSource:{numericalMap:m},rawCoordinates:'PRIVATE_COORDINATES'});}
 const out=aggregate({rows}),p=out.phases['authored-control'];assert.equal(p.softwareMapTransitions,1);assert.equal(p.mapGeneration['0'],1);assert.equal(p.mapGeneration['1'],2);assert.equal(p.sourceReceiptGapMs.known,2);assert.equal(p.sourceReceiptGapMs.sum,20);const text=JSON.stringify(out);assert(!text.includes('PRIVATE_INTERNAL_OWNER'));assert(!text.includes('PRIVATE_COORDINATES'));
}
console.log(JSON.stringify({passed:true,groups:3,authority:'Authored map-identity classification and aggregate controls only; no browser or numerical availability claim'}));

// SPDX-License-Identifier: MIT
// Saved source-ordered GNU replies only. No estimator, reference or new pairing.
import {createGNUProof,canonical,same,type Admission} from '/workspace/scratch/indoor-generic-cloud-selftest/experiments/native-basalt-jni/frontend-witness-v2/native-proof-v2';
import {createGNUFrontendV2Qualification} from '/workspace/scratch/indoor-generic-cloud-selftest/experiments/native-basalt-jni/frontend-witness-v2/qualification-v2';
import {ownFrontendWitness,currentInputFromPump,type ExpectedFrame} from '/workspace/scratch/indoor-generic-cloud-selftest/experiments/native-basalt-jni/frontend-witness-v2/proof';
import type {Sample} from '/workspace/scratch/indoor-runtime/experiments/native-high-detail-profile/config-budget-ablation/longer20hz/carry-post/readiness';

function need(v:unknown,reason:string):asserts v{if(!v)throw Error(reason);}
const record=(v:unknown):Record<string,any>=>{need(v!==null&&typeof v==='object'&&!Array.isArray(v),'protocol-record-object');return v as Record<string,any>;};
const ns=(v:unknown):bigint=>{need(typeof v==='string'&&/^(0|[1-9][0-9]{0,18})$/.test(v),'independent-case-canonical-ns');const n=BigInt(v);need(n<=BigInt('9223372036854775807'),'independent-case-ns-range');return n;};
const bucket=(v:Record<string,number>,key:string)=>{v[key]=(v[key]??0)+1;};
export type SavedDecision=Readonly<{index:number;witnessSha256:string;policy:'evaluated'|'retired';strictState:string;strictReason:string;modelState:string;modelReason:string;eligible:boolean;candidate:unknown;retireRequired:boolean;nativeQualified:false;physicalAccuracy:null}>;
export type RawVerified=Readonly<{index:number;diagnosticOutput:unknown;nativeContext:unknown;registration:unknown;policyDecision:SavedDecision}>;
export type Input=Readonly<{fixture:any;caseSha256:string;admission:Omit<Admission,'created'|'creation'>;
  limit?:number;onDecision?:(value:SavedDecision)=>void|Promise<void>;onRawVerified?:(value:RawVerified)=>void|Promise<void>}>;
function frozenCopy<T>(value:T):T{
 const copy=JSON.parse(canonical(value));
 function freeze(v:any){if(v&&typeof v==='object'){for(const x of Object.values(v))freeze(x);Object.freeze(v);}return v;}
 return freeze(copy) as T;
}

/** Expected current keys come from separately retained prebackend frontend
 * bytes. Expected target/capture/gray/consumption come from the sealed case;
 * the observer/diagnostic output is never used to construct those facts. */
export async function analyzeRecords(records:AsyncIterable<unknown>,input:Input){
 const iterator=records[Symbol.asyncIterator](),frames=input.fixture.frames,limit=input.limit??601;
 need(Array.isArray(frames)&&frames.length===601&&Number.isInteger(limit)&&limit>0&&limit<=601,'fixed601-and-bounded-prefix');
 need(input.fixture.schema==='walkthu-native-core-case/v1','independent-case-schema');
 async function next(){const v=await iterator.next();need(!v.done,'complete-source-ordered-protocol-required');return record(v.value);}
 async function action(name:string){const v=await next();need(v.protocol==='walkthu-gnu-native-frontend-v2-consumer/v1'&&v.action===name&&v.abi_code===0&&v.Android_executed===false&&v.native_qualified===false,'actual-successful-ordered-'+name);return record(v.response);}
 try{
  const header=await next();need(header.protocol==='walkthu-gnu-native-frontend-v2-consumer/v1'&&header.input_case_sha256===input.caseSha256&&header.expected_frames===601,'exact-independent-case-header');same(header.input_derivation,input.fixture.derivation,'actual-input-derivation-equals-sealed-case');
  const created=await action('create'),creation=await action('creation');
  const admission={...input.admission,created,creation},raw=createGNUProof(admission),gate=createGNUFrontendV2Qualification(admission);
  let retired=false,retireIndex:number|null=null,candidates=0,evaluated=0,retiredRows=0,policyClosed=false;
  let priorEmission=BigInt('-1'),priorReceipt=BigInt('-1');
  const strictStates:Record<string,number>={},modelStates:Record<string,number>={},decisions:SavedDecision[]=[],samples:Sample[]=[];
  for(let index=0;index<limit;index++){
   const f=record(frames[index]);need(f.ordinal===index&&f.source_valid===true&&f.width===320&&f.height===240&&f.row_stride===320,'exact-current-packed601-frame');
   need(typeof f.capture_id==='string'&&f.capture_id.length>0&&f.gray?.bytes===76800&&/^[a-f0-9]{64}$/.test(f.gray.sha256),'independently-frozen-packed-gray-pin');
   const target=ns(f.source_ns);need(Array.isArray(f.paired_grid)&&Array.isArray(f.pump_batches)&&f.pump_batches.length===1&&Array.isArray(f.pump_batches[0])&&f.pump_batches[0].length>0,'unchanged-one-pump601-input');
   // These comparisons inspect only independent source timestamps, never IMU
   // vector values or a fitted clock offset. Actual C++ already hashes all files.
   need(f.paired_grid.every((v:any)=>Array.isArray(v)&&ns(v[0])<=target),'submit-grid-remains-past-only');
   const consumed=f.pump_batches[0][0][0];need(ns(consumed)>target&&ns(consumed)-target<=BigInt('10000000'),'independent-first-later-pump-sample');
   const expected:ExpectedFrame={context:raw.context,registration:raw.registration,sourceNs:f.source_ns,captureId:f.capture_id,ordinal:index,width:320,height:240,sourceStride:320,ownedPackedGraySha256:f.gray.sha256};
   const submitted=await action('submit');need(record(submitted.backend_reply).status==='waiting-imu','fixed601-submit-awaits-owned-later-sample');
   const snapshot=ownFrontendWitness(submitted,expected);
   if(!retired)gate.registerSubmit(submitted,expected);
   const pumped=await action('pump');need(record(pumped.backend_reply).status==='emitted','one-actual-current-emission');
   const current=currentInputFromPump(snapshot,pumped,expected),d=record(pumped.backend_reply).diagnostic_output;
   need(current.consumed_raw_imu_ns===consumed,'actual-consumed-equals-independent-first-later-input');
   const verified=raw.checkCurrent(d,{target:f.source_ns,capture:f.capture_id,consumed});
   const emission=ns(verified.emission_steady_ns),receipt=ns(verified.receipt_steady_ns);
   need(receipt>=emission&&emission>=priorEmission&&receipt>=priorReceipt,'actual-GNU-monotone-receipt-emission-owner');
   need(verified.source_valid===true&&typeof verified.finite==='boolean','actual-fixed-source-and-explicit-finite-state');
   if(verified.finite)need(Array.isArray(verified.position)&&verified.position.length===3&&verified.position.every(Number.isFinite)&&Array.isArray(verified.quaternion_wxyz)&&verified.quaternion_wxyz.length===4&&verified.quaternion_wxyz.every(Number.isFinite),'finite-raw-diagnostic-pose-components');
   priorEmission=emission;priorReceipt=receipt;
   let decision:SavedDecision;
   if(retired){
    retiredRows++;
    decision={index,witnessSha256:snapshot.bodySha256,policy:'retired',strictState:'not-invoked-policy-retired',strictReason:'sticky-prior-policy-retirement',modelState:'not-invoked-policy-retired',modelReason:'no-policy-revival',eligible:false,candidate:null,retireRequired:true,nativeQualified:false,physicalAccuracy:null};
   }else{
    const result=gate.complete(pumped,expected);evaluated++;if(result.eligible)candidates++;
    bucket(strictStates,result.strict.state);bucket(modelStates,result.model.status);
    decision={index,witnessSha256:snapshot.bodySha256,policy:'evaluated',strictState:result.strict.state,strictReason:result.strict.reason,modelState:result.model.status,modelReason:result.model.reason,eligible:result.eligible,candidate:result.candidate,retireRequired:result.retireRequired,nativeQualified:false,physicalAccuracy:null};
    if(result.retireRequired){retired=true;retireIndex=index;}
   }
   decision=frozenCopy(decision);decisions.push(decision);await input.onDecision?.(decision);
   const candidate=decision.candidate as {xM:number;yM:number;upM:number}|null;
   need(!decision.eligible||candidate!==null&&[candidate.xM,candidate.yM,candidate.upM].every(Number.isFinite),'eligible-actual-candidate-required');
   samples.push({index,sourceNs:f.source_ns,consumedNs:consumed,sourceClock:String(raw.context.source_clock),clockEpoch:String(raw.context.clock_epoch),frameEpoch:String(raw.context.frame_epoch),ownerKey:canonical({context:raw.context,registration:raw.registration}),eligible:decision.eligible,qualification:decision.eligible?'initial':'none',status:decision.policy==='retired'?'policy-retired':decision.eligible?'conditional':decision.strictState,reason:decision.modelReason,position:decision.eligible&&candidate?[candidate.xM,candidate.yM,candidate.upM]:null,receiptSteadyNs:String(verified.receipt_steady_ns),emissionSteadyNs:String(verified.emission_steady_ns)});
   // This callback may write PRIVATE partial rows only. It is not a completion
   // seal: all601 current proofs + actual final retirement must still succeed.
   await input.onRawVerified?.(frozenCopy({index,diagnosticOutput:verified,nativeContext:raw.context,registration:raw.registration,policyDecision:decision}));
  }
  let nativeClosed=false;
  if(limit===601){
   const actualClose=await action('close');raw.close(actualClose);nativeClosed=true;
   // Full close belongs only to a cursor that actually checked the full run.
   // The earlier-retired policy cursor is not falsely advanced or recreated.
   if(!retired){gate.close(actualClose);policyClosed=true;}
   const footer=await next();need(footer.protocol==='walkthu-gnu-native-frontend-v2-consumer/v1'&&footer.status==='completed-ABI-calls-only'&&footer.submitted_frames===601&&footer.Android_executed===false&&footer.native_qualified===false,'complete-actual601-footer');
   need((await iterator.next()).done,'no-extra-or-unaccounted-protocol-record');
  }
  need(raw.count()===limit&&evaluated+retiredRows===limit,'all-current-raw-and-policy-denominators');
  const scope={source_clock:raw.context.source_clock,clock_epoch:raw.context.clock_epoch,frame_epoch:raw.context.frame_epoch,
   artifact_sha256:raw.context.artifact_sha256,calibration_sha256:raw.context.calibration_sha256,config_sha256:raw.context.config_sha256,
   processing_sha256:raw.context.processing_implementation_sha256};
  return {decisions,samples,scope:frozenCopy(scope),summary:{schema:'walkthu-GNU-v2-frontend-sealed-AND/v1',frames:limit,rawCurrentProofVerified:raw.count(),independentPrebackendWitnesses:limit,
    policyEvaluated:evaluated,policyRetiredRows:retiredRows,policyRetired:retired,retireIndex,candidates,
    strictStates,modelStates,nativeFullRetirementVerified:nativeClosed,policyFullRetirementVerified:policyClosed,
    retiredPolicyFullCloseSkipped:retired&&nativeClosed,sourceOrderedOfflineReplay:true,sourcePacedTimingQualified:false,
    nativeQualified:false,physicalAccuracy:null,fullRank:null,walkingHeading:null,sameWorldRecoveryQualified:false,
    estimatorExecution:false,GTRead:false}};
 }finally{await iterator.return?.();}
}

export const sameDecisions=(a:readonly SavedDecision[],b:readonly SavedDecision[])=>canonical(a)===canonical(b);

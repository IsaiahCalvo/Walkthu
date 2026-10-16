// SPDX-License-Identifier: MIT
// Experimental proposal only. The strict provider and its AND candidate are never revived.
import { createBasaltProviderState, BASALT_LINEAGE_POLICY } from '/workspace/scratch/indoor-basalt-geometric-residual-observer/experiments/basalt-certified-continuity/positive-source';
import { createBasaltGeometricQuality } from './geometric-quality';
import {createCertificateReader,canonical} from '/workspace/scratch/indoor-basalt-geometric-residual-observer/experiments/basalt-certified-continuity/certificate';
import { copyOwned, clock, need } from '/workspace/scratch/indoor-basalt-geometric-residual-observer/packages/shared/src/indoor/basalt-geometric-quality-packet';
export const CERTIFIED_CONTINUITY_POLICY = Object.freeze({ version:'source-certified-surviving-host-continuity-v2', maximumGapNs:'1000000000', futureHealthyEmissions:4, minimumHostIdentities:8, postMaximumPx:1 });
const intersect=(a:Set<string>,b:Set<string>)=>new Set([...a].filter(k=>b.has(k)));
function support(output:any):Set<string> {
  const observer=output.source_support_observer,p=output.current_observation_reprojection;
  const key=(k:any)=>[k.camera,k.internal_lmdb_id,k.host_source_ns,k.host_camera].join(':');
  const pre=new Set<string>(observer.graph_before.observation_keys.map(key));
  const mature=new Set<string>(observer.graph_after.observation_keys.map(key).filter((k:string)=>pre.has(k)));
  const post=new Set<string>(p.post.keys.filter((k:any)=>k.host_kind===2&&k.associated&&k.stored_current&&k.status==='finite-residual'&&k.norm_px<=1).map((k:any)=>[k.camera,k.id,k.host_source_ns,k.host_camera].join(':')));
  return intersect(mature,post);
}
const unique=(keys:Set<string>)=>new Set([...keys].map(k=>k.slice(k.indexOf(':')+1))).size;
/** All context/declarations must come from independently owned loader/transport/profile state.
 * Source-owned trial evidence is checked on every frame. Reentry is a separate
 * opt-in software result and never revives the old provider's AND output.
 */
export function createCertifiedContinuityPolicy(contextInput:any,providerOwnerInput:any,admissionInput:any,optionsInput:any={}) {
  const c:any=copyOwned(contextInput),owner:any=copyOwned(providerOwnerInput),options:any=copyOwned(optionsInput);
  const enabled=options.enabled===true;
  let certificate:any=null,admissionFailure:string|null=null;
  try {certificate=createCertificateReader(admissionInput,c);}catch(error){admissionFailure=error instanceof Error?error.message:'invalid-admission';}
  const oldGeometry=createBasaltGeometricQuality(c,{enabled,providerOwner:owner});
  const declaration={...owner,lineagePolicy:BASALT_LINEAGE_POLICY,allowUnmeasuredExperimentalModel:true,allowConfiguredGravityZUpAssumption:true};
  const prospective=createBasaltProviderState({sourceClock:c.source_clock,clockEpoch:c.clock_epoch,frameEpoch:c.frame_epoch,worldEpoch:owner.worldEpoch,reactorHandle:c.reactor_handle,artifactSha256:c.artifact_sha256},declaration,c.artifact_sha256);
  let fatal:string|null=null,armed=false,gapStart:bigint|null=null,history:Array<Set<string>>=[],anchor=new Set<string>(),future=0,closed=false;
  let lastHealthy:bigint|null=null;
  let currentCertificateVerified=false,reentered=false,lastTarget:bigint|null=null;
  function result(status:string,reason:string,strictAnd:any=null,proposal:any=null){return {
    schema:'walkthu-basalt-surviving-host-continuity-consumer-v2',policyVersion:CERTIFIED_CONTINUITY_POLICY.version,status,reason,
    candidate:status==='initial'?strictAnd?.candidate??null:null,eligible:status==='initial'&&(strictAnd?.eligible??false),unchangedStrictAnd:strictAnd,
    conditionalCertifiedReentryCandidate:proposal,isExistingStrictProviderCandidate:false,
    gapStartNs:gapStart?.toString()??null,futureHealthyEmissions:future,remainingAnchorHostIdentities:unique(anchor),
    sameWorldRecoveryQualified:false,physicalAccuracy:null,nativeQualified:false,defaultsChanged:false,
    producerAdmissionAvailable:certificate!==null,sourceCertifiedTrialContinuity:currentCertificateVerified,fullFrameRollback:false,
    sourceCertificateIsPhysicalRecoveryProof:false,
  };}
  function fail(reason:string,strictAnd:any=null){fatal=reason;return result('fatal',reason,strictAnd);}
  return Object.freeze({close(){closed=true;oldGeometry.close();prospective.lose('owner-closed');},accept(input:any){
    if(!enabled)return result('disabled','explicit-opt-in-required');
    currentCertificateVerified=false;
    if(closed||fatal)return result('fatal',fatal??'owner-closed');
    if(!certificate)return result('unknown','producer-admission-unavailable:'+admissionFailure);
    let and:any=null;
    try {
      const v:any=copyOwned(input);
      need(canonical(v.currentContext)===canonical(c)&&canonical(v.currentProviderOwner)===canonical(owner),'independent-current-owner-world-profile-context-changed');
      const i=v.currentInput,d=v.diagnosticOutput;need(i&&d,'missing-current-input-or-emission');
      certificate.accept(v,v.currentAdmission);currentCertificateVerified=true;
      const target=clock(i.target_ns);need(lastTarget===null||target>lastTarget,'duplicate-or-reversed-target');lastTarget=target;
      and=oldGeometry.accept({packet:d.current_observation_reprojection??null,diagnosticOutput:d,currentInput:i,providerResult:v.providerResult});
      const positive=prospective.accept({diagnosticOutput:d,expectedCaptureId:i.capture_id,expectedTargetNs:i.target_ns});
      if(positive.state==='lost')return fail('positive-gate:'+positive.reason,and);
      if(and.modelLostForOwner)return fail('prior-geometric-support-loss',and);
      if(and.status==='failed')return fail('geometry-contract:'+and.reason,and);
      if(and.status==='incompatible'&&(armed||gapStart!==null))return fail('geometric-support-loss:'+and.reason,and);
      const soft=positive.reason==='certificate-gated-optimizer-gap-no-pose';
      if(armed&&!soft&&gapStart===null&&!reentered&&v.providerResult?.state==='lost')return fail('unexplained-strict-provider-loss',and);
      if(gapStart!==null&&target-gapStart>BigInt(CERTIFIED_CONTINUITY_POLICY.maximumGapNs))return fail('source-gap-exceeds1000ms',and);
      if(soft){
        if(!armed){history=[];return result('unknown','startup-optimizer-not-converged-no-pose',and);}
        if(and.status!=='compatible')return fail('gap-geometric-accounting-unavailable:'+and.reason,and);
        if(gapStart===null){need(lastHealthy!==null,'missing-pre-gap-qualified-target');gapStart=lastHealthy;}
        anchor=intersect(anchor,support(d));if(unique(anchor)<8)return fail('pre-gap-host-lineage-lost',and);
        history=[];future=0;
        return result('unknown','optimizer-not-converged-no-pose',and);
      }
      if(gapStart!==null&&and.status!=='compatible')return fail('reentry-geometric-accounting-unavailable:'+and.reason,and);
      if(gapStart!==null&&positive.reason!=='qualifying-current-graph-lineage'&&positive.state!=='conditional')return fail('reentry-positive-gate:'+positive.reason,and);
      if(and.status!=='compatible'){
        // Startup missing/warming evidence may wait; after activation only a solver failure is a soft gap.
        if(armed)return fail('non-solver-evidence-gap:'+and.reason,and);
        if(and.reason==='warming-model-support-lineage'){history.push(support(d));history=history.slice(-4);}
        else history=[];
        return result('unknown','awaiting-complete-geometric-and-positive-evidence',and);
      }
      const now=support(d);history.push(now);history=history.slice(-4);
      const chain=history.reduce((a,b)=>intersect(a,b),new Set(now));
      if(gapStart!==null){
        anchor=intersect(anchor,now);if(unique(anchor)<8)return fail('pre-gap-host-lineage-lost',and);
        future=Math.min(4,future+1);
        if(future<4||positive.state!=='conditional'||history.length<4||unique(chain)<8)return result('unknown','four-future-healthy-emissions-required',and);
        const proposal={...positive.candidate,qualification:'conditional-source-certified-trial-reentry',sameWorldRecoveryQualified:false,physicalAccuracy:null,notExistingProviderEligibility:true,strictProviderState:v.providerResult.state,sourceGapNs:(target-gapStart).toString(),futureHealthyEmissions:future,continuousPreGapHostIdentities:unique(anchor)};
        const out=result('conditional-reentry','source-certified-trial-continuity-not-physical-recovery',and,proposal);gapStart=null;reentered=true;anchor=chain;lastHealthy=target;return out;
      }
      if(positive.state==='conditional'&&history.length===4&&unique(chain)>=8&&(reentered||and.eligible===true)){armed=true;anchor=chain;lastHealthy=target;return reentered?result('conditional-reentry','ongoing-source-certified-context-not-physical-recovery',and,{...positive.candidate,qualification:'conditional-source-certified-trial-reentry',sameWorldRecoveryQualified:false,notExistingProviderEligibility:true}):result('initial','unchanged-initial-provider-AND',and);}
      return result('unknown','warming-complete-joint-lineage',and);
    } catch(error){return fail('contract-invalid:'+(error instanceof Error?error.message:'invalid-input'),and);}
  }});
}

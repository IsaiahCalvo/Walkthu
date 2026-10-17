// SPDX-License-Identifier: MIT
// New opt-in policy, separate from unchanged strict verdict. No auto-reentry or app default.
import {copyOwned,object,need,integer,clock,type JsonRecord} from '../../../packages/shared/src/indoor/basalt-geometric-quality-packet';
import {createBasaltProviderState,type BasaltProviderOwner,type BasaltExperimentalDeclaration} from '../strict-provider';
import {createAcceptedBudgetProviderState,type BasaltProviderResult,type BasaltConditionalCandidate} from './provider';
import {createSurvivingHostModelQuality,type BasaltGeometricCurrentInput,type BasaltGeometricQualityResult} from './model-quality';
import {POLICY,createOwnedOptimizerProof,freeze,same,SOFTWARE} from './proof';
export {POLICY,BASIS,SOFTWARE} from './proof';
export type PolicyOptions=Readonly<{enabled?:boolean;policy:typeof POLICY;owner:BasaltProviderOwner;declaration:BasaltExperimentalDeclaration;admission:unknown;files:unknown;processing:unknown;software:unknown;expectedMaximumIndex:7|15;isCurrent:()=>boolean;crypto?:Crypto}>;
export type PolicyResult=Readonly<{policy:typeof POLICY;state:'waiting'|'conditional'|'lost';reason:string;candidate:BasaltConditionalCandidate|null;strictVerdict:ReturnType<ReturnType<typeof createBasaltProviderState>['accept']>|null;policyVerdict:BasaltProviderResult|null;modelQuality:BasaltGeometricQualityResult|null;resetRequired:boolean;nativeQualified:false;physicalAccuracy:null;conditioning:null;automaticReentry:false}>;
export async function createAcceptedBudgetPolicy(options:PolicyOptions){
 need(typeof options.isCurrent==='function','independent-current-owner-required');let retired=false,ever=false,sequence=-1;const ownerCheck=options.isCurrent;
 const live=()=>{try{return !retired&&ownerCheck()===true;}catch{return false;}};
 const result=(state:PolicyResult['state'],reason:string,strictVerdict:PolicyResult['strictVerdict']=null,policyVerdict:BasaltProviderResult|null=null,modelQuality:BasaltGeometricQualityResult|null=null):PolicyResult=>freeze({policy:POLICY,state,reason,candidate:state==='conditional'?modelQuality?.candidate??null:null,strictVerdict,policyVerdict,modelQuality,resetRequired:state==='lost',nativeQualified:false,physicalAccuracy:null,conditioning:null,automaticReentry:false});
 if(options.enabled!==true||options.admission==null||options.files==null){const why=options.enabled!==true?'explicit-policy-opt-in-required':'owned-create-or-files-unavailable';return Object.freeze({accept(_input:unknown){return result(retired?'lost':'waiting',retired?'owner-closed':why);},close(){retired=true;},snapshot:()=>result(retired?'lost':'waiting',why)});}
 need(options.policy===POLICY&&live(),'explicit-current-versioned-policy');const owner=copyOwned(options.owner),declaration=copyOwned(options.declaration);need(owner.artifactSha256===SOFTWARE.moduleSha256&&owner.worldEpoch===owner.frameEpoch,'current-actual-module-and-world');
 const scope={source_clock:owner.sourceClock,clock_epoch:owner.clockEpoch,frame_epoch:owner.frameEpoch};const proof=await createOwnedOptimizerProof({admission:options.admission,files:options.files,processing:options.processing,software:options.software,expectedMaximumIndex:options.expectedMaximumIndex,scope,isCurrent:live,crypto:options.crypto});
 need(proof.registration.handle===owner.reactorHandle&&declaration.profileRestartKey===proof.context.profile_restart_key,'owned-provider-create-profile');
 const strict=createBasaltProviderState(owner,declaration),provider=createAcceptedBudgetProviderState(owner,declaration,proof),c=proof.context,r=proof.registration;
 const quality=createSurvivingHostModelQuality({owner_token:c.module_instance_token,artifact_sha256:c.module_sha256,calibration_sha256:c.calibration_sha256,config_sha256:c.config_sha256,image_processing_identity:c.image_processing_identity,...scope,local_instance_epoch:r.observer_local_instance_epoch,diagnostic_owner_epoch:r.diagnostic_owner_epoch,reactor_handle:r.handle,restart_key:r.restart_key,camera_resolutions:proof.resolutions},{enabled:true,providerOwner:{worldEpoch:owner.worldEpoch,profileId:declaration.profileId,profileRestartKey:declaration.profileRestartKey,coordinateBasis:'Basalt-world-XY-and-positive-Z-from-configured-gravity-model',lineagePolicy:declaration.lineagePolicy}});
 let last=result('waiting','awaiting-current-owned-emission');const retire=()=>{retired=true;quality.close();};
 return Object.freeze({
  /** Live caller snapshots actual incoming keys BEFORE ABI and supplies fulfilled
   * consumed time AFTER its real interpolation mirror commits. Saved replay uses
   * the exact retained input/features and fulfilled output, never GT or later rows. */
  accept(input:unknown):PolicyResult{
   if(!live()){retire();return last=result('lost',last.state==='lost'?last.reason:'owner-retired');}
   let old:PolicyResult['strictVerdict']=last.strictVerdict,own:BasaltProviderResult|null=last.policyVerdict;
   try{
    const v=object(copyOwned(input),'diagnosticOutput currentInput'),d=object(v.diagnosticOutput),now=object(v.currentInput);const before=JSON.stringify(d);
    const args={diagnosticOutput:d,expectedCaptureId:now.capture_id,expectedTargetNs:now.target_ns};old=strict.accept(args);
    need(now.owner_token===c.module_instance_token&&integer(now.capture_sequence)===sequence+1,'independent-current-owner-sequence');for(const k of ['source_clock','clock_epoch','frame_epoch'])need(now[k]===scope[k as keyof typeof scope],'independent-current-scope');
    need(now.target_ns===d.target_ns&&now.capture_id===d.capture_id&&now.consumed_raw_imu_ns===d.consumed_imu_ns,'actual-current-input-consumed-binding');
    need(clock(d.solver_continuity?.frame_sequence)===BigInt(sequence+2),'actual-continuity-frame-sequence');
    own=provider.accept(args);sequence++;
    const q=quality.accept({packet:d.current_observation_reprojection??null,diagnosticOutput:d,currentInput:now as BasaltGeometricCurrentInput,providerResult:own});
    need(JSON.stringify(d)===before,'original-packet-never-rewritten');
    if(own.state==='lost'||q.status==='failed'||q.status==='incompatible'||(ever&&!q.eligible)){retire();return last=result('lost',own.state==='lost'?own.reason:q.reason,old,own,q);}
    if(q.eligible){ever=true;return last=result('conditional','all-current-policy-and-model-gates-admitted',old,own,q);}
    return last=result('waiting',own.reason==='optimizer-ineligible-current-source'?own.reason:q.reason??own.reason,old,own,q);
   }catch(error){retire();return last=result('lost',error instanceof Error?error.message:'invalid-current-emission',old,own);}
  },
  close(){retire();last=result('lost','owner-closed',last.strictVerdict,last.policyVerdict,last.modelQuality);},snapshot:()=>last,
 });
}

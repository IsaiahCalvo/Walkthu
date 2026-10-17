// SPDX-License-Identifier: MIT
// V2 separates mandatory source validity from conditional admission; no packet rewrite.
import {createOwnedOptimizerProof as createV1,freeze,type OptimizerEvidence as V1Evidence,type OwnedOptimizerProof as V1Proof} from '../proof';
import {object,need,integer,type JsonRecord} from '../../../packages/shared/src/indoor/basalt-geometric-quality-packet';
export {SOFTWARE,canonical,freeze,same} from '../proof';
export const POLICY='walkthu-all-accepted-exact-budget-and-surviving-hosts/v2' as const;
export const BASIS='explicit-unmeasured-Basalt-all-accepted-exact-budget-and-current-graph-lineage/v2' as const;
export type OptimizerEvidence=Readonly<Omit<V1Evidence,'policy'>&{policy:typeof POLICY}>;
export type OwnedOptimizerProof=Readonly<Omit<V1Proof,'optimizer'>&{optimizer:(d:JsonRecord,iterations:number,rejected:number,converged:boolean,terminated:boolean,sourceReason:string,linearizations:unknown[])=>OptimizerEvidence|null}>;
export async function createOwnedOptimizerProof(input:Parameters<typeof createV1>[0]):Promise<OwnedOptimizerProof>{
 const base=await createV1(input),maximumAttempts=input.expectedMaximumIndex+1;
 const checkCurrent=(d:JsonRecord,target:string,capture:string)=>{
  base.checkCurrent(d,target,capture);
  const q=object(d.solver_continuity),o=object(d.source_support_observer),begin=object(o.optimizer_begin);
  if(begin.attempted===false){for(const k of ['backup_trials','accepted_trials','restore_returned_trials','exact_public_state_equal_restores'])need(integer(q[k],64)===0,'warmup-has-no-trial-accounting');}
 };
 const optimizer:OwnedOptimizerProof['optimizer']=(d,iterations,rejected,converged,terminated,sourceReason,linearizations)=>{
  const q=object(d.solver_continuity);need(integer(iterations,maximumAttempts)>0&&integer(rejected,iterations)<=iterations,'owned-config-budget-counter');
  need(typeof converged==='boolean'&&typeof terminated==='boolean'&&sourceReason==='','valid-empty-reason-source-finish');
  for(const k of ['backup_trials','accepted_trials','restore_returned_trials','exact_public_state_equal_restores'])integer(q[k],64);
  need(q.backup_trials===iterations&&q.accepted_trials===iterations-rejected&&q.restore_returned_trials===rejected&&q.exact_public_state_equal_restores===rejected,'actual-trial-and-public-restore-accounting');
  need(Array.isArray(linearizations)&&linearizations.length>0&&linearizations.length<=iterations,'complete-bounded-actual-linearizations');
  let previous=-1;for(const value of linearizations){const row=object(value),i=integer(row.iteration,iterations-1);need((previous>=0||i===0)&&i>previous&&row.numerically_valid===true&&typeof row.linearization_error==='number'&&Number.isFinite(row.linearization_error),'valid-ordered-actual-linearizations');previous=i;}
  if(rejected===0)need(linearizations.length===iterations&&linearizations.every((v,i)=>object(v).iteration===i),'complete-zero-reject-linearizations');
  if(converged)need(terminated&&rejected<iterations,'actual-source-tolerance-convergence');
  else need(!terminated&&iterations===maximumAttempts,'actual-unterminated-configured-budget-exit');
  // All validity/accounting checks above remain mandatory even for low visual support.
  // A well-formed rejected budget exit has no admission evidence. Provider.unsupported
  // resets its lineage while waiting, or loses permanently after any candidate.
  if(!converged&&rejected!==0)return null;
  return freeze({policy:POLICY,solverClass:converged?'source-tolerance-converged':'all-accepted-exact-budget',rawConverged:converged,rawTerminated:terminated,configuredMaximumIndex:input.expectedMaximumIndex,maximumAttempts:maximumAttempts as 8|16,configSha256:base.context.config_sha256,attempts:iterations,acceptedAttempts:iterations-rejected,rejectedAttempts:rejected,allLinearizationsNumericallyValid:true,conditioning:null,fullRank:null,allTrialCostsFinite:null,finalRetainedCost:null,physicalAccuracy:null});
 };
 return freeze({...base,checkCurrent,optimizer});
}

// SPDX-License-Identifier: MIT
// Retirement evidence only. Never calls a host or changes runtime eligibility.
export function retirementAccepted(d,{name,sourceRejected,emitted,candidates,owners}={}){
 const fail=reason=>({accepted:false,reason});
 if(!['empty','frozen'].includes(name)||sourceRejected!==1||candidates!==0||emitted!==(name==='empty'?0:1))return fail('exact-negative-outcome-required');
 if(d?.disposed!==true||d.frontendRetirement?.before!=='active'||d.frontendRetirement?.after!=='disposed'||d.frontendRetirement?.noPoisonedAbiReentry!==true)return fail('actual-frontend-retirement-required');
 const b=d.hostRetirement;
 if(!b||b.poisonedAbiReentry!==false||b.workerTerminationRequired!==true)return fail('backend-no-reentry-and-termination-contract-required');
 const normal=b.beforeState==='active'&&b.afterState==='disposed'&&b.activeFinished===true&&b.reason===null;
 const poison=b.beforeState==='poisoned'&&b.afterState==='poisoned'&&b.activeFinished===false&&b.reason==='source-failure-reset-required';
 if(!normal&&!poison)return fail('exact-normal-or-source-rejected-poison-retirement-required');
 if(!Array.isArray(owners)||owners.length!==1||owners.some(o=>o?.terminationRequested!==true||o?.exitObserved!==true||!Number.isInteger(o.exitCode)||![0,1].includes(o.exitCode)))return fail('actual-single-worker-termination-and-exit-required');
 return{accepted:true,reason:normal?'normal-retirement-and-owned-exit':'source-rejected-poison-no-ABI-reentry-and-owned-exit'};
}

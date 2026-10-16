// SPDX-License-Identifier: MIT
// Always attempt all owned cleanup; a rejected step cannot become a passing case.
export async function settleOwnedCleanup(operations){
 const results=[];
 for(const[name,operation]of operations){
  try{await operation();results.push({name,status:'fulfilled'});}
  catch(error){results.push({name,status:'failed',reason:String(error?.message??error).slice(0,256)});}
 }
 return Object.freeze({ok:results.every(row=>row.status==='fulfilled'),results:Object.freeze(results.map(Object.freeze))});
}

export function finalCaseOutcome(checksPassed,cleanup,owners){
 const strictCleanup=cleanup?.ok===true&&owners.disposal?.disposed===true&&owners.retirement?.abiDisposalConfirmed===true&&owners.retirement?.workerTerminationRequested===true&&owners.sourceWorkerTerminated===true&&owners.browserContextClosed===true&&owners.remainingOwnedWork===0;
 return Object.freeze({strictCleanup,status:checksPassed===true&&strictCleanup?'passed':'failed'});
}

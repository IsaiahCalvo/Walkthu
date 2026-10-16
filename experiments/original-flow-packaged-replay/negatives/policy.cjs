// SPDX-License-Identifier: MIT
function admitNegativePlan(plan){
 if(plan?.selection!=='provided-public-fixed-negatives/v1'||JSON.stringify(plan.counts)!=='{"empty":1,"frozen":2}'||plan.expectedTransactions!==3||plan.whole_s!==120||plan.execution_s!==90||plan.GTRead!==false||plan.nativeQualified!==false||plan.maxIterationsConfigValue!==7||plan.resolution?.join()!=='240,240'||plan.sourceProfile!=='providedDS; noAndroid source/model facts')throw Error('fixed-public-negatives-only');
 return Object.freeze({empty:1,frozen:2});
}
module.exports={admitNegativePlan};

// SPDX-License-Identifier: MIT
// Operational retirement alone is never an ordinary usable-processing pass.
export function assessRealtimeCase(entry,spec,plan){
 const common=entry.strictCleanup===true&&entry.withdrawn===true&&!entry.rawOutputFailed&&!entry.producerError&&!entry.sourceTransportError&&entry.pageErrors.length===0;
 if(spec.holdProcessorReturnMs)return Object.freeze({checksPassed:common&&entry.completedWorkerFrames>=1&&entry.heldOnce===true&&entry.retiredBeforeHold===false&&entry.retired===true&&entry.retirementObservedMs>=entry.holdBeganMs,outcome:'held-falsifier-unknown-with-observed-retirement',usableSteadyProcessing:false,causalClaim:'reported-guards-only-not-proven-camera-gap-causation'});
 const usable=entry.sourceStopReason==='authored-five-second-production-complete'&&entry.productionMs>=plan.productionMsPerCase&&entry.completedWorkerFrames>=plan.minimumCompletedFramesPerOrdinaryCase&&entry.retired===false&&entry.flowAtProductionEnd?.phase==='ready'&&entry.sourceErrorsAtProductionEnd===0;
 return Object.freeze({checksPassed:common&&usable,outcome:usable?'completed-usable-authored-processing-quality-unknown':'failed-authored-usable-processing-budget',usableSteadyProcessing:common&&usable,causalClaim:null});
}

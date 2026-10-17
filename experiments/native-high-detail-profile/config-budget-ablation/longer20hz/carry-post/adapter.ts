// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import {evaluateSchedule as originalFixed,type Sample,type PublicContext} from '../v2-post/snapshot/experiments/basalt-accepted-budget-policy/v2/usability';
import {evaluate as originalReadiness,type Options,type Sample as ReadySample} from '../v2-post/snapshot/experiments/basalt-accepted-budget-policy/v2/readiness/evaluator';
import {canonical} from '../v2-post/snapshot/experiments/basalt-accepted-budget-policy/v2/proof';
import {evaluateSchedule} from './fixed';
import {evaluate} from './readiness';
import {createCarryObserver,type EventArm} from './observer';

/** Exact existing source→authored receipt fixture adapter, not a clock mapping. */
export const readySamples=(samples:readonly Sample[],context:PublicContext):ReadySample[]=>samples.map(s=>{
  const c=s.candidate;return {index:s.index,sourceNs:s.targetNs,consumedNs:s.source.consumedNs,
    sourceClock:s.source.sourceClock,clockEpoch:s.source.clockEpoch,frameEpoch:s.source.frameEpoch,
    ownerKey:canonical(context),eligible:c!==null,qualification:c?'initial':'none',status:s.state,reason:s.reason,
    position:c?[c.xM,c.yM,c.upM]:null,receiptSteadyNs:s.source.receiptSteadyNs,emissionSteadyNs:s.source.emissionSteadyNs};
});
export function carryFixed(samples:readonly Sample[],context:PublicContext,schedule:readonly number[],arm:EventArm){
  const observer=createCarryObserver(samples,context,arm,'public-synthetic-registration-availability');
  const engine=evaluateSchedule(samples,schedule,observer.hooks);
  assert.deepEqual(engine,originalFixed(samples,schedule),'every-fixed-engine-and-fix-record-unchanged');
  return {engine,records:observer.records,summary:observer.summary()};
}
export function carryReadiness(samples:readonly Sample[],context:PublicContext,variant:Options['variant'],arm:EventArm){
  const observer=createCarryObserver(samples,context,arm,'readiness-assisted-synthetic-registration'),input=readySamples(samples,context);
  const engine=evaluate(input,{minimumChordM:.5,variant},observer.hooks);
  assert.deepEqual(engine,originalReadiness(input,{minimumChordM:.5,variant}),'every-readiness-engine-and-fix-record-unchanged');
  return {engine,records:observer.records,summary:observer.summary()};
}

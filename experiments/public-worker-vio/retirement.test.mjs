// Authored UNRUN ownership tests with an explicit fake host; never a VIO/runtime candidate.
import test from 'node:test';import assert from 'node:assert/strict';import {retireReactor}from './retirement.mjs';
const snap=(state,reason=null)=>({state,reason,qualification:false,sourceToHostMapping:null});
test('actual host poisoned contract never calls finish or ABI destroy; worker termination remains required',()=>{
 let calls=0;const state=snap('poisoned','source-failure-reset-required');
 const session={snapshot:()=>state,call:()=>{throw Error('forbidden-ABI')},dispose:()=>{calls++;return{disposed:true,response:null,...state}}};
 const w=retireReactor(session,{expectedSourceRejection:true,finish:()=>{throw Error('forbidden-finish')}});
 assert.equal(calls,1);assert.equal(w.afterState,'poisoned');assert.equal(w.poisonedAbiReentry,false);assert.equal(w.workerTerminationRequired,true);
});
test('active lifecycle finishes then actual host.dispose owns normal destruction',()=>{
 const actions=[];let state=snap('active');const session={snapshot:()=>state,dispose:()=>{actions.push('host-dispose');state=snap('disposed');return{disposed:true,response:{status:'destroyed'},...state}}};
 const w=retireReactor(session,{expectedSourceRejection:false,finish:()=>{actions.push('finish');return{status:'finished'}}});
 assert.deepEqual(actions,['finish','host-dispose']);assert.equal(w.activeFinished,true);assert.equal(w.afterState,'disposed');
});
test('missing or contradictory poisoned source-rejection witness cannot be relabelled cleanup success',()=>{
 for(const state of[snap('active'),snap('poisoned','other-failure')]){
  const session={snapshot:()=>state,dispose:()=>{throw Error('must-not-dispose-before-witness')}};
  assert.throws(()=>retireReactor(session,{expectedSourceRejection:true,finish:()=>{throw Error('must-not-finish')}}),/poison-witness/);
 }
});
test('poisoned host cannot return an ABI response, become active or silently change its terminal reason',()=>{
 for(const patch of[{response:{status:'destroyed'}},{state:'active'},{reason:'rewritten'}]){
  const before=snap('poisoned','source-failure-reset-required');let after=before;
  const session={snapshot:()=>after,dispose:()=>{after={...before,...patch};return{disposed:true,response:null,...after}}};
  assert.throws(()=>retireReactor(session,{expectedSourceRejection:true,finish:()=>{throw Error('forbidden')}}),/attested/);
 }
});

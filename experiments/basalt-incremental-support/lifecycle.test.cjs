// Mechanical controller tests only; fake ACKs do not execute/qualify Basalt.
const {test}=require('node:test'),assert=require('node:assert/strict');
const {freshOwners}=require('./lifecycle.cjs');
const metadata={source_clock:'authored',clock_epoch:'a',frame_epoch:'w',qualification:'authored-simulation-only'};
const events=[{type:'camera'},{type:'imu'},{type:'imu',neverRead:true}];
const command=event=>{if(event.neverRead)throw Error('future-input-read');return {action:event.type};};
function transport(stale=false,mutates=false) {
  let owner=0,scope=null,pending=false,ready=false,old=null;
  return async input=>{
    if(input.action==='create'){owner++;scope=input;return {status:'created',handle:owner};}
    if(input.action==='destroy'){if(mutates)old.source_support_observer.local_instance_epoch='0';return {status:'destroyed'};}
    if(input.action==='camera'){pending=true;return {status:'accepted-camera'};}
    if(input.action==='imu'){ready=true;return {status:'accepted-imu'};}
    if(input.action==='pump'){
      if(!pending||!ready){ready=false;return {status:'waiting-imu'};}
      pending=false;ready=false;
      old={source_support_observer:{reactor_handle:owner,local_instance_epoch:String(stale?1:owner)},frame_epoch:scope.frame_epoch};
      return {status:'emitted',diagnostic_output:old};
    }
    throw Error('unexpected-command');
  };
}
test('fresh controller stops at first actual emission, then uses a fresh owner',async()=>{
  const result=await freshOwners(metadata,events,transport(),command);assert.equal(result.actual_emissions,2);assert.equal(result.passed,true);
});
test('recycled epoch and post-destroy mutation are rejected',async()=>{
  await assert.rejects(freshOwners(metadata,events,transport(true),command),/stale-owner/);
  await assert.rejects(freshOwners(metadata,events,transport(false,true),command),/snapshot-mutated/);
});

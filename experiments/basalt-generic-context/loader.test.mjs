// MIT. Authored loader seams only; no WASM, estimator, camera, or dataset.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto, createHash} from 'node:crypto';
import {createOwnedGenericLoader} from './loader.mjs';
import {genericArtifacts,genericRuntimeReady} from './registry.mjs';
const sha = value => createHash('sha256').update(value).digest('hex');
const bytes = value => new TextEncoder().encode(value);
const deferred = () => { let resolve; const promise = new Promise(r => {resolve=r;}); return {promise,resolve}; };
function fixture(change = {}) {
  const module = bytes('AUTHORED NOT WASM'), host = bytes('AUTHORED NOT EXECUTABLE HOST');
  const pin = {moduleSha256:sha(module),hostSha256:sha(host),contextProtocol:'basalt-owned-model-context-v1',qualified:true,qualificationReceiptSha256:sha('AUTHORED NOT AN ACTUAL QUALIFICATION RECEIPT'),processing:{'authored-gray8-v1':sha('AUTHORED NOT ACTUAL PROCESSOR CODE')}};
  const registry = {authored:pin};
  const calls = [], mounts = [], sessions = [];
  const loader = createOwnedGenericLoader({registry, crypto:webcrypto,
    readArtifact:change.readArtifact ?? (async (_id,kind) => (kind==='module'?module:host)),
    instantiateVerified:async payload => {
      mounts.push(payload);
      const context = JSON.parse(payload.files['generic-context.json']);
      let registration, sequence=0, disposed=0;
      const session = {get disposed(){return disposed;},dispose(){disposed++;return {disposed:true};},call(input){
        calls.push(input);
        if (input.action==='create') {
          registration = {contract:'basalt-trial-continuity-registration-v1',complete:true,
            frame_sequence_at_registration:0,initialization_count:1,world_establishment_count:0,
            engine_generation:'1',source_owned_engine_generation:'1',world_generation:'1',
            observer_local_instance_epoch:'1',diagnostic_owner_epoch:'1',handle:1,
            source_clock:input.source_clock,clock_epoch:input.clock_epoch,frame_epoch:input.frame_epoch,
            context:{calibration_sha256:context.calibration_sha256,config_sha256:context.config_sha256,image_processing_identity:context.image_processing_identity},
            restart_key:input.frame_epoch+':1',physical_same_world:null};
          return change.created?.({context,registration}) ?? {status:'created',handle:1,generic_context:context,continuity_registration:registration};
        }
        if (input.action==='pump') return {status:'emitted',diagnostic_output:change.output?.({context,registration,sequence:++sequence}) ?? {
          generic_context:context,solver_continuity:{complete:true,registration,frame_sequence:String(++sequence)}}};
        return {status:input.action==='finish'?'finished':input.action==='imu'?'accepted-imu':'accepted-camera'};
      }};
      sessions.push(session);
      if (change.instantiate) return change.instantiate(session);
      return session;
    },
  });
  const owner = {};
  const request = () => ({artifactId:'authored',owner,scope:{source_clock:'authored-ns',clock_epoch:'authored-clock',frame_epoch:'authored-world'},
    profile:{files:{'calibration.json':' {"authored":1}\n','config.json':'{"authored":2}\n'},imageProcessingIdentity:'authored-gray8-v1',restartKey:'authored-profile-v1'}});
  return {loader,owner,request,registry,module,host,calls,mounts,sessions};
}
test('production registry is empty/not ready, digest-shaped packet does not install an artifact',async()=>{
  assert.equal(genericRuntimeReady,false);assert.deepEqual(genericArtifacts,{});
  const f=fixture();await assert.rejects(f.loader.open({...f.request(),artifactId:'unregistered',moduleSha256:'a'.repeat(64)}),/admitted/);
});
test('exact UTF8 whitespace bytes are hashed and passed intact before create; immutable admission',async()=>{
  const f=fixture(),request=f.request(); const handle=await f.loader.open(request);
  assert.equal(f.mounts[0].files['calibration.json'],request.profile.files['calibration.json']);
  assert.equal(handle.admission.context.calibration_sha256,sha(bytes(request.profile.files['calibration.json'])));
  assert.ok(Object.isFrozen(f.mounts[0].files)); assert.ok(Object.isFrozen(handle.admission.registration.context));
  assert.equal(f.calls[0].action,'create'); assert.equal(handle.admission.context.native_qualified,false);
  handle.close(f.owner);assert.equal(f.sessions[0].disposed,1);
});
test('profile and scope mutation during artifact read cannot retarget mounted files',async()=>{
  const gate=deferred(),f=fixture({readArtifact:async (_id,kind)=>kind==='module'?gate.promise:bytes('AUTHORED NOT EXECUTABLE HOST')});
  const request=f.request(),pending=f.loader.open(request);
  request.profile.files['config.json']='DIFFERENT';request.scope.frame_epoch='different';request.profile.restartKey='different';
  gate.resolve(f.module);const h=await pending;
  assert.equal(f.mounts[0].files['config.json'],'{"authored":2}\n'); assert.equal(h.admission.context.frame_epoch,'authored-world');
  assert.equal(h.admission.context.profile_restart_key,'authored-profile-v1');h.close(f.owner);
});
test('registry copied before asynchronous operation; mutation cannot authorize substituted bytes',async()=>{
  const f=fixture({readArtifact:async()=>bytes('SUBSTITUTED')});f.registry.authored.moduleSha256=sha(bytes('SUBSTITUTED'));
  await assert.rejects(f.loader.open(f.request()),/module-byte-hash/);assert.equal(f.mounts.length,0);
});
test('host bytes are independently verified before evaluator invocation',async()=>{
  const f=fixture({readArtifact:async (_id,kind)=>bytes(kind==='module'?'AUTHORED NOT WASM':'SUBSTITUTED')});
  await assert.rejects(f.loader.open(f.request()),/host-byte-hash/);assert.equal(f.mounts.length,0);
});
test('a packet cannot declare an unregistered processing implementation',async()=>{
  const f=fixture(),r=f.request();r.profile.imageProcessingIdentity='unknown-processing';
  await assert.rejects(f.loader.open(r),/processing-not-admitted/);assert.equal(f.mounts.length,0);
});
test('extra context file, missing file, oversized text and lone surrogate fail before acquisition',async()=>{
  for(const mutate of [r=>r.profile.files['generic-context.json']='{}',r=>delete r.profile.files['config.json'],r=>r.profile.files['config.json']='x'.repeat(1048577),r=>r.profile.files['config.json']='\ud800']){
    const f=fixture(),r=f.request();mutate(r);await assert.rejects(f.loader.open(r));assert.equal(f.mounts.length,0);
  }
});
for(const kind of ['context','model','scope','handle','generation','incomplete'])test('fulfilled create rejects '+kind+' before any frame and disposes',async()=>{
  const f=fixture({created:({context,registration})=>{
    let echo={...context},r=structuredClone(registration);
    if(kind==='context') echo.module_instance_token='different';
    if(kind==='model') r.context.calibration_sha256='a'.repeat(64);
    if(kind==='scope') r.frame_epoch='different';
    if(kind==='handle') r.handle=2;
    if(kind==='generation') r.engine_generation='0';
    if(kind==='incomplete') r.complete=false;
    return {status:'created',handle:1,generic_context:echo,continuity_registration:r};
  }});
  await assert.rejects(f.loader.open(f.request()));assert.equal(f.calls.length,1);assert.equal(f.sessions[0].disposed,1);
});
test('cancel during instantiate, restart first, late old resolution disposes only old instance',async()=>{
  const old=deferred();let count=0;
  const f=fixture({instantiate:s=>++count===1?old.promise:s});
  const pending=f.loader.open(f.request());
  // Wait for the actual fake instantiate boundary, not an arbitrary timer.
  while(f.sessions.length===0) await new Promise(resolve=>setImmediate(resolve));
  assert.equal(f.loader.cancel(f.owner),true);
  const newer=await f.loader.open(f.request());old.resolve(f.sessions[0]);
  await assert.rejects(pending,/retired-or-stale/);assert.equal(f.sessions[0].disposed,1);assert.equal(f.sessions[1].disposed,0);
  newer.call(f.owner,{action:'imu',source_ns:'1',accel:[0,0,0],gyro:[0,0,0]});newer.close(f.owner);
});
test('old-first late failure cannot clear a later active owner',async()=>{
  const gate=deferred();let count=0;
  const f=fixture({readArtifact:async (_id,kind)=>kind==='module'&&++count===1?gate.promise:bytes(kind==='module'?'AUTHORED NOT WASM':'AUTHORED NOT EXECUTABLE HOST')});
  const pending=f.loader.open(f.request());f.loader.cancel(f.owner);const newer=await f.loader.open(f.request());
  gate.resolve(bytes('BAD'));await assert.rejects(pending,/retired-or-stale/);
  newer.call(f.owner,{action:'camera',source_ns:'1',source_valid:true,observations:[[]]});newer.close(f.owner);
});
test('unsettled retired acquisitions have a fixed two-attempt bound',async()=>{
  const first=deferred(),second=deferred();let count=0;
  const f=fixture({readArtifact:async()=>++count===1?first.promise:second.promise});
  const a=f.loader.open(f.request());f.loader.cancel(f.owner);
  const b=f.loader.open(f.request());f.loader.cancel(f.owner);
  await assert.rejects(f.loader.open(f.request()),/backpressure/);assert.equal(count,2);
  first.resolve(f.module);second.resolve(f.module);
  await Promise.all([assert.rejects(a,/retired-or-stale/),assert.rejects(b,/retired-or-stale/)]);
  assert.equal(f.mounts.length,0);
});
test('wrong owner/context override/create reset cannot call backend',async()=>{
  const f=fixture(),h=await f.loader.open(f.request()),before=f.calls.length;
  assert.throws(()=>h.call({}, {action:'pump'}),/wrong-owner/);
  assert.throws(()=>h.call(f.owner,{action:'camera',frame_epoch:'different'}),/context-override/);
  assert.throws(()=>h.call(f.owner,{action:'create'}),/owned-action/);assert.equal(f.calls.length,before);h.close(f.owner);
});
test('valid emission binds creation and exact sequence; replayed or stale engine generation retires',async()=>{
  for(const stale of [false,true]){
    const f=fixture({output:({context,registration,sequence})=>({generic_context:context,solver_continuity:{complete:true,registration:stale?{...registration,engine_generation:'2'}:registration,frame_sequence:'1'}})});
    const h=await f.loader.open(f.request());
    if(stale) assert.throws(()=>h.call(f.owner,{action:'pump'}),/registration-mismatch/);
    else {h.call(f.owner,{action:'pump'});assert.throws(()=>h.call(f.owner,{action:'pump'}),/sequence-mismatch/);}
    assert.equal(f.sessions[0].disposed,1);assert.throws(()=>h.call(f.owner,{action:'pump'}),/retired-or-stale/);
  }
});
test('stale profile context on output retires even if certificate claims complete',async()=>{
  const f=fixture({output:({context,registration})=>({generic_context:{...context,profile_restart_key:'old'},solver_continuity:{complete:true,registration,frame_sequence:'1'}})});
  const h=await f.loader.open(f.request());assert.throws(()=>h.call(f.owner,{action:'pump'}),/context-mismatch/);assert.equal(f.sessions[0].disposed,1);
});
test('finish prohibits more frames; close is idempotent and new instance has new opaque bindings',async()=>{
  const f=fixture(),first=await f.loader.open(f.request());first.call(f.owner,{action:'finish'});
  assert.throws(()=>first.call(f.owner,{action:'pump'}),/finished/);first.close(f.owner);first.close(f.owner);
  const next=await f.loader.open(f.request());
  for(const key of ['module_instance_token','owner_binding','loader_generation']) assert.notEqual(first.admission.context[key],next.admission.context[key]);
  assert.throws(()=>first.call(f.owner,{action:'pump'}),/retired-or-stale/);assert.equal(f.sessions[0].disposed,1);next.close(f.owner);
});

// MIT. Real experimental artifact lifecycle tests, never a tracking qualification.
import fs from'node:fs';import vm from'node:vm';import crypto from'node:crypto';import assert from'node:assert/strict';import path from'node:path';
import{registration,certificate}from'./replay.mjs';
const[pinFile,out]=process.argv.slice(2),plan=JSON.parse(fs.readFileSync(pinFile)),selected=plan.cases.tracking240;
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const read=p=>{const b=fs.readFileSync(p.path);assert.equal(b.length,p.bytes);assert.equal(sha(b),p.sha256);return b;};
const module=read(selected.module),baseline=read(plan.baselineModule),host=read(plan.host);
const files={'calibration.json':read(selected.calibration).toString(),'config.json':read(selected.config).toString()};
const report={status:'pending',passed:false,tests:[],metric_pose:null,native_qualified:false,physical_accuracy:null};
const save=()=>fs.writeFileSync(path.join(out,'actual-controls.json'),JSON.stringify(report,null,2)+'\n');save();
const mark=name=>{report.tests.push({name,passed:true});save();};
async function fresh(label,bytes=module){globalThis.self=globalThis;vm.runInThisContext(host.toString());const session=await globalThis.WalkthuBasaltReactor.create({module:bytes,files});const scope={source_clock:'authored-API-control-ns',clock_epoch:'authored-'+label,frame_epoch:'authored-world-'+label};const created=session.call({action:'create',mode:'mono',qualification:'unqualified-source',...scope});assert.equal(created.status,'created');return{session,scope,created,call:input=>session.call({...scope,handle:created.handle,...input})};}
try{
 const a=await WebAssembly.compile(baseline),b=await WebAssembly.compile(module);
 const sorted=x=>x.map(v=>JSON.stringify(v)).sort();assert.deepEqual(sorted(WebAssembly.Module.imports(a)),sorted(WebAssembly.Module.imports(b)));assert.deepEqual(sorted(WebAssembly.Module.exports(a)),sorted(WebAssembly.Module.exports(b)));mark('actual-imports-and-exports-unchanged');
 const old=await fresh('old-artifact-missing-registration',baseline);try{assert.equal(old.created.continuity_registration,undefined);}finally{assert.equal(old.session.dispose().disposed,true);}mark('old-artifact-registration-remains-missing-not-learned-from-pose');
 const f=await fresh('empty-vision');
 try{
  registration(f.created.continuity_registration,f.scope,selected);let last=-1n;
  for(let i=0;i<6;i++){
   const target=1000000000n+BigInt(i)*50000000n;
   for(let t=last<0?990000000n:last+5000000n;t<=target+5000000n;t+=5000000n){assert.equal(f.call({action:'imu',source_ns:String(t),accel:[0,0,9.81],gyro:[0,0,0]}).status,'accepted-imu');last=t;}
   assert.equal(f.call({action:'camera',source_ns:String(target),capture_id:'authored-empty-'+i,source_valid:true,observations:[[]]}).status,'accepted-camera');
   const r=f.call({action:'pump'});assert.equal(r.status,'emitted');assert.equal(r.metric_pose,null);assert.equal(r.native_qualified_position,false);
   certificate(r.diagnostic_output.solver_continuity,f.created.continuity_registration,r.diagnostic_output,i);
   assert.equal(r.diagnostic_output.source_support_observer.graph_after.unique_associated_ids,0);
  }
  assert.equal(f.call({action:'finish'}).status,'finished');const retired=f.call({action:'destroy'});assert.equal(retired.status,'destroyed');assert.equal(retired.continuity_retirement.retired,true);assert.equal(retired.continuity_retirement.complete,true);assert.deepEqual(retired.continuity_retirement.registration,f.created.continuity_registration);
  const scope={...f.scope,clock_epoch:'authored-new-clock',frame_epoch:'authored-new-world'};
  const next=f.session.call({action:'create',mode:'mono',qualification:'unqualified-source',...scope});registration(next.continuity_registration,scope,selected);
  for(const k of['engine_generation','source_owned_engine_generation','world_generation','observer_local_instance_epoch','diagnostic_owner_epoch'])assert.notEqual(next.continuity_registration[k],f.created.continuity_registration[k]);
  assert.notEqual(next.handle,f.created.handle);mark('actual-destroy-create-advances-all-registered-lifetimes');
  assert.throws(()=>f.session.call({action:'pump',...scope,handle:f.created.handle}));assert.equal(f.session.snapshot().state,'poisoned');mark('actual-old-handle-after-replacement-hard-fails');
 }finally{assert.equal(f.session.dispose().disposed,true);}
 mark('actual-empty-vision-certificate-never-authorizes-metric-pose');
 const reused=await fresh('world-reuse');try{assert.equal(reused.call({action:'destroy'}).status,'destroyed');assert.throws(()=>reused.session.call({action:'create',mode:'mono',qualification:'unqualified-source',...reused.scope}));assert.equal(reused.session.snapshot().state,'poisoned');}finally{assert.equal(reused.session.dispose().disposed,true);}mark('actual-used-world-epoch-cannot-be-recreated');
 const pending=await fresh('pending-close');try{assert.equal(pending.call({action:'camera',source_ns:'1000000000',capture_id:'pending',source_valid:true,observations:[[]]}).status,'accepted-camera');const r=pending.call({action:'destroy'});assert.equal(r.continuity_retirement.retired,true);assert.equal(r.continuity_retirement.complete,false);assert.equal(r.continuity_retirement.pending_camera_discarded,true);assert.equal(r.continuity_retirement.eof_finished,false);}finally{assert.equal(pending.session.dispose().disposed,true);}mark('actual-unprocessed-pending-camera-retirement-is-incomplete');
 const bad=await fresh('source-failure');try{assert.equal(bad.call({action:'camera',source_ns:'1000000000',capture_id:'bad-source',source_valid:false,observations:[[]]}).status,'invalid');assert.equal(bad.session.snapshot().state,'poisoned');assert.equal(bad.session.dispose().response,null);}finally{bad.session.dispose();}mark('actual-source-failure-poisons-without-reentry');
 const clock=await fresh('clock-failure');try{assert.equal(clock.call({action:'imu',source_ns:'1000000000',accel:[0,0,9.81],gyro:[0,0,0]}).status,'accepted-imu');assert.equal(clock.call({action:'imu',source_ns:'999000000',accel:[0,0,9.81],gyro:[0,0,0]}).status,'invalid');assert.equal(clock.session.snapshot().state,'poisoned');assert.equal(clock.session.dispose().response,null);}finally{clock.session.dispose();}mark('actual-clock-rollback-poisons-without-reentry');
 report.status='passed';report.passed=true;
}catch(e){report.status='failed';report.errorType=e.name;fs.writeFileSync(path.join(out,'actual-failure-details-external.txt'),String(e.stack??e).slice(0,262144));}finally{save();}
console.log(JSON.stringify(report));process.exitCode=report.passed?0:1;

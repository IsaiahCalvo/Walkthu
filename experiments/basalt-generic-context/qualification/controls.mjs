// Original MIT. Actual generic WASM controls; all six images are AUTHORED empty vision.
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';
import {open,read} from './case.mjs';
import {registration,certificate} from '../../basalt-solver-health/continuity/replay.mjs';
const [planFile,out]=process.argv.slice(2),plan=JSON.parse(fs.readFileSync(planFile)),selected=plan.cases.tracking240;
const report={status:'pending',passed:false,tests:[],authoredEmissions:0,acquiredSamples:0,physicalAccuracy:null,nativeQualified:false,productionRegistryAdmitted:false};
const save=()=>fs.writeFileSync(path.join(out,'actual-controls.json'),JSON.stringify(report,null,2)+'\n');
const mark=name=>{report.tests.push({name,passed:true});save();};
const scope=label=>({source_clock:'authored-generic-qualification-ns',clock_epoch:'authored-clock-'+label,frame_epoch:'authored-frame-'+label});
async function fresh(label,profile=selected,mutate=null){const s=scope(label),owned=await open(plan,profile,s,label,mutate);return {...owned,scope:s,create:()=>owned.session.call({action:'create',mode:'mono',qualification:'unqualified-source',...s})};}
async function rejection(label,mutate){const f=await fresh(label,selected,mutate);try{let response,threw=false;try{response=f.create();}catch{threw=true;}assert.ok(threw||response?.status==='invalid');assert.notEqual(response?.status,'created');assert.equal(f.session.snapshot().state,'poisoned');}finally{f.session.dispose();}}
save();
try{
 const a=await WebAssembly.compile(read(plan.baseline_module,8*1024*1024)),b=await WebAssembly.compile(read(plan.module,8*1024*1024));
 const sorted=x=>x.map(v=>JSON.stringify(v)).sort();assert.deepEqual(sorted(WebAssembly.Module.imports(a)),sorted(WebAssembly.Module.imports(b)));assert.deepEqual(sorted(WebAssembly.Module.exports(a)),sorted(WebAssembly.Module.exports(b)));mark('actual-import-export-surface-unchanged');
 for(const [name,mutate]of [['missing-required-field',c=>{delete c.owner_binding;return c;}],['unknown-extra-field',c=>({...c,unreviewed:true})],['wrong-schema',c=>({...c,schema:'untrusted'})],['scope-mismatch',c=>({...c,clock_epoch:'another-clock'})],['malformed-digest',c=>({...c,calibration_sha256:'unknown'})]]){await rejection(name,mutate);mark('actual-create-rejects-'+name);}
 const old=await open(plan,selected,scope('old'),'old',null,plan.baseline_module);try{const r=old.session.call({action:'create',mode:'mono',qualification:'unqualified-source',...scope('old')});assert.equal(r.generic_context,undefined);}finally{old.session.dispose();}mark('old-artifact-does-not-invent-generic-context');
 const f=await fresh('empty');try{
  const created=f.create();assert.equal(created.status,'created');assert.deepEqual(created.generic_context,f.context);registration(created.continuity_registration,f.scope,selected);
  const call=input=>f.session.call({...f.scope,handle:created.handle,...input});let last=-1n;
  for(let i=0;i<6;i++){const target=1000000000n+BigInt(i)*50000000n;
   for(let t=last<0?990000000n:last+5000000n;t<=target+5000000n;t+=5000000n){assert.equal(call({action:'imu',source_ns:String(t),accel:[0,0,9.81],gyro:[0,0,0]}).status,'accepted-imu');last=t;}
   assert.equal(call({action:'camera',source_ns:String(target),capture_id:'authored-empty-'+i,source_valid:true,observations:[[]]}).status,'accepted-camera');const r=call({action:'pump'});assert.equal(r.status,'emitted');assert.equal(r.metric_pose,null);assert.equal(r.native_qualified_position,false);assert.deepEqual(r.diagnostic_output.generic_context,f.context);certificate(r.diagnostic_output.solver_continuity,created.continuity_registration,r.diagnostic_output,i);assert.equal(r.diagnostic_output.source_support_observer.graph_after.unique_associated_ids,0);report.authoredEmissions++;}
  assert.equal(call({action:'finish'}).status,'finished');const retired=f.session.dispose();assert.equal(retired.disposed,true);assert.equal(retired.response.continuity_retirement.complete,true);assert.equal(retired.response.continuity_retirement.eof_finished,true);assert.throws(()=>f.session.call({action:'pump',...f.scope,handle:created.handle}));
 }finally{f.session.dispose();}mark('six-authored-empty-emissions-cannot-authorize-pose-and-retired-caller-is-closed');
 const p=await fresh('pending');try{const c=p.create();assert.equal(p.session.call({...p.scope,handle:c.handle,action:'camera',source_ns:'1000000000',capture_id:'authored-pending',source_valid:true,observations:[[]]}).status,'accepted-camera');const d=p.session.dispose().response.continuity_retirement;assert.equal(d.complete,false);assert.equal(d.pending_camera_discarded,true);}finally{p.session.dispose();}mark('pending-camera-retirement-is-incomplete');
 for(const kind of ['clock','scope','source']){const x=await fresh('bad-'+kind);try{const c=x.create(),call=input=>x.session.call({...x.scope,handle:c.handle,...input});let r;
  if(kind==='clock'){assert.equal(call({action:'imu',source_ns:'1000000000',accel:[0,0,9.81],gyro:[0,0,0]}).status,'accepted-imu');r=call({action:'imu',source_ns:'999000000',accel:[0,0,9.81],gyro:[0,0,0]});}
  else if(kind==='scope'){try{r=call({action:'pump',clock_epoch:'stale-clock'});}catch{} }
  else r=call({action:'camera',source_ns:'1000000000',capture_id:'authored-failed-source',source_valid:false,observations:[[]]});
  if(kind!=='scope')assert.equal(r.status,'invalid');assert.equal(x.session.snapshot().state,'poisoned');
 }finally{x.session.dispose();}mark('actual-'+kind+'-failure-poisons-without-reentry');}
 const once=await fresh('one-engine');try{const c=once.create();assert.equal(once.session.call({...once.scope,handle:c.handle,action:'destroy'}).status,'destroyed');let r;try{r=once.session.call({action:'create',mode:'mono',qualification:'unqualified-source',...once.scope,clock_epoch:'next-clock',frame_epoch:'next-world'});}catch{}assert.notEqual(r?.status,'created');assert.equal(once.session.snapshot().state,'poisoned');}finally{once.session.dispose();}mark('new-engine-requires-new-wasm-instance');
 const contexts=[];for(const label of ['tracking240','exploratory480']){const x=await fresh('model-'+label,plan.cases[label]);try{const c=x.create();assert.deepEqual(c.generic_context,x.context);registration(c.continuity_registration,x.scope,plan.cases[label]);contexts.push(x.context);}finally{x.session.dispose();}}
 for(const key of ['calibration_sha256','image_processing_identity','module_instance_token','owner_binding'])assert.notEqual(contexts[0][key],contexts[1][key]);assert.equal(contexts[0].module_sha256,contexts[1].module_sha256);mark('same-compiled-module-admits-two-distinct-owned-model-contexts');
 assert.equal(report.authoredEmissions,6);report.status='passed';report.passed=true;
}catch(error){report.status='failed';report.errorType=error.name;fs.writeFileSync(path.join(out,'actual-control-failure-external.txt'),String(error.stack??error).slice(0,262144));}finally{save();}
console.log(JSON.stringify(report));process.exitCode=report.passed?0:1;
